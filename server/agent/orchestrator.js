import { getCharacterPersona } from '../config.js';
import { analyzeInput, normalizeText } from './inputAnalysis.js';
import { buildCrisisResponse } from './crisisProtocol.js';
import { buildAgentPrompt } from './promptBuilder.js';

/**
 * Cleans markdown artifacts so AI text renders nicely in speech bubbles
 * and sounds natural when read aloud by TTS.
 */
export function sanitizeSpokenResponse(text) {
  return String(text || '')
    .replace(/[*_`#>]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class VoiceAgentOrchestrator {
  constructor({ geminiService, memory }) {
    this.geminiService = geminiService;
    this.memory = memory;
  }

  async processTurn({ sessionId, characterId = 'star', transcript, signal, onEvent }) {
    const cleanTranscript = normalizeText(transcript);
    if (!cleanTranscript) {
      const err = new Error('Nội dung lời nói trống.');
      err.code = 'EMPTY_TRANSCRIPT';
      err.status = 400;
      throw err;
    }

    const persona = getCharacterPersona(characterId);
    const history = this.memory.getHistory(sessionId);
    const analysis = analyzeInput(cleanTranscript, history);

    onEvent?.('analysis', {
      topic: analysis.topic,
      intent: analysis.intent,
      emotionSignals: analysis.emotionSignals,
      crisisDetected: analysis.crisis.detected
    });

    // Crisis Short-Circuit: deterministic, verified safety protocol
    if (analysis.crisis.detected) {
      const crisisPayload = buildCrisisResponse(persona, analysis.crisis.severity);
      this.memory.appendTurn(sessionId, {
        role: 'user',
        text: cleanTranscript,
        characterId: persona.id
      });
      this.memory.appendTurn(sessionId, {
        role: 'model',
        text: crisisPayload.replyText,
        characterId: persona.id
      });

      onEvent?.('crisis', crisisPayload.crisis);
      onEvent?.('delta', { delta: crisisPayload.replyText, fullText: crisisPayload.replyText });
      onEvent?.('done', {
        replyText: crisisPayload.replyText,
        characterId: persona.id,
        voiceId: persona.geminiVoice,
        crisis: crisisPayload.crisis,
        analysis
      });
      return {
        replyText: crisisPayload.replyText,
        characterId: persona.id,
        voiceId: persona.geminiVoice,
        crisis: crisisPayload.crisis,
        analysis
      };
    }

    // Normal Psychological Support Turn via Gemini Service
    const { systemInstruction, contents } = buildAgentPrompt({
      persona,
      transcript: cleanTranscript,
      analysis,
      history
    });

    let streamedText = '';
    const rawReply = await this.geminiService.streamChatCompletion({
      systemInstruction,
      contents,
      signal,
      onDelta: (delta, fullText) => {
        streamedText = sanitizeSpokenResponse(fullText);
        onEvent?.('delta', { delta, fullText: streamedText });
      }
    });

    const finalReply = sanitizeSpokenResponse(rawReply || streamedText);
    if (!finalReply) {
      const err = new Error('AI không trả về nội dung phản hồi.');
      err.code = 'EMPTY_AI_RESPONSE';
      err.status = 502;
      throw err;
    }

    this.memory.appendTurn(sessionId, {
      role: 'user',
      text: cleanTranscript,
      characterId: persona.id
    });
    this.memory.appendTurn(sessionId, {
      role: 'model',
      text: finalReply,
      characterId: persona.id
    });

    onEvent?.('done', {
      replyText: finalReply,
      characterId: persona.id,
      voiceId: persona.geminiVoice,
      crisis: { detected: false },
      analysis
    });

    return {
      replyText: finalReply,
      characterId: persona.id,
      voiceId: persona.geminiVoice,
      crisis: { detected: false },
      analysis
    };
  }
}

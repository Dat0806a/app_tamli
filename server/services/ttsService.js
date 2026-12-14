import { CONFIG } from '../config.js';
import { GeminiServiceError } from './geminiService.js';
import { GeminiVoiceRegistry } from './voiceRegistry.js';

/**
 * Wraps raw 16-bit signed little-endian mono PCM into a standard RIFF WAV container.
 */
export function pcmToWavBuffer(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20);  // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function parseSampleRateFromMime(mimeType = '') {
  const match = String(mimeType).match(/rate=(\d+)/i);
  return match ? Number(match[1]) : 24000;
}

export class TtsService {
  constructor({ geminiService, voiceRegistry } = {}) {
    this.geminiService = geminiService;
    this.voiceRegistry = voiceRegistry || new GeminiVoiceRegistry();
  }

  getActiveProviderSummary() {
    if (CONFIG.geminiTtsModel && this.geminiService?.isConfigured()) {
      return 'gemini-tts';
    }
    return 'unconfigured';
  }

  async synthesize({ text, characterId = 'star', voiceId, voiceName, signal }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      throw new GeminiServiceError('Thiếu nội dung cần chuyển giọng nói.', {
        code: 'EMPTY_TEXT',
        status: 400,
        retryable: false
      });
    }

    if (!this.geminiService) {
      throw new GeminiServiceError('Dịch vụ Gemini TTS chưa được khởi tạo.', {
        code: 'GEMINI_TTS_UNAVAILABLE',
        status: 503,
        retryable: false
      });
    }

    const resolved = this.voiceRegistry.resolveVoice(characterId);
    const requestedVoice = voiceId !== undefined && voiceId !== null && voiceId !== ''
      ? String(voiceId).trim()
      : (voiceName !== undefined && voiceName !== null && voiceName !== ''
          ? String(voiceName).trim()
          : '');
    if (requestedVoice && requestedVoice !== resolved.voiceId) {
      throw new GeminiServiceError(
        `Voice ID "${requestedVoice}" không khớp với giọng cố định "${resolved.voiceId}" của nhân vật "${resolved.characterId}".`,
        {
          code: 'VOICE_LOCK_VIOLATION',
          status: 400,
          retryable: false,
          characterId: resolved.characterId,
          voiceId: requestedVoice
        }
      );
    }

    const gemAudio = await this.geminiService.synthesizeSpeech({
      text: cleanText,
      characterId: resolved.characterId,
      voiceName: resolved.voiceId,
      signal
    });

    if (!gemAudio?.supported || !gemAudio?.buffer) {
      throw new GeminiServiceError('Gemini API không trả về âm thanh hợp lệ.', {
        code: 'EMPTY_AUDIO',
        status: 502,
        retryable: true,
        characterId: resolved.characterId,
        voiceId: resolved.voiceId
      });
    }

    if (
      gemAudio.voiceUsed !== resolved.voiceId ||
      (gemAudio.characterId && gemAudio.characterId !== resolved.characterId)
    ) {
      throw new GeminiServiceError(
        `Phát hiện sai lệch Voice ID (${gemAudio.voiceUsed} !== ${resolved.voiceId}).`,
        {
          code: 'VOICE_LOCK_VIOLATION',
          status: 500,
          retryable: false,
          characterId: resolved.characterId,
          voiceId: resolved.voiceId
        }
      );
    }

    const mime = String(gemAudio.mimeType || '').toLowerCase();
    const isRawPcm = mime.includes('l16') || mime.includes('pcm');
    return {
      mode: 'audio',
      provider: gemAudio.provider || 'gemini-tts',
      model: gemAudio.model || CONFIG.geminiTtsModel,
      characterId: resolved.characterId,
      voiceName: resolved.voiceId,
      mimeType: isRawPcm ? 'audio/wav' : (gemAudio.mimeType || 'audio/wav'),
      buffer: isRawPcm
        ? pcmToWavBuffer(gemAudio.buffer, parseSampleRateFromMime(mime))
        : gemAudio.buffer
    };
  }
}

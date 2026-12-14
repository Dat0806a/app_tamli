import test from 'node:test';
import assert from 'node:assert/strict';
import { TtsService } from '../server/services/ttsService.js';
import { GeminiServiceError } from '../server/services/geminiService.js';
import { GeminiVoiceRegistry, LOCKED_CHARACTER_VOICES, VoiceLockError } from '../server/services/voiceRegistry.js';

test('TtsService locks Voice ID per character across consecutive requests and restarts without browser fallback', async () => {
  const calls = [];
  const fakeGeminiService = {
    isConfigured: () => true,
    async synthesizeSpeech({ characterId, voiceName }) {
      calls.push({ characterId, voiceName });
      return {
        supported: true,
        provider: 'gemini-tts',
        model: 'gemini-3.8-flash-tts',
        characterId,
        voiceUsed: voiceName,
        mimeType: 'audio/pcm;rate=24000',
        buffer: Buffer.from([1, 2, 3, 4])
      };
    }
  };

  const svc1 = new TtsService({ geminiService: fakeGeminiService, voiceRegistry: new GeminiVoiceRegistry() });
  const svc2 = new TtsService({ geminiService: fakeGeminiService, voiceRegistry: new GeminiVoiceRegistry() });

  const rStar1 = await svc1.synthesize({ text: 'Chào bạn', characterId: 'star' });
  const rStar2 = await svc2.synthesize({ text: 'Lượt 2', characterId: 'star' });
  const rFemale = await svc1.synthesize({ text: 'An Nhiên đây', characterId: 'female' });
  const rMale = await svc2.synthesize({ text: 'Minh Triết đây', characterId: 'male' });

  assert.equal(rStar1.voiceName, LOCKED_CHARACTER_VOICES.star.voiceId);
  assert.equal(rStar2.voiceName, LOCKED_CHARACTER_VOICES.star.voiceId);
  assert.equal(rFemale.voiceName, LOCKED_CHARACTER_VOICES.female.voiceId);
  assert.equal(rMale.voiceName, LOCKED_CHARACTER_VOICES.male.voiceId);

  // Converted PCM to RIFF WAV header
  assert.equal(rStar1.mimeType, 'audio/wav');
  assert.equal(rStar1.buffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(calls.length, 4);
});

test('TtsService refuses browser fallback on Gemini error and rejects voice mismatch', async () => {
  const failingGemini = {
    isConfigured: () => true,
    async synthesizeSpeech({ characterId, voiceName }) {
      throw new GeminiServiceError('Rate limit', { code: 'RATE_LIMIT', status: 429, characterId, voiceId: voiceName });
    }
  };

  const svcFail = new TtsService({ geminiService: failingGemini });
  await assert.rejects(
    () => svcFail.synthesize({ text: 'Xin chào', characterId: 'female' }),
    (err) => err instanceof GeminiServiceError && err.code === 'RATE_LIMIT' && err.voiceId === 'vi-vn-csagent-3'
  );

  await assert.rejects(
    () => svcFail.synthesize({ text: 'Xin chào', characterId: 'nonexistent' }),
    (err) => err instanceof VoiceLockError && err.code === 'INVALID_CHARACTER'
  );

  await assert.rejects(
    () => svcFail.synthesize({ text: 'Xin chào', characterId: 'star', voiceId: 'vi-vn-assistant-3' }),
    (err) => err instanceof GeminiServiceError && err.code === 'VOICE_LOCK_VIOLATION' && err.status === 400
  );

  const mismatchedGemini = {
    isConfigured: () => true,
    async synthesizeSpeech({ characterId }) {
      return {
        supported: true,
        provider: 'gemini-tts',
        characterId,
        voiceUsed: 'Puck', // Wrong voice returned!
        mimeType: 'audio/wav',
        buffer: Buffer.from('RIFF')
      };
    }
  };

  const svcMismatch = new TtsService({ geminiService: mismatchedGemini });
  await assert.rejects(
    () => svcMismatch.synthesize({ text: 'Xin chào', characterId: 'female' }),
    (err) => err instanceof GeminiServiceError && err.code === 'VOICE_LOCK_VIOLATION'
  );

  const wrongCharGemini = {
    isConfigured: () => true,
    async synthesizeSpeech() {
      return {
        supported: true,
        provider: 'gemini-tts',
        characterId: 'star',
        voiceUsed: 'vi-vn-csagent-3',
        mimeType: 'audio/wav',
        buffer: Buffer.from('RIFF')
      };
    }
  };

  const svcWrongChar = new TtsService({ geminiService: wrongCharGemini });
  await assert.rejects(
    () => svcWrongChar.synthesize({ text: 'Xin chào', characterId: 'female' }),
    (err) => err instanceof GeminiServiceError && err.code === 'VOICE_LOCK_VIOLATION'
  );
});

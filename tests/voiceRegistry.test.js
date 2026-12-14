import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GeminiVoiceRegistry,
  LOCKED_CHARACTER_VOICES,
  SUPPORTED_GEMINI_VOICES,
  SUPPORTED_VIETNAMESE_PREBUILT_VOICES,
  VoiceLockError,
  buildGeminiLiveConnectConfig,
  buildGeminiSpeechConfig,
  isModelCompatibleWithLockedVoice,
  resolveLockedCharacterVoice
} from '../server/services/voiceRegistry.js';
import { LOCKED_CLIENT_VOICES } from '../src/client/speechOutput.js';

test('LOCKED_CHARACTER_VOICES is deeply immutable and maps 3 distinct native vi-VN Gemini Voice IDs matching client', () => {
  assert.equal(Object.isFrozen(LOCKED_CHARACTER_VOICES), true);
  assert.equal(Object.isFrozen(LOCKED_CHARACTER_VOICES.star), true);
  assert.equal(Object.isFrozen(LOCKED_CHARACTER_VOICES.female), true);
  assert.equal(Object.isFrozen(LOCKED_CHARACTER_VOICES.male), true);

  assert.throws(() => {
    LOCKED_CHARACTER_VOICES.star.voiceId = 'Puck';
  }, TypeError);

  assert.equal(LOCKED_CHARACTER_VOICES.star.voiceId, 'vi-vn-assistant-8');
  assert.equal(LOCKED_CHARACTER_VOICES.female.voiceId, 'vi-vn-csagent-3');
  assert.equal(LOCKED_CHARACTER_VOICES.male.voiceId, 'vi-vn-assistant-3');

  // Client and server voice maps must stay 1-to-1 locked
  assert.deepEqual(LOCKED_CLIENT_VOICES, {
    star: LOCKED_CHARACTER_VOICES.star.voiceId,
    female: LOCKED_CHARACTER_VOICES.female.voiceId,
    male: LOCKED_CHARACTER_VOICES.male.voiceId
  });

  const ids = Object.values(LOCKED_CHARACTER_VOICES).map((p) => p.voiceId);
  assert.equal(new Set(ids).size, 3);
  for (const id of ids) {
    assert.equal(SUPPORTED_GEMINI_VOICES.includes(id), true);
    assert.equal(SUPPORTED_VIETNAMESE_PREBUILT_VOICES.includes(id), true);
  }
});

test('GeminiVoiceRegistry returns identical locked Voice IDs across instances and rejects invalid character IDs', () => {
  const regA = new GeminiVoiceRegistry();
  const regB = new GeminiVoiceRegistry();

  for (const charId of ['star', 'female', 'male']) {
    const a1 = regA.resolveVoice(charId);
    const a2 = regA.resolveVoice(charId);
    const b1 = regB.resolveVoice(charId);

    assert.equal(a1.voiceId, a2.voiceId);
    assert.equal(a1.voiceId, b1.voiceId);
    assert.equal(a1.locked, true);
    assert.equal(a1.isCustomVoice, false);
  }

  for (const badChar of ['unknown_char', '', '   ', null]) {
    assert.throws(
      () => resolveLockedCharacterVoice(badChar),
      (err) => err instanceof VoiceLockError && err.code === 'INVALID_CHARACTER' && err.status === 400
    );
  }
});

test('buildGeminiSpeechConfig, buildGeminiLiveConnectConfig, and model compatibility strictly lock Voice ID', () => {
  const femaleSpeech = buildGeminiSpeechConfig('female');
  assert.deepEqual(femaleSpeech, {
    languageCode: 'vi-VN',
    voiceConfig: {
      prebuiltVoiceConfig: {
        voiceName: 'vi-vn-csagent-3'
      }
    }
  });

  const maleLive = buildGeminiLiveConnectConfig('male', {
    temperature: 1.5,
    seed: 999,
    responseModalities: ['TEXT'],
    speechConfig: {
      voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Leda' } }
    }
  });

  assert.equal(maleLive.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'vi-vn-assistant-3');
  assert.equal(maleLive.speechConfig.languageCode, 'vi-VN');
  assert.deepEqual(maleLive.responseModalities, ['AUDIO']);
  assert.equal(maleLive.temperature, 0);
  assert.equal(maleLive.seed, LOCKED_CHARACTER_VOICES.male.voiceSeed);

  assert.equal(isModelCompatibleWithLockedVoice('gemini-3.8-flash-tts', 'vi-vn-assistant-8'), true);
  assert.equal(isModelCompatibleWithLockedVoice('gemini-3.8-flash-lite-tts', 'vi-vn-csagent-3'), true);
  assert.equal(isModelCompatibleWithLockedVoice('gemini-3.8-live', 'vi-vn-assistant-3'), true);
  assert.equal(isModelCompatibleWithLockedVoice('gemini-3.1-flash-tts-preview', 'vi-vn-assistant-8'), false);
  assert.equal(isModelCompatibleWithLockedVoice('gemini-2.5-flash-preview-tts', 'vi-vn-assistant-8'), false);
  assert.equal(isModelCompatibleWithLockedVoice('gemini-3.1-flash-live-preview', 'vi-vn-assistant-3'), false);
});

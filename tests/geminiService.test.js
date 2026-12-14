import test from 'node:test';
import assert from 'node:assert/strict';
import { GeminiService, GeminiServiceError, classifyGeminiError } from '../server/services/geminiService.js';
import { LOCKED_CHARACTER_VOICES } from '../server/services/voiceRegistry.js';

test('GeminiService refuses to mock AI when API key is missing', async () => {
  const svc = new GeminiService({ apiKey: '' });
  await assert.rejects(
    () => svc.streamChatCompletion({ systemInstruction: 'sys', contents: [] }),
    (err) => err instanceof GeminiServiceError && err.code === 'MISSING_API_KEY' && err.status === 503
  );
});

test('GeminiService streams deltas from SDK client', async () => {
  const fakeClient = {
    models: {
      async generateContentStream() {
        async function* gen() {
          yield { text: 'Chào ' };
          yield { text: 'bạn nhé.' };
        }
        return gen();
      }
    }
  };

  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    clientFactory: () => fakeClient
  });

  const deltas = [];
  const full = await svc.streamChatCompletion({
    systemInstruction: 'sys',
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
    onDelta: (d) => deltas.push(d)
  });

  assert.equal(full, 'Chào bạn nhé.');
  assert.deepEqual(deltas, ['Chào ', 'bạn nhé.']);
});

test('classifyGeminiError classifies 429 rate limits and timeouts', () => {
  const rate = classifyGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' });
  assert.equal(rate.code, 'RATE_LIMIT');
  assert.equal(rate.status, 429);

  const timeout = classifyGeminiError(Object.assign(new Error('Request timed out'), { name: 'AbortError' }));
  assert.equal(timeout.code, 'TIMEOUT');
  assert.equal(timeout.status, 504);
});

test('GeminiService.synthesizeSpeech enforces locked Voice ID per character on v1beta', async () => {
  let capturedApiVersion = null;
  const capturedReqs = [];
  const fakeClient = {
    models: {
      async generateContent(req) {
        capturedReqs.push(req);
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/wav',
                      data: Buffer.from('RIFFfake').toString('base64')
                    }
                  }
                ]
              }
            }
          ]
        };
      }
    }
  };

  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    ttsModel: 'gemini-3.8-flash-tts',
    retryDelayMs: 0,
    clientFactory: (_key, ver) => {
      capturedApiVersion = ver;
      return fakeClient;
    }
  });

  for (const charId of ['star', 'female', 'male']) {
    const audio = await svc.synthesizeSpeech({
      text: 'Xin chào',
      characterId: charId
    });
    const req = capturedReqs.at(-1);
    const expectedVoice = LOCKED_CHARACTER_VOICES[charId].voiceId;
    assert.equal(capturedApiVersion, 'v1beta');
    assert.equal(req.config.temperature, 0);
    assert.equal(req.config.seed, LOCKED_CHARACTER_VOICES[charId].voiceSeed);
    assert.equal(req.config.speechConfig.languageCode, 'vi-VN');
    assert.equal(req.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, expectedVoice);
    // Must not inject speechMetadata.style meta-instructions that drift voice identity
    assert.equal(req.contents[0].parts[0].speechMetadata, undefined);
    assert.equal(audio.supported, true);
    assert.equal(audio.characterId, charId);
    assert.equal(audio.voiceUsed, expectedVoice);
  }
});

test('GeminiService.synthesizeSpeech rejects mismatched voiceName override', async () => {
  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    ttsModel: 'gemini-3.8-flash-tts',
    clientFactory: () => ({ models: { async generateContent() { throw new Error('Should not run'); } } })
  });

  await assert.rejects(
    () => svc.synthesizeSpeech({ text: 'Xin chào', characterId: 'female', voiceName: 'Puck' }),
    (err) => err instanceof GeminiServiceError && err.code === 'VOICE_LOCK_VIOLATION' && err.status === 400
  );
});

test('GeminiService.synthesizeSpeech skips incompatible 2.5/3.1 models and falls back within compatible 3.8 models using EXACT SAME locked Voice ID', async () => {
  const requests = [];
  let attemptsOnPrimary = 0;
  const fakeClient = {
    models: {
      async generateContent(req) {
        requests.push(req);
        if (req.model === 'gemini-3.8-flash-tts') {
          attemptsOnPrimary += 1;
          if (attemptsOnPrimary === 1) {
            const netErr = new Error('ECONNRESET');
            throw netErr;
          }
          const rateErr = new Error('RESOURCE_EXHAUSTED');
          rateErr.status = 429;
          throw rateErr;
        }
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;codec=pcm;rate=24000',
                      data: Buffer.from('pcm').toString('base64')
                    }
                  }
                ]
              }
            }
          ]
        };
      }
    }
  };

  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    ttsModel: 'gemini-3.8-flash-tts',
    ttsFallbackModels: ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts'],
    liveTtsModels: [],
    retryDelayMs: 0,
    clientFactory: () => fakeClient
  });

  const audio = await svc.synthesizeSpeech({
    text: 'Xin chào',
    characterId: 'female'
  });

  // 2 attempts on primary (retry on network error, then 429) + 1 attempt on compatible 3.8 lite fallback (2.5/3.1 skipped)
  assert.equal(requests.length, 3);
  for (const r of requests) {
    assert.equal(r.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'vi-vn-csagent-3');
  }
  assert.equal(requests[2].model, 'gemini-3.8-flash-lite-tts');
  assert.equal(audio.voiceUsed, 'vi-vn-csagent-3');
});

test('GeminiService.synthesizeSpeech falls back to compatible Live API with same locked Voice ID when TTS models hit 429', async () => {
  const liveConfigs = [];
  let closedCount = 0;

  const fakeClient = {
    models: {
      async generateContent() {
        const err = new Error('RESOURCE_EXHAUSTED');
        err.status = 429;
        throw err;
      }
    },
    live: {
      async connect({ model, config, callbacks }) {
        liveConfigs.push({ model, config });
        return {
          sendClientContent() {
            queueMicrotask(() => {
              callbacks.onmessage({
                serverContent: {
                  modelTurn: {
                    parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.from('abcd').toString('base64') } }]
                  }
                }
              });
              callbacks.onmessage({
                serverContent: { turnComplete: true }
              });
            });
          },
          close() {
            closedCount += 1;
          }
        };
      }
    }
  };

  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    ttsModel: 'gemini-3.8-flash-tts',
    ttsFallbackModels: [],
    liveTtsModels: ['gemini-3.1-flash-live-preview', 'gemini-3.8-live'],
    retryDelayMs: 0,
    clientFactory: () => fakeClient
  });

  const audio = await svc.synthesizeSpeech({ text: 'Bình tĩnh nhé', characterId: 'male' });
  assert.equal(liveConfigs.length, 1);
  assert.equal(liveConfigs[0].model, 'gemini-3.8-live');
  assert.equal(liveConfigs[0].config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'vi-vn-assistant-3');
  assert.equal(audio.provider, 'gemini-live');
  assert.equal(audio.voiceUsed, 'vi-vn-assistant-3');
  assert.equal(closedCount, 1);
});

test('GeminiService.synthesizeSpeech and createLiveVoiceSession reject incompatible models for native vi-VN voices', async () => {
  const fakeClient = {
    models: {
      async generateContent() {
        throw new Error('Should not invoke incompatible model');
      }
    },
    live: {
      async connect() {
        throw new Error('Should not invoke incompatible live model');
      }
    }
  };

  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    ttsModel: 'gemini-2.5-flash-preview-tts',
    ttsFallbackModels: ['gemini-3.1-flash-tts-preview'],
    liveTtsModels: ['gemini-3.1-flash-live-preview'],
    clientFactory: () => fakeClient
  });

  await assert.rejects(
    () => svc.synthesizeSpeech({ text: 'Xin chào', characterId: 'star' }),
    (err) => err instanceof GeminiServiceError && err.code === 'MODEL_VOICE_INCOMPATIBLE'
  );

  await assert.rejects(
    () => svc.createLiveVoiceSession({ characterId: 'star', model: 'gemini-3.1-flash-live-preview' }),
    (err) => err instanceof GeminiServiceError && err.code === 'MODEL_VOICE_INCOMPATIBLE'
  );
});

test('GeminiService.createLiveVoiceSession always injects locked Voice ID', async () => {
  let captured = null;
  const fakeClient = {
    live: {
      async connect(opts) {
        captured = opts;
        return { close() {} };
      }
    }
  };
  const svc = new GeminiService({
    apiKey: 'test-key-not-real',
    liveTtsModels: ['gemini-3.8-live'],
    clientFactory: () => fakeClient
  });

  await svc.createLiveVoiceSession({
    characterId: 'star',
    extraConfig: { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } } }
  });

  assert.equal(captured.model, 'gemini-3.8-live');
  assert.equal(captured.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'vi-vn-assistant-8');
});

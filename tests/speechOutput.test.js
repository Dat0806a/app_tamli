import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCKED_CLIENT_VOICES, SpeechOutputController } from '../src/client/speechOutput.js';

function createFakeAudioContext() {
  const startedSources = [];
  const stoppedSources = [];
  return {
    startedSources,
    stoppedSources,
    ctx: {
      state: 'running',
      destination: {},
      async resume() {},
      async decodeAudioData() {
        return { duration: 1.0 };
      },
      createBufferSource() {
        const src = {
          buffer: null,
          playbackRate: { value: 1.0 },
          onended: null,
          connect() {},
          disconnect() {},
          start() {
            startedSources.push(src);
          },
          stop() {
            stoppedSources.push(src);
          }
        };
        return src;
      },
      createGain() {
        return {
          gain: { value: 1.0 },
          connect() {},
          disconnect() {}
        };
      }
    }
  };
}

test('SpeechOutputController plays audio at native 1.0x pitch/rate and never uses browser speechSynthesis on error', async (t) => {
  const originalWindow = globalThis.window;
  let browserSpeechInvoked = false;
  globalThis.window = {
    speechSynthesis: {
      speak() {
        browserSpeechInvoked = true;
      },
      cancel() {},
      getVoices() {
        return [];
      }
    }
  };
  t.after(() => {
    globalThis.window = originalWindow;
  });

  const audio = createFakeAudioContext();
  const ctrl = new SpeechOutputController({
    getAudioContext: () => audio.ctx,
    requestTtsAudioFn: async ({ characterId }) => ({
      mode: 'audio',
      mimeType: 'audio/wav',
      characterId,
      voiceId: LOCKED_CLIENT_VOICES[characterId],
      arrayBuffer: new ArrayBuffer(16)
    })
  });

  let ended = false;
  await ctrl.speak({
    text: 'Chào bạn nhé',
    characterId: 'female',
    voiceId: 'vi-vn-csagent-3',
    onEnded: () => {
      ended = true;
    }
  });

  assert.equal(audio.startedSources.length, 1);
  assert.equal(audio.startedSources[0].playbackRate.value, 1.0);
  audio.startedSources[0].onended();
  assert.equal(ended, true);
  assert.equal(browserSpeechInvoked, false);

  // When Gemini TTS fails, MUST NOT invoke browser speechSynthesis
  const errCtrl = new SpeechOutputController({
    getAudioContext: () => audio.ctx,
    requestTtsAudioFn: async () => {
      const err = new Error('Gemini API error');
      err.code = 'RATE_LIMIT';
      throw err;
    }
  });

  let capturedErr = null;
  let errEnded = false;
  await errCtrl.speak({
    text: 'Thử lại',
    characterId: 'male',
    onTtsError: (e) => {
      capturedErr = e;
    },
    onEnded: () => {
      errEnded = true;
    }
  });

  assert.equal(capturedErr?.code, 'RATE_LIMIT');
  assert.equal(errEnded, true);
  assert.equal(browserSpeechInvoked, false);
});

test('SpeechOutputController rejects mismatched Voice ID and aborts previous character audio on switch', async () => {
  const audio = createFakeAudioContext();
  const mismatchCtrl = new SpeechOutputController({
    getAudioContext: () => audio.ctx,
    requestTtsAudioFn: async () => ({
      mode: 'audio',
      mimeType: 'audio/wav',
      characterId: 'star',
      voiceId: 'Puck', // Mismatch!
      arrayBuffer: new ArrayBuffer(16)
    })
  });

  let mismatchErr = null;
  await mismatchCtrl.speak({
    text: 'Xin chào',
    characterId: 'star',
    onTtsError: (e) => {
      mismatchErr = e;
    }
  });
  assert.equal(mismatchErr?.code, 'VOICE_MISMATCH');
  assert.equal(audio.startedSources.length, 0);

  // In-flight fetch abort when switching character
  let fetchSignal = null;
  let resolveFetch = null;
  const switchCtrl = new SpeechOutputController({
    getAudioContext: () => audio.ctx,
    requestTtsAudioFn: ({ signal }) => {
      fetchSignal = signal;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    }
  });

  let oldEnded = false;
  const speakPromise = switchCtrl.speak({
    text: 'Giọng nhân vật cũ',
    characterId: 'star',
    onEnded: () => {
      oldEnded = true;
    }
  });

  assert.equal(fetchSignal.aborted, false);
  switchCtrl.cancelForCharacterSwitch();
  assert.equal(fetchSignal.aborted, true);

  resolveFetch({
    mode: 'audio',
    mimeType: 'audio/wav',
    characterId: 'star',
    voiceId: 'vi-vn-assistant-8',
    arrayBuffer: new ArrayBuffer(16)
  });
  await speakPromise;

  assert.equal(oldEnded, false);
  assert.equal(audio.startedSources.length, 0);

  // Missing voiceId/characterId headers in response MUST be rejected as VOICE_MISMATCH
  const missingHeaderCtrl = new SpeechOutputController({
    getAudioContext: () => audio.ctx,
    requestTtsAudioFn: async () => ({
      mode: 'audio',
      mimeType: 'audio/wav',
      characterId: '',
      voiceId: '',
      arrayBuffer: new ArrayBuffer(16)
    })
  });

  let missingErr = null;
  await missingHeaderCtrl.speak({
    text: 'Xin chào',
    characterId: 'male',
    onTtsError: (e) => {
      missingErr = e;
    }
  });
  assert.equal(missingErr?.code, 'VOICE_MISMATCH');

  // Empty or invalid voiceId argument MUST be rejected as VOICE_LOCK_VIOLATION
  let lockErr = null;
  await missingHeaderCtrl.speak({
    text: 'Xin chào',
    characterId: 'male',
    voiceId: '',
    onTtsError: (e) => {
      lockErr = e;
    }
  });
  assert.equal(lockErr?.code, 'VOICE_LOCK_VIOLATION');
});

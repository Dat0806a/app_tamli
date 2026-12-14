import test from 'node:test';
import assert from 'node:assert/strict';
import { STATES, VoiceStateMachine } from '../src/client/voiceStateMachine.js';

function createFakeElement() {
  const classes = new Set();
  const attrs = new Map();
  let clsName = '';
  return {
    textContent: '',
    get className() {
      return clsName;
    },
    set className(val) {
      clsName = String(val || '');
      classes.clear();
      for (const token of clsName.split(/\s+/).filter(Boolean)) {
        classes.add(token);
      }
    },
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      },
      contains: (n) => classes.has(n)
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k)
  };
}

function createHarness(initialCharacter = { id: 'star', name: 'Ngôi Sao', voicePitch: 1.04, voiceTone: 'warm' }) {
  let activeCharacter = { ...initialCharacter };
  const micBtn = createFakeElement();
  const micWrapper = createFakeElement();
  const statusCaption = createFakeElement();
  const endSessionBtn = createFakeElement();

  const calls = {
    acquireMicrophone: 0,
    startListening: 0,
    stopAll: 0,
    stopBargeInWatch: 0,
    startBargeInWatch: 0,
    flushCurrentSpeechIfAny: 0,
    speechOutputStop: 0,
    speechOutputSpeak: 0,
    hideAllImmediately: 0,
    hideUserIfInterim: 0,
    startAmbientHum: 0,
    stopAmbientHum: 0,
    chimes: []
  };

  let lastSpeakArgs = null;

  const speechInput = {
    isSupported: () => ({ hasMicApi: true, hasStt: true, ok: true }),
    acquireMicrophone: async () => {
      calls.acquireMicrophone += 1;
      return {};
    },
    startListening: () => {
      calls.startListening += 1;
      return true;
    },
    stopAll: () => {
      calls.stopAll += 1;
    },
    stopBargeInWatch: () => {
      calls.stopBargeInWatch += 1;
    },
    startBargeInWatch: () => {
      calls.startBargeInWatch += 1;
    },
    flushCurrentSpeechIfAny: () => {
      calls.flushCurrentSpeechIfAny += 1;
      return true;
    }
  };

  const speechOutput = {
    stop: () => {
      calls.speechOutputStop += 1;
    },
    speak: (args) => {
      calls.speechOutputSpeak += 1;
      lastSpeakArgs = args;
    }
  };

  const bubbles = {
    isAiSpeaking: false,
    showUserFinal: () => {},
    showAiSpeaking: () => {
      bubbles.isAiSpeaking = true;
    },
    updateAiText: () => {},
    markAiSpeechFinished: () => {
      bubbles.isAiSpeaking = false;
    },
    hideAiImmediately: () => {
      bubbles.isAiSpeaking = false;
    },
    hideUserIfInterim: () => {
      calls.hideUserIfInterim += 1;
    },
    hideAllImmediately: () => {
      bubbles.isAiSpeaking = false;
      calls.hideAllImmediately += 1;
    }
  };

  const consentSafetyUI = {
    ensureConsent: async () => true,
    showCrisisCard: () => {},
    hideCrisisCard: () => {}
  };

  const machine = new VoiceStateMachine({
    micBtn,
    micWrapper,
    statusCaption,
    endSessionBtn,
    getActiveCharacter: () => activeCharacter,
    getVoicePreferences: () => ({ tone: activeCharacter.voiceTone, rate: 0.9 }),
    bubbles,
    speechInput,
    speechOutput,
    consentSafetyUI,
    playDreamChime: (type) => calls.chimes.push(type),
    triggerHaptic: () => {},
    initAudioContext: () => {},
    startAmbientHum: () => {
      calls.startAmbientHum += 1;
    },
    stopAmbientHum: () => {
      calls.stopAmbientHum += 1;
    },
    showToast: () => {}
  });

  return {
    machine,
    calls,
    statusCaption,
    endSessionBtn,
    micBtn,
    setCharacter: (char) => {
      activeCharacter = { ...char };
    },
    getLastSpeakArgs: () => lastSpeakArgs
  };
}

test('Pressing mic while LISTENING stops recording until user opens mic again', async () => {
  const h = createHarness();

  // Start session -> LISTENING
  await h.machine.handleMicButtonPress();
  assert.equal(h.machine.getState(), STATES.LISTENING);
  assert.equal(h.calls.acquireMicrophone, 1);
  assert.equal(h.calls.startListening, 1);
  assert.equal(h.endSessionBtn.classList.contains('hidden'), false);

  // Press mic while LISTENING -> MUTED (stops recording, does NOT flush/submit speech)
  await h.machine.handleMicButtonPress();
  assert.equal(h.machine.getState(), STATES.MUTED);
  assert.equal(h.calls.stopAll, 1);
  assert.equal(h.calls.flushCurrentSpeechIfAny, 0);
  assert.equal(h.calls.hideUserIfInterim, 1);
  assert.equal(h.statusCaption.textContent, 'Mic đang tắt — Nhấn để mở lại');
  assert.equal(h.micBtn.classList.contains('state-muted'), true);
  assert.equal(h.endSessionBtn.classList.contains('hidden'), false);

  // Late transcript or input error arriving while MUTED must be ignored
  await h.machine.handleFinalUserTranscript('Câu bị kẹt từ trước');
  assert.equal(h.machine.getState(), STATES.MUTED);
  assert.equal(h.calls.speechOutputSpeak, 0);

  h.machine.handleInputError({ code: 'network', message: 'Network' });
  assert.equal(h.machine.getState(), STATES.MUTED);
  assert.equal(h.calls.startListening, 1);

  // User clicks mic again -> re-acquires mic and resumes LISTENING
  await h.machine.handleMicButtonPress();
  assert.equal(h.machine.getState(), STATES.LISTENING);
  assert.equal(h.calls.acquireMicrophone, 2);
  assert.equal(h.calls.startListening, 2);
});

test('Switching character while AI is SPEAKING stops reply immediately and waits for user', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const sseBody = 'event: done\ndata: {"replyText":"Chào bạn, mình đang nghe đây.","crisis":{"detected":false}}\n\n';
  globalThis.fetch = async () =>
    new Response(sseBody, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' }
    });

  const h = createHarness();
  await h.machine.handleMicButtonPress();
  assert.equal(h.machine.getState(), STATES.LISTENING);

  await h.machine.handleFinalUserTranscript('Hôm nay mình hơi căng thẳng');
  assert.equal(h.machine.getState(), STATES.SPEAKING);
  assert.equal(h.calls.speechOutputSpeak, 1);

  const staleSpeakArgs = h.getLastSpeakArgs();
  assert.ok(staleSpeakArgs);

  // Switch character from star -> female while AI is speaking
  h.setCharacter({ id: 'female', name: 'An Nhiên', voicePitch: 1.08, voiceTone: 'warm' });
  h.machine.handleCharacterSwitch();

  assert.equal(h.machine.getState(), STATES.IDLE);
  assert.equal(h.calls.speechInputStopAll ?? h.calls.stopAll, 1);
  assert.equal(h.calls.speechOutputStop, 1);
  assert.equal(h.calls.hideAllImmediately, 1);
  assert.equal(h.calls.stopAmbientHum, 1);
  assert.equal(h.statusCaption.textContent, 'Nhấn để bắt đầu trò chuyện');
  assert.equal(h.calls.chimes.includes('end'), false);

  // Even if the old TTS onEnded fires later, it must NOT loop back to LISTENING
  staleSpeakArgs.onEnded();
  assert.equal(h.machine.getState(), STATES.IDLE);
  assert.equal(h.calls.startListening, 1);
});

test('Switching character while PROCESSING aborts in-flight AI stream and waits for user', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  let capturedSignal = null;
  let rejectFetch = null;
  globalThis.fetch = (_url, init) => {
    capturedSignal = init?.signal;
    return new Promise((_resolve, reject) => {
      rejectFetch = reject;
      capturedSignal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  const h = createHarness();
  await h.machine.handleMicButtonPress();
  const turnPromise = h.machine.handleFinalUserTranscript('Mình muốn tâm sự');

  assert.equal(h.machine.getState(), STATES.PROCESSING);
  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, false);

  // Switch character mid-generation
  h.setCharacter({ id: 'male', name: 'Minh Triết', voicePitch: 0.94, voiceTone: 'deep' });
  h.machine.handleCharacterSwitch();

  await turnPromise;
  assert.equal(capturedSignal.aborted, true);
  assert.equal(h.machine.getState(), STATES.IDLE);
  assert.equal(h.calls.speechOutputSpeak, 0);
  assert.equal(h.calls.startListening, 1);
  assert.ok(rejectFetch);
});

test('VoiceStateMachine forwards locked voiceId for each character across consecutive sessions and rotates sessionId on switch', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('/api/voice/session/')) {
      return new Response(JSON.stringify({ ok: true, cleared: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    const body = JSON.parse(init?.body || '{}');
    const voiceMap = {
      star: 'vi-vn-assistant-8',
      female: 'vi-vn-csagent-3',
      male: 'vi-vn-assistant-3'
    };
    const sseBody = `event: done\ndata: ${JSON.stringify({
      replyText: 'Mình đang lắng nghe bạn.',
      characterId: body.characterId,
      voiceId: voiceMap[body.characterId],
      crisis: { detected: false }
    })}\n\n`;
    return new Response(sseBody, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' }
    });
  };

  const h = createHarness({ id: 'star', name: 'Ngôi Sao', voiceId: 'vi-vn-assistant-8', voicePitch: 1.0, voiceTone: 'warm' });
  const starSessionId = h.machine.getSessionId();
  await h.machine.handleMicButtonPress();
  await h.machine.handleFinalUserTranscript('Chào Ngôi Sao');
  assert.equal(h.getLastSpeakArgs().characterId, 'star');
  assert.equal(h.getLastSpeakArgs().voiceId, 'vi-vn-assistant-8');

  // Switch to female and start new session
  h.setCharacter({ id: 'female', name: 'An Nhiên', voiceId: 'vi-vn-csagent-3', voicePitch: 1.0, voiceTone: 'warm' });
  h.machine.handleCharacterSwitch();
  const femaleSessionId = h.machine.getSessionId();
  assert.notEqual(femaleSessionId, starSessionId);
  await h.machine.handleMicButtonPress();
  await h.machine.handleFinalUserTranscript('Chào An Nhiên');
  assert.equal(h.getLastSpeakArgs().characterId, 'female');
  assert.equal(h.getLastSpeakArgs().voiceId, 'vi-vn-csagent-3');

  // Switch to male and start new session
  h.setCharacter({ id: 'male', name: 'Minh Triết', voiceId: 'vi-vn-assistant-3', voicePitch: 1.0, voiceTone: 'calm' });
  h.machine.handleCharacterSwitch();
  const maleSessionId = h.machine.getSessionId();
  assert.notEqual(maleSessionId, femaleSessionId);
  await h.machine.handleMicButtonPress();
  await h.machine.handleFinalUserTranscript('Chào Minh Triết');
  assert.equal(h.getLastSpeakArgs().characterId, 'male');
  assert.equal(h.getLastSpeakArgs().voiceId, 'vi-vn-assistant-3');
});

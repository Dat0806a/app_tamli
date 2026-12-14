import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../server/index.js';
import { getCharacterPersona } from '../server/config.js';
import { VoiceAgentOrchestrator } from '../server/agent/orchestrator.js';
import { ConversationMemory } from '../server/agent/conversationMemory.js';
import { LOCKED_CHARACTER_VOICES, VoiceLockError } from '../server/services/voiceRegistry.js';
import { requestTtsAudio, streamAgentTurn } from '../src/client/apiClient.js';

test('getCharacterPersona rejects invalid characterId instead of silently falling back to star', () => {
  assert.equal(getCharacterPersona('star').geminiVoice, LOCKED_CHARACTER_VOICES.star.voiceId);
  assert.equal(getCharacterPersona('female').geminiVoice, LOCKED_CHARACTER_VOICES.female.voiceId);
  assert.equal(getCharacterPersona('male').geminiVoice, LOCKED_CHARACTER_VOICES.male.voiceId);

  assert.throws(
    () => getCharacterPersona('invalid_character'),
    (err) => err instanceof VoiceLockError && err.code === 'INVALID_CHARACTER'
  );
});

test('VoiceAgentOrchestrator locks characterId and voiceId across normal and crisis turns', async () => {
  const memory = new ConversationMemory();
  const fakeGemini = {
    async streamChatCompletion({ onDelta }) {
      const text = 'Mình luôn lắng nghe bạn.';
      onDelta(text, text);
      return text;
    }
  };
  const orchestrator = new VoiceAgentOrchestrator({ geminiService: fakeGemini, memory });

  for (const charId of ['star', 'female', 'male']) {
    const events = [];
    const res = await orchestrator.processTurn({
      sessionId: `sess-${charId}`,
      characterId: charId,
      transcript: 'Hôm nay mình hơi mệt.',
      onEvent: (name, payload) => events.push({ name, payload })
    });

    const expectedVoice = LOCKED_CHARACTER_VOICES[charId].voiceId;
    const doneEvt = events.find((e) => e.name === 'done');
    assert.equal(res.characterId, charId);
    assert.equal(res.voiceId, expectedVoice);
    assert.equal(doneEvt?.payload?.characterId, charId);
    assert.equal(doneEvt?.payload?.voiceId, expectedVoice);

    // Crisis short-circuit path must also preserve characterId and locked voiceId
    const crisisEvents = [];
    const crisisRes = await orchestrator.processTurn({
      sessionId: `crisis-${charId}`,
      characterId: charId,
      transcript: 'Mình không muốn sống nữa',
      onEvent: (name, payload) => crisisEvents.push({ name, payload })
    });
    const crisisDone = crisisEvents.find((e) => e.name === 'done');
    assert.equal(crisisRes.characterId, charId);
    assert.equal(crisisRes.voiceId, expectedVoice);
    assert.equal(crisisDone?.payload?.characterId, charId);
    assert.equal(crisisDone?.payload?.voiceId, expectedVoice);
  }

  await assert.rejects(
    () =>
      orchestrator.processTurn({
        sessionId: 'bad-char',
        characterId: 'unknown',
        transcript: 'Xin chào'
      }),
    (err) => err instanceof VoiceLockError && err.code === 'INVALID_CHARACTER'
  );
});

test('Express voice endpoints enforce strict character & voice locking without silent fallback', async (t) => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => server.close());

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const voicesRes = await fetch(`${baseUrl}/api/voices`);
  assert.equal(voicesRes.status, 200);
  const voicesJson = await voicesRes.json();
  assert.equal(voicesJson.lockedVoices.star.voiceId, 'vi-vn-assistant-8');
  assert.equal(voicesJson.lockedVoices.female.voiceId, 'vi-vn-csagent-3');
  assert.equal(voicesJson.lockedVoices.male.voiceId, 'vi-vn-assistant-3');

  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.deepEqual(healthJson.lockedVoices, {
    star: 'vi-vn-assistant-8',
    female: 'vi-vn-csagent-3',
    male: 'vi-vn-assistant-3'
  });

  // /api/voice/turn rejects invalid characterId instead of falling back to star
  const badTurnRes = await fetch(`${baseUrl}/api/voice/turn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'test-sess-1',
      characterId: 'unknown',
      transcript: 'Xin chào'
    })
  });
  assert.equal(badTurnRes.status, 400);
  const badTurnJson = await badTurnRes.json();
  assert.equal(badTurnJson.error.code, 'INVALID_CHARACTER');

  // /api/voice/tts rejects invalid characterId and mismatched voiceId override
  const badTtsCharRes = await fetch(`${baseUrl}/api/voice/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: 'Xin chào',
      characterId: 'unknown'
    })
  });
  assert.equal(badTtsCharRes.status, 400);
  const badTtsCharJson = await badTtsCharRes.json();
  assert.equal(badTtsCharJson.error.code, 'INVALID_CHARACTER');

  const badTtsVoiceRes = await fetch(`${baseUrl}/api/voice/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: 'Xin chào',
      characterId: 'star',
      voiceId: 'vi-vn-assistant-3'
    })
  });
  assert.equal(badTtsVoiceRes.status, 400);
  const badTtsVoiceJson = await badTtsVoiceRes.json();
  assert.equal(badTtsVoiceJson.error.code, 'VOICE_LOCK_VIOLATION');
});

test('apiClient rejects missing characterId and surfaces missing response voice headers', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  await assert.rejects(
    () => streamAgentTurn({ sessionId: 's1', characterId: '', transcript: 'hi' }),
    (err) => err.code === 'INVALID_CHARACTER'
  );

  await assert.rejects(
    () => requestTtsAudio({ text: 'hi', characterId: '' }),
    (err) => err.code === 'INVALID_CHARACTER'
  );

  globalThis.fetch = async () =>
    new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'Content-Type': 'audio/wav' }
    });

  const result = await requestTtsAudio({
    text: 'Xin chào',
    characterId: 'female',
    voiceId: 'vi-vn-csagent-3'
  });
  assert.equal(result.characterId, '');
  assert.equal(result.voiceId, '');
});

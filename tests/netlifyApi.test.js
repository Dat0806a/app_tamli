import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import handler, { config, createApiHandler } from '../netlify/functions/api.mjs';
import { ConversationMemory } from '../server/agent/conversationMemory.js';
import { VoiceAgentOrchestrator, sanitizeClientHistory } from '../server/agent/orchestrator.js';
import { GeminiServiceError } from '../server/services/geminiService.js';
import { TtsService } from '../server/services/ttsService.js';
import { GeminiVoiceRegistry, LOCKED_CHARACTER_VOICES } from '../server/services/voiceRegistry.js';
import { STATES, VoiceStateMachine } from '../src/client/voiceStateMachine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

async function readSseEvents(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const events = [];

  const parseBlock = (block) => {
    const lines = block.split(/\r?\n/);
    let event = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0) {
      events.push({ event, data: JSON.parse(dataLines.join('\n')) });
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (block) parseBlock(block);
    }
  }
  if (buffer.trim()) parseBlock(buffer.trim());
  return events;
}

test('netlify/functions/api.mjs exports v2 config path and handles health, voices, and 404 routes', async () => {
  assert.equal(config.path, '/api/*');

  const healthRes = await handler(new Request('https://example.netlify.app/api/health'));
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.ok, true);
  assert.deepEqual(healthJson.lockedVoices, {
    star: LOCKED_CHARACTER_VOICES.star.voiceId,
    female: LOCKED_CHARACTER_VOICES.female.voiceId,
    male: LOCKED_CHARACTER_VOICES.male.voiceId
  });

  const voicesRes = await handler(new Request('https://example.netlify.app/api/voices'));
  assert.equal(voicesRes.status, 200);
  const voicesJson = await voicesRes.json();
  assert.equal(voicesJson.ok, true);
  assert.equal(voicesJson.lockedVoices.star.voiceId, 'vi-vn-assistant-8');
  assert.equal(voicesJson.lockedVoices.female.voiceId, 'vi-vn-csagent-3');
  assert.equal(voicesJson.lockedVoices.male.voiceId, 'vi-vn-assistant-3');

  const notFoundRes = await handler(new Request('https://example.netlify.app/api/does-not-exist'));
  assert.equal(notFoundRes.status, 404);
  const notFoundJson = await notFoundRes.json();
  assert.equal(notFoundJson.error.code, 'NOT_FOUND');

  const badSessionDel = await handler(
    new Request('https://example.netlify.app/api/voice/session/', { method: 'DELETE' })
  );
  assert.equal(badSessionDel.status, 404);
});

test('POST /api/voice/turn enforces validation and streams crisis SSE via default handler', async () => {
  const invalidJsonRes = await handler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json'
    })
  );
  assert.equal(invalidJsonRes.status, 400);
  assert.equal((await invalidJsonRes.json()).error.code, 'INVALID_JSON');

  const badSessionRes = await handler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: '', characterId: 'star', transcript: 'Xin chào' })
    })
  );
  assert.equal(badSessionRes.status, 400);
  assert.equal((await badSessionRes.json()).error.code, 'INVALID_SESSION');

  const emptyTranscriptRes = await handler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'sess-1', characterId: 'star', transcript: '   ' })
    })
  );
  assert.equal(emptyTranscriptRes.status, 400);
  assert.equal((await emptyTranscriptRes.json()).error.code, 'EMPTY_TRANSCRIPT');

  const badCharRes = await handler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'sess-1', characterId: 'unknown', transcript: 'Xin chào' })
    })
  );
  assert.equal(badCharRes.status, 400);
  assert.equal((await badCharRes.json()).error.code, 'INVALID_CHARACTER');

  // Crisis path works end-to-end on default handler and writes to session memory
  const crisisSessionId = `crisis-sess-${Date.now()}`;
  const crisisRes = await handler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: crisisSessionId,
        characterId: 'female',
        transcript: 'Mình không muốn sống nữa'
      })
    })
  );
  assert.equal(crisisRes.status, 200);
  assert.equal(crisisRes.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const events = await readSseEvents(crisisRes);
  assert.deepEqual(
    events.map((e) => e.event),
    ['analysis', 'crisis', 'delta', 'done']
  );
  const doneEvt = events.find((e) => e.event === 'done');
  assert.equal(doneEvt.data.characterId, 'female');
  assert.equal(doneEvt.data.voiceId, LOCKED_CHARACTER_VOICES.female.voiceId);
  assert.equal(doneEvt.data.crisis.detected, true);

  // DELETE /api/voice/session/:sessionId clears that session
  const del1 = await handler(
    new Request(`https://example.netlify.app/api/voice/session/${encodeURIComponent(crisisSessionId)}`, {
      method: 'DELETE'
    })
  );
  assert.equal(del1.status, 200);
  assert.deepEqual(await del1.json(), { ok: true, cleared: true });

  const del2 = await handler(
    new Request(`https://example.netlify.app/api/voice/session/${encodeURIComponent(crisisSessionId)}`, {
      method: 'DELETE'
    })
  );
  assert.equal(del2.status, 200);
  assert.deepEqual(await del2.json(), { ok: true, cleared: false });
});

test('POST /api/voice/turn streams normal AI SSE, forwards stateless history, handles errors and req.signal abort', async () => {
  const capturedCalls = [];
  let abortObserved = false;

  const fakeGemini = {
    isConfigured: () => true,
    async streamChatCompletion({ contents, signal, onDelta }) {
      capturedCalls.push({ contents });
      if (contents.some((c) => c.parts?.[0]?.text?.includes('TRIGGER_ABORT'))) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              abortObserved = true;
              const err = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            },
            { once: true }
          );
        });
      }
      if (contents.some((c) => c.parts?.[0]?.text?.includes('TRIGGER_ERROR'))) {
        throw new GeminiServiceError('Quá tải lượt gọi', {
          code: 'RATE_LIMIT',
          status: 429,
          retryable: true
        });
      }
      onDelta('Mình ', 'Mình ');
      onDelta('đang nghe bạn.', 'Mình đang nghe bạn.');
      return 'Mình đang nghe bạn.';
    }
  };

  const memory = new ConversationMemory({ maxTurns: 10 });
  const apiHandler = createApiHandler({ geminiService: fakeGemini, memory });

  // Stateless cold-start continuity: server memory is empty, client sends prior history
  const sseRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'cold-start-sess',
        characterId: 'male',
        transcript: 'Hôm nay đỡ hơn chút rồi',
        history: [
          { role: 'user', text: 'Hôm qua mình mất ngủ' },
          { role: 'model', text: 'Nghe thật mệt, mình đang lắng nghe bạn.' },
          { role: 'system', text: 'should-be-dropped' }
        ]
      })
    })
  );
  assert.equal(sseRes.status, 200);
  const events = await readSseEvents(sseRes);
  assert.equal(events[0].event, 'analysis');
  assert.equal(events[0].data.crisisDetected, false);
  const doneEvt = events.find((e) => e.event === 'done');
  assert.equal(doneEvt.data.characterId, 'male');
  assert.equal(doneEvt.data.voiceId, LOCKED_CHARACTER_VOICES.male.voiceId);
  assert.equal(doneEvt.data.replyText, 'Mình đang nghe bạn.');

  // Verify sanitized history reached prompt contents and seeded server memory
  const sentContents = capturedCalls[0].contents;
  assert.equal(sentContents.length, 3);
  assert.match(sentContents[0].parts[0].text, /Hôm qua mình mất ngủ/);
  assert.equal(sentContents[1].role, 'model');
  assert.equal(memory.getHistory('cold-start-sess').length, 4);

  // Error event streamed inside SSE
  const errSseRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'err-sess',
        characterId: 'star',
        transcript: 'TRIGGER_ERROR'
      })
    })
  );
  assert.equal(errSseRes.status, 200);
  const errEvents = await readSseEvents(errSseRes);
  const errEvt = errEvents.find((e) => e.event === 'error');
  assert.ok(errEvt);
  assert.equal(errEvt.data.code, 'RATE_LIMIT');
  assert.equal(errEvt.data.status, 429);

  // req.signal abort closes stream and aborts upstream Gemini call
  const reqAbort = new AbortController();
  const abortRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'abort-sess',
        characterId: 'star',
        transcript: 'TRIGGER_ABORT'
      }),
      signal: reqAbort.signal
    })
  );
  reqAbort.abort();
  await readSseEvents(abortRes);
  assert.equal(abortObserved, true);
});

test('POST /api/voice/tts validates voice lock and returns binary audio with X-TTS headers', async () => {
  const voiceRegistry = new GeminiVoiceRegistry();
  const pcmBytes = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const fakeGemini = {
    isConfigured: () => true,
    async synthesizeSpeech({ characterId, voiceName }) {
      return {
        supported: true,
        provider: 'gemini-tts',
        model: 'gemini-3.8-flash-tts',
        characterId,
        voiceUsed: voiceName,
        mimeType: 'audio/L16;rate=24000',
        buffer: pcmBytes
      };
    }
  };
  const ttsService = new TtsService({ geminiService: fakeGemini, voiceRegistry });
  const apiHandler = createApiHandler({
    geminiService: fakeGemini,
    voiceRegistry,
    ttsService
  });

  // Strict voice lock errors
  const emptyTextRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ', characterId: 'star' })
    })
  );
  assert.equal(emptyTextRes.status, 400);
  assert.equal((await emptyTextRes.json()).error.code, 'EMPTY_TEXT');

  const badCharRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Xin chào', characterId: 'invalid' })
    })
  );
  assert.equal(badCharRes.status, 400);
  assert.equal((await badCharRes.json()).error.code, 'INVALID_CHARACTER');

  const voiceLockRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Xin chào',
        characterId: 'star',
        voiceId: LOCKED_CHARACTER_VOICES.male.voiceId
      })
    })
  );
  assert.equal(voiceLockRes.status, 400);
  const voiceLockJson = await voiceLockRes.json();
  assert.equal(voiceLockJson.error.code, 'VOICE_LOCK_VIOLATION');
  assert.equal(voiceLockJson.error.characterId, 'star');
  assert.equal(voiceLockJson.error.voiceId, LOCKED_CHARACTER_VOICES.star.voiceId);

  const voiceNameLockRes = await apiHandler(
    new Request('https://example.netlify.app/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Xin chào',
        characterId: 'female',
        voiceName: 'Kore'
      })
    })
  );
  assert.equal(voiceNameLockRes.status, 400);
  assert.equal((await voiceNameLockRes.json()).error.code, 'VOICE_LOCK_VIOLATION');

  // Successful binary WAV response for all 3 locked characters
  for (const charId of ['star', 'female', 'male']) {
    const expectedVoice = LOCKED_CHARACTER_VOICES[charId].voiceId;
    const res = await apiHandler(
      new Request('https://example.netlify.app/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Chào bạn, mình đang lắng nghe.',
          characterId: charId,
          voiceId: expectedVoice
        })
      })
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'audio/wav');
    assert.equal(res.headers.get('x-tts-provider'), 'gemini-tts');
    assert.equal(res.headers.get('x-tts-model'), 'gemini-3.8-flash-tts');
    assert.equal(res.headers.get('x-tts-character'), charId);
    assert.equal(res.headers.get('x-tts-voice'), expectedVoice);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const wavBytes = Buffer.from(await res.arrayBuffer());
    assert.equal(wavBytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wavBytes.length, 44 + pcmBytes.length);
  }
});

test('Rate limiting returns 429 RATE_LIMIT in Netlify handler', async () => {
  const apiHandler = createApiHandler({ rateLimitMaxPerMin: 1 });
  const makeReq = () =>
    new Request('https://example.netlify.app/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '', characterId: 'star' })
    });

  const first = await apiHandler(makeReq(), { ip: '10.0.0.1' });
  assert.equal(first.status, 400);

  const second = await apiHandler(makeReq(), { ip: '10.0.0.1' });
  assert.equal(second.status, 429);
  assert.equal((await second.json()).error.code, 'RATE_LIMIT');
});

test('sanitizeClientHistory and VoiceStateMachine maintain bounded in-memory continuity only', async (t) => {
  assert.deepEqual(
    sanitizeClientHistory([
      { role: 'user', text: '  Xin chào  ' },
      { role: 'system', text: 'ignore' },
      { role: 'model', text: 'Chào bạn' },
      { role: 'user', text: '   ' }
    ]),
    [
      { role: 'user', text: 'Xin chào' },
      { role: 'model', text: 'Chào bạn' }
    ]
  );

  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const recordedBodies = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('/api/voice/session/')) {
      return new Response(JSON.stringify({ ok: true, cleared: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    const body = JSON.parse(init?.body || '{}');
    recordedBodies.push(body);
    return new Response(
      `event: done\ndata: ${JSON.stringify({
        replyText: `Phản hồi cho: ${body.transcript}`,
        characterId: body.characterId,
        voiceId: LOCKED_CHARACTER_VOICES[body.characterId].voiceId,
        crisis: { detected: false }
      })}\n\n`,
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
    );
  };

  let activeChar = { id: 'star', name: 'Ngôi Sao', voiceId: LOCKED_CHARACTER_VOICES.star.voiceId };
  let lastSpeak = null;
  const machine = new VoiceStateMachine({
    getActiveCharacter: () => activeChar,
    getVoicePreferences: () => ({ tone: 'warm', rate: 1.0 }),
    bubbles: {
      isAiSpeaking: false,
      showUserFinal: () => {},
      showAiSpeaking: () => {},
      updateAiText: () => {},
      markAiSpeechFinished: () => {},
      hideAiImmediately: () => {},
      hideUserIfInterim: () => {},
      hideAllImmediately: () => {}
    },
    speechInput: {
      isSupported: () => ({ hasMicApi: true, hasStt: true, ok: true }),
      acquireMicrophone: async () => ({}),
      startListening: () => true,
      stopAll: () => {},
      stopBargeInWatch: () => {},
      startBargeInWatch: () => {}
    },
    speechOutput: {
      stop: () => {},
      speak: (args) => {
        lastSpeak = args;
      }
    },
    consentSafetyUI: {
      ensureConsent: async () => true,
      showCrisisCard: () => {},
      hideCrisisCard: () => {}
    }
  });

  await machine.handleMicButtonPress();
  assert.equal(machine.getState(), STATES.LISTENING);

  await machine.handleFinalUserTranscript('Lượt 1');
  assert.equal(recordedBodies[0].history, undefined);
  lastSpeak.onEnded();

  await machine.handleFinalUserTranscript('Lượt 2');
  assert.deepEqual(recordedBodies[1].history, [
    { role: 'user', text: 'Lượt 1' },
    { role: 'model', text: 'Phản hồi cho: Lượt 1' }
  ]);
  lastSpeak.onEnded();

  // Switching character clears in-memory history
  activeChar = { id: 'female', name: 'An Nhiên', voiceId: LOCKED_CHARACTER_VOICES.female.voiceId };
  machine.handleCharacterSwitch();
  assert.deepEqual(machine.sessionHistory, []);

  await machine.handleMicButtonPress();
  await machine.handleFinalUserTranscript('Lượt mới');
  assert.equal(recordedBodies[2].history, undefined);
});

test('netlify.toml configures publish, esbuild functions, and blocks sensitive paths without blocking frontend assets', async () => {
  const toml = await fs.readFile(path.join(ROOT_DIR, 'netlify.toml'), 'utf8');
  assert.match(toml, /\[build\][\s\S]*publish\s*=\s*"\."/);
  assert.match(toml, /\[functions\][\s\S]*node_bundler\s*=\s*"esbuild"/);

  const requiredBlockedPaths = [
    '/server/*',
    '/tests/*',
    '/netlify/*',
    '/package.json',
    '/package-lock.json',
    '/SYSTEM_AUDIT_REPORT.md',
    '/.env',
    '/.env.*',
    '/.git/*'
  ];

  for (const blockedPath of requiredBlockedPaths) {
    const escaped = blockedPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const ruleRegex = new RegExp(
      `\\[\\[redirects\\]\\][^[]*from\\s*=\\s*"${escaped}"[^[]*status\\s*=\\s*404[^[]*force\\s*=\\s*true`,
      'm'
    );
    assert.match(toml, ruleRegex, `Missing 404 force redirect for ${blockedPath}`);
  }

  // Ensure accessible frontend routes/assets are not listed in 404 redirect rules
  for (const publicPath of ['/index.html', '/app.js', '/style.css', '/src/client/*', '/bg.mp4', '/logo_white.png']) {
    assert.equal(toml.includes(`from = "${publicPath}"`), false);
  }
});

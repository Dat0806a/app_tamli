import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.js';
import { ConversationMemory } from './agent/conversationMemory.js';
import { VoiceAgentOrchestrator } from './agent/orchestrator.js';
import { GeminiService, GeminiServiceError } from './services/geminiService.js';
import { TtsService } from './services/ttsService.js';
import {
  GeminiVoiceRegistry,
  LOCKED_CHARACTER_VOICES,
  SUPPORTED_GEMINI_VOICES
} from './services/voiceRegistry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Security headers & CSP
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple per-IP in-memory rate limiter for API endpoints
const rateBucket = new Map();
function apiRateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'local';
  const now = Date.now();
  const windowMs = 60 * 1000;
  let entry = rateBucket.get(ip);
  if (!entry || now - entry.start > windowMs) {
    entry = { start: now, count: 0 };
    rateBucket.set(ip, entry);
  }
  entry.count += 1;
  if (entry.count > CONFIG.rateLimitMaxPerMin) {
    return res.status(429).json({
      error: {
        code: 'RATE_LIMIT',
        message: 'Bạn thao tác hơi nhanh, vui lòng đợi một lát rồi thử lại nhé.'
      }
    });
  }
  next();
}

// Core AI services & ephemeral session memory
const geminiService = new GeminiService();
const voiceRegistry = new GeminiVoiceRegistry();
const ttsService = new TtsService({ geminiService, voiceRegistry });
const memory = new ConversationMemory({
  maxTurns: CONFIG.maxMemoryTurns,
  ttlMs: CONFIG.sessionTtlMs
});
const orchestrator = new VoiceAgentOrchestrator({ geminiService, memory });

function sendSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    aiConfigured: geminiService.isConfigured(),
    model: CONFIG.geminiModel,
    ttsModel: CONFIG.geminiTtsModel,
    ttsProvider: ttsService.getActiveProviderSummary(),
    lockedVoices: voiceRegistry.getAllLockedVoices(),
    activeSessions: memory.getActiveSessionCount()
  });
});

app.get('/api/voices', (req, res) => {
  res.json({
    ok: true,
    lockedVoices: LOCKED_CHARACTER_VOICES,
    supportedVoices: SUPPORTED_GEMINI_VOICES
  });
});

app.post('/api/voice/turn', apiRateLimit, async (req, res) => {
  const { sessionId, characterId, transcript, history } = req.body || {};
  if (!sessionId || typeof sessionId !== 'string' || sessionId.length > 100) {
    return res.status(400).json({
      error: { code: 'INVALID_SESSION', message: 'Thiếu mã phiên hội thoại hợp lệ.' }
    });
  }

  if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
    return res.status(400).json({
      error: { code: 'EMPTY_TRANSCRIPT', message: 'Không nhận được nội dung lời nói.' }
    });
  }

  let lockedProfile;
  try {
    lockedProfile = voiceRegistry.resolveVoice(characterId);
  } catch (err) {
    return res.status(err?.status || 400).json({
      error: {
        code: err?.code || 'INVALID_CHARACTER',
        message: err?.message || 'Nhân vật không hợp lệ.'
      }
    });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    await orchestrator.processTurn({
      sessionId,
      characterId: lockedProfile.characterId,
      transcript,
      history,
      signal: abortController.signal,
      onEvent: (event, payload) => {
        sendSse(res, event, payload);
      }
    });
  } catch (err) {
    if (abortController.signal.aborted || err?.name === 'AbortError') {
      if (!res.writableEnded) res.end();
      return;
    }

    const status = err instanceof GeminiServiceError ? err.status : (err?.status || 500);
    const code = err?.code || 'INTERNAL_ERROR';
    const message = err?.message || 'Đã xảy ra lỗi khi kết nối AI.';

    sendSse(res, 'error', { code, status, message });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/voice/tts', apiRateLimit, async (req, res) => {
  const { text, characterId, voiceId, voiceName } = req.body || {};
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({
      mode: 'error',
      error: { code: 'EMPTY_TEXT', message: 'Thiếu nội dung cần chuyển giọng nói.' }
    });
  }

  let lockedProfile;
  try {
    lockedProfile = voiceRegistry.resolveVoice(characterId);
  } catch (err) {
    return res.status(err?.status || 400).json({
      mode: 'error',
      error: {
        code: err?.code || 'INVALID_CHARACTER',
        message: err?.message || 'Nhân vật không hợp lệ.'
      }
    });
  }

  const requestedVoice = voiceId !== undefined && voiceId !== null && voiceId !== ''
    ? String(voiceId).trim()
    : (voiceName !== undefined && voiceName !== null && voiceName !== ''
        ? String(voiceName).trim()
        : '');
  if (requestedVoice && requestedVoice !== lockedProfile.voiceId) {
    return res.status(400).json({
      mode: 'error',
      error: {
        code: 'VOICE_LOCK_VIOLATION',
        message: `Voice ID "${requestedVoice}" không khớp với giọng cố định "${lockedProfile.voiceId}" của nhân vật "${lockedProfile.characterId}".`,
        characterId: lockedProfile.characterId,
        voiceId: lockedProfile.voiceId
      }
    });
  }

  const abortController = new AbortController();
  const handleClientDisconnect = () => {
    if (!res.writableFinished) {
      abortController.abort();
    }
  };
  req.on('aborted', handleClientDisconnect);
  res.on('close', handleClientDisconnect);

  try {
    const result = await ttsService.synthesize({
      text: text.slice(0, 1200),
      characterId: lockedProfile.characterId,
      voiceId: lockedProfile.voiceId,
      signal: abortController.signal
    });

    res.setHeader('Content-Type', result.mimeType || 'audio/wav');
    res.setHeader('X-TTS-Provider', result.provider);
    if (result.model) res.setHeader('X-TTS-Model', result.model);
    res.setHeader('X-TTS-Character', result.characterId);
    res.setHeader('X-TTS-Voice', result.voiceName);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(result.buffer);
  } catch (err) {
    if (abortController.signal.aborted || err?.name === 'AbortError') {
      return;
    }
    const status = err?.status >= 400 && err?.status < 600 ? err.status : 502;
    return res.status(status).json({
      mode: 'error',
      error: {
        code: err?.code || 'GEMINI_TTS_ERROR',
        message: err?.message || 'Không thể tạo giọng nói từ Gemini API.',
        characterId: lockedProfile.characterId,
        voiceId: lockedProfile.voiceId
      }
    });
  }
});

app.delete('/api/voice/session/:sessionId', (req, res) => {
  const cleared = memory.clearSession(req.params.sessionId);
  res.json({ ok: true, cleared });
});

// Explicit safe static allowlist: never expose .env, server/, tests/, package.json, or dotfiles
const ALLOWED_ROOT_FILES = new Set([
  '/',
  '/index.html',
  '/app.js',
  '/style.css',
  '/bg.mp4',
  '/bg1.mp4',
  '/bg2.mp4',
  '/bg_poster.jpg',
  '/poster_female.jpg',
  '/poster_male.jpg',
  '/thumb_star.jpg',
  '/thumb_female.jpg',
  '/thumb_male.jpg',
  '/logo.jpg',
  '/logo_white.png'
]);

app.get(/.*/, (req, res, next) => {
  const reqPath = req.path;
  if (reqPath.startsWith('/api/')) return next();

  if (ALLOWED_ROOT_FILES.has(reqPath)) {
    const targetFile = reqPath === '/' ? 'index.html' : reqPath.slice(1);
    return res.sendFile(path.join(ROOT_DIR, targetFile));
  }

  if (reqPath.startsWith('/src/client/') && reqPath.endsWith('.js') && !reqPath.includes('..')) {
    const relPath = reqPath.slice(1);
    return res.sendFile(path.join(ROOT_DIR, relPath));
  }

  return res.status(404).send('Not found');
});

export function startServer(port = CONFIG.port) {
  const server = app.listen(port, () => {
    console.log(`LuckyDream server running at http://localhost:${port}`);
    console.log(`AI configured: ${geminiService.isConfigured()} (model: ${CONFIG.geminiModel}, tts: ${ttsService.getActiveProviderSummary()})`);
    if (geminiService.isConfigured()) {
      voiceRegistry.warmupAllCharacters()
        .then((voices) => console.log('Locked Gemini character voices:', JSON.stringify(voices)))
        .catch(() => {});
    }
  });
  server.on('error', (err) => {
    console.error(`Failed to start server on port ${port}:`, err.message);
    process.exit(1);
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer();
}

export { app };

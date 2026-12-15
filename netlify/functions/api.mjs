import { CONFIG } from '../../server/config.js';
import { ConversationMemory } from '../../server/agent/conversationMemory.js';
import { VoiceAgentOrchestrator } from '../../server/agent/orchestrator.js';
import { GeminiService, GeminiServiceError } from '../../server/services/geminiService.js';
import { TtsService } from '../../server/services/ttsService.js';
import {
  GeminiVoiceRegistry,
  LOCKED_CHARACTER_VOICES,
  SUPPORTED_GEMINI_VOICES
} from '../../server/services/voiceRegistry.js';

export const config = {
  path: '/api/*'
};

const MAX_BODY_BYTES = 64 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  });
}

async function parseJsonBody(req) {
  let rawText = '';
  try {
    rawText = await req.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { error: { code: 'INVALID_BODY', message: 'Không thể đọc dữ liệu yêu cầu.' } },
        400
      )
    };
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse(
        { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu yêu cầu vượt quá giới hạn cho phép.' } },
        413
      )
    };
  }

  if (!rawText.trim()) {
    return { ok: true, body: {} };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: jsonResponse(
          { error: { code: 'INVALID_JSON', message: 'Dữ liệu JSON không hợp lệ.' } },
          400
        )
      };
    }
    return { ok: true, body: parsed };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { error: { code: 'INVALID_JSON', message: 'Định dạng JSON không hợp lệ.' } },
        400
      )
    };
  }
}

function getClientIp(req, context) {
  const forwarded = req.headers.get('x-forwarded-for');
  const firstForwarded = forwarded ? forwarded.split(',')[0].trim() : '';
  return (
    context?.ip ||
    req.headers.get('x-nf-client-connection-ip') ||
    firstForwarded ||
    'local'
  );
}

function linkAbortSignal(reqSignal) {
  const abortController = new AbortController();
  const forwardAbort = () => {
    if (!abortController.signal.aborted) {
      abortController.abort();
    }
  };

  if (reqSignal) {
    if (reqSignal.aborted) {
      forwardAbort();
    } else {
      reqSignal.addEventListener('abort', forwardAbort, { once: true });
    }
  }

  return {
    abortController,
    forwardAbort,
    cleanup: () => {
      reqSignal?.removeEventListener?.('abort', forwardAbort);
    }
  };
}

export function createApiHandler({
  geminiService: customGeminiService,
  voiceRegistry: customVoiceRegistry,
  ttsService: customTtsService,
  memory: customMemory,
  orchestrator: customOrchestrator,
  rateLimitMaxPerMin = CONFIG.rateLimitMaxPerMin
} = {}) {
  const geminiService = customGeminiService || new GeminiService();
  const voiceRegistry = customVoiceRegistry || new GeminiVoiceRegistry();
  const ttsService = customTtsService || new TtsService({ geminiService, voiceRegistry });
  const memory =
    customMemory ||
    new ConversationMemory({
      maxTurns: CONFIG.maxMemoryTurns,
      ttlMs: CONFIG.sessionTtlMs
    });
  const orchestrator =
    customOrchestrator || new VoiceAgentOrchestrator({ geminiService, memory });

  const rateBucket = new Map();

  function checkRateLimit(req, context) {
    const ip = getClientIp(req, context);
    const now = Date.now();
    const windowMs = 60 * 1000;
    let entry = rateBucket.get(ip);
    if (!entry || now - entry.start > windowMs) {
      entry = { start: now, count: 0 };
      rateBucket.set(ip, entry);
    }
    entry.count += 1;
    if (entry.count > rateLimitMaxPerMin) {
      return jsonResponse(
        {
          error: {
            code: 'RATE_LIMIT',
            message: 'Bạn thao tác hơi nhanh, vui lòng đợi một lát rồi thử lại nhé.'
          }
        },
        429
      );
    }
    return null;
  }

  return async function apiHandler(req, context = {}) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'GET' && pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        aiConfigured: geminiService.isConfigured(),
        model: CONFIG.geminiModel,
        ttsModel: CONFIG.geminiTtsModel,
        ttsProvider: ttsService.getActiveProviderSummary(),
        lockedVoices: voiceRegistry.getAllLockedVoices(),
        activeSessions: memory.getActiveSessionCount()
      });
    }

    if (method === 'GET' && pathname === '/api/voices') {
      return jsonResponse({
        ok: true,
        lockedVoices: LOCKED_CHARACTER_VOICES,
        supportedVoices: SUPPORTED_GEMINI_VOICES
      });
    }

    if (method === 'POST' && pathname === '/api/voice/turn') {
      const rateLimited = checkRateLimit(req, context);
      if (rateLimited) return rateLimited;

      const parsed = await parseJsonBody(req);
      if (!parsed.ok) return parsed.response;

      const { sessionId, characterId, transcript, history } = parsed.body;
      if (!sessionId || typeof sessionId !== 'string' || sessionId.length > 100) {
        return jsonResponse(
          { error: { code: 'INVALID_SESSION', message: 'Thiếu mã phiên hội thoại hợp lệ.' } },
          400
        );
      }

      if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
        return jsonResponse(
          { error: { code: 'EMPTY_TRANSCRIPT', message: 'Không nhận được nội dung lời nói.' } },
          400
        );
      }

      let lockedProfile;
      try {
        lockedProfile = voiceRegistry.resolveVoice(characterId);
      } catch (err) {
        return jsonResponse(
          {
            error: {
              code: err?.code || 'INVALID_CHARACTER',
              message: err?.message || 'Nhân vật không hợp lệ.'
            }
          },
          err?.status || 400
        );
      }

      const encoder = new TextEncoder();
      const { abortController, forwardAbort, cleanup } = linkAbortSignal(req.signal);

      const stream = new ReadableStream({
        async start(controller) {
          let closed = false;
          const safeClose = () => {
            if (!closed) {
              closed = true;
              try {
                controller.close();
              } catch {
                // Stream already closed or cancelled
              }
            }
          };

          const sendSse = (event, data) => {
            if (closed || abortController.signal.aborted) return;
            const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
            try {
              controller.enqueue(encoder.encode(frame));
            } catch {
              closed = true;
            }
          };

          try {
            await orchestrator.processTurn({
              sessionId,
              characterId: lockedProfile.characterId,
              transcript,
              history,
              signal: abortController.signal,
              onEvent: (event, payload) => {
                sendSse(event, payload);
              }
            });
          } catch (err) {
            if (!(abortController.signal.aborted || err?.name === 'AbortError')) {
              const status = err instanceof GeminiServiceError ? err.status : (err?.status || 500);
              const code = err?.code || 'INTERNAL_ERROR';
              const message = err?.message || 'Đã xảy ra lỗi khi kết nối AI.';
              sendSse('error', { code, status, message });
            }
          } finally {
            cleanup();
            safeClose();
          }
        },
        cancel() {
          forwardAbort();
          cleanup();
        }
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          ...SECURITY_HEADERS
        }
      });
    }

    if (method === 'POST' && pathname === '/api/voice/tts') {
      const rateLimited = checkRateLimit(req, context);
      if (rateLimited) return rateLimited;

      const parsed = await parseJsonBody(req);
      if (!parsed.ok) return parsed.response;

      const { text, characterId, voiceId, voiceName } = parsed.body;
      if (!text || typeof text !== 'string' || !text.trim()) {
        return jsonResponse(
          {
            mode: 'error',
            error: { code: 'EMPTY_TEXT', message: 'Thiếu nội dung cần chuyển giọng nói.' }
          },
          400
        );
      }

      let lockedProfile;
      try {
        lockedProfile = voiceRegistry.resolveVoice(characterId);
      } catch (err) {
        return jsonResponse(
          {
            mode: 'error',
            error: {
              code: err?.code || 'INVALID_CHARACTER',
              message: err?.message || 'Nhân vật không hợp lệ.'
            }
          },
          err?.status || 400
        );
      }

      const requestedVoice =
        voiceId !== undefined && voiceId !== null && voiceId !== ''
          ? String(voiceId).trim()
          : (voiceName !== undefined && voiceName !== null && voiceName !== ''
              ? String(voiceName).trim()
              : '');

      if (requestedVoice && requestedVoice !== lockedProfile.voiceId) {
        return jsonResponse(
          {
            mode: 'error',
            error: {
              code: 'VOICE_LOCK_VIOLATION',
              message: `Voice ID "${requestedVoice}" không khớp với giọng cố định "${lockedProfile.voiceId}" của nhân vật "${lockedProfile.characterId}".`,
              characterId: lockedProfile.characterId,
              voiceId: lockedProfile.voiceId
            }
          },
          400
        );
      }

      const { abortController, cleanup } = linkAbortSignal(req.signal);

      try {
        const result = await ttsService.synthesize({
          text: text.slice(0, 1200),
          characterId: lockedProfile.characterId,
          voiceId: lockedProfile.voiceId,
          signal: abortController.signal
        });

        const headers = new Headers({
          'Content-Type': result.mimeType || 'audio/wav',
          'X-TTS-Provider': result.provider,
          'X-TTS-Character': result.characterId,
          'X-TTS-Voice': result.voiceName,
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS
        });
        if (result.model) {
          headers.set('X-TTS-Model', result.model);
        }

        return new Response(result.buffer, { status: 200, headers });
      } catch (err) {
        if (abortController.signal.aborted || err?.name === 'AbortError') {
          return new Response(null, { status: 499, headers: SECURITY_HEADERS });
        }
        const status = err?.status >= 400 && err?.status < 600 ? err.status : 502;
        return jsonResponse(
          {
            mode: 'error',
            error: {
              code: err?.code || 'GEMINI_TTS_ERROR',
              message: err?.message || 'Không thể tạo giọng nói từ Gemini API.',
              characterId: lockedProfile.characterId,
              voiceId: lockedProfile.voiceId
            }
          },
          status
        );
      } finally {
        cleanup();
      }
    }

    if (method === 'DELETE' && pathname.startsWith('/api/voice/session/')) {
      const rawSessionId = pathname.slice('/api/voice/session/'.length);
      if (!rawSessionId || rawSessionId.includes('/')) {
        return jsonResponse(
          { error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint API.' } },
          404
        );
      }
      let sessionId;
      try {
        sessionId = decodeURIComponent(rawSessionId);
      } catch {
        return jsonResponse(
          { error: { code: 'INVALID_SESSION', message: 'Mã phiên hội thoại không hợp lệ.' } },
          400
        );
      }
      const cleared = memory.clearSession(sessionId);
      return jsonResponse({ ok: true, cleared });
    }

    return jsonResponse(
      { error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint API.' } },
      404
    );
  };
}

const defaultHandler = createApiHandler();

export default async function handler(req, context) {
  return defaultHandler(req, context);
}

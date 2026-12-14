import { GoogleGenAI } from '@google/genai';
import { CONFIG } from '../config.js';
import {
  VoiceLockError,
  buildGeminiLiveConnectConfig,
  buildGeminiSpeechConfig,
  isModelCompatibleWithLockedVoice,
  isSupportedGeminiVoiceId,
  resolveLockedCharacterVoice
} from './voiceRegistry.js';

export class GeminiServiceError extends Error {
  constructor(message, { code = 'GEMINI_ERROR', status = 500, retryable = false, characterId, voiceId, cause } = {}) {
    super(message);
    this.name = 'GeminiServiceError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    if (characterId) this.characterId = characterId;
    if (voiceId) this.voiceId = voiceId;
    if (cause) this.cause = cause;
  }
}

export function classifyGeminiError(err) {
  if (err instanceof GeminiServiceError) return err;
  if (err instanceof VoiceLockError) {
    return new GeminiServiceError(err.message, {
      code: err.code,
      status: err.status,
      retryable: false,
      characterId: err.characterId,
      voiceId: err.voiceId,
      cause: err
    });
  }

  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '');

  if (err?.name === 'AbortError' || /timed?\s*out|timeout/i.test(msg)) {
    return new GeminiServiceError('Kết nối tới Gemini AI quá thời gian chờ. Vui lòng thử lại.', {
      code: 'TIMEOUT',
      status: 504,
      retryable: true,
      cause: err
    });
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|rate\s*limit|quota/i.test(msg)) {
    return new GeminiServiceError('Hệ thống AI đang quá tải lượt yêu cầu. Vui lòng chờ một lát rồi nói lại nhé.', {
      code: 'RATE_LIMIT',
      status: 429,
      retryable: true,
      cause: err
    });
  }

  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|permission/i.test(msg)) {
    return new GeminiServiceError('Gemini API Key không hợp lệ hoặc chưa được cấp quyền.', {
      code: 'INVALID_API_KEY',
      status: 401,
      retryable: false,
      cause: err
    });
  }

  if (status === 404 || /NOT_FOUND|not found|no longer available/i.test(msg)) {
    return new GeminiServiceError('Model Gemini được cấu hình hiện không khả dụng.', {
      code: 'MODEL_UNAVAILABLE',
      status: 502,
      retryable: false,
      cause: err
    });
  }

  if (/fetch failed|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|network/i.test(msg)) {
    return new GeminiServiceError('Không thể kết nối mạng tới Gemini API. Vui lòng kiểm tra kết nối.', {
      code: 'NETWORK_ERROR',
      status: 502,
      retryable: true,
      cause: err
    });
  }

  return new GeminiServiceError('Đã xảy ra lỗi khi xử lý phản hồi từ Gemini AI.', {
    code: 'GEMINI_ERROR',
    status: status >= 400 ? status : 500,
    retryable: status >= 500,
    cause: err
  });
}

export class GeminiService {
  constructor({
    apiKey = CONFIG.geminiApiKey,
    model = CONFIG.geminiModel,
    ttsModel = CONFIG.geminiTtsModel,
    ttsFallbackModels = CONFIG.geminiTtsFallbackModels,
    liveTtsModels = CONFIG.geminiLiveTtsModels,
    timeoutMs = CONFIG.geminiTimeoutMs,
    retryDelayMs = 250,
    clientFactory
  } = {}) {
    this.apiKey = (apiKey || '').trim();
    this.model = model;
    this.ttsModel = (ttsModel || '').trim();
    this.ttsFallbackModels = Array.isArray(ttsFallbackModels) ? ttsFallbackModels : [];
    this.liveTtsModels = Array.isArray(liveTtsModels) ? liveTtsModels : [];
    this.timeoutMs = timeoutMs;
    this.retryDelayMs = Math.max(0, Number(retryDelayMs) || 0);
    this.clientFactory =
      clientFactory ||
      ((key, apiVersion) =>
        apiVersion
          ? new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion } })
          : new GoogleGenAI({ apiKey: key }));
    this._client = null;
    this._ttsClient = null;
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  _getClient(apiVersion = null) {
    if (!this.isConfigured()) {
      throw new GeminiServiceError(
        'Chưa cấu hình GEMINI_API_KEY phía server. Vui lòng thêm API Key vào file .env.',
        { code: 'MISSING_API_KEY', status: 503, retryable: false }
      );
    }
    if (apiVersion === 'v1beta') {
      if (!this._ttsClient) {
        this._ttsClient = this.clientFactory(this.apiKey, 'v1beta');
      }
      return this._ttsClient;
    }
    if (!this._client) {
      this._client = this.clientFactory(this.apiKey, null);
    }
    return this._client;
  }

  async streamChatCompletion({
    systemInstruction,
    contents,
    signal,
    timeoutMs = this.timeoutMs,
    onDelta
  }) {
    const client = this._getClient();
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const timeoutController = new AbortController();
      const timeoutId = setTimeout(() => timeoutController.abort(), timeoutMs);
      let userAborted = false;

      const onExternalAbort = () => {
        userAborted = true;
        timeoutController.abort();
      };
      if (signal) {
        if (signal.aborted) {
          clearTimeout(timeoutId);
          throw new DOMException('Aborted', 'AbortError');
        }
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }

      let emittedAny = false;
      let fullText = '';

      try {
        const stream = await client.models.generateContentStream({
          model: this.model,
          contents,
          config: {
            systemInstruction,
            temperature: 0.72,
            topP: 0.9,
            maxOutputTokens: 280,
            abortSignal: timeoutController.signal
          }
        });

        for await (const chunk of stream) {
          if (userAborted || signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const delta = chunk?.text || '';
          if (delta) {
            emittedAny = true;
            fullText += delta;
            if (typeof onDelta === 'function') {
              onDelta(delta, fullText);
            }
          }
        }

        return fullText.trim();
      } catch (err) {
        if (userAborted || signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const classified = classifyGeminiError(
          timeoutController.signal.aborted && err?.name === 'AbortError'
            ? Object.assign(new Error('Gemini request timed out'), { name: 'AbortError' })
            : err
        );

        if (attempt < maxAttempts && classified.retryable && !emittedAny && classified.code !== 'RATE_LIMIT') {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        throw classified;
      } finally {
        clearTimeout(timeoutId);
        if (signal) {
          signal.removeEventListener('abort', onExternalAbort);
        }
      }
    }

    return '';
  }

  async _sleepWithSignal(ms, signal) {
    if (ms <= 0) return;
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }

  /**
   * Initializes a Gemini Live API session with the character's locked Voice ID.
   */
  async createLiveVoiceSession({ characterId = 'star', model, extraConfig = {}, callbacks = {} }) {
    const profile = resolveLockedCharacterVoice(characterId);
    const client = this._getClient('v1beta');
    if (typeof client?.live?.connect !== 'function') {
      throw new GeminiServiceError('Gemini SDK client does not support Live API.', {
        code: 'LIVE_UNSUPPORTED',
        status: 500,
        characterId: profile.characterId,
        voiceId: profile.voiceId
      });
    }
    const targetModel =
      model ||
      this.liveTtsModels.find((m) => isModelCompatibleWithLockedVoice(m, profile.voiceId)) ||
      'gemini-3.8-live';
    if (!isModelCompatibleWithLockedVoice(targetModel, profile.voiceId)) {
      throw new GeminiServiceError(
        `Live model "${targetModel}" không tương thích với giọng cố định "${profile.voiceId}".`,
        {
          code: 'MODEL_VOICE_INCOMPATIBLE',
          status: 400,
          retryable: false,
          characterId: profile.characterId,
          voiceId: profile.voiceId
        }
      );
    }
    const config = buildGeminiLiveConnectConfig(profile.characterId, extraConfig);
    return client.live.connect({
      model: targetModel,
      config,
      callbacks
    });
  }

  async _synthesizeWithLiveModel({
    client,
    modelName,
    text,
    profile,
    signal,
    timeoutMs = this.timeoutMs
  }) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const config = buildGeminiLiveConnectConfig(profile.characterId, {
      systemInstruction: {
        parts: [
          {
            text: [
              'Bạn là bộ tổng hợp giọng nói tiếng Việt (TTS) cho ứng dụng LuckyDream.',
              'Chỉ đọc to nguyên văn đoạn văn bản người dùng cung cấp.',
              'Tuyệt đối không thêm chữ, không bình luận, không trả lời hội thoại.'
            ].join(' ')
          }
        ]
      }
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      let session = null;
      const chunks = [];
      let mimeType = 'audio/pcm;rate=24000';

      const finish = (err, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (signal) signal.removeEventListener('abort', onExternalAbort);
        try {
          session?.close?.();
        } catch {
          // Ignore socket close error
        }
        if (err) reject(err);
        else resolve(result);
      };

      const timeoutId = setTimeout(() => {
        finish(
          new GeminiServiceError('Kết nối Live Voice tới Gemini API quá thời gian chờ.', {
            code: 'TIMEOUT',
            status: 504,
            retryable: true,
            characterId: profile.characterId,
            voiceId: profile.voiceId
          })
        );
      }, timeoutMs);

      const onExternalAbort = () => {
        finish(new DOMException('Aborted', 'AbortError'));
      };
      if (signal) {
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }

      client.live
        .connect({
          model: modelName,
          config,
          callbacks: {
            onmessage: (msg) => {
              if (settled) return;
              const parts = msg?.serverContent?.modelTurn?.parts || [];
              for (const p of parts) {
                if (p?.inlineData?.data) {
                  chunks.push(Buffer.from(p.inlineData.data, 'base64'));
                  if (p.inlineData.mimeType) mimeType = p.inlineData.mimeType;
                }
              }
              if (msg?.serverContent?.turnComplete) {
                if (chunks.length === 0) {
                  finish(
                    new GeminiServiceError('Gemini Live API không trả về dữ liệu âm thanh.', {
                      code: 'EMPTY_AUDIO',
                      status: 502,
                      retryable: true,
                      characterId: profile.characterId,
                      voiceId: profile.voiceId
                    })
                  );
                  return;
                }
                finish(null, {
                  supported: true,
                  provider: 'gemini-live',
                  model: modelName,
                  characterId: profile.characterId,
                  voiceUsed: profile.voiceId,
                  mimeType,
                  buffer: Buffer.concat(chunks)
                });
              }
            },
            onerror: (err) => {
              finish(classifyGeminiError(err));
            },
            onclose: (evt) => {
              if (settled) return;
              const reason = String(evt?.reason || '');
              const code = /quota|RESOURCE_EXHAUSTED/i.test(reason) ? 'RATE_LIMIT' : 'LIVE_CLOSED';
              const status = code === 'RATE_LIMIT' ? 429 : 502;
              finish(
                new GeminiServiceError(reason || `Live session closed (${evt?.code || 1000})`, {
                  code,
                  status,
                  retryable: true,
                  characterId: profile.characterId,
                  voiceId: profile.voiceId
                })
              );
            }
          }
        })
        .then((connectedSession) => {
          if (settled) {
            try {
              connectedSession?.close?.();
            } catch {
              // Ignore
            }
            return;
          }
          session = connectedSession;
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: `Hãy đọc to chính xác câu sau: ${text}` }] }],
            turnComplete: true
          });
        })
        .catch((err) => {
          finish(classifyGeminiError(err));
        });
    });
  }

  async synthesizeSpeech({
    text,
    characterId = 'star',
    voiceName,
    signal,
    timeoutMs = this.timeoutMs,
    maxRetriesPerModel = 2
  }) {
    if (!this.ttsModel || !this.isConfigured()) {
      throw new GeminiServiceError(
        'Chưa cấu hình model TTS hoặc GEMINI_API_KEY phía server.',
        { code: 'MISSING_API_KEY', status: 503, retryable: false }
      );
    }

    // Strict character -> voice locking: never substitute another voice ID
    const profile = resolveLockedCharacterVoice(characterId);
    if (voiceName !== undefined && voiceName !== null && voiceName !== '') {
      const requestedVoice = String(voiceName).trim();
      if (!isSupportedGeminiVoiceId(requestedVoice) || requestedVoice !== profile.voiceId) {
        throw new GeminiServiceError(
          `Voice ID "${requestedVoice}" không khớp với giọng cố định "${profile.voiceId}" của nhân vật "${profile.characterId}".`,
          {
            code: 'VOICE_LOCK_VIOLATION',
            status: 400,
            retryable: false,
            characterId: profile.characterId,
            voiceId: requestedVoice
          }
        );
      }
    }

    const cleanText = String(text || '').trim();
    const client = this._getClient('v1beta');
    const candidateModels = [this.ttsModel, ...this.ttsFallbackModels];
    const modelsToTry = [];
    for (const candidate of candidateModels) {
      if (
        candidate &&
        !modelsToTry.includes(candidate) &&
        isModelCompatibleWithLockedVoice(candidate, profile.voiceId)
      ) {
        modelsToTry.push(candidate);
      }
    }

    const compatibleLiveModels = this.liveTtsModels.filter((m) =>
      isModelCompatibleWithLockedVoice(m, profile.voiceId)
    );

    if (modelsToTry.length === 0 && compatibleLiveModels.length === 0) {
      throw new GeminiServiceError(
        `Không có model TTS tương thích với giọng cố định "${profile.voiceId}" của nhân vật "${profile.characterId}".`,
        {
          code: 'MODEL_VOICE_INCOMPATIBLE',
          status: 500,
          retryable: false,
          characterId: profile.characterId,
          voiceId: profile.voiceId
        }
      );
    }

    let lastErr = null;
    for (const modelName of modelsToTry) {
      const speechConfig = buildGeminiSpeechConfig(profile.characterId);
      // Do not attach speechMetadata.style meta-instructions; native prebuilt vi-vn-* voices
      // carry their fixed acoustic identity and extra style text causes cross-call drift.
      const part = { text: cleanText };

      for (let attempt = 1; attempt <= maxRetriesPerModel; attempt += 1) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        const timeoutController = new AbortController();
        const timeoutId = setTimeout(() => timeoutController.abort(), timeoutMs);
        const onExternalAbort = () => timeoutController.abort();
        if (signal) {
          signal.addEventListener('abort', onExternalAbort, { once: true });
        }

        try {
          const response = await client.models.generateContent({
            model: modelName,
            contents: [{ role: 'user', parts: [part] }],
            config: {
              temperature: profile.temperature,
              seed: profile.voiceSeed,
              responseModalities: ['AUDIO'],
              speechConfig,
              abortSignal: timeoutController.signal
            }
          });

          const parts = response?.candidates?.[0]?.content?.parts || [];
          const audioPart = parts.find(
            (p) => p?.inlineData?.data && String(p.inlineData.mimeType || '').startsWith('audio/')
          );

          if (!audioPart) {
            lastErr = new GeminiServiceError('Gemini TTS không trả về dữ liệu âm thanh.', {
              code: 'EMPTY_AUDIO',
              status: 502,
              retryable: true,
              characterId: profile.characterId,
              voiceId: profile.voiceId
            });
            if (attempt < maxRetriesPerModel) {
              await this._sleepWithSignal(this.retryDelayMs, signal);
              continue;
            }
            break;
          }

          return {
            supported: true,
            provider: 'gemini-tts',
            model: modelName,
            characterId: profile.characterId,
            voiceUsed: profile.voiceId,
            mimeType: audioPart.inlineData.mimeType,
            buffer: Buffer.from(audioPart.inlineData.data, 'base64')
          };
        } catch (err) {
          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const classified = classifyGeminiError(
            timeoutController.signal.aborted && err?.name === 'AbortError'
              ? Object.assign(new Error('Gemini TTS request timed out'), { name: 'AbortError' })
              : err
          );
          classified.characterId = profile.characterId;
          classified.voiceId = profile.voiceId;
          lastErr = classified;

          // Non-recoverable auth errors abort immediately
          if (classified.code === 'INVALID_API_KEY' || classified.code === 'MISSING_API_KEY') {
            throw classified;
          }

          // Retry on the SAME model & SAME locked Voice ID for transient/retryable errors (not rate-limit)
          if (attempt < maxRetriesPerModel && classified.retryable && classified.code !== 'RATE_LIMIT') {
            await this._sleepWithSignal(this.retryDelayMs * attempt, signal);
            continue;
          }
          break;
        } finally {
          clearTimeout(timeoutId);
          if (signal) {
            signal.removeEventListener('abort', onExternalAbort);
          }
        }
      }
    }

    // Fallback to compatible Gemini Live API models using the EXACT SAME locked Voice ID
    if (typeof client?.live?.connect === 'function' && compatibleLiveModels.length > 0) {
      for (const liveModel of compatibleLiveModels) {
        for (let attempt = 1; attempt <= maxRetriesPerModel; attempt += 1) {
          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          try {
            return await this._synthesizeWithLiveModel({
              client,
              modelName: liveModel,
              text: cleanText,
              profile,
              signal,
              timeoutMs
            });
          } catch (err) {
            if (signal?.aborted || err?.name === 'AbortError') {
              throw new DOMException('Aborted', 'AbortError');
            }
            const classified = classifyGeminiError(err);
            classified.characterId = profile.characterId;
            classified.voiceId = profile.voiceId;
            lastErr = classified;
            if (attempt < maxRetriesPerModel && classified.retryable && classified.code !== 'RATE_LIMIT') {
              await this._sleepWithSignal(this.retryDelayMs * attempt, signal);
              continue;
            }
            break;
          }
        }
      }
    }

    if (lastErr) throw lastErr;
    throw new GeminiServiceError('Không thể tạo giọng nói từ Gemini API.', {
      code: 'GEMINI_TTS_UNAVAILABLE',
      status: 502,
      retryable: true,
      characterId: profile.characterId,
      voiceId: profile.voiceId
    });
  }
}

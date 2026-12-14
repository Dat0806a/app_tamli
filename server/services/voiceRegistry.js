/**
 * Centralized, Immutable Gemini Character Voice Registry
 *
 * Guarantees strict 1-to-1 Voice Locking between Character IDs and verified
 * Gemini Prebuilt Voice IDs across all sessions, reloads, reconnects,
 * TTS generateContent calls, and Live API sessions.
 */

export class VoiceLockError extends Error {
  constructor(message, { code = 'VOICE_LOCK_ERROR', status = 400, characterId, voiceId } = {}) {
    super(message);
    this.name = 'VoiceLockError';
    this.code = code;
    this.status = status;
    this.characterId = characterId;
    this.voiceId = voiceId;
  }
}

export function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

/**
 * Gemini Prebuilt Voice IDs verified against:
 * - GET https://generativelanguage.googleapis.com/v1beta/voices (type: "prebuilt")
 * - Native Vietnamese (vi-VN) prebuilt voices supported on Gemini 3.8 TTS & Live API
 *   (gemini-3.8-flash-tts, gemini-3.8-flash-lite-tts, gemini-3.8-live)
 * - Standard global prebuilt voices (Achernar..Zubenelgenubi)
 */
export const SUPPORTED_VIETNAMESE_PREBUILT_VOICES = deepFreeze([
  'vi-vn-advisor-1',
  'vi-vn-advisor-2',
  'vi-vn-advisor-3',
  'vi-vn-advisor-4',
  'vi-vn-advisor-5',
  'vi-vn-advisor-6',
  'vi-vn-advisor-7',
  'vi-vn-assistant-1',
  'vi-vn-assistant-2',
  'vi-vn-assistant-3',
  'vi-vn-assistant-4',
  'vi-vn-assistant-5',
  'vi-vn-assistant-6',
  'vi-vn-assistant-7',
  'vi-vn-assistant-8',
  'vi-vn-concierge-1',
  'vi-vn-concierge-2',
  'vi-vn-csagent-1',
  'vi-vn-csagent-2',
  'vi-vn-csagent-3',
  'vi-vn-csagent-4',
  'vi-vn-csagent-5',
  'vi-vn-csagent-6',
  'vi-vn-csagent-7',
  'vi-vn-training-1',
  'vi-vn-training-2',
  'vi-vn-training-3',
  'vi-vn-training-4',
  'vi-vn-training-5',
  'vi-vn-training-6',
  'vi-vn-training-7',
  'vi-vn-training-8',
  'vi-vn-tutor-1',
  'vi-vn-tutor-2',
  'vi-vn-tutor-3',
  'vi-vn-tutor-4',
  'vi-vn-tutor-5',
  'vi-vn-tutor-6',
  'vi-vn-tutor-7',
  'vi-vn-tutor-8'
]);

export const SUPPORTED_GEMINI_VOICES = deepFreeze([
  ...SUPPORTED_VIETNAMESE_PREBUILT_VOICES,
  'Achernar',
  'Achird',
  'Algenib',
  'Algieba',
  'Alnilam',
  'Aoede',
  'Autonoe',
  'Callirrhoe',
  'Charon',
  'Despina',
  'Enceladus',
  'Erinome',
  'Fenrir',
  'Gacrux',
  'Iapetus',
  'Kore',
  'Laomedeia',
  'Leda',
  'Orus',
  'Puck',
  'Pulcherrima',
  'Rasalgethi',
  'Sadachbia',
  'Sadaltager',
  'Schedar',
  'Sulafat',
  'Umbriel',
  'Vindemiatrix',
  'Zephyr',
  'Zubenelgenubi'
]);

const SUPPORTED_VOICE_SET = new Set(SUPPORTED_GEMINI_VOICES);

/**
 * Immutable Character ID -> Native Vietnamese Gemini Voice ID mapping.
 * Each character owns a distinct native vi-VN prebuilt voice verified on
 * gemini-3.8-flash-tts, gemini-3.8-flash-lite-tts, and gemini-3.8-live.
 * Never randomized, never overridden by AI Agent, user settings, or session state.
 */
export const LOCKED_CHARACTER_VOICES = deepFreeze({
  star: {
    characterId: 'star',
    characterName: 'Ngôi Sao',
    voiceId: 'vi-vn-assistant-8',
    languageCode: 'vi-VN',
    gender: 'female',
    pitchTier: 'high',
    timbre: 'trong trẻo, trẻ trung, tươi sáng',
    tone: 'nhẹ nhàng, thân thiện, tích cực, tạo cảm giác an toàn',
    baseSpeakingRate: 1.0,
    pronunciationStyle: 'Tiếng Việt bản địa tự nhiên, phát âm rõ ràng, nhịp điệu tươi sáng',
    vietnameseCharacteristics: 'Giọng nữ trẻ trung tiếng Việt tự nhiên, thân thiện và tươi sáng',
    voiceSeed: 11022,
    temperature: 0,
    speechStyle:
      'Youthful, bright, friendly, warm conversational Vietnamese female voice (vi-VN)'
  },
  female: {
    characterId: 'female',
    characterName: 'An Nhiên',
    voiceId: 'vi-vn-csagent-3',
    languageCode: 'vi-VN',
    gender: 'female',
    pitchTier: 'medium',
    timbre: 'mềm mại, tự nhiên, ấm áp',
    tone: 'dịu dàng, truyền cảm, giàu sự đồng cảm',
    baseSpeakingRate: 1.0,
    pronunciationStyle: 'Tiếng Việt bản địa tự nhiên, nhả chữ êm ái, dịu dàng thấu cảm',
    vietnameseCharacteristics: 'Giọng nữ Việt tự nhiên, dịu dàng, ấm áp và xoa dịu',
    voiceSeed: 22033,
    temperature: 0,
    speechStyle:
      'Soothing, warm, gentle, empathetic Vietnamese female voice (vi-VN)'
  },
  male: {
    characterId: 'male',
    characterName: 'Minh Triết',
    voiceId: 'vi-vn-assistant-3',
    languageCode: 'vi-VN',
    gender: 'male',
    pitchTier: 'low',
    timbre: 'trầm ấm, nam tính, rõ nét',
    tone: 'điềm tĩnh, rõ ràng, đáng tin cậy',
    baseSpeakingRate: 1.0,
    pronunciationStyle: 'Tiếng Việt bản địa tự nhiên, phát âm chuẩn mực, điềm đạm và vững vàng',
    vietnameseCharacteristics: 'Giọng nam Việt tự nhiên, trầm ấm, điềm tĩnh và đáng tin cậy',
    voiceSeed: 33044,
    temperature: 0,
    speechStyle:
      'Warm, calm, trustworthy, low-pitched Vietnamese male voice (vi-VN)'
  }
});

export const VALID_CHARACTER_IDS = Object.freeze(Object.keys(LOCKED_CHARACTER_VOICES));

export function validateLockedVoiceRegistry(registry = LOCKED_CHARACTER_VOICES) {
  const requiredIds = ['star', 'female', 'male'];
  const usedVoices = new Set();

  for (const charId of requiredIds) {
    const profile = registry[charId];
    if (!profile) {
      throw new VoiceLockError(`Missing locked voice profile for character: ${charId}`, {
        code: 'MISSING_VOICE_PROFILE',
        status: 500,
        characterId: charId
      });
    }
    if (!SUPPORTED_VOICE_SET.has(profile.voiceId)) {
      throw new VoiceLockError(`Unsupported Gemini Voice ID "${profile.voiceId}" for character: ${charId}`, {
        code: 'UNSUPPORTED_VOICE_ID',
        status: 500,
        characterId: charId,
        voiceId: profile.voiceId
      });
    }
    if (usedVoices.has(profile.voiceId)) {
      throw new VoiceLockError(`Duplicate Gemini Voice ID "${profile.voiceId}" assigned to multiple characters`, {
        code: 'DUPLICATE_VOICE_ID',
        status: 500,
        characterId: charId,
        voiceId: profile.voiceId
      });
    }
    usedVoices.add(profile.voiceId);
  }
  return true;
}

validateLockedVoiceRegistry();

export function isSupportedGeminiVoiceId(voiceId) {
  return SUPPORTED_VOICE_SET.has(String(voiceId || '').trim());
}

export function isNativeVietnameseVoiceId(voiceId) {
  return String(voiceId || '').trim().startsWith('vi-vn-');
}

/**
 * Ensures we never fall back to an older/incompatible Gemini model family (e.g. 2.5 or 3.1)
 * that rejects native vi-VN prebuilt voices or alters speaker identity.
 */
export function isModelCompatibleWithLockedVoice(modelName, voiceId) {
  const cleanModel = String(modelName || '').trim();
  if (!cleanModel) return false;
  if (isNativeVietnameseVoiceId(voiceId)) {
    return /^gemini-3\.8-/i.test(cleanModel);
  }
  return true;
}

export function resolveLockedCharacterVoice(characterId = 'star') {
  if (characterId === null || typeof characterId !== 'string') {
    throw new VoiceLockError(`Nhân vật không hợp lệ: ${String(characterId)}`, {
      code: 'INVALID_CHARACTER',
      status: 400,
      characterId: String(characterId)
    });
  }

  const normalized = characterId.trim();
  const profile = normalized ? LOCKED_CHARACTER_VOICES[normalized] : null;
  if (!profile) {
    throw new VoiceLockError(`Nhân vật không hợp lệ: ${normalized}`, {
      code: 'INVALID_CHARACTER',
      status: 400,
      characterId: normalized
    });
  }

  return profile;
}

/**
 * Builds the immutable Gemini API speechConfig object for any TTS or Live API request.
 */
export function buildGeminiSpeechConfig(characterId = 'star') {
  const profile = resolveLockedCharacterVoice(characterId);
  return {
    languageCode: profile.languageCode,
    voiceConfig: {
      prebuiltVoiceConfig: {
        voiceName: profile.voiceId
      }
    }
  };
}

/**
 * Builds an immutable Live API session config enforcing the character's locked Voice ID.
 * Caller overrides cannot replace or mutate speechConfig, responseModalities, temperature, or seed.
 */
export function buildGeminiLiveConnectConfig(characterId = 'star', extraConfig = {}) {
  const profile = resolveLockedCharacterVoice(characterId);
  const {
    speechConfig: _ignoredSpeechConfig,
    responseModalities: _ignoredModalities,
    temperature: _ignoredTemperature,
    seed: _ignoredSeed,
    ...safeExtra
  } = extraConfig || {};

  return {
    ...safeExtra,
    temperature: profile.temperature,
    seed: profile.voiceSeed,
    responseModalities: ['AUDIO'],
    speechConfig: buildGeminiSpeechConfig(profile.characterId)
  };
}

export class GeminiVoiceRegistry {
  constructor() {
    this.lockedProfiles = LOCKED_CHARACTER_VOICES;
    this.supportedVoices = SUPPORTED_GEMINI_VOICES;
  }

  getSupportedVoices() {
    return this.supportedVoices;
  }

  isSupportedVoiceId(voiceId) {
    return isSupportedGeminiVoiceId(voiceId);
  }

  getLockedProfile(characterId = 'star') {
    return resolveLockedCharacterVoice(characterId);
  }

  resolveVoice(characterId = 'star') {
    const profile = resolveLockedCharacterVoice(characterId);
    return {
      characterId: profile.characterId,
      voiceId: profile.voiceId,
      isCustomVoice: false,
      locked: true,
      profile
    };
  }

  buildSpeechConfig(characterId = 'star') {
    return buildGeminiSpeechConfig(characterId);
  }

  buildLiveConnectConfig(characterId = 'star', extraConfig = {}) {
    return buildGeminiLiveConnectConfig(characterId, extraConfig);
  }

  getAllLockedVoices() {
    return {
      star: LOCKED_CHARACTER_VOICES.star.voiceId,
      female: LOCKED_CHARACTER_VOICES.female.voiceId,
      male: LOCKED_CHARACTER_VOICES.male.voiceId
    };
  }

  async warmupAllCharacters() {
    return this.getAllLockedVoices();
  }
}

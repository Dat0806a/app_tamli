import 'dotenv/config';
import {
  LOCKED_CHARACTER_VOICES,
  deepFreeze,
  resolveLockedCharacterVoice
} from './services/voiceRegistry.js';

const rawKey = (process.env.GEMINI_API_KEY || '').trim();
const isPlaceholderKey =
  !rawKey ||
  rawKey === 'your_gemini_api_key_here' ||
  rawKey.startsWith('your_');

export const CONFIG = deepFreeze({
  port: Number(process.env.PORT) || 8080,
  geminiApiKey: isPlaceholderKey ? '' : rawKey,
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  geminiTtsModel: (process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts').trim(),
  geminiTtsFallbackModels: (
    process.env.GEMINI_TTS_FALLBACK_MODELS ||
    process.env.GEMINI_TTS_FALLBACK_MODEL ||
    'gemini-3.8-flash-lite-tts'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  geminiLiveTtsModels: (
    process.env.GEMINI_LIVE_TTS_MODELS ||
    'gemini-3.8-live'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  geminiVoices: {
    star: LOCKED_CHARACTER_VOICES.star.voiceId,
    female: LOCKED_CHARACTER_VOICES.female.voiceId,
    male: LOCKED_CHARACTER_VOICES.male.voiceId
  },
  geminiTimeoutMs: Math.max(5000, Number(process.env.GEMINI_TIMEOUT_MS) || 25000),
  rateLimitMaxPerMin: Math.max(5, Number(process.env.RATE_LIMIT_MAX_PER_MIN) || 30),
  ttsProvider: 'gemini-tts',
  sessionTtlMs: 30 * 60 * 1000,
  maxMemoryTurns: 20
});

export const CHARACTER_PERSONAS = deepFreeze({
  star: {
    id: 'star',
    name: 'Ngôi Sao',
    role: 'Người bạn đồng hành dịu nhẹ',
    geminiVoice: LOCKED_CHARACTER_VOICES.star.voiceId,
    voiceProfile: LOCKED_CHARACTER_VOICES.star,
    voiceGender: LOCKED_CHARACTER_VOICES.star.gender,
    voicePitchTier: LOCKED_CHARACTER_VOICES.star.pitchTier,
    voiceSeed: LOCKED_CHARACTER_VOICES.star.voiceSeed,
    speechStyle: LOCKED_CHARACTER_VOICES.star.speechStyle,
    personaPrompt: [
      'Bạn đang nhập vai nhân vật "Ngôi Sao" của không gian LuckyDream.',
      'Phong cách: trong trẻo, nhí nhảnh, tươi vui và ấm áp như ánh sao lấp lánh.',
      'Cách xưng hô: xưng "mình" và gọi người dùng là "bạn".',
      'Sắc thái: khích lệ tươi sáng, dễ thương, tạo cảm giác an toàn nhưng không sáo rỗng.'
    ].join(' ')
  },
  female: {
    id: 'female',
    name: 'An Nhiên',
    role: 'Người bạn nữ lắng nghe thấu cảm',
    geminiVoice: LOCKED_CHARACTER_VOICES.female.voiceId,
    voiceProfile: LOCKED_CHARACTER_VOICES.female,
    voiceGender: LOCKED_CHARACTER_VOICES.female.gender,
    voicePitchTier: LOCKED_CHARACTER_VOICES.female.pitchTier,
    voiceSeed: LOCKED_CHARACTER_VOICES.female.voiceSeed,
    speechStyle: LOCKED_CHARACTER_VOICES.female.speechStyle,
    personaPrompt: [
      'Bạn đang nhập vai nhân vật "An Nhiên" của không gian LuckyDream.',
      'Phong cách: tươi tắn, dịu dàng, ấm áp và giàu năng lượng tích cực, lắng nghe kiên nhẫn.',
      'Cách xưng hô: xưng "mình" (hoặc "An Nhiên" khi cần thân thiện) và gọi người dùng là "bạn".',
      'Sắc thái: thấu cảm với nụ cười nhẹ nhàng trong giọng nói, tiếp thêm sự dễ chịu, không thúc ép.'
    ].join(' ')
  },
  male: {
    id: 'male',
    name: 'Minh Triết',
    role: 'Người bạn nam điềm tĩnh',
    geminiVoice: LOCKED_CHARACTER_VOICES.male.voiceId,
    voiceProfile: LOCKED_CHARACTER_VOICES.male,
    voiceGender: LOCKED_CHARACTER_VOICES.male.gender,
    voicePitchTier: LOCKED_CHARACTER_VOICES.male.pitchTier,
    voiceSeed: LOCKED_CHARACTER_VOICES.male.voiceSeed,
    speechStyle: LOCKED_CHARACTER_VOICES.male.speechStyle,
    personaPrompt: [
      'Bạn đang nhập vai nhân vật "Minh Triết" của không gian LuckyDream.',
      'Phong cách: nhẹ nhàng, trong sáng, chân thành, thân thiện như một người bạn trẻ hiền hòa.',
      'Cách xưng hô: xưng "mình" và gọi người dùng là "bạn".',
      'Sắc thái: mềm mại, bình ổn, giúp người dùng chậm lại và nhìn vấn đề nhẹ nhàng hơn.'
    ].join(' ')
  }
});

export function getCharacterPersona(characterId = 'star') {
  const locked = resolveLockedCharacterVoice(characterId);
  return CHARACTER_PERSONAS[locked.characterId];
}

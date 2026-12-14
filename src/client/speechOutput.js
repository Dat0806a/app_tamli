/**
 * Vietnamese Gemini Speech Output Controller
 * - Plays server-synthesized Gemini audio buffers via Web Audio API at native 1.0x pitch/timbre
 * - Enforces strict Character ID -> Gemini Voice ID locking on every playback
 * - Never falls back to browser Web Speech API / OS default voices
 * - Instantly aborts in-flight fetch & stops active audio on barge-in or character switch
 */

import { requestTtsAudio } from './apiClient.js';

export const LOCKED_CLIENT_VOICES = Object.freeze({
  star: 'vi-vn-assistant-8',
  female: 'vi-vn-csagent-3',
  male: 'vi-vn-assistant-3'
});

export class SpeechOutputController {
  constructor({ getAudioContext, requestTtsAudioFn = requestTtsAudio } = {}) {
    this.getAudioContext = getAudioContext;
    this.requestTtsAudioFn = requestTtsAudioFn;
    this.playbackId = 0;
    this.activeCharacterId = null;
    this.activeSource = null;
    this.activeGain = null;
    this.syncRaf = null;
    this.ttsFetchController = null;
    this.isSpeakingFlag = false;
  }

  isSpeaking() {
    return this.isSpeakingFlag;
  }

  getActiveCharacterId() {
    return this.activeCharacterId;
  }

  cancelForCharacterSwitch() {
    this.stop();
  }

  stop() {
    this.playbackId += 1;
    this.activeCharacterId = null;
    this.isSpeakingFlag = false;

    if (this.ttsFetchController) {
      this.ttsFetchController.abort();
      this.ttsFetchController = null;
    }

    if (this.syncRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.syncRaf);
      this.syncRaf = null;
    }

    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already stopped buffer source
      }
      this.activeSource = null;
    }

    if (this.activeGain) {
      try {
        this.activeGain.disconnect();
      } catch {
        // Ignore
      }
      this.activeGain = null;
    }
  }

  async speak({
    text,
    characterId = 'star',
    voiceId,
    onProgressText,
    onTtsError,
    onEnded
  }) {
    this.stop();
    const myPlaybackId = this.playbackId;
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      onEnded?.();
      return;
    }

    const expectedVoiceId = LOCKED_CLIENT_VOICES[characterId];
    if (!expectedVoiceId || (voiceId !== undefined && voiceId !== expectedVoiceId)) {
      const lockErr = new Error(
        `Voice ID không hợp lệ cho nhân vật "${characterId}" (kỳ vọng "${expectedVoiceId || 'unknown'}").`
      );
      lockErr.code = 'VOICE_LOCK_VIOLATION';
      lockErr.characterId = characterId;
      lockErr.voiceId = voiceId || '';
      onTtsError?.(lockErr);
      onEnded?.();
      return;
    }

    this.activeCharacterId = characterId;
    this.isSpeakingFlag = true;
    this.ttsFetchController = new AbortController();

    let ttsResult = null;
    try {
      ttsResult = await this.requestTtsAudioFn({
        text: cleanText,
        characterId,
        voiceId: expectedVoiceId,
        signal: this.ttsFetchController.signal
      });
    } catch (err) {
      if (err?.name === 'AbortError' || myPlaybackId !== this.playbackId || this.activeCharacterId !== characterId) {
        return;
      }
      this.isSpeakingFlag = false;
      this.activeCharacterId = null;
      onProgressText?.(cleanText);
      onTtsError?.(err);
      onEnded?.();
      return;
    } finally {
      if (myPlaybackId === this.playbackId) {
        this.ttsFetchController = null;
      }
    }

    if (myPlaybackId !== this.playbackId || this.activeCharacterId !== characterId) {
      return;
    }

    if (
      ttsResult?.mode !== 'audio' ||
      !ttsResult?.arrayBuffer ||
      ttsResult.characterId !== characterId ||
      ttsResult.voiceId !== expectedVoiceId
    ) {
      const mismatchErr = new Error('Âm thanh trả về không khớp với Voice ID cố định của nhân vật.');
      mismatchErr.code = 'VOICE_MISMATCH';
      mismatchErr.characterId = characterId;
      mismatchErr.voiceId = ttsResult?.voiceId || '';
      this.isSpeakingFlag = false;
      this.activeCharacterId = null;
      onProgressText?.(cleanText);
      onTtsError?.(mismatchErr);
      onEnded?.();
      return;
    }

    const played = await this._playAudioBuffer({
      arrayBuffer: ttsResult.arrayBuffer,
      cleanText,
      characterId,
      myPlaybackId,
      onProgressText,
      onEnded
    });

    if (!played && myPlaybackId === this.playbackId && this.activeCharacterId === characterId) {
      const decodeErr = new Error('Không thể giải mã âm thanh giọng nói từ Gemini API.');
      decodeErr.code = 'AUDIO_DECODE_ERROR';
      decodeErr.characterId = characterId;
      decodeErr.voiceId = expectedVoiceId;
      this.isSpeakingFlag = false;
      this.activeCharacterId = null;
      onProgressText?.(cleanText);
      onTtsError?.(decodeErr);
      onEnded?.();
    }
  }

  async _playAudioBuffer({ arrayBuffer, cleanText, characterId, myPlaybackId, onProgressText, onEnded }) {
    try {
      const audioCtx = this.getAudioContext?.();
      if (!audioCtx) return false;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
      if (myPlaybackId !== this.playbackId || this.activeCharacterId !== characterId) {
        return true;
      }

      const source = audioCtx.createBufferSource();
      const gain = audioCtx.createGain();
      source.buffer = audioBuffer;
      // Preserve character's locked pitch, timbre, and natural base rate (no resampling distortion)
      source.playbackRate.value = 1.0;
      gain.gain.value = 1.0;

      source.connect(gain);
      gain.connect(audioCtx.destination);

      this.activeSource = source;
      this.activeGain = gain;

      const durationMs = Math.max(400, audioBuffer.duration * 1000);
      const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

      if (typeof requestAnimationFrame === 'function') {
        const tickProgress = () => {
          if (myPlaybackId !== this.playbackId || this.activeCharacterId !== characterId) return;
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const elapsed = now - startTime;
          const ratio = Math.min(1, elapsed / durationMs);
          const charCount = Math.max(1, Math.floor(cleanText.length * ratio));
          onProgressText?.(cleanText.slice(0, charCount));
          if (ratio < 1) {
            this.syncRaf = requestAnimationFrame(tickProgress);
          }
        };
        this.syncRaf = requestAnimationFrame(tickProgress);
      } else {
        onProgressText?.(cleanText);
      }

      source.onended = () => {
        if (myPlaybackId !== this.playbackId || this.activeCharacterId !== characterId) return;
        this.isSpeakingFlag = false;
        this.activeCharacterId = null;
        this.activeSource = null;
        this.activeGain = null;
        onProgressText?.(cleanText);
        onEnded?.();
      };

      source.start(0);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Automatic Voice Conversation Loop State Machine
 * IDLE -> CONNECTING -> LISTENING -> PROCESSING -> SPEAKING -> LISTENING
 * Supports interruption (barge-in), clean resource teardown, and zero race conditions.
 */

import { clearServerSession, streamAgentTurn } from './apiClient.js';
import { LOCKED_CLIENT_VOICES } from './speechOutput.js';

export const STATES = {
  IDLE: 'idle',
  CONNECTING: 'connecting',
  LISTENING: 'listening',
  MUTED: 'muted',
  PROCESSING: 'processing',
  SPEAKING: 'speaking'
};

function createSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ld_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export class VoiceStateMachine {
  constructor({
    micBtn,
    micWrapper,
    statusCaption,
    endSessionBtn,
    getActiveCharacter,
    getVoicePreferences,
    bubbles,
    speechInput,
    speechOutput,
    consentSafetyUI,
    playDreamChime,
    triggerHaptic,
    initAudioContext,
    startAmbientHum,
    stopAmbientHum,
    showToast
  }) {
    this.micBtn = micBtn;
    this.micWrapper = micWrapper;
    this.statusCaption = statusCaption;
    this.endSessionBtn = endSessionBtn;
    this.getActiveCharacter = getActiveCharacter;
    this.getVoicePreferences = getVoicePreferences;
    this.bubbles = bubbles;
    this.speechInput = speechInput;
    this.speechOutput = speechOutput;
    this.consentSafetyUI = consentSafetyUI;
    this.playDreamChime = playDreamChime;
    this.triggerHaptic = triggerHaptic;
    this.initAudioContext = initAudioContext;
    this.startAmbientHum = startAmbientHum;
    this.stopAmbientHum = stopAmbientHum;
    this.showToast = showToast;

    this.state = STATES.IDLE;
    this.sessionId = createSessionId();
    this.sessionActive = false;
    this.turnId = 0;
    this.activeAbortController = null;
    this.hasShownTtsQuotaNotice = false;
    this.maxSessionHistoryTurns = 20;
    this.sessionHistory = [];
  }

  getState() {
    return this.state;
  }

  getSessionId() {
    return this.sessionId;
  }

  _setState(nextState) {
    this.state = nextState;
    const activeChar = this.getActiveCharacter();

    if (this.micBtn) {
      this.micBtn.className = 'main-mic-btn';
      this.micBtn.classList.add(`state-${nextState}`);
    }
    if (this.micWrapper) {
      this.micWrapper.className = 'mic-wrapper';
      if (nextState === STATES.LISTENING || nextState === STATES.SPEAKING) {
        this.micWrapper.classList.add(`state-${nextState}`);
      }
    }

    if (this.endSessionBtn) {
      this.endSessionBtn.classList.toggle('hidden', nextState === STATES.IDLE);
    }

    switch (nextState) {
      case STATES.IDLE:
        if (this.statusCaption) this.statusCaption.textContent = 'Nhấn để bắt đầu trò chuyện';
        this.micBtn?.setAttribute?.('aria-label', 'Nhấn để bắt đầu trò chuyện');
        break;
      case STATES.CONNECTING:
        if (this.statusCaption) this.statusCaption.textContent = 'Đang kết nối microphone...';
        this.micBtn?.setAttribute?.('aria-label', 'Đang kết nối microphone');
        break;
      case STATES.LISTENING:
        if (this.statusCaption) {
          this.statusCaption.textContent = `${activeChar.name} đang lắng nghe...`;
        }
        this.micBtn?.setAttribute?.('aria-label', 'Đang thu âm, nhấn để tắt mic');
        this.triggerHaptic?.(25);
        break;
      case STATES.MUTED:
        if (this.statusCaption) {
          this.statusCaption.textContent = 'Mic đang tắt — Nhấn để mở lại';
        }
        this.micBtn?.setAttribute?.('aria-label', 'Mic đang tắt, nhấn để mở lại mic');
        this.triggerHaptic?.(15);
        break;
      case STATES.PROCESSING:
        if (this.statusCaption) {
          this.statusCaption.textContent = `${activeChar.name} đang suy nghĩ...`;
        }
        this.micBtn?.setAttribute?.('aria-label', 'Đang suy nghĩ, nhấn để ngắt và nói');
        this.triggerHaptic?.(15);
        break;
      case STATES.SPEAKING:
        if (this.statusCaption) {
          this.statusCaption.textContent = `${activeChar.name} đang trả lời...`;
        }
        this.micBtn?.setAttribute?.('aria-label', 'Đang trả lời, nhấn để ngắt và nói');
        this.triggerHaptic?.([15, 30, 15]);
        break;
    }
  }

  async handleMicButtonPress() {
    this.initAudioContext?.();

    if (this.state === STATES.IDLE) {
      await this.startSession();
    } else if (this.state === STATES.LISTENING) {
      this.muteMic();
    } else if (this.state === STATES.MUTED) {
      await this.unmuteMic();
    } else if (this.state === STATES.PROCESSING || this.state === STATES.SPEAKING) {
      // Manual barge-in interrupt
      this.interruptAndListen();
    } else if (this.state === STATES.CONNECTING) {
      this.endSession();
    }
  }

  muteMic() {
    if (!this.sessionActive || this.state !== STATES.LISTENING) return;
    this.turnId += 1;
    this.speechInput.stopAll();
    this.bubbles.hideUserIfInterim?.();
    this._setState(STATES.MUTED);
  }

  async unmuteMic() {
    if (!this.sessionActive) {
      await this.startSession();
      return;
    }
    if (this.state !== STATES.MUTED) return;

    const resumeTurnId = ++this.turnId;
    this._setState(STATES.CONNECTING);

    try {
      await this.speechInput.acquireMicrophone();
      if (!this.sessionActive || this.turnId !== resumeTurnId) {
        this.speechInput.stopAll();
        return;
      }
      this.playDreamChime?.('start');
      this._enterListening();
    } catch (err) {
      if (!this.sessionActive || this.turnId !== resumeTurnId) return;
      this.speechInput.stopAll();
      this.showToast?.(err?.message || 'Không thể mở lại microphone.');
      if (err?.code === 'NotAllowedError' || err?.code === 'PermissionDeniedError') {
        this.endSession();
      } else {
        this._setState(STATES.MUTED);
      }
    }
  }

  async startSession() {
    if (this.sessionActive || this.state !== STATES.IDLE) return;

    const consented = await this.consentSafetyUI.ensureConsent();
    if (!consented) {
      this.showToast?.('Bạn cần đồng ý cấp quyền microphone để trò chuyện bằng giọng nói.');
      return;
    }

    const support = this.speechInput.isSupported();
    if (!support.hasMicApi) {
      this.showToast?.('Trình duyệt này không hỗ trợ thu âm microphone.');
      return;
    }
    if (!support.hasStt) {
      this.showToast?.('Vui lòng mở bằng Chrome hoặc Edge để nhận diện giọng nói tiếng Việt.');
      return;
    }

    this.sessionActive = true;
    this.turnId += 1;
    this._setState(STATES.CONNECTING);

    try {
      await this.speechInput.acquireMicrophone();
      if (!this.sessionActive) {
        this.speechInput.stopAll();
        return;
      }

      this.startAmbientHum?.();
      this.playDreamChime?.('start');
      this._enterListening();
    } catch (err) {
      this.sessionActive = false;
      this.speechInput.stopAll();
      this._setState(STATES.IDLE);
      this.showToast?.(err?.message || 'Không thể kết nối microphone.');
    }
  }

  _enterListening() {
    if (!this.sessionActive) return;
    this._setState(STATES.LISTENING);
    const started = this.speechInput.startListening();
    if (!started) {
      this.endSession();
    }
  }

  interruptAndListen() {
    if (!this.sessionActive || this.state === STATES.MUTED) return;
    this.turnId += 1;

    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    this.speechOutput.stop();
    this.speechInput.stopBargeInWatch();

    if (this.bubbles.isAiSpeaking) {
      this.bubbles.markAiSpeechFinished();
    }

    this._enterListening();
  }

  async handleFinalUserTranscript(transcript) {
    if (!this.sessionActive || this.state === STATES.MUTED) return;
    const clean = String(transcript || '').trim();
    if (!clean) {
      this._enterListening();
      return;
    }

    this.turnId += 1;
    const currentTurnId = this.turnId;

    this.bubbles.showUserFinal(clean);
    this._setState(STATES.PROCESSING);

    if (this.activeAbortController) {
      this.activeAbortController.abort();
    }
    const controller = new AbortController();
    this.activeAbortController = controller;

    const activeChar = this.getActiveCharacter();
    const expectedVoiceId = LOCKED_CLIENT_VOICES[activeChar?.id];
    if (!expectedVoiceId || (activeChar?.voiceId && activeChar.voiceId !== expectedVoiceId)) {
      this.showToast?.('Không xác định được cấu hình giọng nói cố định của nhân vật.');
      this._enterListening();
      return;
    }

    let streamedReply = '';
    let crisisInfo = null;
    let bubbleShown = false;
    const historySnapshot = this.sessionHistory.slice();

    try {
      const donePayload = await streamAgentTurn({
        sessionId: this.sessionId,
        characterId: activeChar.id,
        transcript: clean,
        history: historySnapshot,
        signal: controller.signal,
        onEvent: (eventName, payload) => {
          if (currentTurnId !== this.turnId || !this.sessionActive) return;

          if (eventName === 'crisis') {
            crisisInfo = payload;
            this.consentSafetyUI.showCrisisCard(payload);
          } else if (eventName === 'delta') {
            streamedReply = payload?.fullText || streamedReply;
            if (!bubbleShown && streamedReply) {
              bubbleShown = true;
              this.bubbles.showAiSpeaking(streamedReply, activeChar.name);
            } else if (bubbleShown && streamedReply) {
              this.bubbles.updateAiText(streamedReply);
            }
          }
        }
      });

      if (currentTurnId !== this.turnId || !this.sessionActive) return;

      if (
        (donePayload?.characterId && donePayload.characterId !== activeChar.id) ||
        (donePayload?.voiceId && donePayload.voiceId !== expectedVoiceId)
      ) {
        const mismatchErr = new Error('Phản hồi máy chủ không khớp với nhân vật và giọng nói đang chọn.');
        mismatchErr.code = 'VOICE_MISMATCH';
        throw mismatchErr;
      }

      const replyText = donePayload?.replyText || streamedReply;
      if (!replyText) {
        throw new Error('Không nhận được phản hồi từ AI.');
      }

      if (donePayload?.crisis?.detected && !crisisInfo) {
        this.consentSafetyUI.showCrisisCard(donePayload.crisis);
      }

      this.sessionHistory.push(
        { role: 'user', text: clean },
        { role: 'model', text: replyText }
      );
      if (this.sessionHistory.length > this.maxSessionHistoryTurns) {
        this.sessionHistory = this.sessionHistory.slice(-this.maxSessionHistoryTurns);
      }

      this._startSpeakingTurn({
        replyText,
        activeChar: { ...activeChar, voiceId: expectedVoiceId },
        currentTurnId
      });
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError' || currentTurnId !== this.turnId) {
        return;
      }

      this.showToast?.(err?.message || 'Không thể kết nối AI. Vui lòng thử lại.');
      this.bubbles.hideAiImmediately();

      if (err?.code === 'MISSING_API_KEY' || err?.code === 'INVALID_API_KEY') {
        this.endSession();
      } else if (this.sessionActive) {
        this._enterListening();
      }
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  _startSpeakingTurn({ replyText, activeChar, currentTurnId }) {
    if (
      currentTurnId !== this.turnId ||
      !this.sessionActive ||
      this.getActiveCharacter()?.id !== activeChar.id
    ) {
      return;
    }

    this._setState(STATES.SPEAKING);
    this.bubbles.showAiSpeaking(replyText, activeChar.name);

    // Activate AEC-protected barge-in monitor while AI is speaking
    this.speechInput.startBargeInWatch();

    this.speechOutput.speak({
      text: replyText,
      characterId: activeChar.id,
      voiceId: activeChar.voiceId,
      onProgressText: (partialText) => {
        if (
          currentTurnId !== this.turnId ||
          !this.sessionActive ||
          this.getActiveCharacter()?.id !== activeChar.id
        ) {
          return;
        }
        this.bubbles.updateAiText(partialText);
      },
      onTtsError: (err) => {
        if (
          currentTurnId !== this.turnId ||
          !this.sessionActive ||
          this.getActiveCharacter()?.id !== activeChar.id
        ) {
          return;
        }
        if (err?.code === 'RATE_LIMIT') {
          if (!this.hasShownTtsQuotaNotice) {
            this.hasShownTtsQuotaNotice = true;
            this.showToast?.('Gemini TTS đang tạm hết hạn mức lượt gọi, vui lòng thử lại sau ít phút.');
          }
        } else {
          this.showToast?.(err?.message || 'Không thể phát giọng nói từ Gemini API.');
        }
      },
      onEnded: () => {
        if (
          currentTurnId !== this.turnId ||
          !this.sessionActive ||
          this.getActiveCharacter()?.id !== activeChar.id
        ) {
          return;
        }
        this.speechInput.stopBargeInWatch();
        this.bubbles.markAiSpeechFinished();
        // Automatic loop back to LISTENING without user clicking anything
        this._enterListening();
      }
    });
  }

  handleInputError(err) {
    if (!this.sessionActive || this.state === STATES.MUTED) return;
    this.showToast?.(err?.message || 'Lỗi microphone.');
    if (err?.code === 'not-allowed' || err?.code === 'STT_UNSUPPORTED' || err?.code === 'audio-capture') {
      this.endSession();
    } else if (this.sessionActive) {
      this._enterListening();
    }
  }

  handleCharacterSwitch() {
    this.turnId += 1;

    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }

    this.sessionId = createSessionId();
    this.sessionHistory = [];

    this.speechInput.stopAll();
    if (typeof this.speechOutput.cancelForCharacterSwitch === 'function') {
      this.speechOutput.cancelForCharacterSwitch();
    } else {
      this.speechOutput.stop();
    }
    this.bubbles.hideAllImmediately();
    this.consentSafetyUI?.hideCrisisCard?.();

    if (!this.sessionActive && this.state === STATES.IDLE) {
      return;
    }

    this.sessionActive = false;
    this.stopAmbientHum?.();
    this._setState(STATES.IDLE);
  }

  async clearMemory() {
    const oldSessionId = this.sessionId;
    this.sessionId = createSessionId();
    this.sessionHistory = [];
    await clearServerSession(oldSessionId);
  }

  endSession() {
    this.sessionActive = false;
    this.turnId += 1;

    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }

    this.speechInput.stopAll();
    this.speechOutput.stop();
    this.stopAmbientHum?.();
    this.playDreamChime?.('end');

    if (this.bubbles.isAiSpeaking) {
      this.bubbles.markAiSpeechFinished();
    }

    this._setState(STATES.IDLE);
  }
}

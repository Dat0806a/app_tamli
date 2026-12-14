/**
 * Speech Bubble Controller
 * Manages User and AI glassmorphism speech bubbles with:
 * - Fade-in on display
 * - Auto fade-out (450ms) after 5000ms completion hold
 * - Full removal after fade-out to restore character viewport
 * - Race-condition-safe timer cancellation on new turns
 */

export const BUBBLE_HOLD_MS = 5000;
export const BUBBLE_FADEOUT_MS = 450;

export class SpeechBubbleController {
  constructor({
    userBubble,
    userTextEl,
    aiBubble,
    aiTextEl,
    aiSpeakerEl,
    setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
    clearTimeoutFn = (id) => clearTimeout(id),
    rafFn = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : fn())
  }) {
    this.userBubble = userBubble;
    this.userTextEl = userTextEl;
    this.aiBubble = aiBubble;
    this.aiTextEl = aiTextEl;
    this.aiSpeakerEl = aiSpeakerEl;
    this._setTimeout = setTimeoutFn;
    this._clearTimeout = clearTimeoutFn;
    this._raf = rafFn;

    this.userHoldTimer = null;
    this.userFadeTimer = null;
    this.aiHoldTimer = null;
    this.aiFadeTimer = null;
    this.syncTimer = null;

    this.userToken = 0;
    this.aiToken = 0;
    this.isAiSpeaking = false;
  }

  _cancelUserTimers() {
    this._clearTimeout(this.userHoldTimer);
    this._clearTimeout(this.userFadeTimer);
    this.userHoldTimer = null;
    this.userFadeTimer = null;
  }

  _cancelAiTimers() {
    this._clearTimeout(this.aiHoldTimer);
    this._clearTimeout(this.aiFadeTimer);
    this._clearTimeout(this.syncTimer);
    this.aiHoldTimer = null;
    this.aiFadeTimer = null;
    this.syncTimer = null;
  }

  _showElement(el) {
    if (!el) return;
    el.classList.remove('fading-out');
    el.classList.add('is-mounted');
    this._raf(() => {
      el.classList.add('active');
    });
  }

  _hideElementAfterFade(el, onSetFadeTimer, tokenCheck) {
    if (!el) return;
    el.classList.remove('active');
    el.classList.add('fading-out');
    const timer = this._setTimeout(() => {
      if (!tokenCheck()) return;
      el.classList.remove('fading-out', 'is-mounted');
    }, BUBBLE_FADEOUT_MS);
    onSetFadeTimer(timer);
  }

  showUserInterim(text) {
    const clean = String(text || '').trim();
    if (!clean || !this.userBubble || !this.userTextEl) return;

    this.userToken += 1;
    this._cancelUserTimers();

    this.userBubble.classList.add('is-interim');
    this.userTextEl.textContent = clean;
    this._showElement(this.userBubble);
  }

  showUserFinal(text) {
    const clean = String(text || '').trim();
    if (!clean || !this.userBubble || !this.userTextEl) return;

    this.userToken += 1;
    const token = this.userToken;
    this._cancelUserTimers();

    this.userBubble.classList.remove('is-interim');
    this.userTextEl.textContent = clean;
    this._showElement(this.userBubble);

    this.userHoldTimer = this._setTimeout(() => {
      if (token !== this.userToken) return;
      this._hideElementAfterFade(
        this.userBubble,
        (t) => {
          this.userFadeTimer = t;
        },
        () => token === this.userToken
      );
    }, BUBBLE_HOLD_MS);
  }

  hideUserImmediately() {
    this.userToken += 1;
    this._cancelUserTimers();
    if (this.userBubble) {
      this.userBubble.classList.remove('active', 'fading-out', 'is-mounted', 'is-interim');
    }
  }

  hideUserIfInterim() {
    if (this.userBubble?.classList.contains('is-interim')) {
      this.hideUserImmediately();
    }
  }

  showAiSpeaking(text, speakerName) {
    const clean = String(text || '').trim();
    if (!this.aiBubble || !this.aiTextEl) return;

    this.aiToken += 1;
    this._cancelAiTimers();
    this.isAiSpeaking = true;

    if (speakerName && this.aiSpeakerEl) {
      this.aiSpeakerEl.textContent = speakerName;
    }
    this.aiTextEl.textContent = clean;
    if (clean) {
      this._showElement(this.aiBubble);
    }
  }

  updateAiText(text) {
    if (!this.aiTextEl) return;
    const clean = String(text || '').trim();
    this.aiTextEl.textContent = clean;
    if (clean && this.aiBubble && !this.aiBubble.classList.contains('active')) {
      this._showElement(this.aiBubble);
    }
  }

  markAiSpeechFinished() {
    if (!this.aiBubble) return;
    this.isAiSpeaking = false;
    const token = this.aiToken;
    this._cancelAiTimers();

    this.aiHoldTimer = this._setTimeout(() => {
      if (token !== this.aiToken || this.isAiSpeaking) return;
      this._hideElementAfterFade(
        this.aiBubble,
        (t) => {
          this.aiFadeTimer = t;
        },
        () => token === this.aiToken && !this.isAiSpeaking
      );
    }, BUBBLE_HOLD_MS);
  }

  hideAiImmediately() {
    this.aiToken += 1;
    this.isAiSpeaking = false;
    this._cancelAiTimers();
    if (this.aiBubble) {
      this.aiBubble.classList.remove('active', 'fading-out', 'is-mounted');
    }
  }

  hideAllImmediately() {
    this.hideUserImmediately();
    this.hideAiImmediately();
  }
}

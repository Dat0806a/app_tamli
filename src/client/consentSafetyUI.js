/**
 * Voice Consent Modal & Verified Crisis Support Card UI
 */

const CONSENT_STORAGE_KEY = 'luckydream_voice_consent_v1';

export class ConsentSafetyUI {
  constructor({
    consentModal,
    acceptBtn,
    declineBtn,
    closeConsentBtn,
    crisisCard,
    crisisTitleEl,
    crisisGuidanceEl,
    crisisResourcesEl,
    closeCrisisBtn
  }) {
    this.consentModal = consentModal;
    this.acceptBtn = acceptBtn;
    this.declineBtn = declineBtn;
    this.closeConsentBtn = closeConsentBtn;
    this.crisisCard = crisisCard;
    this.crisisTitleEl = crisisTitleEl;
    this.crisisGuidanceEl = crisisGuidanceEl;
    this.crisisResourcesEl = crisisResourcesEl;
    this.closeCrisisBtn = closeCrisisBtn;

    this._pendingResolve = null;
    this._bindEvents();
  }

  _bindEvents() {
    const resolveWith = (accepted) => {
      if (accepted) {
        try {
          localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ accepted: true, at: Date.now() }));
        } catch {
          // Ignore storage error
        }
      }
      this._closeConsentModal();
      if (this._pendingResolve) {
        const res = this._pendingResolve;
        this._pendingResolve = null;
        res(accepted);
      }
    };

    this.acceptBtn?.addEventListener('click', () => resolveWith(true));
    this.declineBtn?.addEventListener('click', () => resolveWith(false));
    this.closeConsentBtn?.addEventListener('click', () => resolveWith(false));
    this.consentModal?.addEventListener('click', (e) => {
      if (e.target === this.consentModal) resolveWith(false);
    });

    this.closeCrisisBtn?.addEventListener('click', () => this.hideCrisisCard());
  }

  hasConsent() {
    try {
      const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed?.accepted);
    } catch {
      return false;
    }
  }

  ensureConsent() {
    if (this.hasConsent()) {
      return Promise.resolve(true);
    }
    if (!this.consentModal) {
      return Promise.resolve(true);
    }

    this.consentModal.classList.add('open');
    this.consentModal.setAttribute('aria-hidden', 'false');

    return new Promise((resolve) => {
      this._pendingResolve = resolve;
    });
  }

  _closeConsentModal() {
    if (!this.consentModal) return;
    this.consentModal.classList.remove('open');
    this.consentModal.setAttribute('aria-hidden', 'true');
  }

  showCrisisCard(crisis) {
    if (!this.crisisCard || !crisis?.detected) return;
    if (this.crisisTitleEl && crisis.title) {
      this.crisisTitleEl.textContent = crisis.title;
    }
    if (this.crisisGuidanceEl && crisis.guidance) {
      this.crisisGuidanceEl.textContent = crisis.guidance;
    }

    if (this.crisisResourcesEl) {
      this.crisisResourcesEl.innerHTML = '';
      for (const item of crisis.resources || []) {
        const link = document.createElement('a');
        link.className = 'crisis-resource-item';
        link.href = `tel:${item.number}`;

        const info = document.createElement('div');
        info.className = 'crisis-resource-info';

        const name = document.createElement('span');
        name.className = 'crisis-resource-name';
        name.textContent = item.name;

        const sub = document.createElement('span');
        sub.className = 'crisis-resource-sub';
        sub.textContent = item.description;

        info.appendChild(name);
        info.appendChild(sub);

        const badge = document.createElement('span');
        badge.className = 'crisis-call-badge';
        badge.textContent = `Gọi ${item.number}`;

        link.appendChild(info);
        link.appendChild(badge);
        this.crisisResourcesEl.appendChild(link);
      }
    }

    this.crisisCard.classList.add('visible');
    this.crisisCard.setAttribute('aria-hidden', 'false');
  }

  hideCrisisCard() {
    if (!this.crisisCard) return;
    this.crisisCard.classList.remove('visible');
    this.crisisCard.setAttribute('aria-hidden', 'true');
  }
}

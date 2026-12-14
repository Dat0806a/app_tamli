/**
 * LuckyDream - AI Voice Companion
 * Home Screen Controller, Multi-Character Dynamic Theming & Real-Time AI Voice Loop
 */

import { SpeechBubbleController } from './src/client/speechBubble.js';
import { SpeechInputController } from './src/client/speechInput.js';
import { SpeechOutputController, LOCKED_CLIENT_VOICES } from './src/client/speechOutput.js';
import { ConsentSafetyUI } from './src/client/consentSafetyUI.js';
import { VoiceStateMachine, STATES } from './src/client/voiceStateMachine.js';

document.addEventListener('DOMContentLoaded', () => {
  // ==========================================================================
  // 1. CHARACTER METADATA & IMMUTABLE GEMINI VOICE CONFIGURATION
  // ==========================================================================
  const CHARACTERS = Object.freeze({
    star: Object.freeze({
      id: 'star',
      name: 'Ngôi Sao',
      title: 'Thần Hộ Mệnh Giấc Mơ',
      badgeText: '⭐ Tươi vui & Ngọt ngào',
      headerRole: 'Thần Hộ Mệnh',
      video: 'bg.mp4',
      poster: 'bg_poster.jpg',
      thumb: 'thumb_star.jpg',
      voiceId: LOCKED_CLIENT_VOICES.star,
      voicePitch: 1.0,
      voiceTone: 'warm'
    }),
    female: Object.freeze({
      id: 'female',
      name: 'An Nhiên',
      title: 'Nhân vật Nữ',
      badgeText: '🌸 Dịu dàng & Vỗ về',
      headerRole: 'An Nhiên • Lắng Nghe',
      video: 'bg2.mp4',
      poster: 'poster_female.jpg',
      thumb: 'thumb_female.jpg',
      voiceId: LOCKED_CLIENT_VOICES.female,
      voicePitch: 1.0,
      voiceTone: 'warm'
    }),
    male: Object.freeze({
      id: 'male',
      name: 'Minh Triết',
      title: 'Nhân vật Nam',
      badgeText: '🌿 Điềm tĩnh & Vững vàng',
      headerRole: 'Minh Triết • Thấu Hiểu',
      video: 'bg1.mp4',
      poster: 'poster_male.jpg',
      thumb: 'thumb_male.jpg',
      voiceId: LOCKED_CLIENT_VOICES.male,
      voicePitch: 1.0,
      voiceTone: 'calm'
    })
  });

  const SETTINGS_STORAGE_KEY = 'luckydream_settings_v1';

  // State Management
  let activeCharacterId = 'star';
  let selectedModalCharId = 'star';
  let voiceStateMachine = null;
  let isVideoTransitioning = false;
  let currentVideoSrc = 'bg.mp4';
  let lastSwapTime = 0;
  const DISSOLVE_MS = 750;
  const LEAD_TIME = 1.6;
  const MIN_PLAY_DURATION_BEFORE_SWAP = 2.0;

  // DOM Elements - Video & Core
  const videoA = document.getElementById('bgVideoA');
  const videoB = document.getElementById('bgVideoB');
  let activeVideo = videoA;
  let standbyVideo = videoB;

  const micBtn = document.getElementById('micBtn');
  const micWrapper = document.querySelector('.mic-wrapper');
  const statusCaption = document.getElementById('statusCaption');
  const endSessionBtn = document.getElementById('endSessionBtn');

  const userSpeechBubble = document.getElementById('userSpeechBubble');
  const userSpeechText = document.getElementById('userSpeechText');
  const speechBubble = document.getElementById('speechBubble');
  const speechText = document.getElementById('speechText');
  const bubbleSpeakerName = document.getElementById('bubbleSpeakerName');

  // Header Elements
  const headerLogoBox = document.getElementById('headerLogoBox');

  // Modals & Triggers
  const btnSettings = document.getElementById('btnSettings');
  const btnNotifications = document.getElementById('btnNotifications');
  const settingsModal = document.getElementById('settingsModal');
  const notifModal = document.getElementById('notifModal');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const closeNotifBtn = document.getElementById('closeNotifBtn');
  const notifBadge = document.getElementById('notifBadge');

  // Character Selection Modal & Quick Controls
  const characterSelectModal = document.getElementById('characterSelectModal');
  const charModalBackdrop = document.getElementById('charModalBackdrop');
  const closeCharModalBtn = document.getElementById('closeCharModalBtn');
  const charCardsList = document.getElementById('charCardsList');
  const charActiveGlider = document.getElementById('charActiveGlider');
  const confirmCharacterBtn = document.getElementById('confirmCharacterBtn');
  const confirmBtnText = document.getElementById('confirmBtnText');
  const btnOpenCharPicker = document.getElementById('btnOpenCharPicker');
  const settingCompanionDesc = document.getElementById('settingCompanionDesc');
  const charToast = document.getElementById('charToast');

  // Settings Controls
  const toggleAmbientSound = document.getElementById('toggleAmbientSound');
  const voiceToneSelect = document.getElementById('voiceToneSelect');
  const voiceSpeedRange = document.getElementById('voiceSpeedRange');
  const speedDesc = document.getElementById('speedDesc');
  const toggleHaptics = document.getElementById('toggleHaptics');
  const btnClearSessionMemory = document.getElementById('btnClearSessionMemory');

  // Web Audio & Timers
  let audioCtx = null;
  let ambientOsc = null;
  let ambientGain = null;
  let ambientStopTimer = null;
  let isAmbientPlaying = false;
  let toastTimer = null;

  /* ==========================================================================
     2. Dreamy Sound Effects & Ambient Generator (Leak-free Web Audio API)
     ========================================================================== */
  function initAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playDreamChime(type = 'open') {
    try {
      initAudioContext();
      if (!audioCtx) return;

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      const now = audioCtx.currentTime;

      if (type === 'start') {
        osc.frequency.setValueAtTime(659.25, now);
        osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.35);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      } else if (type === 'end') {
        osc.frequency.setValueAtTime(783.99, now);
        osc.frequency.exponentialRampToValueAtTime(523.25, now + 0.4);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      } else {
        osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      }

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.7);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      };
    } catch {
      // Audio not permitted or not supported
    }
  }

  function startAmbientHum() {
    if (!toggleAmbientSound?.checked || isAmbientPlaying) return;
    try {
      initAudioContext();
      if (!audioCtx) return;

      clearTimeout(ambientStopTimer);
      if (ambientOsc) {
        try {
          ambientOsc.stop();
          ambientOsc.disconnect();
        } catch {
          // Ignore
        }
        ambientOsc = null;
      }
      if (ambientGain) {
        try {
          ambientGain.disconnect();
        } catch {
          // Ignore
        }
        ambientGain = null;
      }

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.value = 174; // 174 Hz ambient drone
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.015, audioCtx.currentTime + 3);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();

      ambientOsc = osc;
      ambientGain = gain;
      isAmbientPlaying = true;
    } catch {
      // Audio context policy
    }
  }

  function stopAmbientHum() {
    clearTimeout(ambientStopTimer);
    if (!ambientGain || !audioCtx) {
      isAmbientPlaying = false;
      return;
    }
    try {
      const now = audioCtx.currentTime;
      ambientGain.gain.cancelScheduledValues(now);
      ambientGain.gain.setValueAtTime(Math.max(ambientGain.gain.value, 0.0001), now);
      ambientGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);

      const oscToStop = ambientOsc;
      const gainToDisconnect = ambientGain;
      ambientOsc = null;
      ambientGain = null;
      isAmbientPlaying = false;

      ambientStopTimer = setTimeout(() => {
        try {
          oscToStop?.stop();
          oscToStop?.disconnect();
          gainToDisconnect?.disconnect();
        } catch {
          // Ignore
        }
      }, 850);
    } catch {
      isAmbientPlaying = false;
    }
  }

  function triggerHaptic(duration = 20) {
    if (toggleHaptics?.checked && 'vibrate' in navigator) {
      try {
        navigator.vibrate(duration);
      } catch {
        // Unsupported
      }
    }
  }

  /* ==========================================================================
     3. Seamless Dual-Buffer Background Video Engine
     ========================================================================== */
  function initSeamlessBackgroundVideo() {
    if (!videoA && !videoB) return;
    if (videoA && !videoB) {
      videoA.muted = true;
      videoA.loop = true;
      videoA.play().catch(() => {});
      return;
    }

    [videoA, videoB].forEach((vid) => {
      vid.muted = true;
      vid.defaultMuted = true;
      vid.playsInline = true;
      vid.setAttribute('playsinline', '');
      vid.setAttribute('webkit-playsinline', '');
      vid.setAttribute('x5-playsinline', '');
      vid.loop = false;
      vid.preload = 'auto';
    });

    videoA.className = 'bg-video visible-base';
    videoB.className = 'bg-video standby-ready';

    const unlockAutoplay = () => {
      if (activeVideo && activeVideo.paused) {
        activeVideo.play().catch(() => {});
      }
      document.removeEventListener('click', unlockAutoplay);
      document.removeEventListener('touchstart', unlockAutoplay);
      document.removeEventListener('keydown', unlockAutoplay);
    };

    const startPlayback = (vid) => {
      vid.muted = true;
      const playPromise = vid.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          document.addEventListener('click', unlockAutoplay, { once: true });
          document.addEventListener('touchstart', unlockAutoplay, { once: true });
          document.addEventListener('keydown', unlockAutoplay, { once: true });
        });
      }
    };

    const primeStandbyBuffer = (targetStandby) => {
      try {
        targetStandby.pause();
        targetStandby.currentTime = 0;
      } catch {
        // Safe catch
      }
    };

    const executeSeamlessHandover = () => {
      if (isVideoTransitioning) return;

      const now = performance.now();
      if (now - lastSwapTime < MIN_PLAY_DURATION_BEFORE_SWAP * 1000) {
        return;
      }

      isVideoTransitioning = true;
      lastSwapTime = now;

      const outgoing = activeVideo;
      const incoming = standbyVideo;

      incoming.className = 'bg-video standby-ready';
      incoming.currentTime = 0;

      const playPromise = incoming.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {});
      }

      let hasStartedFade = false;
      const beginDissolve = () => {
        if (hasStartedFade) return;
        hasStartedFade = true;

        incoming.classList.add('fade-in');

        setTimeout(() => {
          incoming.className = 'bg-video visible-base';
          outgoing.className = 'bg-video standby-ready';
          primeStandbyBuffer(outgoing);

          activeVideo = incoming;
          standbyVideo = outgoing;
          isVideoTransitioning = false;
        }, DISSOLVE_MS + 50);
      };

      if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
        incoming.requestVideoFrameCallback(beginDissolve);
      } else {
        requestAnimationFrame(() => {
          requestAnimationFrame(beginDissolve);
        });
      }
    };

    const checkNearEnd = (currentTime, duration) => {
      if (!duration || isNaN(duration) || duration <= 0) return;
      const timeLeft = duration - currentTime;
      if (timeLeft <= LEAD_TIME && !isVideoTransitioning) {
        executeSeamlessHandover();
      }
    };

    const attachFrameMonitor = (vid) => {
      if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
        const onFrame = (now, metadata) => {
          if (vid === activeVideo) {
            checkNearEnd(metadata.mediaTime, vid.duration);
            if (!vid.paused && !vid.ended) {
              vid.requestVideoFrameCallback(onFrame);
            }
          }
        };
        vid.requestVideoFrameCallback(onFrame);
      }
    };

    const hasRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    const monitorLoop = () => {
      if (!document.hidden && activeVideo && !activeVideo.paused) {
        checkNearEnd(activeVideo.currentTime, activeVideo.duration);
      }
      if (!hasRvfc) {
        requestAnimationFrame(monitorLoop);
      }
    };

    [videoA, videoB].forEach((v) => {
      v.addEventListener('play', () => attachFrameMonitor(v));
      v.addEventListener('timeupdate', () => {
        if (v === activeVideo) checkNearEnd(v.currentTime, v.duration);
      });
      v.addEventListener('ended', () => {
        if (v === activeVideo && !isVideoTransitioning) {
          executeSeamlessHandover();
        }
      });
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && activeVideo && activeVideo.paused) {
        activeVideo.play().catch(() => {});
      }
    });

    primeStandbyBuffer(videoB);
    startPlayback(videoA);
    if (!hasRvfc) {
      requestAnimationFrame(monitorLoop);
    }
  }

  /* ==========================================================================
     4. Dynamic Video Cross-Dissolve Swapper (On Character Switch)
     ========================================================================== */
  function switchBackgroundVideo(targetSrc, targetPoster) {
    if (!activeVideo || !standbyVideo) return;
    if (currentVideoSrc === targetSrc) return;

    isVideoTransitioning = true;

    standbyVideo.className = 'bg-video standby-ready';
    if (targetPoster) standbyVideo.poster = targetPoster;
    standbyVideo.src = targetSrc;
    standbyVideo.currentTime = 0;
    standbyVideo.muted = true;
    standbyVideo.load();

    let hasSwitched = false;
    const finalizeSwitch = () => {
      if (hasSwitched) return;
      hasSwitched = true;

      standbyVideo.classList.add('fade-in');

      setTimeout(() => {
        standbyVideo.className = 'bg-video visible-base';
        activeVideo.className = 'bg-video standby-ready';
        activeVideo.pause();

        activeVideo.src = targetSrc;
        if (targetPoster) activeVideo.poster = targetPoster;
        activeVideo.currentTime = 0;
        activeVideo.load();

        const temp = activeVideo;
        activeVideo = standbyVideo;
        standbyVideo = temp;

        currentVideoSrc = targetSrc;
        isVideoTransitioning = false;
        lastSwapTime = performance.now();
      }, DISSOLVE_MS + 60);
    };

    const onCanPlay = () => {
      standbyVideo.removeEventListener('canplay', onCanPlay);
      const playPromise = standbyVideo.play();
      if (playPromise !== undefined) {
        playPromise.then(() => finalizeSwitch()).catch(() => finalizeSwitch());
      } else {
        finalizeSwitch();
      }
    };

    standbyVideo.addEventListener('canplay', onCanPlay);

    setTimeout(() => {
      if (!hasSwitched) onCanPlay();
    }, 1100);
  }

  /* ==========================================================================
     5. Multi-Character Dynamic Theming & Selection System
     ========================================================================== */
  function showToast(message) {
    if (!charToast) return;
    charToast.textContent = message;
    charToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      charToast.classList.remove('show');
    }, 3200);
  }

  function positionGliderToCard(targetCard, animate = true) {
    if (!charActiveGlider || !charCardsList || !targetCard) return;

    const width = targetCard.offsetWidth;
    const height = targetCard.offsetHeight;
    if (!width || !height) return;

    if (!animate) {
      charActiveGlider.classList.add('no-transition');
    } else {
      charActiveGlider.classList.remove('no-transition');
    }

    charActiveGlider.style.width = `${width}px`;
    charActiveGlider.style.height = `${height}px`;
    charActiveGlider.style.transform = `translate3d(${targetCard.offsetLeft}px, ${targetCard.offsetTop}px, 0)`;
    charActiveGlider.style.opacity = '1';

    if (!animate) {
      void charActiveGlider.offsetWidth;
      charActiveGlider.classList.remove('no-transition');
    }
  }

  function applyCharacter(charId, saveToStorage = true, triggerVideo = true, syncVoicePreset = true) {
    if (!CHARACTERS[charId]) return;
    const isCharacterSwitch = activeCharacterId !== charId;
    const char = CHARACTERS[charId];
    activeCharacterId = charId;
    selectedModalCharId = charId;

    if (isCharacterSwitch) {
      if (voiceStateMachine) {
        voiceStateMachine.handleCharacterSwitch();
      } else {
        speechOutput?.cancelForCharacterSwitch();
      }
    }

    if (saveToStorage) {
      localStorage.setItem('luckydream_selected_character', charId);
    }

    document.body.classList.remove('theme-star', 'theme-female', 'theme-male');
    document.body.classList.add(`theme-${charId}`);

    if (triggerVideo) {
      switchBackgroundVideo(char.video, char.poster);
    }

    if (bubbleSpeakerName) {
      bubbleSpeakerName.textContent = char.name;
    }

    if (settingCompanionDesc) {
      settingCompanionDesc.textContent = `Đang chọn: ${char.name}`;
    }
    document.querySelectorAll('.settings-char-card').forEach((card) => {
      const match = card.getAttribute('data-char') === charId;
      card.classList.toggle('active', match);
      card.setAttribute('aria-pressed', match ? 'true' : 'false');
    });

    highlightModalCard(charId, false);

    if (voiceToneSelect) {
      voiceToneSelect.value = char.voiceTone;
      voiceToneSelect.disabled = true;
      voiceToneSelect.title = `Giọng nói của ${char.name} được cố định (${char.voiceId})`;
    }
    if (voiceSpeedRange) {
      voiceSpeedRange.value = '1.0';
      voiceSpeedRange.disabled = true;
      voiceSpeedRange.title = `Tốc độ giọng nói của ${char.name} được giữ chuẩn tự nhiên (1.0x)`;
      if (speedDesc) speedDesc.textContent = formatSpeedLabel('1.0');
    }
  }

  function highlightModalCard(charId, animateGlider = true) {
    if (!CHARACTERS[charId]) return;
    selectedModalCharId = charId;
    const char = CHARACTERS[charId];

    if (characterSelectModal) {
      characterSelectModal.setAttribute('data-preview-char', charId);
    }

    let matchedCard = null;
    document.querySelectorAll('.char-select-card').forEach((card) => {
      const isMatch = card.getAttribute('data-char') === charId;
      card.classList.toggle('active', isMatch);
      card.setAttribute('aria-checked', isMatch ? 'true' : 'false');
      if (isMatch) matchedCard = card;
    });

    if (confirmBtnText && char) {
      confirmBtnText.textContent = `Bắt đầu cùng ${char.name}`;
    }

    if (matchedCard) {
      requestAnimationFrame(() => {
        positionGliderToCard(matchedCard, animateGlider);
      });
    }
  }

  function openCharacterModal(isFirstVisit = false) {
    if (!characterSelectModal) return;
    if (isFirstVisit) {
      if (closeCharModalBtn) closeCharModalBtn.classList.add('hidden');
    } else {
      if (closeCharModalBtn) closeCharModalBtn.classList.remove('hidden');
    }

    highlightModalCard(activeCharacterId, false);
    characterSelectModal.classList.add('open');
    characterSelectModal.setAttribute('aria-hidden', 'false');

    const activeCard = document.querySelector(`.char-select-card[data-char="${activeCharacterId}"]`);
    if (activeCard) {
      requestAnimationFrame(() => positionGliderToCard(activeCard, false));
      setTimeout(() => positionGliderToCard(activeCard, false), 120);
    }

    playDreamChime('open');
    triggerHaptic(15);
  }

  function closeCharacterModal() {
    if (!characterSelectModal) return;
    characterSelectModal.classList.remove('open');
    characterSelectModal.setAttribute('aria-hidden', 'true');
    playDreamChime();
  }

  const charCards = Array.from(document.querySelectorAll('.char-select-card'));
  charCards.forEach((card, index) => {
    const selectThisCard = () => {
      const charId = card.getAttribute('data-char');
      if (!charId) return;
      highlightModalCard(charId, true);
      playDreamChime();
      triggerHaptic(12);
    };

    card.addEventListener('click', selectThisCard);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectThisCard();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        const nextCard = charCards[(index + 1) % charCards.length];
        nextCard.focus();
        const nextId = nextCard.getAttribute('data-char');
        if (nextId) highlightModalCard(nextId, true);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        const prevCard = charCards[(index - 1 + charCards.length) % charCards.length];
        prevCard.focus();
        const prevId = prevCard.getAttribute('data-char');
        if (prevId) highlightModalCard(prevId, true);
      }
    });
  });

  if (charCardsList && 'ResizeObserver' in window) {
    const gliderObserver = new ResizeObserver(() => {
      if (characterSelectModal && characterSelectModal.classList.contains('open')) {
        const currentCard = document.querySelector(`.char-select-card[data-char="${selectedModalCharId}"]`);
        if (currentCard) positionGliderToCard(currentCard, false);
      }
    });
    gliderObserver.observe(charCardsList);
  }

  window.addEventListener('resize', () => {
    if (characterSelectModal && characterSelectModal.classList.contains('open')) {
      const currentCard = document.querySelector(`.char-select-card[data-char="${selectedModalCharId}"]`);
      if (currentCard) positionGliderToCard(currentCard, false);
    }
  });

  if (confirmCharacterBtn) {
    confirmCharacterBtn.addEventListener('click', () => {
      const char = CHARACTERS[selectedModalCharId];
      applyCharacter(selectedModalCharId, true, true, true);
      closeCharacterModal();
      showToast(`✨ Đã kết nối cùng ${char.name}`);
      playDreamChime('start');
      triggerHaptic([20, 40, 20]);
    });
  }

  if (closeCharModalBtn) {
    closeCharModalBtn.addEventListener('click', closeCharacterModal);
  }
  if (charModalBackdrop) {
    charModalBackdrop.addEventListener('click', () => {
      const isSaved = localStorage.getItem('luckydream_selected_character');
      if (isSaved) closeCharacterModal();
    });
  }

  document.querySelectorAll('.settings-char-card').forEach((card) => {
    card.addEventListener('click', () => {
      const charId = card.getAttribute('data-char');
      if (charId === activeCharacterId) return;
      const char = CHARACTERS[charId];
      applyCharacter(charId, true, true, true);
      showToast(`✨ Đã chuyển sang bạn đồng hành: ${char.name}`);
      playDreamChime('start');
      triggerHaptic(25);
    });
  });

  if (btnOpenCharPicker) {
    btnOpenCharPicker.addEventListener('click', () => {
      closeModal(settingsModal);
      setTimeout(() => openCharacterModal(false), 200);
    });
  }

  if (headerLogoBox) {
    headerLogoBox.addEventListener('click', () => openCharacterModal(false));
    headerLogoBox.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCharacterModal(false);
      }
    });
  }

  /* ==========================================================================
     6. Real-Time AI Voice Conversation Engine
     ========================================================================== */
  const bubbleController = new SpeechBubbleController({
    userBubble: userSpeechBubble,
    userTextEl: userSpeechText,
    aiBubble: speechBubble,
    aiTextEl: speechText,
    aiSpeakerEl: bubbleSpeakerName
  });

  const consentSafetyUI = new ConsentSafetyUI({
    consentModal: document.getElementById('voiceConsentModal'),
    acceptBtn: document.getElementById('acceptConsentBtn'),
    declineBtn: document.getElementById('declineConsentBtn'),
    closeConsentBtn: document.getElementById('closeConsentBtn'),
    crisisCard: document.getElementById('crisisSupportCard'),
    crisisTitleEl: document.getElementById('crisisTitle'),
    crisisGuidanceEl: document.getElementById('crisisGuidance'),
    crisisResourcesEl: document.getElementById('crisisResourcesList'),
    closeCrisisBtn: document.getElementById('closeCrisisCardBtn')
  });

  const speechOutput = new SpeechOutputController({
    getAudioContext: initAudioContext
  });

  const speechInput = new SpeechInputController({
    onInterimTranscript: (text) => {
      if (voiceStateMachine?.getState() === STATES.LISTENING) {
        bubbleController.showUserInterim(text);
      }
    },
    onFinalTurn: (transcript) => {
      voiceStateMachine?.handleFinalUserTranscript(transcript);
    },
    onBargeIn: () => {
      voiceStateMachine?.interruptAndListen();
    },
    onError: (err) => {
      voiceStateMachine?.handleInputError(err);
    }
  });

  voiceStateMachine = new VoiceStateMachine({
    micBtn,
    micWrapper,
    statusCaption,
    endSessionBtn,
    getActiveCharacter: () => CHARACTERS[activeCharacterId] || CHARACTERS.star,
    getVoicePreferences: () => {
      const char = CHARACTERS[activeCharacterId] || CHARACTERS.star;
      return {
        tone: char.voiceTone,
        rate: 1.0,
        voiceId: char.voiceId
      };
    },
    bubbles: bubbleController,
    speechInput,
    speechOutput,
    consentSafetyUI,
    playDreamChime,
    triggerHaptic,
    initAudioContext,
    startAmbientHum,
    stopAmbientHum,
    showToast
  });

  micBtn.addEventListener('click', (e) => {
    e.preventDefault();
    voiceStateMachine.handleMicButtonPress();
  });

  endSessionBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    voiceStateMachine.endSession();
  });

  /* ==========================================================================
     7. Settings Persistence & Notifications Modals
     ========================================================================== */
  function formatSpeedLabel(val) {
    const num = Number(val);
    if (num <= 0.75) return `Chậm rãi (${val}x)`;
    if (num <= 0.95) return `Thư thả (${val}x)`;
    if (num <= 1.05) return `Tự nhiên (${val}x)`;
    return `Nhanh nhẹn (${val}x)`;
  }

  function saveUserSettings() {
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({
          ambientSound: Boolean(toggleAmbientSound?.checked),
          voiceTone: voiceToneSelect?.value || 'warm',
          voiceSpeed: voiceSpeedRange?.value || '0.9',
          haptics: Boolean(toggleHaptics?.checked)
        })
      );
    } catch {
      // Ignore storage error
    }
  }

  function loadUserSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (typeof saved.ambientSound === 'boolean' && toggleAmbientSound) {
        toggleAmbientSound.checked = saved.ambientSound;
      }
      if (saved.voiceTone && voiceToneSelect) {
        voiceToneSelect.value = saved.voiceTone;
      }
      if (saved.voiceSpeed && voiceSpeedRange) {
        voiceSpeedRange.value = saved.voiceSpeed;
        if (speedDesc) speedDesc.textContent = formatSpeedLabel(saved.voiceSpeed);
      }
      if (typeof saved.haptics === 'boolean' && toggleHaptics) {
        toggleHaptics.checked = saved.haptics;
      }
      return true;
    } catch {
      return false;
    }
  }

  function openModal(modal) {
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    playDreamChime();
    triggerHaptic(15);
  }

  function closeModal(modal) {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  btnSettings.addEventListener('click', () => openModal(settingsModal));
  closeSettingsBtn.addEventListener('click', () => closeModal(settingsModal));
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) closeModal(settingsModal);
  });

  btnNotifications.addEventListener('click', () => {
    openModal(notifModal);
    if (notifBadge) notifBadge.classList.add('hidden');
  });
  closeNotifBtn.addEventListener('click', () => closeModal(notifModal));
  notifModal.addEventListener('click', (e) => {
    if (e.target === notifModal) closeModal(notifModal);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(settingsModal);
      closeModal(notifModal);
      const isSaved = localStorage.getItem('luckydream_selected_character');
      if (isSaved) closeCharacterModal();
    }
  });

  voiceSpeedRange?.addEventListener('input', (e) => {
    if (speedDesc) speedDesc.textContent = formatSpeedLabel(e.target.value);
    saveUserSettings();
  });

  voiceToneSelect?.addEventListener('change', saveUserSettings);
  toggleHaptics?.addEventListener('change', saveUserSettings);

  toggleAmbientSound?.addEventListener('change', (e) => {
    saveUserSettings();
    if (e.target.checked) {
      if (voiceStateMachine.getState() !== STATES.IDLE) startAmbientHum();
    } else {
      stopAmbientHum();
    }
  });

  btnClearSessionMemory?.addEventListener('click', async () => {
    await voiceStateMachine.clearMemory();
    bubbleController.hideAllImmediately();
    consentSafetyUI.hideCrisisCard();
    showToast('Đã xóa lịch sử trò chuyện trong phiên hiện tại.');
  });

  /* ==========================================================================
     8. Initialization, Cleanup & Onboarding Dispatcher
     ========================================================================== */
  initSeamlessBackgroundVideo();
  const hasSavedSettings = loadUserSettings();

  const savedChar = localStorage.getItem('luckydream_selected_character');
  if (savedChar && CHARACTERS[savedChar]) {
    applyCharacter(savedChar, false, false, !hasSavedSettings);
    if (savedChar !== 'star') {
      switchBackgroundVideo(CHARACTERS[savedChar].video, CHARACTERS[savedChar].poster);
    }
  } else {
    applyCharacter('star', false, false, !hasSavedSettings);
    setTimeout(() => {
      openCharacterModal(true);
    }, 450);
  }

  const adjustViewport = () => {
    const vh = window.innerHeight * 0.01;
    document.documentElement.style.setProperty('--vh', `${vh}px`);
  };
  window.addEventListener('resize', adjustViewport);
  window.addEventListener('orientationchange', adjustViewport);
  adjustViewport();

  window.addEventListener('pagehide', () => {
    voiceStateMachine.endSession();
  });
});

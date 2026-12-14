/**
 * Voice Input, Automatic Turn Detection, Hardware AEC & Barge-In VAD Controller
 */

export class SpeechInputController {
  constructor({
    onInterimTranscript,
    onFinalTurn,
    onBargeIn,
    onError
  }) {
    this.onInterimTranscript = onInterimTranscript;
    this.onFinalTurn = onFinalTurn;
    this.onBargeIn = onBargeIn;
    this.onError = onError;

    this.mediaStream = null;
    this.vadAudioCtx = null;
    this.analyser = null;
    this.vadInterval = null;

    this.recognition = null;
    this.mode = 'idle'; // 'idle' | 'listening' | 'barge_in_watch'
    this.finalBuffer = '';
    this.interimBuffer = '';
    this.endOfSpeechTimer = null;
    this.restartTimer = null;
    this.lastSpeechAt = 0;

    // Echo-cancellation & barge-in calibration
    this.bargeInWatchStartAt = 0;
    this.consecutiveVoiceFrames = 0;
  }

  isSupported() {
    const hasMicApi = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const hasStt = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    return { hasMicApi, hasStt, ok: hasMicApi && hasStt };
  }

  async acquireMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('Trình duyệt của bạn chưa hỗ trợ truy cập microphone.');
      err.code = 'MIC_UNSUPPORTED';
      throw err;
    }

    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      const err = new Error('Cần kết nối HTTPS hoặc localhost để sử dụng microphone.');
      err.code = 'INSECURE_CONTEXT';
      throw err;
    }

    if (this.mediaStream && this.mediaStream.getAudioTracks().some((t) => t.readyState === 'live')) {
      return this.mediaStream;
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
          channelCount: 1
        }
      });
    } catch (err) {
      const mapped = new Error(
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Bạn chưa cấp quyền sử dụng microphone. Hãy bật quyền micro trên trình duyệt rồi thử lại.'
          : err?.name === 'NotFoundError'
          ? 'Không tìm thấy thiết bị microphone nào trên máy.'
          : 'Không thể khởi động microphone. Vui lòng kiểm tra thiết bị âm thanh.'
      );
      mapped.code = err?.name || 'MIC_ERROR';
      throw mapped;
    }

    this._setupVadMonitor();
    return this.mediaStream;
  }

  _setupVadMonitor() {
    if (!this.mediaStream) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    try {
      if (!this.vadAudioCtx) {
        this.vadAudioCtx = new AudioContextClass();
      }
      if (this.vadAudioCtx.state === 'suspended') {
        this.vadAudioCtx.resume().catch(() => {});
      }

      const source = this.vadAudioCtx.createMediaStreamSource(this.mediaStream);
      this.analyser = this.vadAudioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.4;
      source.connect(this.analyser);
    } catch {
      this.analyser = null;
    }
  }

  _measureMicRms() {
    if (!this.analyser) return 0;
    const data = new Float32Array(this.analyser.fftSize);
    if (typeof this.analyser.getFloatTimeDomainData === 'function') {
      this.analyser.getFloatTimeDomainData(data);
    } else {
      const bytes = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(bytes);
      for (let i = 0; i < bytes.length; i += 1) {
        data[i] = (bytes[i] - 128) / 128;
      }
    }

    let sumSq = 0;
    for (let i = 0; i < data.length; i += 1) {
      sumSq += data[i] * data[i];
    }
    return Math.sqrt(sumSq / data.length);
  }

  startBargeInWatch() {
    this.stopRecognitionOnly();
    this.mode = 'barge_in_watch';
    this.bargeInWatchStartAt = performance.now();
    this.consecutiveVoiceFrames = 0;

    clearInterval(this.vadInterval);
    this.vadInterval = setInterval(() => {
      if (this.mode !== 'barge_in_watch') return;

      // AEC warm-up guard (500ms) so initial AI speaker onset never self-interrupts
      if (performance.now() - this.bargeInWatchStartAt < 500) return;

      const rms = this._measureMicRms();
      if (rms > 0.065) {
        this.consecutiveVoiceFrames += 1;
        // ~220ms sustained user vocal energy (11 ticks * 20ms)
        if (this.consecutiveVoiceFrames >= 11) {
          this.stopBargeInWatch();
          this.onBargeIn?.();
        }
      } else {
        this.consecutiveVoiceFrames = Math.max(0, this.consecutiveVoiceFrames - 1);
      }
    }, 20);
  }

  stopBargeInWatch() {
    clearInterval(this.vadInterval);
    this.vadInterval = null;
    this.consecutiveVoiceFrames = 0;
    if (this.mode === 'barge_in_watch') {
      this.mode = 'idle';
    }
  }

  startListening() {
    this.stopBargeInWatch();
    clearTimeout(this.endOfSpeechTimer);
    clearTimeout(this.restartTimer);

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      const err = new Error('Trình duyệt hiện tại chưa hỗ trợ nhận diện giọng nói tiếng Việt. Vui lòng dùng Chrome hoặc Edge.');
      err.code = 'STT_UNSUPPORTED';
      this.onError?.(err);
      return false;
    }

    this.mode = 'listening';
    this.finalBuffer = '';
    this.interimBuffer = '';
    this.lastSpeechAt = 0;

    this._launchRecognition(SpeechRecognition);
    return true;
  }

  _launchRecognition(SpeechRecognition) {
    if (this.mode !== 'listening') return;

    this.stopRecognitionOnly();

    const recognition = new SpeechRecognition();
    recognition.lang = 'vi-VN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (this.mode !== 'listening') return;

      let latestFinal = '';
      let latestInterim = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = String(res[0]?.transcript || '');
        if (res.isFinal) {
          latestFinal += `${text} `;
        } else {
          latestInterim += text;
        }
      }

      if (latestFinal.trim()) {
        this.finalBuffer = `${this.finalBuffer} ${latestFinal}`.replace(/\s+/g, ' ').trim();
      }
      this.interimBuffer = latestInterim.replace(/\s+/g, ' ').trim();

      const combined = `${this.finalBuffer} ${this.interimBuffer}`.replace(/\s+/g, ' ').trim();
      if (combined) {
        this.lastSpeechAt = performance.now();
        this.onInterimTranscript?.(combined);
        this._scheduleAutoEndOfTurn(Boolean(latestFinal.trim() && !this.interimBuffer));
      }
    };

    recognition.onspeechend = () => {
      if (this.mode !== 'listening') return;
      const combined = `${this.finalBuffer} ${this.interimBuffer}`.replace(/\s+/g, ' ').trim();
      if (combined) {
        this._scheduleAutoEndOfTurn(true, 650);
      }
    };

    recognition.onerror = (event) => {
      if (this.mode !== 'listening') return;
      const code = event?.error || 'unknown';

      if (code === 'no-speech' || code === 'aborted') {
        return;
      }

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        const err = new Error('Quyền sử dụng microphone bị từ chối.');
        err.code = 'not-allowed';
        this.stopAll();
        this.onError?.(err);
        return;
      }

      if (code === 'audio-capture') {
        // On some mobile browsers, holding getUserMedia blocks SpeechRecognition; release extra stream and retry once
        if (this.mediaStream) {
          this.releaseMicrophoneStreamOnly();
          this.restartTimer = setTimeout(() => this._launchRecognition(SpeechRecognition), 250);
          return;
        }
        const err = new Error('Không thể thu âm từ microphone.');
        err.code = 'audio-capture';
        this.stopAll();
        this.onError?.(err);
        return;
      }

      if (code === 'network') {
        const err = new Error('Lỗi mạng khi nhận diện giọng nói.');
        err.code = 'network';
        this.stopRecognitionOnly();
        this.onError?.(err);
      }
    };

    recognition.onend = () => {
      if (this.mode !== 'listening') return;

      const combined = `${this.finalBuffer} ${this.interimBuffer}`.replace(/\s+/g, ' ').trim();
      if (combined) {
        this._commitTurn();
        return;
      }

      // Automatically continue listening when nothing was spoken yet
      clearTimeout(this.restartTimer);
      this.restartTimer = setTimeout(() => {
        if (this.mode === 'listening') {
          this._launchRecognition(SpeechRecognition);
        }
      }, 180);
    };

    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      clearTimeout(this.restartTimer);
      this.restartTimer = setTimeout(() => {
        if (this.mode === 'listening') {
          this._launchRecognition(SpeechRecognition);
        }
      }, 300);
    }
  }

  _scheduleAutoEndOfTurn(isFinalized, customDelayMs) {
    clearTimeout(this.endOfSpeechTimer);
    const delay = customDelayMs ?? (isFinalized ? 1050 : 1650);
    this.endOfSpeechTimer = setTimeout(() => {
      if (this.mode !== 'listening') return;
      this._commitTurn();
    }, delay);
  }

  flushCurrentSpeechIfAny() {
    const combined = `${this.finalBuffer} ${this.interimBuffer}`.replace(/\s+/g, ' ').trim();
    if (!combined) return false;
    this._commitTurn();
    return true;
  }

  _commitTurn() {
    clearTimeout(this.endOfSpeechTimer);
    clearTimeout(this.restartTimer);
    const transcript = `${this.finalBuffer} ${this.interimBuffer}`.replace(/\s+/g, ' ').trim();
    this.mode = 'idle';
    this.finalBuffer = '';
    this.interimBuffer = '';
    this.stopRecognitionOnly();

    if (transcript) {
      this.onFinalTurn?.(transcript);
    }
  }

  stopRecognitionOnly() {
    clearTimeout(this.endOfSpeechTimer);
    clearTimeout(this.restartTimer);
    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onspeechend = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        if (typeof this.recognition.abort === 'function') {
          this.recognition.abort();
        } else {
          this.recognition.stop();
        }
      } catch {
        // Ignore stop errors
      }
      this.recognition = null;
    }
  }

  releaseMicrophoneStreamOnly() {
    clearInterval(this.vadInterval);
    this.vadInterval = null;
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      });
      this.mediaStream = null;
    }
    if (this.vadAudioCtx) {
      try {
        this.vadAudioCtx.close();
      } catch {
        // Ignore
      }
      this.vadAudioCtx = null;
    }
    this.analyser = null;
  }

  stopAll() {
    this.mode = 'idle';
    this.finalBuffer = '';
    this.interimBuffer = '';
    this.stopRecognitionOnly();
    this.stopBargeInWatch();
    this.releaseMicrophoneStreamOnly();
  }
}

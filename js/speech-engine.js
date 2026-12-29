// Speech Recognition (Web Speech API + lazy Whisper fallback) & Single-Queue Synchronized TTS Engine

import { PHONICS_SOUNDS, tokenizePhonics, extractTargetWord } from './syllables.js';

export const SPEEDS = Object.freeze([
  { id: 'slow', label: 'Slow', rate: 0.72 },
  { id: 'normal', label: 'Normal', rate: 0.92 },
  { id: 'fast', label: 'Fast', rate: 1.15 }
]);

export function formatSpokenLetter(ch) {
  const upper = String(ch || '').toUpperCase();
  return upper ? `${upper}.` : '';
}

export class SpeechEngine {
  constructor(callbacks = {}) {
    this.cb = callbacks;

    this.isEnabled = true;
    this.isRecognizing = false;
    this.isSpeaking = false;
    this.speechDetected = false;
    this.recognition = null;
    this.voices = [];
    this.audioPrimed = false;
    this.pausedForBackground = false;
    this.isIOS =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

    this.activeUtterance = null;
    this.playbackToken = 0;
    this.speechCooldownTimer = null;
    this.speechStepTimer = null;
    this.speechWatchdogTimer = null;
    this.recognitionRestartTimer = null;
    this.toggleResumeTimer = null;
    this.restartBackoffMs = 300;
    this.earconCtx = null;

    // Lazy-loaded Whisper fallback instance (null on Chrome/Safari/Edge)
    this.useWhisper = false;
    this.whisper = null;
    this.whisperLoadPromise = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.loadVoices();
      window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
    }
  }

  get whisperReady() {
    return Boolean(this.whisper?.ready);
  }

  primeAudio() {
    if (this.audioPrimed || typeof window === 'undefined') return;
    this.audioPrimed = true;
    try {
      if (!this.earconCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.earconCtx = new AC();
      }
      if (this.earconCtx?.state === 'suspended') {
        this.earconCtx.resume().catch(() => {});
      }
      if ('speechSynthesis' in window && !window.speechSynthesis.speaking) {
        const silent = new SpeechSynthesisUtterance('');
        silent.volume = 0;
        window.speechSynthesis.speak(silent);
      }
    } catch {}
  }

  handleVisibilityChange(hidden) {
    if (hidden) {
      if (this.isEnabled) {
        this.pausedForBackground = true;
        this.cancelSpeech();
        if (this.recognition) this.stopRecognition();
        this.whisper?.suspendMic();
      }
      return;
    }
    if (this.pausedForBackground && this.isEnabled) {
      this.pausedForBackground = false;
      if (this.useWhisper) {
        this.whisper?.resumeMicIfReady();
      } else if (this.isIOS) {
        this.cb.onListeningState?.('tap-to-start');
      } else if (this.recognition && !this.isRecognizing && !this.isSpeaking) {
        this.startRecognition();
      }
    }
  }

  loadVoices() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.voices = window.speechSynthesis.getVoices();
    }
  }

  getBestVoice() {
    if (!this.voices.length && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.voices = window.speechSynthesis.getVoices();
    }
    if (!this.voices.length) return null;

    const isEnglish = (v) => !v.lang || v.lang.toLowerCase().startsWith('en');

    // Prefer high-clarity local OS voices (zero network latency, exact onstart sync, offline)
    const localEnhanced = this.voices.find(
      (v) =>
        isEnglish(v) &&
        v.localService !== false &&
        (v.name.includes('(Enhanced)') || v.name.includes('(Premium)') || v.name.includes('Siri'))
    );
    if (localEnhanced) return localEnhanced;

    for (const name of ['Samantha', 'Ava', 'Allison', 'Karen', 'Moira', 'Daniel']) {
      const found = this.voices.find((v) => isEnglish(v) && v.localService !== false && v.name.includes(name));
      if (found) return found;
    }

    const anyLocalUs = this.voices.find((v) => v.localService !== false && (v.lang === 'en-US' || v.lang === 'en_US'));
    if (anyLocalUs) return anyLocalUs;

    const anyLocalEn = this.voices.find((v) => v.localService !== false && isEnglish(v));
    if (anyLocalEn) return anyLocalEn;

    return this.voices.find((v) => v.lang === 'en-US' || v.lang === 'en_US') || this.voices.find(isEnglish) || null;
  }

  playEarcon(type) {
    try {
      if (!this.earconCtx) {
        this.earconCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (this.earconCtx.state === 'suspended') {
        this.earconCtx.resume().catch(() => {});
      }
      const ctx = this.earconCtx;
      const playTone = (freq, startOffset, duration, peakGain = 0.09) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime + startOffset;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {}
        };
        osc.start(now);
        osc.stop(now + duration + 0.03);
      };

      if (type === 'match') {
        playTone(523.25, 0.00, 0.09, 0.09);
        playTone(659.25, 0.07, 0.09, 0.09);
        playTone(783.99, 0.14, 0.13, 0.10);
      } else if (type === 'toggle') {
        playTone(587.33, 0.00, 0.10, 0.09);
      } else if (type === 'repeat') {
        playTone(659.25, 0.00, 0.08, 0.09);
        playTone(783.99, 0.07, 0.13, 0.10);
      }
    } catch {}
  }

  clearSpeechTimers() {
    clearTimeout(this.speechCooldownTimer);
    clearTimeout(this.speechStepTimer);
    clearTimeout(this.speechWatchdogTimer);
    clearTimeout(this.recognitionRestartTimer);
    clearTimeout(this.toggleResumeTimer);
  }

  isTokenCurrent(token) {
    return token === this.playbackToken;
  }

  acquireLock() {
    const token = ++this.playbackToken;
    this.whisper?.invalidatePending();
    this.clearSpeechTimers();
    this.isSpeaking = true;
    this.speechDetected = false;
    this.activeUtterance = null;
    this.pauseRecognition();
    this.whisper?.suspendMic();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return token;
  }

  releaseLock(token) {
    if (token !== this.playbackToken) return;
    clearTimeout(this.speechWatchdogTimer);
    clearTimeout(this.speechStepTimer);
    this.activeUtterance = null;
    clearTimeout(this.speechCooldownTimer);

    // 750ms hardware echo cooldown prevents speaker tail / Bluetooth lag from re-triggering dictation
    this.speechCooldownTimer = setTimeout(() => {
      if (token !== this.playbackToken) return;
      this.isSpeaking = false;
      this.speechDetected = false;
      this.whisper?.resetBuffers();

      if (!this.isEnabled) return;
      if (this.useWhisper) {
        this.whisper?.resumeMicIfReady();
      } else if (this.recognition && !this.isRecognizing) {
        this.startRecognition();
      }
    }, 750);
  }

  cancelSpeech({ resumeListening = false } = {}) {
    const token = ++this.playbackToken;
    this.whisper?.invalidatePending();
    this.clearSpeechTimers();
    this.activeUtterance = null;
    this.isSpeaking = false;
    this.speechDetected = false;
    this.cb.onClearHighlights?.();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    if (resumeListening && this.isEnabled) {
      this.speechCooldownTimer = setTimeout(() => {
        if (token !== this.playbackToken || !this.isEnabled || this.isSpeaking) return;
        this.whisper?.resetBuffers();
        if (this.useWhisper) {
          this.whisper?.resumeMicIfReady();
        } else if (this.recognition && !this.isRecognizing) {
          this.startRecognition();
        }
      }, 180);
    }
  }

  runUtteranceQueue(steps, rate, existingToken = null) {
    const token = existingToken !== null && this.isTokenCurrent(existingToken)
      ? existingToken
      : this.acquireLock();

    this.cb.onClearHighlights?.();

    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !steps.length) {
      this.releaseLock(token);
      return token;
    }

    window.speechSynthesis.cancel();
    const chosenVoice = this.getBestVoice();

    const speakStep = (index) => {
      if (token !== this.playbackToken) return;
      if (index >= steps.length) {
        this.releaseLock(token);
        return;
      }

      const step = steps[index];
      const utterance = new SpeechSynthesisUtterance(step.text);
      this.activeUtterance = utterance;
      if (chosenVoice) utterance.voice = chosenVoice;
      utterance.lang = (chosenVoice?.lang || 'en-US').replace('_', '-');
      utterance.volume = 1.0;
      utterance.rate = step.rate || rate;
      utterance.pitch = 1.0;

      let stepDone = false;
      const advance = () => {
        if (stepDone || token !== this.playbackToken) return;
        stepDone = true;
        clearTimeout(this.speechWatchdogTimer);
        if (step.pauseAfterMs > 0) {
          this.speechStepTimer = setTimeout(() => speakStep(index + 1), step.pauseAfterMs);
        } else {
          speakStep(index + 1);
        }
      };

      utterance.onstart = () => {
        if (token !== this.playbackToken) return;
        this.isSpeaking = true;
        if (step.charIdx === 'all') {
          this.cb.onFlashAll?.(token);
        } else if (Array.isArray(step.charIndices)) {
          this.cb.onHighlightLetters?.(step.charIndices);
        } else if (typeof step.charIdx === 'number' && step.charIdx >= 0) {
          this.cb.onHighlightLetters?.([step.charIdx]);
        } else {
          this.cb.onClearHighlights?.();
        }
      };

      utterance.onend = advance;
      utterance.onerror = advance;

      const startedAt = Date.now();
      const maxCeilingMs = Math.max(8000, Math.round((step.text.length * 300) / utterance.rate) + 3000);
      const baseWait = Math.max(2400, Math.round((step.text.length * 200) / utterance.rate) + 1600);
      const armWatchdog = (ms) => {
        clearTimeout(this.speechWatchdogTimer);
        this.speechWatchdogTimer = setTimeout(() => {
          if (stepDone || token !== this.playbackToken) return;
          if (window.speechSynthesis.speaking && Date.now() - startedAt < maxCeilingMs) {
            armWatchdog(1000);
          } else {
            advance();
          }
        }, ms);
      };
      armWatchdog(baseWait);

      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    };

    speakStep(0);
    return token;
  }

  speakWord(word, { rate = 0.92, phonicsMode = false, token = null } = {}) {
    if (!word) {
      if (token !== null) this.releaseLock(token);
      return token;
    }

    const trimmed = word.trim();
    const steps = [];

    if (!phonicsMode) {
      const tokens = [];
      let charIdx = 0;
      for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (/[A-Za-z0-9]/.test(ch)) {
          const next = trimmed[i + 1] || '';
          tokens.push({ ch, charIdx: charIdx++, isEndOfSubword: next === ' ' || next === '-' });
        }
      }
      if (!tokens.length) {
        if (token !== null) this.releaseLock(token);
        return token;
      }
      steps.push({ text: `${trimmed} is spelled`, charIdx: -1, pauseAfterMs: 120 });
      for (const t of tokens) {
        steps.push({
          text: formatSpokenLetter(t.ch),
          charIdx: t.charIdx,
          pauseAfterMs: t.isEndOfSubword ? 240 : 40
        });
      }
      steps.push({ text: trimmed, charIdx: 'all', pauseAfterMs: 0 });
    } else {
      const units = tokenizePhonics(trimmed);
      if (!units.length) {
        if (token !== null) this.releaseLock(token);
        return token;
      }
      for (const u of units) {
        const letters = u.grapheme.toUpperCase().split('').join(' ');
        const text = u.silent ? `Silent ${letters}.` : `${letters} says ${u.sound}.`;
        steps.push({
          text,
          charIndices: u.charIndices,
          pauseAfterMs: u.isEndOfSubword ? 240 : 80
        });
      }
      steps.push({ text: trimmed, charIdx: 'all', pauseAfterMs: 0 });
    }

    return this.runUtteranceQueue(steps, rate, token);
  }

  speakPhonicsUnit(unit, { rate = 0.92 } = {}) {
    if (!unit) return;
    const letters = unit.grapheme.toUpperCase().split('').join(' ');
    const text = unit.silent ? `Silent ${letters}.` : `${letters} says ${unit.sound}.`;
    return this.runUtteranceQueue([{ text, charIndices: unit.charIndices, pauseAfterMs: 100 }], rate);
  }

  speakSingleLetter(ch, charIdx, { rate = 0.92, phonicsMode = false } = {}) {
    if (!ch) return;
    const upper = ch.toUpperCase();
    const lower = ch.toLowerCase();
    const text = phonicsMode ? `${upper} says ${PHONICS_SOUNDS[lower] || lower}.` : formatSpokenLetter(upper);
    return this.runUtteranceQueue([{ text, charIdx, pauseAfterMs: 100 }], rate);
  }

  speakSlowWord(word) {
    if (!word) return;
    return this.runUtteranceQueue([{ text: word.trim(), charIdx: 'all', rate: 0.68, pauseAfterMs: 0 }], 0.68);
  }

  speakMessage(text, rate = 0.92, token = null) {
    if (!text) {
      if (token !== null) this.releaseLock(token);
      return token;
    }
    return this.runUtteranceQueue([{ text, charIdx: -1, pauseAfterMs: 0 }], rate, token);
  }

  handleTranscript(transcript) {
    if (this.isSpeaking || !this.isEnabled || !transcript) return;
    if (/\bis\s+spelled\b/i.test(transcript) || (/\bspells\b/i.test(transcript) && !/\bspell\s+spells\b/i.test(transcript))) {
      this.speechDetected = false;
      return;
    }
    const targetWord = extractTargetWord(transcript);
    this.speechDetected = false;
    if (targetWord) {
      this.cb.onWordMatched?.(targetWord, transcript);
    } else {
      this.cb.onUnmatchedSpeech?.(transcript);
    }
  }

  init() {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isFirefox = /firefox|fxios/i.test(ua);
    const hasNative = !isFirefox && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
    if (!hasNative) {
      if (this.isIOS) {
        this.isEnabled = false;
        this.cb.onListeningState?.('tap-to-start');
      } else {
        this.switchToWhisper();
      }
    } else if (this.isIOS) {
      // iOS Safari requires a direct user tap before starting webkitSpeechRecognition
      this.isEnabled = false;
      this.initNativeRecognition({ autoStart: false });
      this.cb.onListeningState?.('tap-to-start');
    } else {
      this.initNativeRecognition({ autoStart: true });
    }
  }

  initNativeRecognition({ autoStart = true } = {}) {
    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) return;
    const rec = new SpeechRecognitionAPI();
    rec.continuous = !this.isIOS;
    rec.interimResults = false;
    rec.lang = 'en-US';
    this.recognition = rec;

    rec.onstart = () => {
      if (this.isSpeaking || !this.isEnabled) {
        this.pauseRecognition();
        return;
      }
      this.isRecognizing = true;
      this.restartBackoffMs = 300;
      this.cb.onListeningState?.('listening');
    };

    rec.onspeechstart = () => {
      if (!this.isSpeaking && this.isEnabled) {
        this.speechDetected = true;
        this.cb.onAudioLevel?.(0.65);
      }
    };

    rec.onsoundstart = () => {
      if (!this.isSpeaking && this.isEnabled) {
        this.speechDetected = true;
        this.cb.onAudioLevel?.(0.35);
      }
    };

    rec.onsoundend = () => this.cb.onAudioLevel?.(0);

    rec.onresult = (event) => {
      this.cb.onAudioLevel?.(0);
      if (this.isSpeaking || !this.isEnabled) {
        this.speechDetected = false;
        return;
      }
      const startIdx = typeof event.resultIndex === 'number' ? event.resultIndex : event.results.length - 1;
      let transcript = '';
      for (let i = event.results.length - 1; i >= startIdx; i--) {
        const res = event.results[i];
        if (res && res[0] && (res.isFinal !== false || i === event.results.length - 1)) {
          transcript = res[0].transcript.trim();
          if (transcript) break;
        }
      }
      if (transcript) this.handleTranscript(transcript);
    };

    rec.onnomatch = () => {
      this.cb.onAudioLevel?.(0);
      if (this.isSpeaking || !this.isEnabled) return;
      this.speechDetected = false;
      this.cb.onUnmatchedSpeech?.('');
    };

    rec.onerror = (event) => {
      this.cb.onAudioLevel?.(0);
      if (event.error === 'aborted' || event.error === 'no-speech') return;
      if (event.error === 'service-not-allowed' && this.isIOS) {
        this.isEnabled = false;
        this.isRecognizing = false;
        this.cb.onMicBlocked?.('ios-dictation');
        return;
      }
      if (event.error === 'network' || event.error === 'service-not-allowed') {
        this.recognition = null;
        this.switchToWhisper();
      } else if (event.error === 'not-allowed') {
        this.isEnabled = false;
        this.isRecognizing = false;
        this.cb.onMicBlocked?.('denied');
      }
    };

    rec.onend = () => {
      this.isRecognizing = false;
      this.cb.onAudioLevel?.(0);

      if (this.speechDetected && !this.isSpeaking && this.isEnabled) {
        this.speechDetected = false;
        this.cb.onUnmatchedSpeech?.('');
      }

      if (this.isEnabled && !this.isSpeaking && this.recognition) {
        if (this.isIOS) {
          // iOS Safari drops continuous listening after one utterance; prompt clean tap instead of hanging
          this.isEnabled = false;
          this.cb.onListeningState?.('tap-to-start');
          return;
        }
        clearTimeout(this.recognitionRestartTimer);
        const delay = this.restartBackoffMs;
        this.recognitionRestartTimer = setTimeout(() => {
          if (this.isEnabled && !this.isRecognizing && !this.isSpeaking && this.recognition) {
            this.startRecognition();
          }
        }, delay);
      }
    };

    if (autoStart) this.startRecognition();
  }

  startRecognition() {
    if (!this.isEnabled || this.isRecognizing || this.isSpeaking) return;
    if (this.isIOS) {
      // Fresh instance on iOS avoids WebKit's one-shot recognition hang bug
      this.initNativeRecognition({ autoStart: false });
    }
    if (!this.recognition) return;
    try {
      this.recognition.start();
    } catch {
      this.restartBackoffMs = Math.min(2000, Math.round(this.restartBackoffMs * 1.5));
      clearTimeout(this.recognitionRestartTimer);
      this.recognitionRestartTimer = setTimeout(() => {
        if (this.isEnabled && !this.isRecognizing && !this.isSpeaking && this.recognition) {
          this.startRecognition();
        }
      }, this.restartBackoffMs);
    }
  }

  pauseRecognition() {
    clearTimeout(this.recognitionRestartTimer);
    if (!this.recognition) return;
    this.isRecognizing = false;
    try {
      this.recognition.abort();
    } catch {}
  }

  stopRecognition() {
    clearTimeout(this.recognitionRestartTimer);
    if (!this.recognition) return;
    this.isRecognizing = false;
    try {
      this.recognition.stop();
    } catch {}
  }

  async ensureWhisperLoaded() {
    if (this.whisper) return this.whisper;
    if (!this.whisperLoadPromise) {
      this.whisperLoadPromise = import('./whisper-fallback.js')
        .then(({ WhisperFallback }) => {
          this.whisper = new WhisperFallback(this);
          return this.whisper;
        })
        .catch((err) => {
          this.whisperLoadPromise = null;
          throw err;
        });
    }
    return this.whisperLoadPromise;
  }

  async switchToWhisper() {
    this.useWhisper = true;
    try {
      const whisper = await this.ensureWhisperLoaded();
      if (!this.isEnabled) return;
      whisper.startWorker();
    } catch (err) {
      this.isEnabled = false;
      this.cb.onWhisperError?.(err?.message || 'Speech engine unavailable');
    }
  }

  async startWhisperMic() {
    if (!this.isEnabled) return;
    try {
      const whisper = await this.ensureWhisperLoaded();
      return await whisper.startMic();
    } catch {
      this.isEnabled = false;
      this.cb.onMicBlocked?.();
    }
  }

  dismissWhisperInit() {
    this.isEnabled = false;
    this.whisper?.dismissInit();
  }

  toggleEnabled() {
    clearTimeout(this.toggleResumeTimer);
    this.playEarcon('toggle');

    if (this.isEnabled) {
      this.isEnabled = false;
      this.cancelSpeech();
      if (this.recognition) this.stopRecognition();
      this.whisper?.suspendMic();
      return false;
    }

    this.isEnabled = true;
    this.primeAudio();
    if (this.isIOS && !this.useWhisper) {
      // Must invoke recognition.start() synchronously inside click/tap handler on iOS Safari
      this.startRecognition();
      return true;
    }
    this.toggleResumeTimer = setTimeout(() => {
      if (!this.isEnabled || this.isSpeaking) return;
      if (this.useWhisper) {
        this.startWhisperMic();
      } else if (this.recognition) {
        this.startRecognition();
      }
    }, 240);
    return true;
  }
}

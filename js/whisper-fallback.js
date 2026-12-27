// Lazy-loaded off-main-thread Whisper ASR & VAD fallback (loaded only when Web Speech API is unavailable)

const WHISPER_NOISE_HALLUCINATIONS = new Set([
  '', 'you', 'thank you', 'thanks', 'thanks for watching',
  'bye', 'goodbye', 'hmm', 'uh', 'um', 'blank audio', 'silence', 'music'
]);

export function flattenFloat32Arrays(chunks) {
  let totalLength = 0;
  for (let i = 0; i < chunks.length; i++) totalLength += chunks[i].length;
  const flat = new Float32Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    flat.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return flat;
}

export function resampleTo16k(audioData, origSampleRate) {
  if (!origSampleRate || origSampleRate === 16000) return audioData;
  if (origSampleRate === 48000) {
    const newLength = Math.floor(audioData.length / 3);
    const result = new Float32Array(newLength);
    for (let i = 0, j = 0; i < newLength; i++, j += 3) {
      result[i] = (audioData[j] + audioData[j + 1] + audioData[j + 2]) * 0.33333334;
    }
    return result;
  }
  const ratio = origSampleRate / 16000;
  const newLength = Math.round(audioData.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < audioData.length; i++) {
      accum += audioData[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : (audioData[offsetBuffer] || 0);
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function flattenAndResampleTo16k(chunks, origSampleRate) {
  if (!chunks || chunks.length === 0) return new Float32Array(0);
  if (!origSampleRate || origSampleRate === 16000) return flattenFloat32Arrays(chunks);

  let totalLength = 0;
  for (let i = 0; i < chunks.length; i++) totalLength += chunks[i].length;
  if (totalLength === 0) return new Float32Array(0);

  if (origSampleRate === 48000) {
    const outLen = Math.floor(totalLength / 3);
    const out = new Float32Array(outLen);
    let outIdx = 0;
    let sum = 0;
    let count = 0;
    for (let c = 0; c < chunks.length && outIdx < outLen; c++) {
      const ch = chunks[c];
      for (let i = 0; i < ch.length && outIdx < outLen; i++) {
        sum += ch[i];
        count++;
        if (count === 3) {
          out[outIdx++] = sum * 0.33333334;
          sum = 0;
          count = 0;
        }
      }
    }
    return out;
  }

  return resampleTo16k(flattenFloat32Arrays(chunks), origSampleRate);
}

export function isWhisperHallucination(transcript) {
  if (!transcript || typeof transcript !== 'string') return true;
  const trimmed = transcript.trim();
  if (!trimmed) return true;
  if (/^\[.*\]$/.test(trimmed) || /^\(.*\)$/.test(trimmed)) return true;
  const bare = trimmed.toLowerCase().replace(/[^a-z\s]/g, '').trim();
  return WHISPER_NOISE_HALLUCINATIONS.has(bare);
}

export class WhisperFallback {
  constructor(engine) {
    this.engine = engine;
    this.worker = null;
    this.ready = false;
    this.initStarted = false;
    this.transcribeReqId = 0;
    this.isTranscribing = false;

    this.micAudioCtx = null;
    this.micStream = null;
    this.micSource = null;
    this.micNode = null;
    this.micMuteGain = null;
    this.micGraphReady = false;
    this.micStartPromise = null;

    this.isSpeakingVoice = false;
    this.speechBuffer = [];
    this.preSpeechRingBuffer = [];
    this.silenceBuffers = 0;
  }

  resetBuffers() {
    this.preSpeechRingBuffer = [];
    this.speechBuffer = [];
    this.isSpeakingVoice = false;
    this.silenceBuffers = 0;
    this.engine.cb.onAudioLevel?.(0);
  }

  invalidatePending() {
    this.transcribeReqId++;
    this.isTranscribing = false;
    this.resetBuffers();
  }

  suspendMic() {
    if (this.micAudioCtx && this.micAudioCtx.state === 'running') {
      this.micAudioCtx.suspend().catch(() => {});
    }
  }

  resumeMicIfReady() {
    if (this.micAudioCtx && this.micAudioCtx.state === 'suspended') {
      this.micAudioCtx.resume().catch(() => {});
    }
    if (this.ready && this.micGraphReady) {
      this.engine.cb.onListeningState?.('listening');
    }
  }

  startWorker() {
    if (this.initStarted || this.ready) return;
    this.initStarted = true;
    this.engine.cb.onWhisperProgress?.(0, 'Connecting to speech model...');

    try {
      const worker = new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module' });
      this.worker = worker;

      const failInit = (msg) => {
        this.initStarted = false;
        this.ready = false;
        this.isTranscribing = false;
        this.engine.isEnabled = false;
        try {
          worker.terminate();
        } catch {}
        if (this.worker === worker) this.worker = null;
        this.engine.cb.onWhisperError?.(msg);
      };

      worker.onmessage = (event) => {
        if (this.worker !== worker) return;
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'status') {
          this.engine.cb.onWhisperProgress?.(msg.pct, msg.text);
        } else if (msg.type === 'ready') {
          this.ready = true;
          this.engine.cb.onWhisperReady?.();
        } else if (msg.type === 'transcript') {
          if (msg.id !== this.transcribeReqId) return;
          this.isTranscribing = false;
          if (!isWhisperHallucination(msg.text)) {
            this.engine.handleTranscript(msg.text);
          }
        } else if (msg.type === 'error') {
          if (msg.stage === 'init') {
            failInit(msg.message);
          } else if (msg.id === undefined || msg.id === this.transcribeReqId) {
            this.isTranscribing = false;
          }
        }
      };

      worker.onerror = (err) => {
        if (this.worker !== worker) return;
        failInit(err?.message || 'Worker failed');
      };

      worker.postMessage({ type: 'init' });
    } catch (err) {
      this.initStarted = false;
      this.isTranscribing = false;
      this.engine.isEnabled = false;
      this.engine.cb.onWhisperError?.(err?.message || 'Speech engine unavailable');
    }
  }

  async startMic() {
    if (!this.engine.isEnabled) return;
    if (!this.ready) {
      this.startWorker();
      return;
    }
    if (this.micStartPromise) return this.micStartPromise;

    this.micStartPromise = (async () => {
      try {
        if (!this.micStream) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          });
          if (!this.engine.isEnabled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          this.micStream = stream;
        }

        if (!this.micAudioCtx) {
          this.micAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.micAudioCtx.state === 'suspended') {
          await Promise.race([
            this.micAudioCtx.resume().catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 350))
          ]);
          if (this.micAudioCtx.state === 'suspended' && typeof window !== 'undefined') {
            const unlockOnce = () => {
              window.removeEventListener('pointerdown', unlockOnce);
              window.removeEventListener('keydown', unlockOnce);
              if (this.engine.isEnabled && this.micAudioCtx?.state === 'suspended') {
                this.micAudioCtx.resume().then(() => {
                  if (this.engine.isEnabled) this.engine.cb.onListeningState?.('listening');
                }).catch(() => {});
              }
            };
            window.addEventListener('pointerdown', unlockOnce, { passive: true });
            window.addEventListener('keydown', unlockOnce);
          }
        }

        if (!this.micGraphReady) {
          this.micSource = this.micAudioCtx.createMediaStreamSource(this.micStream);
          this.micMuteGain = this.micAudioCtx.createGain();
          this.micMuteGain.gain.value = 0;

          let workletAttached = false;
          if (this.micAudioCtx.audioWorklet) {
            try {
              await this.micAudioCtx.audioWorklet.addModule(new URL('./vad-worklet.js', import.meta.url));
              const workletNode = new AudioWorkletNode(this.micAudioCtx, 'vad-capture-processor');
              workletNode.port.onmessage = (event) => {
                if (event.data?.type === 'frame') {
                  this.handleMicFrame(event.data.rms, event.data.samples);
                }
              };
              this.micSource.connect(workletNode);
              workletNode.connect(this.micMuteGain);
              this.micMuteGain.connect(this.micAudioCtx.destination);
              this.micNode = workletNode;
              workletAttached = true;
            } catch {
              workletAttached = false;
            }
          }

          if (!workletAttached) {
            const processor = this.micAudioCtx.createScriptProcessor(4096, 1, 1);
            processor.onaudioprocess = (e) => {
              const channel = e.inputBuffer.getChannelData(0);
              let sumSquares = 0;
              for (let i = 0; i < channel.length; i++) sumSquares += channel[i] * channel[i];
              this.handleMicFrame(Math.sqrt(sumSquares / channel.length), new Float32Array(channel));
            };
            this.micSource.connect(processor);
            processor.connect(this.micMuteGain);
            this.micMuteGain.connect(this.micAudioCtx.destination);
            this.micNode = processor;
          }

          this.micGraphReady = true;
        }

        if (this.engine.isEnabled) {
          this.engine.cb.onListeningState?.(
            this.micAudioCtx.state === 'suspended' ? 'waiting-gesture' : 'listening'
          );
        } else {
          this.suspendMic();
        }
      } catch {
        this.engine.isEnabled = false;
        this.engine.cb.onMicBlocked?.();
      } finally {
        this.micStartPromise = null;
      }
    })();

    return this.micStartPromise;
  }

  handleMicFrame(rms, samples) {
    if (!this.engine.isEnabled || this.engine.isSpeaking || this.isTranscribing || !this.ready) {
      if (this.isSpeakingVoice || this.speechBuffer.length || this.preSpeechRingBuffer.length) {
        this.resetBuffers();
      }
      return;
    }

    const normalized = Math.min(1, rms / 0.08);
    this.engine.cb.onAudioLevel?.(normalized > 0.08 ? normalized : 0);

    const sampleRate = this.micAudioCtx?.sampleRate || 48000;
    const maxUtteranceChunks = Math.round((10 * sampleRate) / 4096);

    if (rms > 0.009) {
      if (!this.isSpeakingVoice) {
        this.isSpeakingVoice = true;
        this.silenceBuffers = 0;
        this.speechBuffer.push(...this.preSpeechRingBuffer);
        this.preSpeechRingBuffer = [];
      }
      this.silenceBuffers = 0;
      if (this.speechBuffer.length < maxUtteranceChunks) {
        this.speechBuffer.push(samples);
      }
    } else if (this.isSpeakingVoice) {
      this.speechBuffer.push(samples);
      this.silenceBuffers++;

      const chunksNeeded = Math.max(3, Math.round((1.0 * sampleRate) / 4096));
      if (this.silenceBuffers >= chunksNeeded || this.speechBuffer.length >= maxUtteranceChunks) {
        const audio16k = flattenAndResampleTo16k(this.speechBuffer, sampleRate);
        this.resetBuffers();

        if (audio16k.length >= 8000 && this.worker) {
          this.isTranscribing = true;
          const id = ++this.transcribeReqId;
          this.worker.postMessage({ type: 'transcribe', id, audio: audio16k }, [audio16k.buffer]);
        }
      }
    } else {
      const maxPreRoll = Math.max(2, Math.round((0.45 * sampleRate) / 4096));
      this.preSpeechRingBuffer.push(samples);
      if (this.preSpeechRingBuffer.length > maxPreRoll) {
        this.preSpeechRingBuffer.shift();
      }
    }
  }

  dismissInit() {
    this.engine.isEnabled = false;
    this.isTranscribing = false;
    if (!this.ready) {
      this.initStarted = false;
      if (this.worker) {
        try {
          this.worker.terminate();
        } catch {}
        this.worker = null;
      }
    }
    this.suspendMic();
  }
}

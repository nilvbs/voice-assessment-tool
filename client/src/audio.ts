export function formatClock(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export async function getMicStream() {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
}

export function createLevelMeter(stream: MediaStream, onLevel: (rms: number, peak: number) => void) {
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  let raf = 0;
  const tick = () => {
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    let peak = 0;
    for (const value of data) {
      const centered = (value - 128) / 128;
      sum += centered * centered;
      peak = Math.max(peak, Math.abs(centered));
    }
    onLevel(Math.sqrt(sum / data.length), peak);
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => {
    cancelAnimationFrame(raf);
    context.close();
  };
}

export class Recorder {
  private media?: MediaRecorder;
  private chunks: Blob[] = [];
  private started = 0;
  private generation = 0;
  blob: Blob | null = null;
  durationMs = 0;

  get recording() {
    return this.media?.state === "recording";
  }

  start(stream: MediaStream) {
    if (this.media && this.media.state !== "inactive") {
      this.media.ondataavailable = null;
      this.media.stop();
    }
    this.generation += 1;
    const generation = this.generation;
    this.chunks = [];
    this.blob = null;
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "audio/webm";
    const media = new MediaRecorder(stream, { mimeType: mime });
    media.ondataavailable = (event) => {
      if (generation !== this.generation) return;
      if (event.data.size) this.chunks.push(event.data);
    };
    this.media = media;
    this.started = Date.now();
    media.start(200);
  }

  async stop() {
    if (!this.media) return null;
    const media = this.media;
    const generation = this.generation;
    if (media.state !== "inactive") {
      await new Promise<void>((resolve) => {
        media.onstop = () => resolve();
        media.stop();
      });
    }
    if (generation !== this.generation) return this.blob;
    this.durationMs = Date.now() - this.started;
    this.blob = new Blob(this.chunks, { type: "audio/webm" });
    this.media = undefined;
    return this.blob;
  }
}

export function playBlob(blob: Blob, audioEl: HTMLAudioElement) {
  const url = URL.createObjectURL(blob);
  audioEl.src = url;
  return audioEl.play().finally(() => {
    audioEl.onended = () => URL.revokeObjectURL(url);
  });
}

function downsample(buffer: Float32Array, inputRate: number, outputRate: number) {
  if (inputRate === outputRate) return buffer;
  const ratio = inputRate / outputRate;
  const length = Math.round(buffer.length / ratio);
  const result = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    result[i] = buffer[Math.floor(i * ratio)] || 0;
  }
  return result;
}

function floatTo16BitPCM(float32: Float32Array) {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function startPcmCapture(stream: MediaStream, onChunk: (base64: string) => void) {
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    const down = downsample(input, context.sampleRate, 16000);
    onChunk(arrayBufferToBase64(floatTo16BitPCM(down)));
  };
  source.connect(processor);
  processor.connect(context.destination);
  return () => {
    processor.disconnect();
    source.disconnect();
    context.close();
  };
}

export class PcmPlayer {
  private context = new AudioContext();
  private nextTime = 0;
  private sources: AudioBufferSourceNode[] = [];

  playBase64(base64: string, sampleRate = 24000) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const samples = new Int16Array(bytes.buffer);
    const floats = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) floats[i] = samples[i] / 32768;
    const buffer = this.context.createBuffer(1, floats.length, sampleRate);
    buffer.copyToChannel(floats, 0);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    const now = this.context.currentTime;
    if (this.nextTime < now) this.nextTime = now;
    source.start(this.nextTime);
    this.nextTime += buffer.duration;
    this.sources.push(source);
  }

  interrupt() {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.nextTime = 0;
  }

  async close() {
    this.interrupt();
    await this.context.close();
  }
}

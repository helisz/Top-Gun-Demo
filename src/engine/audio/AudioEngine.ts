export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private muted = false;
  private warningTimer = 0;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.35;
    master.connect(ctx.destination);

    // Subtle continuous turbine hum
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const eGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 80;
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    eGain.gain.value = 0.0;

    osc.connect(filter);
    filter.connect(eGain);
    eGain.connect(master);
    osc.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.engineOsc = osc;
    this.engineGain = eGain;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.05);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateFlightAudio(
    active: boolean,
    speedNorm: number,
    afterburner: boolean,
    incomingMissile: boolean,
    dt: number
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const targetFreq = 68 + speedNorm * 110 + (afterburner ? 45 : 0);
    const targetGain = active ? 0.08 + speedNorm * 0.06 + (afterburner ? 0.07 : 0) : 0;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.1);

    if (active && incomingMissile) {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) {
        this.warningTimer = 0.28;
        this.playTone(980, 0.09, 'square', 0.12);
      }
    } else {
      this.warningTimer = 0;
    }
  }

  playGunShot(): void {
    this.playTone(190 + Math.random() * 40, 0.045, 'sawtooth', 0.09, 75);
  }

  playMissileLaunch(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.38;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.36);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  playFlare(): void {
    this.playTone(760, 0.08, 'triangle', 0.22, 180);
    setTimeout(() => this.playTone(620, 0.08, 'triangle', 0.18, 140), 75);
    setTimeout(() => this.playTone(540, 0.07, 'triangle', 0.14, 120), 150);
  }

  playLockAcquired(): void {
    this.playTone(1240, 0.09, 'sine', 0.16);
    setTimeout(() => this.playTone(1580, 0.11, 'sine', 0.18), 95);
  }

  playHit(isMissile: boolean): void {
    this.playTone(isMissile ? 140 : 320, isMissile ? 0.18 : 0.06, 'triangle', isMissile ? 0.28 : 0.12, 55);
  }

  playExplosion(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.65;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.4);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 0.65);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  dispose(): void {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
      } catch {
        // ignore
      }
      this.engineOsc = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

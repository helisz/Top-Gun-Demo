export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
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
    master.gain.value = this.muted ? 0 : 0.36;
    master.connect(ctx.destination);

    // Continuous turbine hum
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

    // Continuous airspeed wind rush loop
    const windBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const wData = windBuf.getChannelData(0);
    for (let i = 0; i < wData.length; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = windBuf;
    windSrc.loop = true;

    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.value = 420;
    wFilter.Q.value = 0.7;

    const wGain = ctx.createGain();
    wGain.gain.value = 0.0;

    windSrc.connect(wFilter);
    wFilter.connect(wGain);
    wGain.connect(master);
    windSrc.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.engineOsc = osc;
    this.engineGain = eGain;
    this.windFilter = wFilter;
    this.windGain = wGain;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.36, this.ctx.currentTime, 0.05);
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
    const targetGain = active ? 0.075 + speedNorm * 0.055 + (afterburner ? 0.065 : 0) : 0;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.1);

    if (this.windFilter && this.windGain) {
      this.windFilter.frequency.setTargetAtTime(300 + speedNorm * 950 + (afterburner ? 350 : 0), now, 0.12);
      this.windGain.gain.setTargetAtTime(active ? 0.02 + speedNorm * 0.055 : 0, now, 0.12);
    }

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

  playMissileLaunch(isSpw = false): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = isSpw ? 0.46 : 0.38;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isSpw ? 1750 : 1400, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isSpw ? 0.38 : 0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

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

  playRadioChirp(): void {
    this.playTone(1480, 0.04, 'sine', 0.06, 1760);
  }

  playLockAcquired(): void {
    this.playTone(1240, 0.09, 'sine', 0.16);
    setTimeout(() => this.playTone(1580, 0.11, 'sine', 0.18), 95);
  }

  playHit(isMissile: boolean): void {
    this.playTone(isMissile ? 140 : 320, isMissile ? 0.18 : 0.06, 'triangle', isMissile ? 0.28 : 0.12, 55);
  }

  playHitConfirm(isKill = false): void {
    if (isKill) {
      this.playTone(1320, 0.07, 'sine', 0.18, 1760);
      setTimeout(() => this.playTone(1760, 0.12, 'triangle', 0.2, 2200), 65);
    } else {
      this.playTone(1650, 0.045, 'square', 0.08, 1180);
    }
  }

  playPlayerDamage(isMissile: boolean): void {
    this.playTone(isMissile ? 92 : 135, isMissile ? 0.28 : 0.12, 'sawtooth', isMissile ? 0.34 : 0.2, 38);
  }

  playExplosion(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.65);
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

  playVictorySting(): void {
    this.playTone(523.25, 0.16, 'triangle', 0.16);
    setTimeout(() => this.playTone(659.25, 0.16, 'triangle', 0.16), 140);
    setTimeout(() => this.playTone(783.99, 0.32, 'triangle', 0.18), 280);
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

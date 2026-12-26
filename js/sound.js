/**
 * Pure Web Audio API procedural sound effects & comedic hospital-chaos BGM loop.
 */

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.muted = false;
    this.unlocked = false;
    this._bgmTimer = null;
    this._bgmStep = 0;
    this._noiseBuffer = null;
  }

  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.7;
    this.masterGain.connect(this.ctx.destination);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0.14;
    this.bgmGain.connect(this.masterGain);

    this._createNoiseBuffer();
    this.unlocked = true;
    this._startBgmLoop();
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
    }
  }

  isMuted() {
    return this.muted;
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
  }

  _ready() {
    if (!this.unlocked) this.unlock();
    if (!this.ctx || this.muted) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', vol = 0.25, delay = 0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise(duration, filterFreq = 1200, filterType = 'bandpass', vol = 0.22, delay = 0) {
    if (!this._ready() || !this._noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playKick() {
    this._tone(160, 42, 0.18, 'triangle', 0.45);
    this._noise(0.09, 600, 'lowpass', 0.3);
  }

  playBookSweep() {
    this._noise(0.18, 900, 'bandpass', 0.28);
    this._tone(210, 95, 0.16, 'sine', 0.3, 0.02);
  }

  playChairSmash() {
    // Heavy metallic bonk/clang impact + whoosh
    this._noise(0.16, 1100, 'bandpass', 0.32);
    this._tone(165, 58, 0.22, 'triangle', 0.38, 0.02);
    this._tone(680, 340, 0.19, 'square', 0.18, 0.03);
    this._tone(1040, 520, 0.14, 'sine', 0.16, 0.03);
  }

  playAlcoholSpray() {
    this._noise(0.28, 3800, 'highpass', 0.24);
    this._tone(900, 1400, 0.12, 'sine', 0.08);
  }

  playPaperThrow() {
    this._noise(0.11, 2200, 'bandpass', 0.2);
    this._tone(520, 320, 0.08, 'triangle', 0.12);
  }

  playLaserZap() {
    this._tone(1450, 260, 0.19, 'sawtooth', 0.2);
    this._tone(1900, 440, 0.14, 'square', 0.1, 0.02);
  }

  playSyringePoke() {
    this._tone(680, 140, 0.16, 'sawtooth', 0.25);
    this._tone(1100, 1600, 0.08, 'sine', 0.16, 0.03);
  }

  playShout() {
    this._tone(320, 180, 0.38, 'sawtooth', 0.26);
    this._tone(480, 260, 0.35, 'triangle', 0.22, 0.02);
    this._noise(0.3, 1400, 'bandpass', 0.18);
  }

  playCrash(intensity = 1) {
    const clamped = Math.min(1.5, Math.max(0.25, intensity));
    this._noise(0.24 * clamped, 750, 'lowpass', 0.32 * clamped);
    this._tone(130, 38, 0.22, 'square', 0.22 * clamped);
  }

  playSlip() {
    this._tone(320, 980, 0.16, 'sine', 0.24);
    this._tone(980, 220, 0.2, 'sine', 0.22, 0.14);
  }

  playSprinkler() {
    this._noise(0.85, 4200, 'highpass', 0.22);
    this._tone(880, 1320, 0.15, 'sine', 0.15);
    this._tone(1320, 880, 0.15, 'sine', 0.15, 0.16);
  }

  playMissionDone() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this._tone(n, n, 0.16, 'triangle', 0.22, idx * 0.075);
    });
  }

  playRampageStart() {
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
    notes.forEach((n, idx) => {
      this._tone(n, n * 1.03, 0.18, 'sawtooth', 0.18, idx * 0.06);
    });
  }

  playSwipeItem() {
    this._tone(440 + Math.random() * 240, 720, 0.09, 'triangle', 0.18);
    this._noise(0.06, 2600, 'highpass', 0.12);
  }

  playCloseupClatter(batchCount = 1) {
    const n = Math.min(4, Math.max(1, batchCount));
    for (let i = 0; i < n; i++) {
      const delay = i * 0.042;
      const base = 520 + Math.random() * 380;
      this._tone(base, base * 0.62, 0.075, 'triangle', 0.16, delay);
      this._noise(0.055, 2200 + Math.random() * 900, 'bandpass', 0.14, delay);
    }
  }

  playUiClick() {
    this._tone(640, 820, 0.055, 'sine', 0.14);
  }

  _startBgmLoop() {
    if (this._bgmTimer) clearInterval(this._bgmTimer);
    // Light comedic pizzicato-style bass + staccato chord loop (135 BPM eighth notes)
    const bassLine = [130.81, 0, 164.81, 196.0, 146.83, 0, 174.61, 220.0, 130.81, 0, 196.0, 164.81, 146.83, 196.0, 246.94, 196.0];
    const leadLine = [523.25, 0, 659.25, 0, 587.33, 659.25, 523.25, 0, 698.46, 0, 659.25, 587.33, 523.25, 0, 392.0, 0];

    this._bgmTimer = setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const idx = this._bgmStep % bassLine.length;
      this._bgmStep++;

      const bass = bassLine[idx];
      if (bass > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(bass, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.18);
      }

      const lead = leadLine[idx];
      if (lead > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(lead, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.14);
      }
    }, 220);
  }
}

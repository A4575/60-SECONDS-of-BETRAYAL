// Zero-Asset Web Audio API Cyber-Noir Synthesizer
// 16 procedural sound effects, auto-unlocked on first gesture for iOS/Android/PC

import { VOLUME_STEPS } from './config.js';

export class CyberAudio {
  constructor(initialSettings = { muted: false, volume: 0.75 }) {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = Boolean(initialSettings.muted);
    this.volume = VOLUME_STEPS.includes(initialSettings.volume) ? initialSettings.volume : 0.75;
    this.lastFootstepMs = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      this._buildNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.0;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._syncGain();
  }

  setVolume(vol) {
    this.volume = VOLUME_STEPS.includes(vol) ? vol : 0.75;
    this._syncGain();
  }

  _syncGain() {
    if (!this.ctx || !this.master) return;
    const target = this.muted ? 0 : this.volume;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
  }

  _tone(type, f0, f1, dur, gainPeak, delay = 0, filterFreq = 0) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    if (filterFreq > 0) {
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(filterFreq, t);
      osc.connect(filt);
      filt.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, gainPeak, filterType, freq0, freq1 = freq0, delay = 0, q = 1.5) {
    if (!this.ctx || !this.master || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filt = this.ctx.createBiquadFilter();
    filt.type = filterType;
    filt.Q.setValueAtTime(q, t);
    filt.frequency.setValueAtTime(Math.max(40, freq0), t);
    if (freq1 !== freq0) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), t + dur);
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(name, opts = {}) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    switch (name) {
      case 'ui_move':
        this._tone('triangle', 840, 1080, 0.045, 0.11);
        break;

      case 'ui_confirm':
        this._tone('sine', 523.25, 659.25, 0.09, 0.16, 0);
        this._tone('triangle', 783.99, 1046.5, 0.14, 0.14, 0.045);
        break;

      case 'ui_cancel':
        this._tone('sawtooth', 360, 175, 0.12, 0.11, 0, 1100);
        break;

      case 'footstep': {
        const now = performance.now();
        const sprint = Boolean(opts.sprint);
        if (now - this.lastFootstepMs < (sprint ? 160 : 250)) return;
        this.lastFootstepMs = now;
        const pitch = (sprint ? 125 : 95) + Math.random() * 22;
        this._tone('sine', pitch, 48, 0.055, sprint ? 0.11 : 0.065);
        this._noise(0.04, sprint ? 0.09 : 0.045, 'bandpass', sprint ? 920 : 620, 420, 0, 1.8);
        break;
      }

      case 'plate_on':
        this._tone('triangle', 155, 340, 0.16, 0.2, 0, 1400);
        this._tone('sine', 440, 660, 0.14, 0.12, 0.04);
        break;

      case 'plate_off':
        this._tone('triangle', 310, 130, 0.15, 0.16, 0, 950);
        break;

      case 'hack_tick': {
        const step = (opts.progress || 0) * 600;
        this._tone('square', 920 + step, 1060 + step, 0.038, 0.075, 0, 2400);
        break;
      }

      case 'hack_done':
        this._tone('triangle', 523.25, 523.25, 0.1, 0.16, 0);
        this._tone('triangle', 659.25, 659.25, 0.1, 0.16, 0.06);
        this._tone('triangle', 783.99, 783.99, 0.12, 0.16, 0.12);
        this._tone('sine', 1046.5, 1046.5, 0.24, 0.19, 0.18);
        break;

      case 'decoy':
        this._tone('sine', 1480, 1180, 0.18, 0.18, 0);
        this._tone('sine', 1480, 980, 0.22, 0.1, 0.14);
        this._noise(0.08, 0.06, 'highpass', 2400, 1800, 0, 2);
        break;

      case 'loot':
        this._tone('sine', 880, 880, 0.12, 0.16, 0);
        this._tone('sine', 1108.73, 1108.73, 0.14, 0.16, 0.055);
        this._tone('sine', 1318.51, 1318.51, 0.18, 0.17, 0.11);
        this._tone('triangle', 1760, 1760, 0.28, 0.14, 0.165);
        break;

      case 'suspicion':
        this._tone('triangle', 270, 380, 0.16, 0.16, 0, 1200);
        this._tone('sine', 410, 440, 0.12, 0.11, 0.09);
        break;

      case 'alert':
        this._tone('sawtooth', 640, 480, 0.14, 0.19, 0, 1600);
        this._tone('sawtooth', 640, 460, 0.18, 0.19, 0.17, 1600);
        break;

      case 'clone_shatter':
        this._noise(0.28, 0.24, 'bandpass', 3200, 520, 0, 2.2);
        this._tone('sawtooth', 980, 140, 0.26, 0.18, 0, 2200);
        this._tone('square', 640, 220, 0.16, 0.1, 0.05, 1800);
        break;

      case 'rewind':
        // Iconic VHS tape-rewind pitch sweep + filtered tape hiss
        this._noise(0.56, 0.16, 'bandpass', 750, 3400, 0, 2.5);
        this._tone('sawtooth', 190, 960, 0.28, 0.16, 0, 1800);
        this._tone('sawtooth', 960, 150, 0.3, 0.16, 0.26, 1500);
        this._tone('sine', 420, 1240, 0.18, 0.1, 0.12);
        this._tone('triangle', 680, 220, 0.18, 0.11, 0.42);
        break;

      case 'betrayal':
        // Dark cinematic sub-brass stab + signal scramble
        this._tone('sawtooth', 146.83, 138.59, 0.52, 0.24, 0, 720);
        this._tone('sawtooth', 155.56, 130.81, 0.55, 0.18, 0.02, 650);
        this._noise(0.24, 0.18, 'bandpass', 2200, 600, 0.06, 3);
        this._tone('square', 820, 210, 0.18, 0.11, 0.16, 1400);
        break;

      case 'victory': {
        const chord = [440, 523.25, 659.25, 783.99, 987.77, 1318.51];
        chord.forEach((freq, idx) => {
          this._tone('triangle', freq, freq * 1.005, 0.48, 0.13, idx * 0.075, 2800);
        });
        this._tone('sine', 220, 220, 0.65, 0.18, 0);
        break;
      }

      default:
        break;
    }
  }
}

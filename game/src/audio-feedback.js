// 28 Nov revision: cues unchanged; the break and splash stings still voice the monotonic tide 6.1-9.6-14.8-26.5 and first-person mining/building shots.
// Three synthesized cues and nothing else: the crack of a block, the Suncore
// chime, and the win arpeggio. No files, no network, no ambient loop. Every
// node is created per cue and thrown away, so nothing accumulates.

export class QuarryAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
  }

  /** Browsers only allow audio after a gesture; the Start button calls this. */
  ensure() {
    if (!this.ctx) {
      const AudioCtor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** One shaped oscillator note. */
  tone(frequency, duration, { type = 'sine', gain = 0.5, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * slide), start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /** A short filtered noise burst, for stone giving way. */
  noise(duration = 0.16, gain = 0.5, cutoff = 1800) {
    if (!this.ctx) return;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    source.connect(filter).connect(env).connect(this.master);
    source.start();
  }

  playBlockBreakCue(pitch = 1) {
    this.ensure();
    this.noise(0.14 / pitch, 0.55, 900 * pitch);
    this.tone(150 * pitch, 0.1, { type: 'triangle', gain: 0.22, slide: 0.7 });
  }

  playSuncoreChime(step = 0) {
    this.ensure();
    const base = 520 * Math.pow(2, Math.min(step, 8) / 12);
    this.tone(base, 0.4, { type: 'sine', gain: 0.3 });
    this.tone(base * 1.5, 0.5, { type: 'sine', gain: 0.2, delay: 0.09 });
    this.tone(base * 2, 0.6, { type: 'triangle', gain: 0.12, delay: 0.18 });
  }

  /** The win arpeggio: the only cue where three notes are deliberate. */
  playWinArpeggio() {
    this.ensure();
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((freq, i) => this.tone(freq, 0.55, { type: 'sine', gain: 0.26, delay: i * 0.13 }));
    this.tone(1046.5, 1.1, { type: 'sine', gain: 0.18, delay: 0.55 });
  }
}

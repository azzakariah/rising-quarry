// Three synthesized cues and nothing more: the crunch of a broken block, the
// chime of a Suncore leaving the rock, and the arpeggio at the beacon. No
// files, no network, no ambient bed to sell.

export class QuarryAudio {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
  }

  /** Browsers only allow audio after a gesture, so this is called from Start. */
  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    this.context = new Ctor();
    this.master = this.context.createGain();
    this.master.gain.value = 0.34;
    this.master.connect(this.context.destination);
  }

  envelope(node, peak, attack, decay, start) {
    node.gain.setValueAtTime(0.0001, start);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  }

  tone(frequency, type, peak, attack, decay, delay = 0, detune = 0) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime + delay;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t0);
    if (detune) osc.detune.setValueAtTime(detune, t0);
    this.envelope(gain, peak, attack, decay, t0);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + attack + decay + 0.05);
  }

  noise(peak, decay, filterHz, delay = 0) {
    if (!this.context || this.muted) return;
    const t0 = this.context.currentTime + delay;
    const length = Math.max(1, Math.floor(this.context.sampleRate * (decay + 0.02)));
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const fade = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * fade * fade;
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterHz;
    filter.Q.value = 0.9;
    const gain = this.context.createGain();
    this.envelope(gain, peak, 0.005, decay, t0);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t0);
  }

  /** Breaking rock: a short filtered crunch plus a low thud. */
  playBlockBreakCue(isSuncore = false) {
    this.unlock();
    if (!this.context) return;
    this.noise(isSuncore ? 0.5 : 0.42, 0.16, isSuncore ? 2600 : 900);
    this.tone(isSuncore ? 720 : 148, 'square', 0.09, 0.004, 0.11);
  }

  /** Setting a block: a duller, lower knock so place and break differ. */
  playPlaceCue() {
    this.unlock();
    if (!this.context) return;
    this.noise(0.26, 0.1, 620);
    this.tone(196, 'triangle', 0.1, 0.004, 0.1);
  }

  /** A Suncore: a rising major third, brighter with each one banked. */
  playSuncoreChime(index = 1, total = 8) {
    this.unlock();
    if (!this.context) return;
    const base = 523.25 * Math.pow(2, Math.min(5, (index - 1)) / 12);
    this.tone(base, 'sine', 0.30, 0.01, 0.5);
    this.tone(base * 1.26, 'sine', 0.24, 0.02, 0.62, 0.085);
    this.tone(base * 1.5, 'sine', 0.2, 0.03, 0.8, 0.17);
    if (index >= total) this.tone(base * 2, 'sine', 0.18, 0.03, 1.1, 0.3);
  }

  /** The beacon answers: a wide, slow arpeggio over the drowned island. */
  playWinArpeggio() {
    this.unlock();
    if (!this.context) return;
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((freq, i) => {
      this.tone(freq, 'triangle', 0.26, 0.02, 1.0, i * 0.13);
      this.tone(freq * 2, 'sine', 0.12, 0.03, 0.9, i * 0.13 + 0.02);
    });
    this.noise(0.16, 1.4, 3200, 0.1);
  }

  /** The sea wins: one long falling tone. */
  playFloodedCue() {
    this.unlock();
    if (!this.context) return;
    this.tone(220, 'sine', 0.3, 0.02, 1.4);
    this.tone(146.83, 'sine', 0.26, 0.05, 1.9, 0.18);
    this.noise(0.28, 1.1, 480);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.34;
    return this.muted;
  }
}

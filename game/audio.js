// Ember Skies — synthesized sound. No audio files: the engine is two detuned
// oscillators through a low-pass filter whose pitch follows throttle and
// airspeed, wind is filtered noise that grows with speed, and every event
// (ring chime, crate release, touchdown thump, stall horn) is a small
// oscillator envelope. Starts on the first user gesture, M mutes.

export class SkyAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    // Engine: saw + square sub, low-passed, gain by throttle.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2.2;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 62;
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 31;
    const g2 = ctx.createGain(); g2.gain.value = 0.55;
    osc1.connect(filter); osc2.connect(g2); g2.connect(filter);
    filter.connect(gain); gain.connect(this.master);
    osc1.start(); osc2.start();
    this.engine = { osc1, osc2, filter, gain };

    // Wind: looping noise buffer through a band-pass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // soften toward pink
      data[i] = last * 2.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.55;
    const wg = ctx.createGain(); wg.gain.value = 0;
    src.connect(bp); bp.connect(wg); wg.connect(this.master);
    src.start();
    this.wind = { bp, gain: wg };
  }

  update(plane, airborne) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = 0.22 + plane.throttle * 0.78;
    const base = 46 + rpm * 92 + plane.speed * 0.16;
    this.engine.osc1.frequency.setTargetAtTime(base, t, 0.08);
    this.engine.osc2.frequency.setTargetAtTime(base * 0.5, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(0.028 + plane.throttle * 0.075, t, 0.12);
    const windAmt = Math.max(0, (plane.speed - 18) / 70);
    this.wind.gain.gain.setTargetAtTime(airborne ? windAmt * 0.11 : windAmt * 0.03, t, 0.2);
    this.wind.bp.frequency.setTargetAtTime(480 + plane.speed * 11, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, vol, freq) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  ring() { this.tone(880, 0.5, 'sine', 0.18); this.tone(1318, 0.7, 'sine', 0.14, null, 0.09); }
  beacon() { this.tone(659, 0.4, 'triangle', 0.18); this.tone(988, 0.6, 'triangle', 0.14, null, 0.1); }
  drop() { this.tone(520, 0.55, 'sine', 0.12, 180); }
  delivered() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.16, null, i * 0.1)); }
  missed() { this.tone(300, 0.5, 'triangle', 0.13, 190); }
  touchdown(gentle) {
    this.noiseBurst(0.22, gentle ? 0.16 : 0.34, gentle ? 500 : 900);
    this.tone(gentle ? 96 : 70, 0.3, 'sine', gentle ? 0.14 : 0.3, 48);
  }
  crash() { this.noiseBurst(0.9, 0.5, 700); this.tone(58, 1.1, 'sawtooth', 0.22, 30); }
  stallHorn() { this.tone(392, 0.32, 'square', 0.05); }
  click() { this.tone(740, 0.08, 'triangle', 0.1); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.8, 'triangle', 0.16, null, i * 0.14)); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    return this.muted;
  }
}

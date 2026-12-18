/* Procedural WebAudio sound system: no external assets. */
export class SoundSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.ambientOn = false;
    this.nextRumble = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = white * 0.65 + last * 3.2;
    }
    this.noiseBuf = buf;
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  _noise(dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    return src;
  }

  _env(dur, peak = 1, attack = 0.002) {
    const g = this.ctx.createGain();
    const t = this.now();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  _out(node, pan = 0) {
    if (!this.ctx) return;
    let n = node;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      n = p;
    }
    n.connect(this.master);
  }

  gunshot({ pan = 0, dist = 0, big = false } = {}) {
    if (!this.ctx) return;
    const t = this.now();
    const vol = Math.max(0.12, 1 - dist / 60) * (big ? 1 : 0.75);
    const dur = 0.16 + Math.min(0.25, dist / 200);

    const src = this._noise(dur);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = big ? 1400 : 2600 - Math.min(1800, dist * 30);
    const g = this._env(dur, 0.5 * vol);
    src.connect(lp).connect(g);
    this._out(g, pan);
    src.start(t); src.stop(t + dur + 0.02);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(big ? 130 : 190, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.1);
    const og = this._env(0.12, 0.5 * vol);
    osc.connect(og);
    this._out(og, pan);
    osc.start(t); osc.stop(t + 0.14);
  }

  explosion({ pan = 0, dist = 10 } = {}) {
    if (!this.ctx) return;
    const t = this.now();
    const vol = Math.max(0.2, 1 - dist / 70);
    const src = this._noise(0.9);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(80, t + 0.7);
    const g = this._env(0.9, 0.9 * vol, 0.005);
    src.connect(lp).connect(g);
    this._out(g, pan);
    src.start(t); src.stop(t + 0.95);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.6);
    const og = this._env(0.7, 0.8 * vol);
    osc.connect(og);
    this._out(og, pan);
    osc.start(t); osc.stop(t + 0.75);
  }

  whiz({ pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.now();
    const src = this._noise(0.12);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3200, t);
    bp.frequency.exponentialRampToValueAtTime(900, t + 0.1);
    bp.Q.value = 6;
    const g = this._env(0.12, 0.22);
    src.connect(bp).connect(g);
    this._out(g, pan);
    src.start(t); src.stop(t + 0.14);
  }

  hit() {
    if (!this.ctx) return;
    const t = this.now();
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1500, t);
    const g = this._env(0.045, 0.1);
    osc.connect(g);
    this._out(g);
    osc.start(t); osc.stop(t + 0.06);
  }

  kill() {
    if (!this.ctx) return;
    const t = this.now();
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.18);
    const g = this._env(0.2, 0.16);
    osc.connect(g);
    this._out(g);
    osc.start(t); osc.stop(t + 0.22);
  }

  reload() {
    if (!this.ctx) return;
    const t = this.now();
    [[0, 2400], [0.14, 1600], [0.34, 2600]].forEach(([dt, f]) => {
      const src = this._noise(0.04);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = f;
      const g = this._env(0.05, 0.2);
      src.connect(hp).connect(g);
      this._out(g, 0.1);
      src.start(t + dt); src.stop(t + dt + 0.06);
    });
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.now();
    const src = this._noise(0.2);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g = this._env(0.2, 0.5);
    src.connect(lp).connect(g);
    this._out(g);
    src.start(t); src.stop(t + 0.22);
  }

  click() {
    if (!this.ctx) return;
    const t = this.now();
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, t);
    const g = this._env(0.05, 0.08);
    osc.connect(g);
    this._out(g);
    osc.start(t); osc.stop(t + 0.06);
  }

  startAmbient() {
    if (!this.ctx || this.ambientOn) return;
    this.ambientOn = true;
    const t = this.now();

    const wind = this._noise(4);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.value = 0.055;
    wind.connect(lp).connect(g).connect(this.master);
    wind.start(t);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain).connect(g.gain);
    lfo.start(t);

    this.nextRumble = t + 3 + Math.random() * 5;
  }

  update(dt) {
    if (!this.ctx || !this.ambientOn) return;
    const t = this.now();
    if (t >= this.nextRumble) {
      this.nextRumble = t + 4 + Math.random() * 8;
      const pan = Math.random() * 2 - 1;
      if (Math.random() < 0.5) this.gunshot({ pan, dist: 35 + Math.random() * 25 });
      else this.explosion({ pan, dist: 30 + Math.random() * 30 });
    }
  }
}

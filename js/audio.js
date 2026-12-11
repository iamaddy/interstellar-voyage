// Audio: sampled SFX + ambient beds (generated with ElevenLabs, in /audio) layered over
// the procedural engine/score. Every sound has a synth fallback until its sample loads.
export class AudioSys {
  constructor() { this.ctx = null; this.enabled = true; this.musicT = 0; this.chordIdx = 0; this.mood = 'space'; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    // distortion stage used during the wormhole
    this.shaper = ctx.createWaveShaper(); this.setDistortion(0);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000;
    this.master.connect(this.shaper); this.shaper.connect(this.lp); this.lp.connect(comp); comp.connect(ctx.destination);
    // reverb
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(4.5, 2.2);
    this.verbGain = ctx.createGain(); this.verbGain.gain.value = 0.55;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.master);
    // buses
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.5; this.musicBus.connect(this.master); this.musicBus.connect(this.verb);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.8; this.sfxBus.connect(this.master); this.sfxBus.connect(this.verb);
    // engine: brown noise + sub oscillator
    const noise = ctx.createBufferSource(); noise.buffer = this.brown(4); noise.loop = true;
    this.engF = ctx.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 160; this.engF.Q.value = 0.7;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    noise.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.master);
    this.sub = ctx.createOscillator(); this.sub.type = 'sine'; this.sub.frequency.value = 38;
    this.subG = ctx.createGain(); this.subG.gain.value = 0;
    this.sub.connect(this.subG); this.subG.connect(this.master);
    // boost hiss
    const hiss = ctx.createBufferSource(); hiss.buffer = this.white(3); hiss.loop = true;
    this.hissF = ctx.createBiquadFilter(); this.hissF.type = 'bandpass'; this.hissF.frequency.value = 900; this.hissF.Q.value = 0.6;
    this.hissG = ctx.createGain(); this.hissG.gain.value = 0;
    hiss.connect(this.hissF); this.hissF.connect(this.hissG); this.hissG.connect(this.master);
    // black hole drone
    this.bh = ctx.createOscillator(); this.bh.type = 'sawtooth'; this.bh.frequency.value = 27.5;
    this.bhF = ctx.createBiquadFilter(); this.bhF.type = 'lowpass'; this.bhF.frequency.value = 90;
    this.bhG = ctx.createGain(); this.bhG.gain.value = 0;
    this.bh.connect(this.bhF); this.bhF.connect(this.bhG); this.bhG.connect(this.master); this.bhG.connect(this.verb);
    noise.start(); hiss.start(); this.sub.start(); this.bh.start();
    this.heartT = 0; this.alarmT = 0;
    // sampled layers
    this.buf = {}; this.loops = {}; this.bed = null;
    this.bedBus = ctx.createGain(); this.bedBus.gain.value = 0.38; this.bedBus.connect(this.master);
    this.loadSamples();
  }
  loadSamples() {
    const fx = ['shoot_a', 'shoot_b', 'enemy_shot', 'enemy_shot_b', 'explode_a', 'explode_b', 'hit', 'hit_b', 'alert', 'collect',
      'whoosh', 'warp', 'lock_on', 'bolt_hit', 'bolt_hit_b', 'flyby', 'drone_flyby', 'boost_ignite', 'ship_destroyed',
      'chapter_complete', 'beacon', 'ui_tap', 'ui_launch', 'alarm', 'engine_loop', 'boost_loop', 'hole_loop'];
    const beds = ['bed_menu', 'bed_space', 'bed_tense', 'bed_hole', 'bed_wonder'];
    // The Xiaohongshu build (tools/build-xhs.sh) defines __XHS__ and embeds the audio as base64 in sfx.js,
    // because that container allows no network requests and no .mp3 files.
    const bytes = typeof __XHS__ !== 'undefined'
      ? name => new Promise((res, rej) => {
        const s = globalThis.__SFX && globalThis.__SFX[name]; if (!s) return rej(name);
        const bin = atob(s), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        res(u.buffer);
      })
      : name => fetch('audio/' + name + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status));
    const load = name => bytes(name)
      .then(ab => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)))
      .then(b => { this.buf[name] = b; this.onSample(name); })
      .catch(() => {});
    Promise.all(fx.map(load)).then(() => beds.reduce((p, n) => p.then(() => load(n)), Promise.resolve()));
  }
  onSample(name) {
    if (name.endsWith('_loop')) {
      const src = this.ctx.createBufferSource(); src.buffer = this.buf[name]; src.loop = true;
      const g = this.ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(name === 'boost_loop' ? this.sfxBus : this.master); src.start();
      this.loops[name] = { src, g };
    }
    if (name === 'bed_' + this.mood) this.setMood(this.mood, true);
  }
  // One-shot sample. name may be an array of variants. o.pos (world position) pans and attenuates the
  // sound relative to this.listener (the camera). Returns false when not loaded (caller falls back to synth).
  play(name, gain = 1, rate = 1, o = {}) {
    if (!this.ctx) return false;
    if (Array.isArray(name)) name = name[(Math.random() * name.length) | 0];
    const b = this.buf[name]; if (!b) return false;
    const ctx = this.ctx, t = this.t;
    this.voices = this.voices || {};
    const v = this.voices[name] = (this.voices[name] || []).filter(x => x.end > t);
    if (v.length >= (o.max || 5)) return true;          // voice cap: drop, don't pile up
    let pan = 0;
    if (o.pos && this.listener) {
      const m = this.listener.matrixWorldInverse.elements, p = o.pos;
      const lx = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12];
      const ly = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13];
      const lz = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
      const d = Math.hypot(lx, ly, lz);
      gain *= 1 / (1 + Math.max(0, d - 40) / (o.ref || 260));
      pan = Math.max(-0.85, Math.min(0.85, lx / (Math.abs(lz) + Math.abs(lx) + 20)));
      if (gain < 0.01) return true;
    }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.playbackRate.value = rate; g.gain.value = gain;
    let node = src;
    if (pan && ctx.createStereoPanner) { const sp = ctx.createStereoPanner(); sp.pan.value = pan; src.connect(sp); node = sp; }
    node.connect(g); g.connect(o.bus || this.sfxBus); src.start();
    v.push({ end: t + b.duration / rate });
    return true;
  }
  // briefly pull the music/ambience down under big events
  duck(amount = 0.5, hold = 0.4, rel = 1.2) {
    if (!this.ctx) return;
    const t = this.t;
    for (const [bus, base] of [[this.bedBus, 0.38], [this.musicBus, 0.5]]) {
      bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(base * (1 - amount), t, 0.03);
      bus.gain.setTargetAtTime(base, t + hold, rel / 3);
    }
  }
  // ---- sampled-only cues (silent until loaded)
  ui(kind = 'tap') { this.play(kind === 'launch' ? 'ui_launch' : 'ui_tap', kind === 'launch' ? 0.55 : 0.32, 1, { max: 2 }); }
  lockOn() { this.play('lock_on', 0.3, 1, { max: 1 }); }
  boltHit(pos) { this.play(['bolt_hit', 'bolt_hit_b'], 0.4, 0.9 + Math.random() * 0.25, { pos, max: 3 }); }
  flyby(pos) { this.play('flyby', 0.6, 0.9 + Math.random() * 0.2, { pos, max: 2, ref: 60 }); }
  droneFlyby(pos) { this.play('drone_flyby', 0.6, 0.9 + Math.random() * 0.2, { pos, max: 2, ref: 120 }); }
  boostIgnite() { this.play('boost_ignite', 0.5, 1, { max: 1 }); }
  shipDestroyed() { this.duck(0.85, 2.5, 3); return this.play('ship_destroyed', 1.1, 1, { max: 1 }); }
  chapterComplete() { this.duck(0.5, 1.5, 2); return this.play('chapter_complete', 0.75, 1, { max: 1 }); }
  beaconCapture() { return this.play('beacon', 0.75, 1, { max: 1 }); }
  impulse(sec, decay) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  brown(sec) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    return b;
  }
  white(sec) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  setDistortion(k) {
    if (!this.shaper) return;
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; curve[i] = k <= 0 ? x : ((1 + k) * x) / (1 + k * Math.abs(x)); }
    this.shaper.curve = curve;
  }
  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.1); }
  get t() { return this.ctx.currentTime; }

  // per-frame continuous params
  engine(throttle, boost, active) {
    if (!this.ctx) return;
    const t = this.t, a = active ? 1 : 0;
    this.engG.gain.setTargetAtTime((0.35 + throttle * 0.35 + boost * 0.4) * a, t, 0.15);
    this.engF.frequency.setTargetAtTime(110 + throttle * 120 + boost * 380, t, 0.2);
    this.subG.gain.setTargetAtTime((0.12 + boost * 0.1) * a, t, 0.2);
    this.sub.frequency.setTargetAtTime(36 + boost * 10, t, 0.3);
    this.hissG.gain.setTargetAtTime(boost * 0.07 * a, t, 0.12);
    this.hissF.frequency.setTargetAtTime(700 + boost * 1400, t, 0.2);
    const E = this.loops.engine_loop, B = this.loops.boost_loop;
    if (E) {
      E.g.gain.setTargetAtTime((0.3 + throttle * 0.25 + boost * 0.25) * a, t, 0.15);
      E.src.playbackRate.setTargetAtTime(0.92 + throttle * 0.12 + boost * 0.14, t, 0.3);
      this.engG.gain.setTargetAtTime((0.35 + throttle * 0.35 + boost * 0.4) * a * 0.45, t, 0.15);
    }
    if (B) B.g.gain.setTargetAtTime(boost * 0.3 * a, t, boost > 0.05 ? 0.12 : 0.25);
  }
  danger(level, dt) { // 0..1 black hole proximity
    if (!this.ctx) return;
    const t = this.t;
    this.bhG.gain.setTargetAtTime(level * 0.22, t, 0.4);
    this.bh.frequency.setTargetAtTime(27.5 - level * 6, t, 0.5);
    this.bhF.frequency.setTargetAtTime(70 + level * 160, t, 0.4);
    if (this.loops.hole_loop) this.loops.hole_loop.g.gain.setTargetAtTime(level * 0.75, t, 0.5);
    if (level > 0.25) {
      this.heartT -= dt;
      if (this.heartT <= 0) { this.heartbeat(0.3 + level * 0.7); this.heartT = 1.15 - level * 0.55; }
    }
    if (level > 0.65) {
      this.alarmT -= dt;
      if (this.alarmT <= 0) { this.alarm(); this.alarmT = 1.4; }
    }
  }
  heartbeat(v) {
    const ctx = this.ctx, t = this.t;
    [0, 0.24].forEach((d, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(62, t + d); o.frequency.exponentialRampToValueAtTime(36, t + d + 0.16);
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(v * (i ? 0.6 : 1) * 0.9, t + d + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.22);
      o.connect(g); g.connect(this.master); o.start(t + d); o.stop(t + d + 0.3);
    });
  }
  alarm() {
    if (!this.ctx) return;
    if (this.play('alarm', 0.32, 1, { max: 1 })) return;
    const ctx = this.ctx, t = this.t;
    [0, 0.22].forEach((d, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'square'; o.frequency.value = i ? 660 : 880; f.type = 'lowpass'; f.frequency.value = 1800;
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.045, t + d + 0.01); g.gain.setValueAtTime(0.045, t + d + 0.16); g.gain.linearRampToValueAtTime(0, t + d + 0.2);
      o.connect(f); f.connect(g); g.connect(this.sfxBus); o.start(t + d); o.stop(t + d + 0.25);
    });
  }
  collect(pitch = 0) {
    if (!this.ctx) return;
    if (this.play('collect', 0.38, Math.pow(2, pitch / 12), { max: 3 })) return;
    const ctx = this.ctx, t = this.t;
    const base = 880 * Math.pow(2, pitch / 12);
    [1, 1.5, 2].forEach((m, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = base * m;
      g.gain.setValueAtTime(0, t + i * 0.03); g.gain.linearRampToValueAtTime(0.06 / (i + 1), t + i * 0.03 + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.9);
      o.connect(g); g.connect(this.sfxBus); o.start(t + i * 0.03); o.stop(t + 1);
    });
  }
  shoot() {   // twin-cannon pulse, kept quiet since it repeats quickly
    if (!this.ctx) return;
    if (this.play(['shoot_a', 'shoot_b'], 0.2, 0.94 + Math.random() * 0.14, { max: 4 })) return;
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'square'; o.frequency.setValueAtTime(1500 + Math.random() * 120, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.08);
    f.type = 'lowpass'; f.frequency.value = 2600;
    g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
    o.connect(f); f.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.12);
  }
  enemyShot(pos) {
    if (!this.ctx) return;
    if (this.play(['enemy_shot', 'enemy_shot_b'], 0.55, 0.92 + Math.random() * 0.16, { pos })) return;
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.35);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.4);
    o.connect(f); f.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.45);
  }
  explode(pos) {
    if (!this.ctx) return;
    if (this.play(['explode_a', 'explode_b'], 0.95, 0.9 + Math.random() * 0.2, { pos, ref: 400 })) { this.duck(0.35, 0.3, 1); return; }
    const ctx = this.ctx, t = this.t;
    const n = ctx.createBufferSource(); n.buffer = this.white(1.2);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(90, t + 1.0);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    n.connect(f); f.connect(g); g.connect(this.sfxBus); n.start(t);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
    og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.9);
  }
  alertBlip() {
    if (!this.ctx) return;
    if (this.play('alert', 0.42, 1, { max: 1 })) return;
    const ctx = this.ctx, t = this.t;
    [0, 0.16].forEach(d => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = 660;
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.05, t + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.12);
      o.connect(g); g.connect(this.sfxBus); o.start(t + d); o.stop(t + d + 0.15);
    });
  }
  impact(v = 1) {
    if (!this.ctx) return;
    if (this.play(['hit', 'hit_b'], Math.min(1.15, 0.8 * v), 1 / Math.max(0.85, Math.min(1.25, v)), { max: 2 })) { this.duck(0.3, 0.2, 0.8); return; }
    const ctx = this.ctx, t = this.t;
    const n = ctx.createBufferSource(); n.buffer = this.white(0.6);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(120, t + 0.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    n.connect(f); f.connect(g); g.connect(this.sfxBus); n.start(t);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.4);
    og.gain.setValueAtTime(0.6 * v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.6);
  }
  whoosh(dur = 1.2, up = true, v = 0.25) {
    if (!this.ctx) return;
    if (up && this.play('whoosh', Math.min(1, v * 2), 2.4 / Math.max(1.2, Math.min(dur + 1.2, 3.6)), { max: 2 })) return;
    const ctx = this.ctx, t = this.t;
    const n = ctx.createBufferSource(); n.buffer = this.white(dur + 0.2);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(up ? 200 : 2400, t); f.frequency.exponentialRampToValueAtTime(up ? 3200 : 150, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.sfxBus); n.start(t); n.stop(t + dur + 0.2);
  }
  swell(notes, dur = 6, v = 0.06) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.t;
    notes.forEach((hz, i) => {
      [1, 1.003, 2.0].forEach((m, k) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = k === 2 ? 'sine' : 'triangle'; o.frequency.value = hz * m;
        const a = v / (k === 2 ? 3 : 1.5);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + dur * 0.35 + i * 0.12); g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.25);
        o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur * 1.6);
      });
    });
  }
  // ambient score: slow organ-like chords chosen by mood
  setMood(m, fromLoad) {
    if (!fromLoad) { this.mood = m; this.musicT = 0; }
    if (!this.ctx) return;
    const b = this.buf['bed_' + m], t = this.t;
    if (this.bed && this.bed.name === 'bed_' + m) return;
    if (this.bed) { const o = this.bed; o.g.gain.setTargetAtTime(0, t, 1.2); o.src.stop(t + 6); this.bed = null; }
    if (!b) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = b; src.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, t, 1.5);
    src.connect(g); g.connect(this.bedBus); src.start();
    this.bed = { name: 'bed_' + m, src, g };
  }
  music(dt) {
    if (!this.ctx) return;
    this.musicT -= dt;
    if (this.musicT > 0) return;
    const A = 55;
    const prog = {
      space: [[0, 7, 12, 15], [-4, 3, 8, 12], [-2, 5, 10, 14], [-7, 0, 7, 12]],
      tense: [[0, 6, 12, 13], [-1, 6, 11, 12], [0, 3, 7, 13], [-2, 4, 10, 11]],
      hole: [[-12, 0, 1, 7], [-12, -1, 0, 6]],
      wonder: [[0, 7, 12, 16, 19], [5, 12, 16, 21], [-3, 4, 9, 12, 16], [7, 11, 14, 19]],
      menu: [[0, 7, 12, 15, 19], [-4, 3, 8, 12, 15], [-2, 5, 10, 14, 17], [-5, 2, 7, 10, 14]],
    }[this.mood] || [[0, 7, 12]];
    const ch = prog[this.chordIdx++ % prog.length];
    const dur = this.mood === 'hole' ? 10 : 9;
    const k = this.bed ? 0.7 : 1;   // chords sit a little lower once the ambient bed is playing
    this.swell(ch.map(s => A * 2 * Math.pow(2, s / 12)), dur, (this.mood === 'hole' ? 0.05 : 0.045) * k);
    this.musicT = dur * 0.82;
  }
  wormholeEnter() {
    if (!this.ctx) return;
    const t = this.t;
    if (!this.play('warp', 1.0, 1, { max: 1 })) this.whoosh(3.5, true, 0.4);
    let k = 0; const id = setInterval(() => { k += 0.4; this.setDistortion(k); if (k > 6) clearInterval(id); }, 200);
    this.lp.frequency.setTargetAtTime(5000, t, 1.0);
  }
  wormholeCalm() {
    if (!this.ctx) return;
    const t = this.t;
    this.setDistortion(0);
    this.lp.frequency.cancelScheduledValues(t); this.lp.frequency.setValueAtTime(18000, t);
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.linearRampToValueAtTime(this.enabled ? 0.9 : 0, t + 3.5);
  }
}

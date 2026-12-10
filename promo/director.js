// Promo-video director: stages cinematic shots in the live game, renders each frame
// deterministically at a fixed 30 fps, adds titles on a 2D canvas, and uploads JPEG
// frames to the dev server (POST /__frame). Not part of the shipped game.
const D = window.__dbg;
const THREE_V = D.camera.position.constructor;
const V = (x = 0, y = 0, z = 0) => new THREE_V(x, y, z);
const FPS = 30, DT = 1 / FPS, OUT_W = 1080, OUT_H = 1920;
const ease = t => t * t * (3 - 2 * t);
const clamp01 = t => Math.max(0, Math.min(1, t));
const lerpA = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// ---------- 2D compositor ----------
const out = document.createElement('canvas'); out.width = OUT_W; out.height = OUT_H;
const g = out.getContext('2d');
const CN = '"PingFang SC","Noto Sans SC","Hiragino Sans GB",sans-serif';
const EN = '"Helvetica Neue","Avenir Next",Helvetica,Arial,sans-serif';

function textLayer(cards, t) {
  for (const c of cards) {
    const a = clamp01((t - c.t0) / (c.fi ?? 0.7)) * clamp01((c.t1 - t) / (c.fo ?? 0.6));
    if (a <= 0) continue;
    const e = ease(a), rise = (1 - e) * 18;
    g.save(); g.globalAlpha = e; g.textAlign = 'center'; g.fillStyle = '#eef4ff';
    g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 24;
    let y = c.y * OUT_H + rise;
    if (c.kick) { g.font = `300 30px ${CN}`; g.letterSpacing = '14px'; g.fillStyle = 'rgba(200,220,255,.78)'; g.fillText(c.kick, OUT_W / 2 + 7, y - (c.big ? 150 : 96)); g.fillStyle = '#eef4ff'; }
    g.font = `${c.big ? 200 : 300} ${c.big ? 132 : 76}px ${CN}`;
    g.letterSpacing = `${(c.big ? 34 : 22) + (1 - e) * 16}px`;
    g.fillText(c.title, OUT_W / 2 + (c.big ? 17 : 11), y);
    if (c.en) { g.font = `300 ${c.big ? 30 : 24}px ${EN}`; g.letterSpacing = `${c.big ? 16 : 11}px`; g.fillStyle = 'rgba(200,220,255,.7)'; g.fillText(c.en, OUT_W / 2 + 6, y + (c.big ? 72 : 56)); }
    if (c.sub) { g.font = `300 32px ${CN}`; g.letterSpacing = '6px'; g.fillStyle = 'rgba(232,240,255,.85)'; g.fillText(c.sub, OUT_W / 2 + 3, y + (c.big ? 160 : 118)); }
    if (c.small) { g.font = `300 26px ${CN}`; g.letterSpacing = '5px'; g.fillStyle = 'rgba(200,215,240,.6)'; g.fillText(c.small, OUT_W / 2 + 3, y + (c.big ? 222 : 170)); }
    g.restore();
  }
}
function vignette(k) {
  const gr = g.createRadialGradient(OUT_W / 2, OUT_H * 0.48, OUT_H * 0.25, OUT_W / 2, OUT_H * 0.5, OUT_H * 0.75);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${k})`);
  g.fillStyle = gr; g.fillRect(0, 0, OUT_W, OUT_H);
}

// ---------- camera in the ship's frame ----------
const UP = V(0, 1, 0), _f = V(), _r = V(), _u = V(), _p = V(), _l = V();
function shipFrame(s) { _f.copy(s.fwd); _r.crossVectors(_f, UP).normalize(); _u.crossVectors(_r, _f).normalize(); }
function local(s, o, outV) { return outV.copy(s.pos).addScaledVector(_r, o[0]).addScaledVector(_u, o[1]).addScaledVector(_f, o[2]); }

let shotT = 0, cur = null;
function hook(camera, s) {
  if (!cur || !cur.cam) return;
  s.inv = 9; s.hull = 100; s.energy = 100;
  const k = ease(clamp01(shotT / cur.dur));
  shipFrame(s);
  const c = cur.cam;
  local(s, lerpA(c.p0, c.p1, k), _p);
  if (c.lookWorld) _l.copy(s.pos).lerp(c.lookWorld, c.lookK ?? 0.05);
  else local(s, lerpA(c.l0, c.l1 ?? c.l0, k), _l);
  camera.position.copy(_p);
  camera.up.copy(_u).applyAxisAngle(_f, (c.roll0 ?? 0) + ((c.roll1 ?? c.roll0 ?? 0) - (c.roll0 ?? 0)) * k);
  camera.lookAt(_l);
  const fov = c.fov0 + ((c.fov1 ?? c.fov0) - c.fov0) * k;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
window.__camHook = hook;

// ---------- shots ----------
const T = [];  // global timeline of title cards (seconds from video start)
const SHOTS = [
  { name: 'open', menu: true, dur: 5.0, cards: [{ t0: 0.8, t1: 4.5, y: 0.22, title: '为人类寻找下一个家园', en: 'FIND US A NEW HOME' }] },
  { name: 'earth', ch: 0, dur: 5.5, pos: [0, 160, -150], fwd: [0.05, 0.02, -1], pre: 1.5,
    cam: { p0: [2.6, 3.2, -11], p1: [-1.2, 1.6, -8.5], l0: [0, -1.5, 14], l1: [0, -0.6, 14], fov0: 58, fov1: 60, roll0: -0.1, roll1: 0.06 },
    cards: [{ t0: 0.6, t1: 5.0, y: 0.25, kick: '第一章', title: '离开地球', en: 'LEAVING EARTH' }] },
  { name: 'belt', ch: 1, dur: 5.0, pos: [200, 60, -2700], fwd: [0.1, 0, -1], pre: 2.5, boost: [1.2, 5], drones: 2,
    cam: { p0: [-2.6, 0.5, -6.2], p1: [2.2, 1.3, -7.6], l0: [0, 0.4, 20], fov0: 62, fov1: 70, roll0: 0.12, roll1: -0.06 },
    cards: [{ t0: 0.5, t1: 4.6, y: 0.24, kick: '第二章', title: '穿越陨石带', en: 'THE ASTEROID BELT' }] },
  { name: 'saturn', ch: 2, dur: 5.5, pos: [-200, 650, -2300], aim: [1500, -150, -6800], pre: 1.5,
    cam: { p0: [-7, 3.2, -16], p1: [-4, 2.0, -11], lookWorld: V(2400, -700, -5600), lookK: 0.012, fov0: 52, fov1: 48 },
    cards: [{ t0: 0.6, t1: 5.0, y: 0.22, kick: '第三章', title: '借力土星', en: 'SATURN SLINGSHOT' }] },
  { name: 'nebula', ch: 3, dur: 5.0, pos: [0, 0, -2400], fwd: [-0.05, 0.03, -1], pre: 2,
    cam: { p0: [4, 1.6, 9.5], p1: [3, 0.6, 4.5], l0: [0, 0, 0], l1: [0, 0, -6], fov0: 50, fov1: 55 },
    cards: [{ t0: 0.6, t1: 4.6, y: 0.24, kick: '第四章', title: '星云迷航', en: 'LOST IN THE NEBULA' }] },
  { name: 'hole', ch: 4, dur: 7.0, pos: [-350, 260, -2050], aim: [-420, 0, -5600], pre: 1.5,
    cam: { p0: [-3.5, 2.6, -17], p1: [-2.0, 1.6, -11], lookWorld: V(950, -80, -5400), lookK: 0.006, fov0: 58, fov1: 52 },
    cards: [{ t0: 0.8, t1: 6.5, y: 0.20, kick: '第五章', title: '黑洞边缘', en: 'THE EDGE OF TARTARUS', sub: '这里的一小时，是地球上的七年' }] },
  { name: 'tunnel', ch: 5, dur: 5.0, axis: true, pre: 3, boost: [2.6, 5], noEnergy: true,
    cam: { p0: [1.2, 0.8, -6.2], p1: [-1.0, 1.3, -7.2], l0: [0, 0.6, 30], fov0: 64, fov1: 74, roll0: -0.2, roll1: 0.15 },
    cards: [{ t0: 0.5, t1: 4.6, y: 0.24, kick: '第六章', title: '穿越虫洞', en: 'BEYOND SPACETIME' }] },
  { name: 'eden', ch: 6, dur: 6.5, pos: [500, 900, -5300], aim: [-500, -600, -10200], pre: 1.5,
    cam: { p0: [3, 1.2, -9], p1: [6, 3.5, -16], lookWorld: V(-500, -1300, -10200), lookK: 0.004, fov0: 50, fov1: 54 },
    cards: [{ t0: 1.0, t1: 6.2, y: 0.12, kick: '第七章', title: '新世界', en: 'A NEW WORLD', sub: '人类的新家园' }] },
  { name: 'end', menu: true, dur: 6.0, menuA: 1.3, dark: 0.5,
    cards: [{ t0: 0.6, t1: 99, fo: 1, y: 0.27, big: true, title: '星际穿越', en: 'INTERSTELLAR', sub: '七个章节 · 一场跨越 26 亿光年的远航', small: '手机竖屏触控 · 电脑键鼠操控' }] },
];

let nowT = -1; const sfxLog = [];
function hookAudio() {
  const A = D.audio; if (A.__logged) return; A.__logged = true; A.init();
  const orig = A.play.bind(A);
  A.play = function (name, gain = 1, rate = 1, o = {}) {
    if (nowT >= 0) {
      const nm = Array.isArray(name) ? name[(Math.random() * name.length) | 0] : name;
      let g2 = gain, pan = 0;
      if (o.pos) {
        const cam = D.camera; cam.updateMatrixWorld(); const m = cam.matrixWorldInverse.elements, p = o.pos;
        const lx = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], ly = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], lz = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
        const d = Math.hypot(lx, ly, lz); g2 *= 1 / (1 + Math.max(0, d - 40) / (o.ref || 260));
        pan = Math.max(-0.85, Math.min(0.85, lx / (Math.abs(lz) + Math.abs(lx) + 20)));
      }
      if (g2 >= 0.01) sfxLog.push({ t: +nowT.toFixed(3), name: nm, gain: +g2.toFixed(3), rate: +rate.toFixed(3), pan: +pan.toFixed(3), max: o.max || 5 });
      return orig(nm, gain, rate, o);
    }
    return orig(name, gain, rate, o);
  };
}
const status = window.__promoStatus = { frame: 0, total: 0, shot: '', done: false, err: null };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function upload(name, blob, dir = 'frames') {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(`/__frame?dir=${dir}&name=${name}`, { method: 'POST', body: blob }); if (r.ok) return; } catch (e) { }
    await wait(200);
  }
  throw new Error('upload failed ' + name);
}
const toBlob = () => new Promise(r => out.toBlob(r, 'image/jpeg', 0.93));

async function stage(shot) {
  status.shot = shot.name;
  D.key('Space', false);
  if (shot.menu) {
    cur = null; window.__camHook = null;
    if (D.G.state !== 'menu') { await D.toMenu(); }
    D.cam.menuA = shot.menuA ?? 0;
    D.sim(0.5);
    return;
  }
  window.__camHook = hook; cur = shot;
  await D.startChapter(shot.ch);
  while (D.G.state !== 'play') await wait(50);
  const s = D.ship, W = D.W;
  if (!shot.axis) {
    s.pos.set(...shot.pos);
    if (shot.aim) s.fwd.copy(V(...shot.aim)).sub(s.pos).normalize(); else s.fwd.set(...shot.fwd).normalize();
    s.vel.copy(s.fwd).multiplyScalar(W.def.cruise);
    for (const f of W.hazards) f.reset(s.pos);
    if (W.energy) W.energy.reset(s.pos);
  }
  if (shot.noEnergy && W.energy) { W.energy.mesh.visible = false; W.energy.halo.visible = false; }
  if (shot.drones) {
    const C = D.combat; shipFrame(s);
    for (let k = 0; k < shot.drones; k++) {
      const e = C.spawn(s); if (!e) break;
      e.off.set((k % 2 ? 1 : -1) * (22 + k * 6), 20 + k * 8, 120 + k * 30); e.hp = k ? 30 : 14;
      e.pos.copy(s.pos).addScaledVector(_r, e.off.x).addScaledVector(_u, e.off.y).addScaledVector(_f, e.off.z);
      e.fireT = 0.4 + k * 0.5;
    }
  }
  s.yawRate = s.pitchRate = 0;
  D.cam.trauma = 0;
  shotT = 0;
  // pre-roll (no capture) so trails, particles and smoothing settle
  const pre = shot.pre ?? 1.5;
  for (let t = 0; t < pre; t += DT) { if (shot.boost && shot.boost[0] <= 0) D.key('Space', true); D.step(DT); }
  shotT = 0;
}

async function run() {
  hookAudio(); document.documentElement.classList.remove('pc');  // the promo shows the phone UI
  D.forceRes(OUT_W / D.renderer.domElement.clientWidth);
  status.total = Math.round(SHOTS.reduce((a, s) => a + s.dur, 0) * FPS);
  let gt = 0, n = 0;
  const marks = [];
  for (const shot of SHOTS) {
    nowT = -1;
    await stage(shot);
    marks.push({ name: shot.name, t: gt });
    const frames = Math.round(shot.dur * FPS);
    for (let i = 0; i < frames; i++) {
      const t = i / FPS;
      shotT = t; nowT = gt + t;
      if (shot.boost) D.key('Space', t >= shot.boost[0] && t < shot.boost[1]);
      D.step(DT);
      g.globalAlpha = 1; g.drawImage(D.renderer.domElement, 0, 0, OUT_W, OUT_H);
      vignette(0.35 + (shot.dark ?? 0) * (0.6 * ease(clamp01(t / 2))));
      if (shot.dark) { g.fillStyle = `rgba(0,0,0,${shot.dark * 0.55 * ease(clamp01(t / 2.2))})`; g.fillRect(0, 0, OUT_W, OUT_H); }
      textLayer(shot.cards, t);
      // dip to black at cuts
      const fin = shot === SHOTS[0] ? 1.0 : 0.3, fout = shot === SHOTS[SHOTS.length - 1] ? 1.2 : 0.3;
      const b = 1 - Math.min(clamp01(t / fin), clamp01((shot.dur - t - DT) / fout));
      if (b > 0) { g.fillStyle = `rgba(0,0,0,${ease(b)})`; g.fillRect(0, 0, OUT_W, OUT_H); }
      await upload(`f${String(n).padStart(5, '0')}.jpg`, await toBlob());
      n++; status.frame = n;
    }
    gt += shot.dur;
  }
  nowT = -1; D.key('Space', false);
  await upload('sfx.json', new Blob([JSON.stringify(sfxLog)]), 'meta');
  await upload('marks.json', new Blob([JSON.stringify({ fps: FPS, marks, total: gt })]), 'meta');
  status.done = true;
}
window.__promoRun = () => run().catch(e => { status.err = String(e && e.stack || e); });
window.__promoPreview = async (name, t) => {   // render one still of a shot for framing checks
  const shot = SHOTS.find(s => s.name === name);
  D.forceRes(OUT_W / D.renderer.domElement.clientWidth);
  await stage(shot);
  const frames = Math.round(t * FPS);
  for (let i = 0; i < frames; i++) { shotT = i / FPS; if (shot.boost) D.key('Space', shotT >= shot.boost[0] && shotT < shot.boost[1]); D.step(DT); }
  g.globalAlpha = 1; g.drawImage(D.renderer.domElement, 0, 0, OUT_W, OUT_H);
  vignette(0.35); textLayer(shot.cards, t);
  await upload(`${name}.jpg`, await toBlob(), 'preview');
  return 'ok';
};

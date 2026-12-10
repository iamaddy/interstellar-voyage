import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { bakeSky, makeSkyDome, makeStars, makeDust, SKY_THEMES } from './sky.js';
import { createPlanet, createSun } from './planet.js';
import { createBlackHole, createWormhole, createTunnel, tunnelCenter } from './blackhole.js';
import { createShip, glowTexture } from './ship.js';
import { HazardField, EnergyField, Particles, createNebulaClouds } from './pools.js';
import { AudioSys } from './audio.js';
import { Combat } from './combat.js';
import { CHAPTERS, MENU, ARCHIVE } from './levels.js';

window.__booted = true;
const V3 = THREE.Vector3;
const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('c');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const rand = (a, b) => a + Math.random() * (b - a);

// ---------------- save ----------------
const SAVE_KEY = 'interstellar-save-v1';
const save = { unlocked: 1, archive: [], quality: 'auto', sound: 1, invert: 0, cleared: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { }
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } };

// ---------------- quality ----------------
const isMobile = matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
// keyboard/mouse hints only for computers; phones and tablets see touch hints alone
document.documentElement.classList.toggle('pc', !isMobile);
const QUAL = {
  low: { pr: 1.0, cube: 256, stars: 3500, steps: 70, rocks: 0.45, tex: 1024, dust: 260, neb: 0.55, msaa: 0, halfBloom: true },
  mid: { pr: 1.25, cube: 512, stars: 6000, steps: 90, rocks: 0.75, tex: 2048, dust: 420, neb: 0.8, msaa: 0, halfBloom: true },
  high: { pr: 1.6, cube: 1024, stars: 9000, steps: 120, rocks: 1, tex: 2048, dust: 600, neb: 1, msaa: 4, halfBloom: false },
};
let qName, Q;
const pickQuality = () => { qName = save.quality === 'auto' ? (isMobile ? 'mid' : 'high') : save.quality; Q = QUAL[qName]; };
pickQuality();

// ---------------- renderer & post ----------------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
} catch (e) { window.__bootFail('此设备不支持 WebGL2，无法运行游戏'); throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const pmrem = new THREE.PMREMGenerator(renderer);
const camera = new THREE.PerspectiveCamera(68, 9 / 16, 0.5, 90000);

const FINAL = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uAspect: { value: 9 / 16 }, uCA: { value: 0.15 }, uRadial: { value: 0 }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uStretch: { value: 0 }, uDil: { value: 0 }, uDamage: { value: 0 }, uHeatPos: { value: new THREE.Vector2(0.5, 0.7) }, uHeat: { value: 0 },
    uLensPos: { value: new THREE.Vector2(0.5, 0.5) }, uLensR: { value: 0 }, uLensK: { value: 0 }, uWhite: { value: 0 }, uGrain: { value: 0.012 }, uVig: { value: 0.55 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime,uAspect,uCA,uRadial,uStretch,uDil,uDamage,uHeat,uLensR,uLensK,uWhite,uGrain,uVig;
    uniform vec2 uCenter,uHeatPos,uLensPos;
    varying vec2 vUv;
    float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec2 asp=vec2(uAspect,1.0);
      vec2 uv=vUv;
      vec2 c=uv-0.5;
      float r2=dot(c*asp,c*asp);
      uv=0.5+c*(1.0-uStretch*0.28*r2);
      if(uLensK>0.0){ vec2 d=(uv-uLensPos)*asp; float dl=max(length(d),1e-4); if(dl>uLensR){ uv-=(d/dl)/asp*uLensK*uLensR*uLensR/dl; } }
      float hd=length((uv-uHeatPos)*asp); float hm=smoothstep(0.09,0.0,hd)*uHeat;
      uv+=vec2(sin(uv.y*190.0+uTime*31.0),cos(uv.x*170.0+uTime*27.0))*0.0017*hm;
      vec2 dir=uv-uCenter;
      float ca=uCA*0.004*(0.3+length(c*asp)*1.6)+uRadial*0.006;
      vec3 col=vec3(0.0); float tot=0.0;
      for(int i=0;i<12;i++){
        float t=float(i)/11.0;
        vec2 u2=uCenter+dir*(1.0-uRadial*0.16*t);
        float w=1.0-t*0.6;
        col.r+=texture2D(tDiffuse,u2+dir*ca).r*w;
        col.g+=texture2D(tDiffuse,u2).g*w;
        col.b+=texture2D(tDiffuse,u2-dir*ca).b*w;
        tot+=w;
        if(uRadial<0.003) break;
      }
      col/=tot;
      float lum=dot(col,vec3(0.3,0.59,0.11));
      col=mix(col,lum*vec3(1.1,0.92,0.72),uDil*0.45);
      float er=length(c*asp*1.15);
      col+=vec3(0.6,0.06,0.02)*uDamage*smoothstep(0.25,0.85,er);
      col*=1.0-uVig*smoothstep(0.3,1.05,er)-uDil*0.35*smoothstep(0.2,0.9,er);
      col+=(hash(vUv*1000.0+fract(uTime)*91.0)-0.5)*uGrain*(0.3+lum);
      col=mix(col,vec3(6.0),uWhite);
      gl_FragColor=vec4(max(col,0.0),1.0);
    }`,
};

let composer, bloom, finalPass, renderPass;
function setupComposer() {
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa });
  composer = new EffectComposer(renderer, rt);
  renderPass = new RenderPass(new THREE.Scene(), camera);
  composer.addPass(renderPass);
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.3, 1.1);
  if (Q.halfBloom) { const bs = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => bs(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2))); }
  composer.addPass(bloom);
  finalPass = new ShaderPass(FINAL);
  composer.addPass(finalPass);
  composer.addPass(new OutputPass());
}
setupComposer();

let dyn = 1;
// wide screens (desktop, tablets/phones in landscape) get a full-window landscape stage
function layoutMode() {
  const desk = innerWidth / innerHeight > 1.15 && innerWidth >= 900;
  document.documentElement.classList.toggle('desk', desk);
  return desk;
}
function resize() {
  const desk = layoutMode();
  const w = stage.clientWidth, h = stage.clientHeight;
  G.fovK = desk ? 0.8 : 1;   // vertical FOV: narrower in landscape so the wide horizontal view doesn't stretch
  const pr = Math.max(0.8, Math.min(window.devicePixelRatio || 1, Q.pr) * dyn);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  finalPass.uniforms.uAspect.value = w / h;
  G.W = w; G.H = h;
}

// ---------------- global state ----------------
const G = { state: 'loading', chapter: 0, time: 0, cockpit: false, W: 1, H: 1, stats: null, fovK: 1 };
const audio = new AudioSys();
audio.listener = camera;
// UI feedback: every button taps; buttons that launch a flight get the launch cue
const LAUNCH = new Set(['bStart', 'bRestart', 'bRetry']);
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  audio.init(); audio.ui(LAUNCH.has(b.id) || b.closest('#chapList') ? 'launch' : 'tap');
}, true);
audio.enabled = !!save.sound;
const ship = { pos: new V3(), vel: new V3(), fwd: new V3(0, 0, -1), yawRate: 0, pitchRate: 0, bank: 0, boost: 0, bonus: 0, energy: 100, hull: 100, inv: 0, acc: 0 };
const shipModel = createShip();
const trail = new Particles(700);
const sparks = new Particles(600);
const combat = new Combat();
const UP = new V3(0, 1, 0);
let W = null;

// ---------------- input ----------------
const input = { active: false, id: null, x0: 0, y0: 0, sx: 0, sy: 0, t0: 0, moved: false, latched: false, second: null, keys: {} };
const joy = $('joy'), joyKnob = joy.firstElementChild;
function stageXY(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
canvas.addEventListener('pointerdown', e => {
  audio.init();
  if (G.state !== 'play') return;
  if (input.active) { input.second = e.pointerId; return; }
  const [x, y] = stageXY(e);
  Object.assign(input, { active: true, id: e.pointerId, x0: x, y0: y, sx: 0, sy: 0, t0: performance.now(), moved: false, latched: false });
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  joy.style.left = x + 'px'; joy.style.top = y + 'px'; joyKnob.style.transform = '';
  joy.classList.add('on');
});
canvas.addEventListener('pointermove', e => {
  if (!input.active || e.pointerId !== input.id) return;
  const [x, y] = stageXY(e);
  const dx = x - input.x0, dy = y - input.y0, R = Math.max(56, Math.min(92, G.W * 0.2));
  if (Math.hypot(dx, dy) > 9) input.moved = true;
  // soft response curve: small drags give fine corrections, full deflection still turns hard
  const curve = v => Math.sign(v) * Math.pow(Math.abs(v), 1.45);
  input.sx = curve(clamp(dx / R, -1, 1)); input.sy = curve(clamp(-dy / R, -1, 1));
  const k = Math.min(1, R / Math.max(1, Math.hypot(dx, dy)));
  joyKnob.style.transform = `translate(${dx * k * 0.6}px,${dy * k * 0.6}px)`;
});
const endPointer = e => {
  if (e.pointerId === input.second) { input.second = null; return; }
  if (e.pointerId !== input.id) return;
  input.active = false; input.sx = input.sy = 0; input.latched = false;
  joy.classList.remove('on', 'boost');
};
canvas.addEventListener('pointerup', endPointer);
// desktop: hold the right mouse button to boost while steering with the left
canvas.addEventListener('mousedown', e => { if (e.button === 2) input.rmb = true; });
addEventListener('mouseup', e => { if (e.button === 2) input.rmb = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointercancel', endPointer);
addEventListener('keydown', e => {
  audio.init();
  input.keys[e.code] = true;
  if (e.code === 'KeyC' && G.state === 'play') toggleView();
  if ((e.code === 'Escape' || e.code === 'KeyP') && (G.state === 'play' || G.state === 'paused')) togglePause();
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => { input.keys[e.code] = false; });
addEventListener('blur', () => { input.keys = {}; input.rmb = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play' && !window.__noAutoPause) togglePause(); });

function readControls() {
  const k = input.keys;
  let sx = input.sx, sy = input.sy;
  if (k.ArrowLeft || k.KeyA) sx -= 1; if (k.ArrowRight || k.KeyD) sx += 1;
  if (k.ArrowUp || k.KeyW) sy += 1; if (k.ArrowDown || k.KeyS) sy -= 1;
  if (input.active && !input.latched && !input.moved && performance.now() - input.t0 > 260) input.latched = true;
  const boost = input.latched || input.second !== null || input.rmb || k.Space || k.ShiftLeft || k.ShiftRight;
  joy.classList.toggle('boost', !!(input.active && boost));
  return { sx: clamp(sx, -1, 1), sy: clamp(sy, -1, 1), boost: !!boost };
}

// ---------------- HUD refs ----------------
const hud = $('hud'), elDist = $('dist'), elSys = $('sysName'), elObj = $('objective'), elWarn = $('warn'), elToast = $('toast'), elHint = $('hint'), elDil = $('dilation');
const eBar = $('eBar'), hBar = $('hBar'), gGrav = $('gGrav'), gSpeed = $('gSpeed'), gravVal = $('gravVal'), spdVal = $('spdVal');
const markersEl = $('markers'), fadeEl = $('fade'), hurtEl = $('hurt'), capEl = $('caption');
const mkPool = [];
for (let i = 0; i < 7; i++) {
  const d = document.createElement('div'); d.className = 'mk';
  d.innerHTML = '<div class="ar"></div><div class="br"></div><div class="nm"></div><div class="ds"></div>';
  markersEl.appendChild(d); d.style.display = 'none';
  mkPool.push({ el: d, ar: d.children[0], nm: d.children[2], ds: d.children[3], last: '' });
}
const courseMk = (() => {
  const d = document.createElement('div'); d.className = 'mk course';
  d.innerHTML = '<div class="ar"><i></i><i></i><i></i></div><div class="br"></div><div class="nm">航线</div><div class="ds">返回航线</div>';
  markersEl.appendChild(d); d.style.opacity = 0;
  return { el: d, ar: d.children[0] };
})();
let toastTimer = 0;
function toast(t, sub = '', dur = 2.6) {
  elToast.innerHTML = '';
  elToast.textContent = t;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; elToast.appendChild(s); }
  elToast.classList.add('on'); toastTimer = dur;
}
let capTimer = null;
function caption({ kick = '', title = '', sub = '', info = '', film = false }, dur = 4) {
  $('capKick').textContent = kick; $('capTitle').textContent = title; $('capSub').textContent = sub; $('capInfo').innerHTML = info;
  capEl.classList.toggle('film', film);
  capEl.classList.add('on');
  clearTimeout(capTimer);
  if (dur > 0) capTimer = setTimeout(() => capEl.classList.remove('on', 'film'), dur * 1000);
}
const hideCaption = () => { clearTimeout(capTimer); capEl.classList.remove('on', 'film'); };

// ---------------- screens ----------------
const screens = ['menu', 'chapters', 'archive', 'settings', 'pause', 'fail', 'end'];
function show(name) { screens.forEach(s => $(s).classList.toggle('on', s === name)); }
let backTo = 'menu';

function renderChapters() {
  $('chapList').innerHTML = CHAPTERS.map((c, i) => `<button class="chap" data-ch="${i}" ${i + 1 > save.unlocked ? 'disabled' : ''}><span class="n">${i + 1}</span><span><div class="t">${c.title}</div><div class="d">${i + 1 > save.unlocked ? '尚未解锁' : c.sys}</div></span></button>`).join('');
}
function renderArchive() {
  const n = save.archive.length;
  $('recList').innerHTML = `<div class="foot" style="margin:-8px 0 8px">已记录 ${n} / ${ARCHIVE.length}</div>` + ARCHIVE.map(a => {
    const got = save.archive.includes(a.id);
    if (!got) return `<div class="rec locked"><div class="h"><span class="nm">未知天体</span><span class="ly">— —</span></div><p>继续航行以解锁这份档案。</p></div>`;
    return `<div class="rec"><div class="h"><span class="nm">${a.name}${a.habitable ? '<span class="badge">宜居</span>' : ''}</span><span class="ly">${a.ly}</span></div><div class="en">${a.en}</div><p>${a.info}</p><div class="st">${a.st.map(s => `<span>${s[0]} <b>${s[1]}</b></span>`).join('')}</div></div>`;
  }).join('');
}
function syncSettings() {
  document.querySelectorAll('#qSeg button').forEach(b => b.classList.toggle('on', b.dataset.q === save.quality));
  document.querySelectorAll('#sSeg button').forEach(b => b.classList.toggle('on', +b.dataset.s === save.sound));
  document.querySelectorAll('#iSeg button').forEach(b => b.classList.toggle('on', +b.dataset.i === save.invert));
}
const click = (id, fn) => $(id).addEventListener('click', e => { audio.init(); fn(e); });
click('bStart', () => startChapter(save.cleared ? 0 : Math.min(save.unlocked - 1, CHAPTERS.length - 1)));
click('bChapters', () => { renderChapters(); show('chapters'); });
click('bArchive', () => { renderArchive(); backTo = 'menu'; show('archive'); });
click('bSettings', () => { syncSettings(); show('settings'); });
$('chapList').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b && !b.disabled) { audio.init(); startChapter(+b.dataset.ch); } });
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => show(backTo === 'end' ? 'end' : 'menu')));
$('qSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  save.quality = b.dataset.q; persist(); syncSettings();
  const old = qName; pickQuality();
  if (old !== qName) { dyn = 1; setupComposer(); resize(); if (G.state === 'menu') buildWorld(MENU, -1); }
});
$('sSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; save.sound = +b.dataset.s; persist(); syncSettings(); audio.setEnabled(!!save.sound); });
$('iSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; save.invert = +b.dataset.i; persist(); syncSettings(); });
click('pauseBtn', () => togglePause());
click('bResume', () => togglePause());
click('bRestart', () => startChapter(G.chapter));
click('bQuit', () => toMenu());
click('bRetry', () => startChapter(G.chapter));
click('bFailQuit', () => toMenu());
click('bEndArchive', () => { renderArchive(); backTo = 'end'; show('archive'); });
click('bEndMenu', () => { backTo = 'menu'; toMenu(); });
click('viewBtn', () => toggleView());

function toggleView() {
  G.cockpit = !G.cockpit;
  $('cockpit').classList.toggle('on', G.cockpit);
  $('viewBtn').textContent = G.cockpit ? '追尾视角' : '驾驶舱';
}
function togglePause() {
  if (G.state === 'play') { G.state = 'paused'; show('pause'); hud.classList.remove('on'); input.active = false; input.sx = input.sy = 0; joy.classList.remove('on'); }
  else if (G.state === 'paused') { G.state = 'play'; show(null); hud.classList.add('on'); }
}

// ---------------- tweens ----------------
const tweens = [];
function tween(dur, fn, done) { const t = { t: 0, dur, fn, done }; tweens.push(t); return t; }
function runTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const t = tweens[i]; t.t += dt; const k = Math.min(1, t.t / t.dur);
    t.fn(k);
    if (k >= 1) { tweens.splice(i, 1); t.done && t.done(); }
  }
}
const fadeTo = (o, white = false, dur = 1.0) => new Promise(r => { fadeEl.classList.toggle('white', white); fadeEl.style.transition = `opacity ${dur}s ease`; fadeEl.style.opacity = o; setTimeout(r, dur * 1000 + 30); });
const nextFrame = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 150); });

// ---------------- world building ----------------
function disposeWorld(w) {
  w.scene.remove(shipModel.group, trail.points, sparks.points, chevrons.mesh, combat.group);
  w.disp.forEach(d => { try { d.dispose(); } catch (e) { } });
  w.scene.traverse(o => { if (o.isMesh && o.geometry && !o.userData.keep) { } });
}

function buildWorld(def, idx) {
  if (W) disposeWorld(W);
  const scene = new THREE.Scene();
  const w = {
    def, idx, scene, planets: [], bodies: [], hazards: [], energy: null, bh: null, worm: null, tunnel: null, beacon: null, markers: [], archives: [], timers: [],
    state: {}, t: 0, progress: 0, travel: 0, ship, disp: [], sunDir: new V3(...def.sun.dir).normalize(), axisFn: null,
  };
  W = w;
  // sky
  const themeName = def.sky === 'tunnel' ? 'dest' : def.sky;
  const sky = bakeSky(renderer, themeName, def.sky === 'tunnel' ? 128 : Q.cube, def.sky === 'tunnel' ? 1500 : Q.stars);
  w.sky = sky; w.disp.push(sky.skyRT, sky.lensRT);
  const env = pmrem.fromCubemap(sky.lensRT.texture);
  scene.environment = env.texture; w.disp.push(env);
  if (def.sky !== 'tunnel') {
    w.dome = makeSkyDome(sky.skyRT.texture, def.skyGain || 1); scene.add(w.dome);
    w.stars = makeStars(Q.stars, SKY_THEMES[def.sky]); w.stars.scale.setScalar(60000); scene.add(w.stars);
    w.disp.push(w.dome.geometry, w.dome.material, w.stars.geometry, w.stars.material);
  } else scene.background = new THREE.Color(0x000000);
  w.dust = makeDust(Q.dust, 240); scene.add(w.dust); w.disp.push(w.dust.geometry, w.dust.material);
  // lights
  const sunL = new THREE.DirectionalLight(new THREE.Color(...def.sun.color), def.sun.light);
  scene.add(sunL, sunL.target); w.sunL = sunL;
  scene.add(new THREE.HemisphereLight(0x26344d, 0x0a0806, 0.4));
  if (def.sun.size > 0) { w.sun = createSun(def.sun.color, def.sun.size * 7, 1); scene.add(w.sun); w.disp.push(w.sun.geometry, w.sun.material); }
  // ship reset
  ship.pos.set(0, 0, 0); ship.fwd.set(0, 0, -1); ship.vel.set(0, 0, -(def.cruise || 0)); ship.yawRate = ship.pitchRate = ship.bank = ship.boost = 0;
  ship.bonus = def.startBonus || 0; ship.energy = 100; ship.hull = 100; ship.inv = 1.5;
  scene.add(shipModel.group, trail.points, sparks.points, chevrons.mesh, combat.group);
  combat.reset(def.enemies);
  shipModel.group.visible = true;
  const sunCol = def.sun.color.map(c => c * def.sun.light * 0.5);

  const ctx = {
    state: w.state,
    planet(opts, pos, extra = {}) {
      const p = createPlanet(renderer, { ...opts, texW: Math.min(opts.texW || 2048, Q.tex) });
      p.group.position.set(...pos); p.setSunColor(sunCol);
      scene.add(p.group); w.planets.push(p); w.disp.push(p);
      if (extra.gm || extra.crash) w.bodies.push({ pos: p.group.position, gm: extra.gm || 0, r: p.radius, name: extra.name, crash: extra.crash, sling: extra.sling, planet: p });
      if (extra.archive) w.archives.push({ id: extra.archive, pos: p.group.position, r: extra.archiveR || p.radius * 2.6 });
      if (extra.name) w.markers.push({ name: extra.name, pos: p.group.position, kind: 'body', r: p.radius });
      return p;
    },
    hazards(o) {
      const f = new HazardField({ ...o, count: Math.max(24, Math.round(o.count * (o.kind === 'sing' ? 1 : Q.rocks))), axisFn: o.axis || null });
      f.reset(ship.pos); scene.add(f.group); w.hazards.push(f); w.disp.push(f);
      return f;
    },
    energy(o) {
      const e = new EnergyField({ count: o.count, axisFn: o.axis || null, spread: o.spread || 55 });
      e.reset(ship.pos); scene.add(e.group); w.energy = e; w.disp.push(e);
    },
    blackhole({ rs, pos, gm, menu }) {
      const bh = createBlackHole({ rs, position: new V3(...pos), sky: sky.lensRT.texture, steps: Q.steps, tiltX: menu ? 0.06 : 0.18, tiltZ: menu ? 0.02 : 0.12 });
      bh.mesh.material.transparent = true; bh.mesh.material.blending = THREE.NoBlending;
      scene.add(bh.mesh); w.bh = bh; w.disp.push(bh);
      if (gm) {
        w.bodies.push({ pos: bh.position, gm, r: rs * 2.8, name: '黑洞', crash: '飞船越过了事件视界，再也无法返回', bh: true });
        w.markers.push({ name: '塔耳塔洛斯', pos: bh.position, kind: 'deadly', r: rs * 3 });
        w.archives.push({ id: 'tartarus', pos: bh.position, r: rs * 34 });
      }
    },
    wormhole({ radius, pos }) {
      const dest = bakeSky(renderer, 'dest', Math.max(256, Q.cube / 2), 5000);
      w.disp.push(dest.skyRT, dest.lensRT);
      const wh = createWormhole({ radius, position: new V3(...pos), sky: sky.lensRT.texture, dest: dest.lensRT.texture });
      wh.material.transparent = true; wh.material.blending = THREE.NoBlending; wh.mesh.renderOrder = -1;
      scene.add(wh.mesh); w.worm = wh; w.disp.push(wh);
      w.markers.push({ name: '虫洞', pos: wh.position, kind: 'target', r: radius, always: true });
      w.archives.push({ id: 'gate', pos: wh.position, r: 2600 });
    },
    tunnel() {
      const t = createTunnel(46, 1600); scene.add(t.mesh); w.tunnel = t; w.axisFn = tunnelCenter; w.disp.push(t);
      const end = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(3, 3.2, 3.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      end.scale.setScalar(260); scene.add(end); w.tunnelEnd = end; w.disp.push(end.material);
    },
    nebula(count, area, colors) {
      const n = createNebulaClouds(renderer, Math.round(count * Q.neb), area, colors);
      scene.add(n.mesh); w.disp.push(n);
    },
    beacons(n) {
      w.state.found = 0; w.state.need = n;
      const g = new THREE.Group();
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(2.4, 1.9, 1.3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      core.scale.setScalar(26); g.add(core);
      const ringM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, 0.9), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(14, 0.12, 6, 96), ringM), r2 = new THREE.Mesh(new THREE.TorusGeometry(19, 0.08, 6, 96), ringM);
      g.add(r1, r2); scene.add(g);
      w.beacon = { g, core, r1, r2 }; w.disp.push(core.material, ringM, r1.geometry, r2.geometry);
      placeBeacon();
      w.markers.push({ name: '异常信号', pos: g.position, kind: 'target', r: 10, always: true });
    },
    archiveNow(id, delay) { w.timers.push({ t: delay, fn: () => unlockArchive(id) }); },
  };
  def.build(ctx);
  if (w.axisFn) { const a = w.axisFn(0, { x: 0, y: 0 }); ship.pos.set(a.x, a.y, 0); courseDir(0, ship.fwd); ship.vel.copy(ship.fwd).multiplyScalar(def.cruise); for (const f of w.hazards) f.reset(ship.pos); if (w.energy) w.energy.reset(ship.pos); }
  return w;
}

function placeBeacon() {
  const b = W.beacon;
  b.g.position.set(ship.pos.x * 0.4 + rand(-320, 320), ship.pos.y * 0.4 + rand(-160, 200), ship.pos.z - rand(2200, 2700));
}

function unlockArchive(id) {
  if (save.archive.includes(id)) return;
  save.archive.push(id); persist();
  const a = ARCHIVE.find(x => x.id === id);
  if (a && G.state === 'play') toast('档案已解锁 · ' + a.name, a.en);
}

// ---------------- chapter flow ----------------
async function startChapter(i) {
  G.state = 'transition';
  hud.classList.remove('on'); show(null); hideCaption();
  await fadeTo(1, false, 0.8);
  $('loading').style.opacity = 1; $('loading').style.display = 'flex';
  $('loadTxt').textContent = '正在生成星域'; $('loadBar').style.width = '30%';
  await nextFrame();
  G.chapter = i;
  buildWorld(CHAPTERS[i], i);
  $('loadBar').style.width = '80%';
  await nextFrame();
  try { renderer.compile(W.scene, camera); } catch (e) { }
  beginPlay(i);
  $('loading').style.opacity = 0; setTimeout(() => $('loading').style.display = 'none', 800);
  await fadeTo(0, false, 1.4);
}

function beginPlay(i) {
  const def = CHAPTERS[i];
  if (!G.stats || i === 0) G.stats = { time: 0, collected: 0, hits: 0, kills: 0, start: i };
  G.state = 'play';
  resetCamera();
  hud.classList.add('on');
  $('chapName').textContent = def.en;
  elSys.firstChild.textContent = def.sys;
  setObjective(def.objective);
  elHint.style.opacity = i === 0 ? 1 : 0.0;
  if (i === 0) setTimeout(() => { elHint.style.opacity = 0.55; }, 9000);
  caption({ kick: def.n, title: def.title, sub: def.en, info: def.objective.replace(/<[^>]+>/g, '') }, 4.2);
  audio.setMood(def.mood);
  W.state.year = 0;
}
function setObjective(html) { elObj.innerHTML = html; }

async function completeChapter() {
  if (G.state !== 'play' || window.__promo) return;
  const i = G.chapter;
  G.state = 'transition';
  save.unlocked = Math.max(save.unlocked, Math.min(CHAPTERS.length, i + 2)); persist();
  if (i === 5) return exitWormhole();
  toast('第' + '一二三四五六七'[i] + '章 完成', 'CHAPTER COMPLETE', 2.4);
  if (!audio.chapterComplete()) audio.swell([220, 330, 440, 554], 5, 0.04);
  await new Promise(r => setTimeout(r, 1800));
  startChapter(i + 1);
}

function fail(reason) {
  if (G.state !== 'play' || window.__promo) return;
  G.state = 'dying';
  sparks.burst(ship.pos.x, ship.pos.y, ship.pos.z, 140, 30, 1.8, 0.9, 1.6, 0.8, 0.35, ship.vel.clone().multiplyScalar(0.3));
  sparks.burst(ship.pos.x, ship.pos.y, ship.pos.z, 40, 10, 2.4, 2.0, 0.25, 0.3, 0.5);
  shipModel.group.visible = false;
  cam.trauma = 1;
  if (!audio.shipDestroyed()) audio.impact(1.6);
  hud.classList.remove('on');
  tween(0.25, k => finalPass.uniforms.uWhite.value = (1 - k) * 0.6);
  setTimeout(() => {
    G.state = 'fail';
    $('failTitle').textContent = reason.title || '任务失败';
    $('failWhy').textContent = reason.why || reason;
    show('fail');
  }, 1900);
}

async function enterWormhole() {
  G.state = 'transition';
  unlockArchive('gate');
  audio.wormholeEnter();
  hud.classList.remove('on');
  const f = finalPass.uniforms;
  tween(2.4, k => { f.uRadial.value = k * k * 1.2; f.uCA.value = 0.2 + k * 2; f.uWhite.value = smooth(0.55, 1, k); cam.trauma = Math.max(cam.trauma, k * 0.5); cam.fovKick = k * 40; });
  await new Promise(r => setTimeout(r, 2500));
  G.chapter = 5;
  buildWorld(CHAPTERS[5], 5);
  ship.vel.set(0, 0, -150);
  try { renderer.compile(W.scene, camera); } catch (e) { }
  audio.setDistortion(1.2);
  beginPlay(5);
  cam.fovKick = 0;
  tween(1.6, k => { f.uWhite.value = 1 - k; f.uRadial.value = lerp(1.2, 0.3, k); f.uCA.value = lerp(2.2, 0.8, k); });
}

async function exitWormhole() {
  const f = finalPass.uniforms;
  hud.classList.remove('on');
  audio.whoosh(1.2, true, 0.5);
  tween(1.1, k => { f.uWhite.value = k * k; f.uRadial.value = 0.3 + k; });
  await new Promise(r => setTimeout(r, 1150));
  audio.wormholeCalm();
  G.chapter = 6;
  const def = CHAPTERS[6];
  def.startBonus = 70;
  buildWorld(def, 6);
  try { renderer.compile(W.scene, camera); } catch (e) { }
  beginPlay(6);
  f.uRadial.value = 0; f.uCA.value = 0.15;
  tween(3.2, k => { f.uWhite.value = 1 - smooth(0, 1, k); });
  setTimeout(() => audio.swell([196, 294, 392, 494, 587], 9, 0.06), 600);
}

function discover() {
  G.state = 'discover';
  hud.classList.remove('on');
  input.active = false; joy.classList.remove('on');
  unlockArchive('eden');
  save.cleared = 1; persist();
  audio.setMood('wonder'); audio.musicT = 0;
  audio.swell([130.8, 196, 261.6, 329.6, 392, 523.3], 12, 0.07);
  setTimeout(() => caption({ kick: '发现宜居星球', title: '新伊甸', sub: 'NOVA EDEN', film: true, info: '<span class="ly">距离地球 约 26 亿光年</span>液态海洋覆盖 71% · 富氧大气 · 表面均温 18 °C<br>山脉、云层与流动的水。人类的新家园。' }, 0), 1200);
  setTimeout(() => {
    hideCaption();
    const s = G.stats;
    $('stats').innerHTML = [['航行时间', fmtTime(s.time)], ['能量粒子', s.collected], ['击毁敌机', s.kills || 0], ['撞击', s.hits]].map(x => `<div><div class="val">${x[1]}</div><div class="lbl">${x[0]}</div></div>`).join('');
    G.state = 'end'; show('end'); backTo = 'end';
  }, 13500);
}
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

async function toMenu() {
  G.state = 'transition';
  hud.classList.remove('on'); show(null); hideCaption();
  await fadeTo(1, false, 0.7);
  buildWorld(MENU, -1);
  G.state = 'menu';
  audio.setMood('menu'); audio.danger(0, 0); audio.setDistortion(0);
  finalPass.uniforms.uRadial.value = 0; finalPass.uniforms.uWhite.value = 0;
  show('menu');
  await fadeTo(0, false, 1.4);
}

// ---------------- camera ----------------
const cam = { off: new V3(0, 2.4, 9), lookOff: new V3(0, 0, -30), up: new V3(0, 1, 0), fov: 68, trauma: 0, distMul: 1, fovKick: 0, menuA: 0 };
function resetCamera() {
  cam.off.set(0, 2.2, 8.6).multiplyScalar(1.6); cam.lookOff.set(0, 2.9, -30); cam.up.set(0, 1, 0); cam.trauma = 0; cam.distMul = 1;
}
const _r = new V3(), _u = new V3(), _v = new V3(), _w = new V3(), _m = new THREE.Matrix4();
function updateCamera(dt) {
  const s = ship;
  _r.crossVectors(s.fwd, UP).normalize();
  _u.crossVectors(_r, s.fwd).normalize();
  const dm = cam.distMul;
  if (G.state === 'discover') {
    _v.copy(s.fwd).multiplyScalar(-24).addScaledVector(_u, 7).addScaledVector(_r, 9);
    cam.off.lerp(_v, damp(0.7, dt));
    const e = W.state.eden;
    if (e) { _w.subVectors(e.group.position, s.pos).normalize().multiplyScalar(520).addScaledVector(s.fwd, 260); }
    else _w.copy(s.fwd).multiplyScalar(60).addScaledVector(_u, -22);
    cam.lookOff.lerp(_w, damp(0.6, dt));
    camera.position.copy(s.pos).add(cam.off);
    cam.up.lerp(_u, damp(2, dt));
    camera.up.copy(cam.up); camera.lookAt(_v.copy(s.pos).add(cam.lookOff));
  } else if (G.cockpit) {
    camera.position.copy(s.pos).addScaledVector(s.fwd, 0.9).addScaledVector(_u, 0.34);
    _v.copy(_u).applyAxisAngle(s.fwd, -s.bank * 0.5);
    cam.up.lerp(_v, damp(4, dt));
    camera.up.copy(cam.up);
    camera.lookAt(_w.copy(s.pos).addScaledVector(s.fwd, 100));
  } else {
    _v.copy(s.fwd).multiplyScalar(-(8.6 * dm + s.boost * 1.8)).addScaledVector(_u, 2.2 * dm);
    cam.off.lerp(_v, damp(2.4, dt));
    _w.copy(s.fwd).multiplyScalar(30).addScaledVector(_u, 2.9 * dm);
    cam.lookOff.lerp(_w, damp(3.2, dt));
    camera.position.copy(s.pos).add(cam.off);
    _v.copy(_u).applyAxisAngle(s.fwd, -s.bank * 0.22);
    cam.up.lerp(_v, damp(1.8, dt)).normalize();
    camera.up.copy(cam.up);
    camera.lookAt(_w.copy(s.pos).add(cam.lookOff));
  }
  // shake (trauma^2), kept small for comfort
  cam.trauma = Math.max(0, cam.trauma - dt * 1.2);
  const sh = cam.trauma * cam.trauma;
  if (sh > 0.0005) {
    const t = G.time * 40;
    camera.position.addScaledVector(_r, Math.sin(t * 1.1) * sh * 0.32).addScaledVector(_u, Math.sin(t * 1.37 + 2) * sh * 0.26);
    camera.rotateZ(Math.sin(t * 0.9) * sh * 0.012);
  }
  const fovT = 66 + s.boost * 14 + Math.min(s.bonus, 90) / 90 * 7 + (W && W.tunnel ? 10 : 0) + cam.fovKick + (G.cockpit ? 6 : 0);
  cam.fov = lerp(cam.fov, fovT * G.fovK, damp(1.8, dt));
  if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}

function updateMenuCamera(dt) {
  cam.menuA += dt * 0.018;
  const R = 3100, a = cam.menuA + 2.4;
  const bh = W.bh;
  camera.position.set(Math.cos(a) * R, 170 + Math.sin(cam.menuA * 0.7) * 40, Math.sin(a) * R).add(bh.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(_v.copy(bh.position).add(_w.set(0, -330, 0)));
  if (camera.fov !== 62 * G.fovK) { camera.fov = 62 * G.fovK; camera.updateProjectionMatrix(); }
  // the ship drifts in the foreground, silhouetted against the disk
  _v.copy(bh.position).sub(camera.position).normalize();
  _r.crossVectors(_v, UP).normalize(); _u.crossVectors(_r, _v).normalize();
  ship.pos.copy(camera.position).addScaledVector(_v, 15).addScaledVector(_u, -2.6).addScaledVector(_r, 1.2 + Math.sin(G.time * 0.3) * 0.4);
  ship.fwd.copy(_v).addScaledVector(_r, 0.35).normalize();
  ship.bank = Math.sin(G.time * 0.4) * 0.12; ship.boost = 0.15;
}

// ---------------- course guidance ----------------
// A row of flat chevrons marks the route ahead; a HUD pointer appears when the ship strays.
const chevrons = (() => {
  const N = 14, SP = 75;
  const shape = new THREE.Shape([[0, -1], [1, 0.3], [1, 0.78], [0, -0.32], [-1, 0.78], [-1, 0.3]].map(p => new THREE.Vector2(p[0], p[1])));
  const geo = new THREE.ShapeGeometry(shape); geo.rotateX(Math.PI / 2); geo.rotateX(1.0);   // tip toward -Z, tilted up to face the chase camera
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.9, 1.3), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3(5.5, 5.5, 5.5), p = new V3(), c = new THREE.Color();
  const bx = new V3(), by = new V3(), bz = new V3(), dir = new V3(), pa = { x: 0, y: 0 }, pb = { x: 0, y: 0 }, UPV = new V3(0, 1, 0);
  for (let i = 0; i < N; i++) mesh.setColorAt(i, c.setRGB(0, 0, 0));
  function orient(t) {   // -Z along t, kept level with world up
    bz.copy(t).negate(); by.copy(UPV).addScaledVector(t, -t.dot(UPV)).normalize(); bx.crossVectors(by, bz);
    m4.makeBasis(bx, by, bz); q.setFromRotationMatrix(m4);
  }
  return {
    mesh,
    update(w, s, tgt, t) {
      mesh.visible = !w.tunnel && G.state === 'play';
      if (!mesh.visible) return;
      let k = 0, off = 0;
      if (tgt) { dir.subVectors(tgt, s.pos).normalize(); const proj = s.pos.dot(dir); off = SP - (((proj % SP) + SP) % SP); orient(dir); }
      else k = Math.floor(-s.pos.z / SP) + 1;
      for (let i = 0; i < N; i++) {
        let d;
        if (tgt) { d = off + i * SP; p.copy(s.pos).addScaledVector(dir, d); p.y -= 3; }
        else {
          const z = -(k + i) * SP; guidePath(z, pa); guidePath(z - 20, pb);
          p.set(pa.x, pa.y - 3, z); dir.set(pb.x - pa.x, pb.y - pa.y, -20).normalize(); orient(dir);
          d = s.pos.z - z;
        }
        m4.compose(p, q, sc); mesh.setMatrixAt(i, m4);
        const fade = smooth(30, 150, d) * smooth(N * SP, N * SP * 0.55, d);
        const wave = 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 3.2 - (k + i) * 0.75), 3);
        const b = 0.26 * fade * wave;
        mesh.setColorAt(i, c.setRGB(b, b, b));
      }
      mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    },
  };
})();
function guidePath(z, out) {
  if (W.def.guide) return W.def.guide(z, out);
  if (W.axisFn) return W.axisFn(z, out);
  out.x = 0; out.y = 0; return out;
}
const gTmp = { x: 0, y: 0 }, gDir = new V3();
// Where should the pilot be heading? Returns deviation 0..1 and fills w.guidePt
function updateGuide(w, s, dt) {
  const tgt = w.state.eden ? w.state.eden.group.position : (w.beacon && w.beacon.g.visible ? w.beacon.g.position : null);
  w.guideTarget = !!tgt;
  if (!w.guidePt) w.guidePt = new V3();
  let lat = 0;
  if (tgt) w.guidePt.copy(tgt);
  else {
    guidePath(s.pos.z - 420, gTmp); w.guidePt.set(gTmp.x, gTmp.y, s.pos.z - 420);
    guidePath(s.pos.z, gTmp); lat = Math.hypot(s.pos.x - gTmp.x, s.pos.y - gTmp.y) / (w.tunnel ? 1e9 : w.def.boundR);
  }
  gDir.subVectors(w.guidePt, s.pos).normalize();
  const ang = s.fwd.angleTo(gDir);
  const dev = w.tunnel ? 0 : Math.max(smooth(tgt ? 0.6 : 0.4, tgt ? 1.1 : 0.85, ang), smooth(0.4, 0.75, lat));
  w.guideDev = lerp(w.guideDev || 0, dev, damp(dev > (w.guideDev || 0) ? 3 : 1.5, dt));
  chevrons.update(w, s, tgt, G.time);
}

const cEnv = { ship, shipModel, sparks, audio, playing: false,
  damage: (amount, why, pos) => damageShip(amount, why, pos),
  onKill: () => { if (G.stats) G.stats.kills = (G.stats.kills || 0) + 1; ship.energy = Math.min(100, ship.energy + 6); cam.trauma = Math.min(1, cam.trauma + 0.07); },
  toast: (t, sub, dur) => toast(t, sub, dur) };
function combatEnv(playing) { cEnv.playing = playing; return cEnv; }

// ---------------- game update ----------------
const acc = new V3(), dvec = new V3(), vt = new V3(), cdir = new V3(), axis = { x: 0, y: 0 }, axis2 = { x: 0, y: 0 }, nz = new V3(), tmp = new V3();
let hudTimer = 0, collectPitch = 0;

function courseDir(z, out) {
  if (W.axisFn) { W.axisFn(z, axis); W.axisFn(z - 20, axis2); return out.set(axis2.x - axis.x, axis2.y - axis.y, -20).normalize(); }
  return out.set(0, 0, -1);
}
function getAxis(z) { if (W.axisFn) return W.axisFn(z, axis); axis.x = 0; axis.y = 0; return axis; }

function damageShip(amount, why, pos) {
  if (ship.inv > 0 || G.state !== 'play') return;
  ship.hull -= amount; ship.inv = 0.7; G.stats.hits++;
  cam.trauma = Math.min(1, cam.trauma + 0.4);
  hurtEl.style.transition = 'none'; hurtEl.style.opacity = 1;
  requestAnimationFrame(() => { hurtEl.style.transition = 'opacity .6s'; hurtEl.style.opacity = 0; });
  audio.impact(Math.min(1.4, amount / 20));
  const p = pos || ship.pos;
  sparks.burst(p.x, p.y, p.z, 30, 16, 0.8, 0.7, 1.4, 0.9, 0.5, ship.vel.clone().multiplyScalar(0.7));
  if (ship.hull <= 0) { ship.hull = 0; fail({ title: '飞船解体', why }); }
}

function update(dt, realDt) {
  const w = W; if (!w) return;
  w.t += dt; G.time += realDt;
  runTweens(realDt);
  for (const tm of w.timers) if (!tm.done) { tm.t -= dt; if (tm.t <= 0) { tm.done = true; tm.fn(); } }
  if (toastTimer > 0) { toastTimer -= realDt; if (toastTimer <= 0) elToast.classList.remove('on'); }
  audio.music(realDt);

  if (w.def.menu) {
    updateMenuCamera(dt);
    placeShipModel(dt, 0.4, 0.15);
    w.bh.update(w.t, camera.position);
    updateCommon(dt);
    audio.engine(0, 0, false);
    return;
  }

  const s = ship, def = w.def;
  const playing = G.state === 'play';
  const ctl = playing ? readControls() : { sx: 0, sy: 0, boost: false };
  if (playing) G.stats.time += dt;

  if (playing || G.state === 'discover' || G.state === 'transition') {
    // ---- steering: drag sets turn rate; release keeps heading (inertia)
    const yT = -ctl.sx * 0.85, pT = ctl.sy * 0.62 * (save.invert ? -1 : 1);
    // ease into a turn, settle a little quicker when the stick is released
    s.yawRate += (yT - s.yawRate) * damp(Math.abs(yT) > Math.abs(s.yawRate) ? 2.3 : 5.0, dt);
    s.pitchRate += (pT - s.pitchRate) * damp(Math.abs(pT) > Math.abs(s.pitchRate) ? 2.3 : 5.0, dt);
    if (G.state === 'discover') {
      // autopilot: ease into a tangent orbit above the planet
      const e = w.state.eden;
      dvec.subVectors(e.group.position, s.pos).normalize();
      tmp.crossVectors(dvec, UP).normalize();
      vt.copy(s.fwd).lerp(tmp.negate().addScaledVector(dvec, 0.15).normalize(), damp(0.4, dt));
      s.fwd.copy(vt).normalize();
      s.yawRate *= 0.9; s.pitchRate *= 0.9;
    } else {
      s.fwd.applyAxisAngle(UP, s.yawRate * dt);
      _r.crossVectors(s.fwd, UP).normalize();
      s.fwd.applyAxisAngle(_r, s.pitchRate * dt).normalize();
      const maxEl = 0.95, el = Math.asin(clamp(s.fwd.y, -1, 1));
      if (Math.abs(el) > maxEl) { const h = Math.hypot(s.fwd.x, s.fwd.z) || 1, k = Math.cos(maxEl) / h; s.fwd.x *= k; s.fwd.z *= k; s.fwd.y = Math.sin(Math.sign(el) * maxEl); s.pitchRate *= 0.5; }
    }
    // keep within a cone around the course so the voyage always moves forward
    courseDir(s.pos.z, cdir);
    const ang = s.fwd.angleTo(cdir), maxA = 1.05;
    let offCourse = false;
    if (ang > maxA && G.state !== 'discover') { s.fwd.lerp(cdir, clamp((ang - maxA) * dt * 3 / ang, 0, 1)).normalize(); offCourse = true; }

    // ---- boost & energy
    const wantBoost = ctl.boost && s.energy > 0.5;
    s.boost = lerp(s.boost, wantBoost ? 1 : 0, damp(wantBoost ? 3.2 : 2.2, dt));
    if (wantBoost && !s.wasBoost && playing) audio.boostIgnite();
    s.wasBoost = wantBoost;
    // low-hull warning
    if (playing && s.hull > 0 && s.hull < 25) { s.lowT = (s.lowT ?? 0) - dt; if (s.lowT <= 0) { audio.alarm(); s.lowT = 2.6; } } else s.lowT = 0;
    if (playing) {
      s.energy -= dt * (0.3 + (wantBoost ? 1.6 : 0));
      if (s.energy <= 0) { s.energy = 0; s.hull -= dt * 5; if (s.hull <= 0) { s.hull = 0; fail({ title: '能源耗尽', why: '生命维持系统已经停止运转。记得沿途收集能量粒子。' }); } }
    }
    s.bonus *= Math.exp(-dt / 13);
    s.inv -= dt;

    // ---- gravity
    acc.set(0, 0, 0);
    let prox = 0, bhLevel = 0, bhR = 99;
    for (const b of w.bodies) {
      dvec.subVectors(b.pos, s.pos); const r = dvec.length();
      if (b.gm > 0) acc.addScaledVector(dvec, b.gm / (r * r * r));
      if (b.crash && r < b.r + 2 && playing) { fail({ title: b.bh ? '坠入黑洞' : '坠毁', why: b.crash }); }
      if (!b.bh) prox = Math.max(prox, smooth(b.r * 3.4, b.r * 1.2, r));
      if (b.bh) { bhR = r / w.bh.rs; bhLevel = smooth(10, 3.3, bhR); }
      if (b.sling && playing) slingshot(b, r);
    }
    s.acc = acc.length();
    cam.distMul = lerp(cam.distMul, 1 + prox * 0.7 + bhLevel * 0.4, damp(1.2, dt));

    const target = (def.cruise + s.boost * def.boostAdd + s.bonus) * (G.state === 'discover' ? 0.5 : 1);
    s.vel.addScaledVector(acc, dt);
    vt.copy(s.fwd).multiplyScalar(target);
    s.vel.lerp(vt, damp(0.9, dt));
    s.pos.addScaledVector(s.vel, dt);

    // ---- lateral bounds / tunnel walls
    const ax = getAxis(s.pos.z);
    const ox = s.pos.x - ax.x, oy = s.pos.y - ax.y, off = Math.hypot(ox, oy);
    if (w.tunnel) {
      const lim = w.tunnel.radius - 7;
      if (off > lim) {
        const k = (off - lim);
        s.pos.x -= ox / off * k * 0.6; s.pos.y -= oy / off * k * 0.6;
        s.vel.x -= ox / off * k * 6 * dt * 10; s.vel.y -= oy / off * k * 6 * dt * 10;
        if (playing) { s.hull -= dt * 13; cam.trauma = Math.min(0.8, cam.trauma + dt * 3); if (Math.random() < 0.5) sparks.burst(s.pos.x, s.pos.y, s.pos.z, 4, 20, 0.5, 1, 2.5, 1.8, 1.2); if (s.hull <= 0) fail({ title: '时空撕裂', why: '飞船撞上了虫洞壁，被扭曲的时空撕碎。' }); }
        offCourse = true;
      }
    } else if (off > def.boundR) {
      const k = (off - def.boundR) / def.boundR;
      s.vel.x -= ox / off * k * 60 * dt; s.vel.y -= oy / off * k * 60 * dt;
      offCourse = true;
    }

    // ---- black hole effects: time dilation, disk heat, tidal stretch
    let dil = 0;
    if (w.bh && w.bodies.length) {
      const bh = w.bh;
      dvec.subVectors(s.pos, bh.position);
      const sd = dvec.dot(bh.diskNormal);
      const rr = Math.sqrt(Math.max(0, dvec.lengthSq() - sd * sd)) / bh.rs;
      if (w.state.lastSd !== undefined && Math.sign(sd) !== Math.sign(w.state.lastSd) && rr > bh.diskIn && rr < 11 && playing) damageShip(38, '飞船穿过吸积盘时被数百万度的等离子体烧毁。');
      if (Math.abs(sd) < bh.rs * 0.6 && rr > bh.diskIn && rr < 11 && playing) { s.hull -= dt * 14; if (s.hull <= 0) fail({ title: '吸积盘灼伤', why: '飞船在吸积盘的高温辐射中熔毁。' }); w.state.hot = true; } else w.state.hot = false;
      w.state.lastSd = sd;
      const gamma = Math.exp(9 / Math.pow(Math.max(bhR, 2.9), 1.5));
      w.state.gamma = gamma;
      if (playing) w.state.year += dt * (gamma - 1) * 0.55;
      dil = bhLevel;
      audio.danger(bhLevel, dt);
      if (playing) cam.trauma = Math.max(cam.trauma, bhLevel * 0.28);
    }
    w.bhLevel = bhLevel; w.dil = dil;
    w.offCourse = offCourse;
    updateGuide(w, s, dt);

    // ---- wormhole
    if (w.worm && playing) {
      const d = s.pos.distanceTo(w.worm.position);
      w.worm.material.uniforms.uPulse.value = smooth(1800, 300, d);
      if (d < w.worm.radius * 0.9) enterWormhole();
    }

    // ---- hazards
    for (const f of w.hazards) {
      const hit = f.update(dt, s.pos, playing && s.inv <= 0);
      if (hit) {
        tmp.set(hit.x, hit.y, hit.z);
        dvec.subVectors(s.pos, tmp).normalize();
        s.vel.multiplyScalar(0.55).addScaledVector(dvec, 18);
        damageShip(f.damage * Math.min(1.3, 0.7 + hit.s / f.maxS * 0.6), w.tunnel ? '飞船被引力奇点撕裂。' : '飞船在连续撞击中失去了结构完整性。', tmp);
      }
    }
    // ---- energy pickups
    if (w.energy) {
      const got = w.energy.update(dt, w.t, s.pos);
      if (got && playing) {
        s.energy = Math.min(100, s.energy + got * 6.5); G.stats.collected += got;
        audio.collect([0, 2, 4, 7, 9, 12][collectPitch++ % 6]);
        const p = w.energy.lastGot;
        sparks.burst(p[0], p[1], p[2], 9, 7, 0.6, 0.42, 0.3, 0.42, 0.8, s.vel.clone().multiplyScalar(0.8));
      }
    }
    // ---- beacons (nebula)
    if (w.beacon && w.state.found < w.state.need) {
      const b = w.beacon; b.r1.rotation.x += dt * 0.8; b.r1.rotation.y += dt * 0.5; b.r2.rotation.y -= dt * 0.6; b.r2.rotation.z += dt * 0.3;
      b.core.scale.setScalar(26 + Math.sin(w.t * 4) * 5);
      const d = s.pos.distanceTo(b.g.position);
      if (d < 32 && playing) {
        w.state.found++;
        if (!audio.beaconCapture()) { audio.collect(12); audio.swell([440, 660, 880], 3, 0.04); }
        s.energy = Math.min(100, s.energy + 25);
        sparks.burst(b.g.position.x, b.g.position.y, b.g.position.z, 70, 22, 1.4, 1.4, 1.2, 0.95, 0.6);
        toast(`引力信号 ${w.state.found} / ${w.state.need} 已捕获`, 'ANOMALY CAPTURED');
        setObjective(`已捕获引力异常信号 <b>${w.state.found} / ${w.state.need}</b>`);
        if (w.state.found < w.state.need) placeBeacon(); else b.g.visible = false;
      } else if (b.g.position.z > s.pos.z + 120 && playing) { placeBeacon(); toast('信号已重新定位', 'SIGNAL RELOCATED', 1.8); }
    }
    // ---- archives
    for (const a of w.archives) if (!a.done && s.pos.distanceTo(a.pos) < a.r) { a.done = true; unlockArchive(a.id); }

    w.travel = -s.pos.z;
    w.progress = clamp(w.travel / def.len, 0, 1);
    if (playing) {
      def.update(apiFor(w), dt);
      if (w.state.slingIn && !w.state.slung) setObjective('<b>引力弹弓进行中</b> · 保持航向');
    }
    placeShipModel(dt, 0.35 + s.boost * 0.65, s.boost);
    emitTrail(dt);
    combat.update(dt, combatEnv(playing));
    audio.engine(0.4 + Math.min(1, s.bonus / 80) * 0.3, s.boost, G.state === 'play' || G.state === 'discover');
  } else if (G.state === 'dying' || G.state === 'fail') {
    for (const f of w.hazards) f.update(dt, s.pos, false);
    s.pos.addScaledVector(s.vel, dt * 0.2);
    audio.engine(0, 0, false); audio.danger(0, dt);
  }

  // planets & bodies
  for (const p of w.planets) p.update(dt, w.sunDir, camera.position);
  if (w.bh) w.bh.update(w.t, camera.position);
  if (w.worm) w.worm.update(w.t);
  if (w.tunnel) {
    const u = w.tunnel.material.uniforms; u.uTime.value = w.t; u.uShipZ.value = s.pos.z - 260; u.uFlow.value = 1 + s.boost * 0.6;
    const left = (1 - w.progress) * w.def.len;
    if (w.tunnelEnd) { const a = getAxis(s.pos.z - Math.min(1200, left)); w.tunnelEnd.position.set(a.x, a.y, s.pos.z - Math.min(1200, left)); w.tunnelEnd.scale.setScalar(200 + smooth(1500, 0, left) * 900); }
  }
  if (G.state !== 'dying' && G.state !== 'fail') updateCamera(dt); else updateCamera(dt * 0.4);
  if (G.state !== 'play') chevrons.mesh.visible = false;
  if (window.__camHook) { window.__camHook(camera, ship, w, dt); camera.updateMatrixWorld(); for (const p of w.planets) p.update(0, w.sunDir, camera.position); if (w.bh) w.bh.update(w.t, camera.position); }
  updateCommon(dt);
  if (G.state === 'play') updateHUD(realDt);
  else markersEl.style.opacity = 0;
}

function apiFor(w) {
  return {
    get progress() { return w.progress; }, get travel() { return w.travel; }, state: w.state, ship,
    complete: completeChapter, toast, later: (t, fn) => w.timers.push({ t, fn }), discover,
  };
}

function slingshot(b, r) {
  const st = W.state, zone = b.sling * b.r;
  if (r < zone) {
    if (!st.slingIn) { st.slingIn = true; st.minR = r; toast('进入引力弹弓区域', 'GRAVITY ASSIST'); audio.whoosh(2, true, 0.18); }
    st.minR = Math.min(st.minR, r);
  } else if (st.slingIn && !st.slung) {
    st.slung = true;
    const q = clamp((zone - st.minR) / (zone - b.r * 1.15), 0, 1);
    const bonus = 45 + q * 70;
    ship.bonus = Math.max(ship.bonus, bonus);
    toast(`引力弹弓 +${(bonus * 0.45).toFixed(1)} km/s`, q > 0.6 ? 'PERFECT ASSIST' : 'GRAVITY ASSIST', 3.2);
    audio.whoosh(1.6, false, 0.35); audio.swell([293.7, 440, 587.3], 4, 0.05);
    setObjective('弹弓加速完成 · 继续前往土卫六方向');
    cam.trauma = 0.35;
  }
}

const shipQ = new THREE.Quaternion();
function placeShipModel(dt, power, boost) {
  const s = ship;
  shipModel.group.position.copy(s.pos);
  _m.lookAt(s.pos, _v.copy(s.pos).add(s.fwd), UP);
  shipQ.setFromRotationMatrix(_m);
  shipModel.group.quaternion.copy(shipQ);
  if (!W.def.menu) s.bank = lerp(s.bank, clamp(s.yawRate * 0.62, -0.9, 0.9), damp(3.5, dt));
  shipModel.body.rotation.z = s.bank;
  shipModel.body.rotation.x = lerp(shipModel.body.rotation.x, s.pitchRate * 0.18, damp(4, dt));
  shipModel.body.visible = !G.cockpit || W.def.menu || G.state === 'discover';
  shipModel.update(dt, power, boost);
}

function emitTrail(dt) {
  if (!shipModel.group.visible) return;
  const s = ship, n = 1 + Math.round(s.boost * 2);
  shipModel.body.updateMatrixWorld(true);
  shipModel.nozzles.forEach((p, i) => {
    for (let k = 0; k < n; k++) {
      nz.copy(p).setZ(p.z + 0.4 + k * 0.3);
      shipModel.body.localToWorld(nz);
      const sp = 18 + s.boost * 45;
      trail.emit(nz.x + rand(-0.06, 0.06), nz.y + rand(-0.06, 0.06), nz.z, s.vel.x * 0.75 - s.fwd.x * sp + rand(-1, 1), s.vel.y * 0.75 - s.fwd.y * sp + rand(-1, 1), s.vel.z * 0.75 - s.fwd.z * sp + rand(-1, 1),
        0.25 + s.boost * 0.3, (i === 0 ? 0.32 : 0.24) + s.boost * 0.22, 0.06 + s.boost * 0.08, 0.1 + s.boost * 0.12, 0.28 + s.boost * 0.3);
    }
  });
}

const sunTmp = new V3();
function updateCommon(dt) {
  const w = W, f = finalPass.uniforms;
  if (w.dome) w.dome.position.copy(camera.position);
  if (w.stars) { w.stars.position.copy(camera.position); w.stars.material.uniforms.uTime.value = G.time; w.stars.material.uniforms.uPR.value = renderer.getPixelRatio(); }
  if (w.sun) { w.sun.position.copy(camera.position).addScaledVector(w.sunDir, 40000); w.sun.material.uniforms.uTime.value = G.time; }
  w.sunL.position.copy(ship.pos).addScaledVector(w.sunDir, 200); w.sunL.target.position.copy(ship.pos);
  const du = w.dust.material.uniforms;
  du.uCam.value.copy(camera.position); du.uVel.value.copy(ship.vel); du.uStreak.value = 0.02 + ship.boost * 0.05 + (w.tunnel ? 0.05 : 0); du.uAlpha.value = w.def.menu ? 0.3 : 0.6 + ship.boost * 0.6;
  trail.update(dt, 1.6); sparks.update(dt, 0.4);
  const ps = G.H * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  trail.mat.uniforms.uScale.value = ps; sparks.mat.uniforms.uScale.value = ps;
  if (w.energy) w.energy.haloMat.uniforms.uScale.value = ps;
  // post-processing parameters
  f.uTime.value = G.time;
  const boost = ship.boost;
  if (G.state !== 'transition') {
    const tun = w.tunnel ? 1 : 0;
    f.uRadial.value = lerp(f.uRadial.value, (w.def.menu ? 0 : boost * 0.09) + tun * (0.16 + boost * 0.12) + (w.bhLevel || 0) * 0.1, damp(3, dt));
    f.uCA.value = lerp(f.uCA.value, 0.15 + boost * 0.35 + tun * 0.5 + (w.bhLevel || 0) * 1.0, damp(3, dt));
  }
  f.uStretch.value = lerp(f.uStretch.value, (w.bhLevel || 0) * 1.2, damp(2, dt));
  f.uDil.value = lerp(f.uDil.value, w.dil || 0, damp(2, dt));
  f.uDamage.value = lerp(f.uDamage.value, ship.hull < 30 && G.state === 'play' ? 0.24 + 0.08 * Math.sin(G.time * 2.2) : 0, damp(4, dt));
  // heat shimmer behind the main nozzle
  if (!w.def.menu && shipModel.group.visible && !G.cockpit) {
    nz.copy(shipModel.nozzles[0]).setZ(4.5); shipModel.body.localToWorld(nz); nz.project(camera);
    f.uHeatPos.value.set(nz.x * 0.5 + 0.5, nz.y * 0.5 + 0.5); f.uHeat.value = 0.4 + boost * 0.9;
  } else f.uHeat.value = 0;
  // weak lensing around the wormhole
  if (w.worm) {
    tmp.copy(w.worm.position).applyMatrix4(camera.matrixWorldInverse);
    if (tmp.z < 0) {
      nz.copy(w.worm.position).project(camera);
      const d = -tmp.z, sr = w.worm.radius / (d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.5;
      f.uLensPos.value.set(nz.x * 0.5 + 0.5, nz.y * 0.5 + 0.5); f.uLensR.value = sr * 1.02; f.uLensK.value = 0.5;
    } else f.uLensK.value = 0;
  } else f.uLensK.value = 0;
  f.uCenter.value.set(0.5, 0.55);
  bloom.strength = w.def.menu ? 0.5 : 0.42 + boost * 0.12 + (w.tunnel ? 0.18 : 0);
}

// ---------------- HUD ----------------
function updateHUD(dt) {
  const w = W, s = ship, def = w.def;
  markersEl.style.opacity = 1;
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.08;
    elDist.textContent = def.dist(w.progress, w);
    eBar.firstElementChild.style.width = s.energy.toFixed(1) + '%';
    eBar.classList.toggle('low', s.energy < 35); eBar.classList.toggle('crit', s.energy < 15);
    hBar.firstElementChild.style.width = Math.max(0, s.hull).toFixed(1) + '%';
    hBar.classList.toggle('low', s.hull < 50); hBar.classList.toggle('crit', s.hull < 25);
    const g = s.acc * 0.06;
    gravVal.textContent = g < 10 ? g.toFixed(2) : g.toFixed(1);
    gGrav.querySelector('i').style.height = (clamp(Math.log(1 + s.acc) / Math.log(1 + 140), 0, 1) * 100).toFixed(1) + '%';
    gGrav.classList.toggle('warn', s.acc > 12); gGrav.classList.toggle('crit', s.acc > 40);
    const spd = s.vel.length();
    spdVal.textContent = w.tunnel ? '∞' : (spd * 0.45).toFixed(1);
    gSpeed.querySelector('i').style.height = (clamp(spd / 260, 0, 1) * 100).toFixed(1) + '%';
    // warnings (most severe first)
    let warn = '';
    if (w.bhLevel > 0.55) warn = '引力过强 · 立即转向远离黑洞';
    else if (w.state.hot) warn = '吸积盘高温 · 船体正在受损';
    else if (s.hull < 25) warn = '船体严重受损';
    else if (s.energy < 15) warn = s.energy <= 0 ? '能源耗尽 · 生命维持失效' : '能源不足 · 收集能量粒子';
    else if (w.offCourse && w.tunnel) warn = '接近虫洞壁';
    if (warn !== elWarn.textContent) elWarn.textContent = warn;
    elWarn.classList.toggle('on', !!warn);
    if (w.bh && w.state.gamma) {
      elDil.classList.toggle('on', w.state.gamma > 1.15);
      elDil.innerHTML = `时间膨胀 <b>×${w.state.gamma.toFixed(2)}</b> · 地球已流逝 <b>${w.state.year.toFixed(1)}</b> 年`;
    } else elDil.classList.remove('on');
  }
  updateMarkers();
}

const fmtD = d => d * 12 >= 10000 ? (d * 12 / 10000).toFixed(1) + ' 万km' : Math.round(d * 12).toLocaleString('en-US') + ' km';
function updateMarkers() {
  const w = W, list = [];
  for (const m of w.markers) {
    const d = ship.pos.distanceTo(m.pos) - (m.r || 0);
    if (m.always || d < 9000) list.push({ m, d, cls: m.kind === 'deadly' ? 'deadly' : m.kind === 'target' ? 'target' : (d < m.r * 1.2 ? 'danger' : 'target') });
  }
  // hostile drones (nearest first)
  const foes = combat.active.map(e => ({ e, d: ship.pos.distanceTo(e.pos) })).sort((a, b) => a.d - b.d).slice(0, 3);
  for (const { e, d } of foes) list.push({ m: { name: combat.target === e ? '锁定' : '敌机', pos: e.pos }, d, cls: 'foe' + (combat.target === e ? ' lock' : '') });
  // nearest large rock ahead
  for (const f of w.hazards) {
    const n = f.nearest(ship.pos, w.tunnel ? 600 : 420);
    if (n) { const p = new V3(n.x, n.y, n.z); list.push({ m: { name: w.tunnel ? '引力奇点' : '危险天体', pos: p }, d: ship.pos.distanceTo(p), cls: 'danger' }); break; }
  }
  const Wd = G.W, Hd = G.H, M = 30;
  // course pointer (route mode only; target mode relies on the target's own marker)
  const cv = !w.tunnel && !w.guideTarget && w.guidePt && (w.guideDev || 0) > 0.3 && G.state === 'play';
  courseMk.el.style.opacity = cv ? Math.min(0.85, (w.guideDev - 0.3) * 2).toFixed(2) : 0;
  if (cv) placeMk(courseMk, w.guidePt, Wd, Hd, M, 'mk course');
  for (let i = 0; i < mkPool.length; i++) {
    const k = mkPool[i], it = list[i];
    if (!it) { k.el.style.display = 'none'; continue; }
    k.el.style.display = '';
    tmp.copy(it.m.pos).applyMatrix4(camera.matrixWorldInverse);
    const behind = tmp.z > 0;
    nz.copy(it.m.pos).project(camera);
    let x = (nz.x * 0.5 + 0.5) * Wd, y = (-nz.y * 0.5 + 0.5) * Hd;
    if (behind) { x = Wd - x; y = Hd - y; }
    const top = 96, bot = 90;
    const on = !behind && x > M && x < Wd - M && y > top && y < Hd - bot;
    let rot = 0;
    if (!on) {
      let dx = x - Wd / 2, dy = y - Hd / 2;
      if (behind && Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
      const kx = (Wd / 2 - M) / Math.max(1e-3, Math.abs(dx)), ky = ((dy < 0 ? Hd / 2 - top : Hd / 2 - bot)) / Math.max(1e-3, Math.abs(dy));
      const kk = Math.min(kx, ky);
      x = Wd / 2 + dx * kk; y = Hd / 2 + dy * kk;
      rot = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    }
    const cls = 'mk ' + it.cls + (on ? '' : ' edge');
    if (k.el.className !== cls) k.el.className = cls;
    k.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    k.ar.style.transform = `rotate(${rot.toFixed(0)}deg)`;
    if (k.last !== it.m.name) { k.nm.textContent = it.m.name; k.last = it.m.name; }
    k.ds.textContent = fmtD(Math.max(0, it.d));
  }
}

function placeMk(k, pos, Wd, Hd, M, base) {
  tmp.copy(pos).applyMatrix4(camera.matrixWorldInverse);
  const behind = tmp.z > 0;
  nz.copy(pos).project(camera);
  let x = (nz.x * 0.5 + 0.5) * Wd, y = (-nz.y * 0.5 + 0.5) * Hd;
  if (behind) { x = Wd - x; y = Hd - y; }
  const top = 96, bot = 90;
  const on = !behind && x > M && x < Wd - M && y > top && y < Hd - bot;
  let rot = 0;
  if (!on) {
    let dx = x - Wd / 2, dy = y - Hd / 2;
    if (behind && Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
    const kx = (Wd / 2 - M) / Math.max(1e-3, Math.abs(dx)), ky = ((dy < 0 ? Hd / 2 - top : Hd / 2 - bot)) / Math.max(1e-3, Math.abs(dy));
    const kk = Math.min(kx, ky);
    x = Wd / 2 + dx * kk; y = Hd / 2 + dy * kk;
    rot = Math.atan2(dy, dx) * 180 / Math.PI + 90;
  }
  const cls = base + (on ? '' : ' edge');
  if (k.el.className !== cls) k.el.className = cls;
  k.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
  k.ar.style.transform = `rotate(${rot.toFixed(0)}deg)`;
}

// ---------------- main loop ----------------
let last = performance.now(), frameAvg = 16, dynTimer = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (window.__hold) { last = now; return; }
  const realDt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state === 'loading') return;
  const scale = G.state === 'dying' ? 0.3 : 1;
  if (G.state !== 'paused') update(realDt * scale, realDt);
  renderPass.scene = W.scene;
  composer.render(realDt);
  // dynamic resolution (ignore long gaps from background throttling)
  const rawMs = now - (loop.prev || now); loop.prev = now;
  if (rawMs > 0 && rawMs < 250) { frameAvg = lerp(frameAvg, rawMs, 0.05); dynTimer += rawMs / 1000; }
  if (dynTimer > 2.5 && G.state !== 'transition') {
    dynTimer = 0;
    if (frameAvg > 22 && dyn > 0.6) { dyn = Math.max(0.6, dyn - 0.1); resize(); }
    else if (frameAvg < 14.5 && dyn < 1) { dyn = Math.min(1, dyn + 0.08); resize(); }
  }
}

// ---------------- boot ----------------
async function boot() {
  const bar = $('loadBar'), txt = $('loadTxt');
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(stage);
  resize();
  bar.style.width = '20%'; txt.textContent = '正在校准星图';
  await nextFrame();
  let t0 = performance.now();
  buildWorld(MENU, -1);
  (window.__t=window.__t||[]).push(['build', performance.now() - t0]);
  bar.style.width = '70%'; txt.textContent = '正在计算引力场';
  await nextFrame();
  t0 = performance.now();
  try { renderer.compile(W.scene, camera); } catch (e) { }
  (window.__t=window.__t||[]).push(['compile', performance.now() - t0]);
  updateMenuCamera(0);
  bar.style.width = '100%';
  G.state = 'menu';
  audio.setMood('menu');
  requestAnimationFrame(loop);
  await nextFrame();
  $('loading').style.opacity = 0; setTimeout(() => $('loading').style.display = 'none', 900);
  show('menu');
  fadeTo(0, false, 2.2);
}
requestAnimationFrame(t => { last = t; });
boot().catch(e => { console.error(e); window.__bootFail('启动失败：' + e.message); });
window.__dbg = { audio, sim(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) update(dt, dt); renderPass.scene = W.scene; composer.render(dt); }, key(code, down) { input.keys[code] = down; }, get composer() { return composer; }, get dyn() { return dyn; }, get frameAvg() { return frameAvg; }, get W() { return W; }, get bloom() { return bloom; }, get finalPass() { return finalPass; }, G, ship, shipModel, camera, renderer, combat, startChapter: i => startChapter(i), toMenu: () => toMenu(), cam, shipModel, step(dt) { update(dt, dt); renderPass.scene = W.scene; composer.render(dt); }, forceRes(pr) { const w = stage.clientWidth, h = stage.clientHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); finalPass.uniforms.uAspect.value = w / h; G.W = w; G.H = h; } };

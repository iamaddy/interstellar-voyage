import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function canvasTex(size, draw, srgb = true, rep = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// Hull plating: panel grid, offset seams, rivets, subtle tonal variation and grime
function hullMaps() {
  const S = 1024, rnd = mulberry(7);
  const panels = [];
  for (let row = 0; row < 8; row++) {
    let x = -rnd() * 60;
    const h = S / 8;
    while (x < S) { const w = 70 + rnd() * 160; panels.push([x, row * h, w, h, rnd()]); x += w; }
  }
  const map = canvasTex(S, (g) => {
    g.fillStyle = '#c3c7cd'; g.fillRect(0, 0, S, S);
    for (const [x, y, w, h, r] of panels) { const v = 182 + r * 34 | 0; g.fillStyle = `rgb(${v},${v + 2},${v + 5})`; g.fillRect(x + 2, y + 2, w - 4, h - 4); }
    g.strokeStyle = 'rgba(38,42,48,.85)'; g.lineWidth = 2.2;
    for (const [x, y, w, h] of panels) g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle = 'rgba(60,64,70,.7)';
    for (const [x, y, w, h] of panels) { for (let k = 8; k < w - 6; k += 14) { g.fillRect(x + k, y + 6, 2, 2); g.fillRect(x + k, y + h - 8, 2, 2); } }
    for (let i = 0; i < 26; i++) { const [x, y, w, h] = panels[(rnd() * panels.length) | 0]; g.fillStyle = 'rgba(70,76,84,.55)'; g.fillRect(x + w * 0.2, y + h * 0.3, w * 0.35, h * 0.28); g.strokeStyle = 'rgba(30,34,40,.8)'; g.strokeRect(x + w * 0.2, y + h * 0.3, w * 0.35, h * 0.28); }
    for (let i = 0; i < 18; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, 'rgba(90,78,64,.10)'); gr.addColorStop(1, 'rgba(90,78,64,0)'); g.save(); g.translate(rnd() * S, rnd() * S); g.scale(60 + rnd() * 140, 20 + rnd() * 60); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore(); }
  }, true, 2);
  const bump = canvasTex(S, (g) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    for (const [x, y, w, h, r] of panels) { const v = 120 + r * 30 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 2, y + 2, w - 4, h - 4); }
    g.strokeStyle = '#202020'; g.lineWidth = 3;
    for (const [x, y, w, h] of panels) g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle = '#e0e0e0';
    for (const [x, y, w, h] of panels) { for (let k = 8; k < w - 6; k += 14) { g.fillRect(x + k, y + 6, 2, 2); g.fillRect(x + k, y + h - 8, 2, 2); } }
  }, false, 2);
  const rough = canvasTex(S, (g) => {
    g.fillStyle = '#5c5c5c'; g.fillRect(0, 0, S, S);
    for (const [x, y, w, h, r] of panels) { const v = 70 + r * 70 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, w, h); }
  }, false, 2);
  return { map, bump, rough };
}
function foilBump() {
  const rnd = mulberry(3);
  return canvasTex(256, (g, S) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.08 + rnd() * 0.18})`;
      g.beginPath(); const x = rnd() * S, y = rnd() * S; g.moveTo(x, y);
      for (let k = 0; k < 4; k++) g.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 60);
      g.fill();
    }
  }, false, 1);
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Lathe along the ship axis: profile [radius, y] with +y toward the nose (-Z)
function lathe(prof, seg = 40, open = false) {
  const g = new THREE.LatheGeometry(prof.slice().reverse().map(p => new THREE.Vector2(p[0], p[1])), seg);  // tail→nose order gives outward faces
  g.rotateX(-Math.PI / 2);
  return g;
}

const FLAME_VERT = /* glsl */`varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP=position; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const FLAME_FRAG = /* glsl */`
uniform float uTime,uPower; varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
void main(){
  float t=clamp(vP.z,0.0,1.0); // 0 nozzle -> 1 tail
  float fres=pow(abs(dot(vN,vV)),1.5);
  float n=snoise(vec3(vP.x*6.0,vP.y*6.0,vP.z*5.0-uTime*16.0))*0.5+0.5;
  float shock=0.5+0.5*sin(vP.z*38.0-uTime*30.0);
  float body=(1.0-t)*(0.55+0.45*n)*fres;
  body+=pow(1.0-t,6.0)*0.8;
  body*=0.85+0.25*shock*(1.0-t);
  vec3 core=vec3(0.85,0.93,1.0), edge=vec3(0.25,0.45,1.0);
  vec3 col=mix(edge,core,pow(fres,2.0)*(1.0-t));
  gl_FragColor=vec4(col*body*uPower*0.9,1.0);
}`;

export function createShip() {
  const group = new THREE.Group();   // world transform (position + heading)
  const body = new THREE.Group();    // visual bank / pitch wobble
  group.add(body);
  const hm = hullMaps();
  const hull = new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.6, roughness: 0.55, map: hm.map, bumpMap: hm.bump, bumpScale: 0.9, roughnessMap: hm.rough, envMapIntensity: 1.0 });
  const titan = new THREE.MeshStandardMaterial({ color: 0x8d939a, metalness: 0.85, roughness: 0.36, envMapIntensity: 1.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23272c, metalness: 0.65, roughness: 0.52 });
  const fb = foilBump();
  const foil = new THREE.MeshStandardMaterial({ color: 0xc9a254, metalness: 1.0, roughness: 0.26, bumpMap: fb, bumpScale: 1.4, envMapIntensity: 1.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x05080d, metalness: 1.0, roughness: 0.04, envMapIntensity: 2.0 });
  const radiator = new THREE.MeshStandardMaterial({ color: 0x1a1f27, metalness: 0.45, roughness: 0.42 });
  const nozzleIn = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.55, 1.5), toneMapped: false, side: THREE.DoubleSide });
  const bell = new THREE.MeshStandardMaterial({ color: 0x3a3532, metalness: 0.9, roughness: 0.35, side: THREE.DoubleSide });
  const windowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.65), toneMapped: false });
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; };
  const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, r);
  const mirror = fn => [-1, 1].forEach(fn);

  // ---- fuselage: refined lathe hull, slightly flattened
  const fusProf = [[0, 2.25], [0.05, 2.2], [0.15, 1.98], [0.26, 1.6], [0.36, 1.08], [0.43, 0.5], [0.47, -0.15], [0.47, -0.85], [0.43, -1.3], [0.36, -1.52], [0.27, -1.6], [0, -1.6]];
  const fus = add(lathe(fusProf, 48), hull); fus.scale.set(1, 0.82, 1);
  // panel seam rings
  [[0.36, 1.05], [0.44, 0.45], [0.475, -0.35], [0.46, -0.95]].forEach(([r, y]) => {
    const t = add(new THREE.TorusGeometry(r + 0.004, 0.012, 6, 48), dark, 0, 0, -y); t.scale.set(1, 0.82, 1);
  });
  // nose sensor tip & boom
  add(lathe([[0, 0.25], [0.035, 0.12], [0.05, 0]], 16), titan, 0, 0, -2.2);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.6, 6), titan, 0, 0, -2.6, Math.PI / 2);
  // canopy with frame
  const cg = new THREE.SphereGeometry(0.24, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2); cg.scale(1, 0.62, 2.3);
  add(cg, glass, 0, 0.22, -1.12);
  const frame = rbox(0.022, 0.03, 1.05, 0.008);
  mirror(sx => add(frame, titan, sx * 0.1, 0.355, -1.12, 0, 0, sx * -0.35));
  add(rbox(0.46, 0.03, 0.03, 0.01), titan, 0, 0.32, -0.92);
  add(rbox(0.36, 0.03, 0.03, 0.01), titan, 0, 0.3, -1.38);
  // crew windows along the flanks
  mirror(sx => { for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.012, 0.045, 0.1), windowMat, sx * 0.448, 0.1, -0.6 + i * 0.17); });
  // dorsal spine with heat-sink fin array
  add(rbox(0.24, 0.12, 2.1, 0.035), titan, 0, 0.4, 0.3);
  const fin = new THREE.BoxGeometry(0.46, 0.16, 0.014);
  for (let i = 0; i < 11; i++) add(fin, radiator, 0, 0.53, -0.35 + i * 0.12);
  add(rbox(0.5, 0.025, 1.36, 0.01), titan, 0, 0.615, 0.25);
  // belly keel, foil bays, sensor dish
  add(rbox(0.56, 0.13, 1.5, 0.04), dark, 0, -0.36, 0.35);
  mirror(sx => add(rbox(0.26, 0.17, 0.56, 0.03), foil, sx * 0.34, -0.26, -0.05));
  const dish = new THREE.SphereGeometry(0.17, 24, 10, 0, Math.PI * 2, 0, 0.9);
  add(dish, titan, 0, -0.58, -0.55, Math.PI, 0, 0).material.side = THREE.DoubleSide;
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), dark, 0, -0.5, -0.55);
  // RCS thruster quads
  const rcs = rbox(0.09, 0.07, 0.11, 0.015);
  mirror(sx => { add(rcs, dark, sx * 0.3, 0.02, -1.45); add(rcs, dark, sx * 0.44, 0.05, 1.05); });
  // mast antenna
  add(new THREE.CylinderGeometry(0.01, 0.014, 0.75, 6), titan, 0.12, 0.85, 0.95, 0.28, 0, 0);
  add(new THREE.SphereGeometry(0.025, 8, 6), titan, 0.12, 1.2, 1.05);

  // ---- swept wings (extruded, beveled) with inset radiator panels
  const wingShape = new THREE.Shape([[0.3, 0.5], [1.98, -0.28], [1.98, -0.86], [0.3, -0.98]].map(p => new THREE.Vector2(p[0], p[1])));
  const wg = new THREE.ExtrudeGeometry(wingShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.02, bevelSegments: 2 });
  wg.rotateX(-Math.PI / 2); wg.translate(0, -0.025, 0);
  const pShape = new THREE.Shape([[0.55, 0.18], [1.75, -0.36], [1.75, -0.74], [0.55, -0.82]].map(p => new THREE.Vector2(p[0], p[1])));
  const pg = new THREE.ExtrudeGeometry(pShape, { depth: 0.012, bevelEnabled: false });
  pg.rotateX(-Math.PI / 2);
  const ribG = new THREE.BoxGeometry(0.012, 0.016, 0.5);
  mirror(sx => {
    const w = new THREE.Group(); w.position.set(0, -0.06, 0.42); w.rotation.z = sx * -0.06; w.scale.x = sx; body.add(w);
    add(wg, hull, 0, 0, 0, 0, 0, 0, w);
    add(pg, radiator, 0, 0.046, 0, 0, 0, 0, w);
    add(pg, radiator, 0, -0.058, 0, 0, 0, 0, w);
    for (let i = 0; i < 7; i++) { const x = 0.7 + i * 0.16; add(ribG, titan, x, 0.062, 0.58 - (x - 0.55) * 0.12, 0, 0, 0, w); }
    // leading-edge titanium strip
    const le = new THREE.BoxGeometry(1.86, 0.03, 0.03); const leM = add(le, titan, 1.14, 0, -0.11, 0, Math.atan2(0.78, 1.68), 0, w);
  });

  // ---- engine pods on short pylons
  const nozzles = [];
  const podProf = [[0, 0.98], [0.11, 0.98], [0.19, 0.92], [0.24, 0.72], [0.265, 0.3], [0.265, -0.4], [0.245, -0.75], [0.2, -0.9], [0, -0.9]];
  const podG = lathe(podProf, 36);
  const bellG = lathe([[0.18, 0], [0.205, -0.1], [0.27, -0.34]], 32);
  const ringG = new THREE.TorusGeometry(0.268, 0.013, 6, 36);
  const intakeG = new THREE.CircleGeometry(0.1, 24);
  mirror(sx => {
    const x = sx * 2.1, y = -0.1, z = 0.32;
    add(podG, hull, x, y, z);
    [-0.15, 0.08, 0.31].forEach(dz => add(ringG, titan, x, y, z + dz));
    add(intakeG, dark, x, y, z - 0.985, Math.PI, 0, 0);
    add(bellG, bell, x, y, z + 0.9);
    add(new THREE.CircleGeometry(0.17, 24), nozzleIn, x, y, z + 0.91);
    add(rbox(0.28, 0.07, 0.62, 0.02), titan, sx * 1.96, -0.07, 0.42);
    add(rbox(0.05, 0.22, 0.5, 0.015), dark, x, y + 0.27, z - 0.05);
    nozzles.push(new THREE.Vector3(x, y, z + 1.12));
  });
  // ---- main engine: bell + four vernier nozzles
  add(lathe([[0.27, 0], [0.31, -0.18], [0.43, -0.52]], 40), bell, 0, 0, 1.56);
  add(new THREE.CircleGeometry(0.26, 32), nozzleIn, 0, 0, 1.58);
  add(new THREE.TorusGeometry(0.43, 0.018, 6, 40), titan, 0, 0, 2.08);
  const vern = lathe([[0.05, 0], [0.06, -0.05], [0.085, -0.14]], 16);
  [[0.38, 0.26], [-0.38, 0.26], [0.38, -0.26], [-0.38, -0.26]].forEach(([vx, vy]) => add(vern, bell, vx, vy * 0.82, 1.45));
  nozzles.unshift(new THREE.Vector3(0, 0, 1.98));

  // nav lights
  const lightG = new THREE.SphereGeometry(0.05, 10, 8);
  const mk = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const red = add(lightG, mk(new THREE.Color(6, 0.4, 0.3)), -2.38, -0.1, 0.3);
  const green = add(lightG, mk(new THREE.Color(0.3, 6, 0.8)), 2.38, -0.1, 0.3);
  const strobe = add(lightG, mk(new THREE.Color(8, 8, 9)), 0, 0.64, 1.0);
  const beacon = add(lightG, mk(new THREE.Color(9, 3.5, 1)), 0, -0.44, -0.3);

  // flames
  const flameMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uPower: { value: 0.5 } }, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const fg = new THREE.ConeGeometry(1, 1, 24, 8, true);
  fg.rotateX(Math.PI / 2); // tip toward +z (behind the ship)
  fg.translate(0, 0, 0.5);  // z from 0..1
  const flames = nozzles.map((p, i) => {
    const f = new THREE.Mesh(fg, flameMat);
    f.position.copy(p);
    f.userData.r = i === 0 ? 0.3 : 0.19;
    f.renderOrder = 5;
    body.add(f);
    return f;
  });
  // nozzle glow sprites
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(0.25, 0.35, 0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const glows = nozzles.map((p, i) => { const s = new THREE.Sprite(glowMat); s.position.copy(p); s.scale.setScalar(i === 0 ? 0.9 : 0.65); body.add(s); return s; });

  const shipLight = new THREE.PointLight(0x7fa8ff, 0, 14, 2);
  shipLight.position.set(0, 0, 2.6);
  body.add(shipLight);

  let t = 0;
  return {
    group, body, nozzles, hull,
    update(dt, power, boost) {
      t += dt;
      flameMat.uniforms.uTime.value = t;
      flameMat.uniforms.uPower.value = 0.35 + power * 0.9;
      const len = 0.7 + power * 1.1 + boost * 2.2 + Math.sin(t * 60) * 0.05;
      flames.forEach(f => { const r = f.userData.r * (0.8 + boost * 0.15); f.scale.set(r, r, len * (f.userData.r / 0.22) * 0.8); });
      glows.forEach((g, i) => g.material.opacity = 0.25 + power * 0.35);
      shipLight.intensity = 1 + boost * 4;
      const blink = (t % 1.2) < 0.08 ? 1 : 0;
      strobe.visible = blink === 1;
      beacon.visible = (t % 1.7) < 0.9;
      red.visible = green.visible = true;
    },
  };
}

let _glowTex;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,.6)'); gr.addColorStop(0.45, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}

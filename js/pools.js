import * as THREE from 'three';
import { glowTexture } from './ship.js';

const rand = (a, b) => a + Math.random() * (b - a);

// Rock geometry: icosphere displaced with layered sine "noise"
function rockGeometry(seed, detail = 3, jag = 0.28) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, v = new THREE.Vector3();
  const dirs = Array.from({ length: 9 }, (_, i) => ({ d: new THREE.Vector3(Math.sin(seed * 3.1 + i * 7.3), Math.cos(seed * 1.7 + i * 2.1), Math.sin(seed * 5.3 + i * 4.7)).normalize(), f: 1.2 + i * 0.9, ph: seed * i, a: jag / (1 + i * 0.55) }));
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let h = 0;
    for (const o of dirs) h += Math.sin(v.dot(o.d) * o.f * 3 + o.ph) * o.a;
    const s = 1 + h;
    v.multiplyScalar(s);
    v.x *= 1 + Math.sin(seed) * 0.25; v.z *= 1 + Math.cos(seed * 2) * 0.3;
    p.setXYZ(i, v.x, v.y, v.z);
    const c = 0.75 + h * 0.8;
    col.set([c, c * 0.97, c * 0.93], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Tiny gravitational singularities inside the wormhole: black core, burning lensed rim
function singularityMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.0); vN=normalize(normalMatrix*mat3(instanceMatrix)*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){ float f=1.0-abs(dot(vN,vV)); float rim=pow(f,5.0); vec3 c=mix(vec3(1.0,0.55,0.2),vec3(1.0,0.92,0.8),rim)*rim*7.0; gl_FragColor=vec4(c,1.0);} `,
  });
}

function debrisGeometry(seed) {
  const g = new THREE.BoxGeometry(1.6, 0.12 + (seed % 3) * 0.2, 1 + (seed % 2));
  return g;
}

// Pooled hazard field: instances recycle ahead of the ship (object pool)
export class HazardField {
  constructor({ count = 600, variants = 4, kind = 'rock', color = 0x6d655c, minS = 1.5, maxS = 9, fieldR = 260, ahead = [80, 2200], hitScale = 0.85, damage = 22, rough = 0.95, metal = 0.05, drift = 2, clear = 120, axisFn = null, bigChance = 0.03, bigS = 26, detail = 3, safe = 0 }) {
    this.count = count; this.fieldR = fieldR; this.ahead = ahead; this.minS = minS; this.maxS = maxS; this.hitScale = hitScale; this.damage = damage; this.drift = drift;
    this.axisFn = axisFn; this.bigChance = bigChance; this.bigS = bigS; this.safe = safe;
    this.group = new THREE.Group();
    this.meshes = [];
    const mat = kind === 'sing' ? singularityMaterial() : new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: kind === 'rock', flatShading: kind === 'debris' });
    this.mat = mat;
    if (kind === 'sing') variants = 1;
    const per = Math.ceil(count / variants);
    for (let v = 0; v < variants; v++) {
      const geo = kind === 'sing' ? new THREE.SphereGeometry(1, 32, 16) : kind === 'debris' ? debrisGeometry(v) : rockGeometry(v * 1.37 + 0.5, kind === 'ice' ? 1 : detail, kind === 'ice' ? 0.35 : 0.3);
      const m = new THREE.InstancedMesh(geo, mat, per);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      this.group.add(m);
      this.meshes.push(m);
    }
    this.n = per * variants;
    this.pos = new Float32Array(this.n * 3); this.vel = new Float32Array(this.n * 3); this.scl = new Float32Array(this.n);
    this.quat = []; this.spin = [];
    for (let i = 0; i < this.n; i++) { this.quat.push(new THREE.Quaternion().random()); this.spin.push(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), rand(0.05, 0.8))); }
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._c = { x: 0, y: 0 };
    this.clear = clear; this.active = true;
  }
  axis(z) { if (this.axisFn) return this.axisFn(z, this._c); this._c.x = 0; this._c.y = 0; return this._c; }
  spawn(i, z0, z1, ship) {
    const z = rand(z0, z1);
    const c = this.axis(z);
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.fieldR;
    // bias toward the ship's lateral position so the field stays relevant
    const bx = ship ? (ship.x - c.x) * 0.6 : 0, by = ship ? (ship.y - c.y) * 0.6 : 0;
    this.pos[i * 3] = c.x + bx + Math.cos(a) * r; this.pos[i * 3 + 1] = c.y + by + Math.sin(a) * r * 0.8; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = rand(-1, 1) * this.drift; this.vel[i * 3 + 1] = rand(-1, 1) * this.drift; this.vel[i * 3 + 2] = rand(-1, 1) * this.drift;
    const big = Math.random() < this.bigChance;
    this.scl[i] = big ? rand(this.bigS * 0.6, this.bigS) : this.minS + Math.pow(Math.random(), 2.2) * (this.maxS - this.minS);
  }
  reset(ship) {
    for (let i = 0; i < this.n; i++) {
      this.spawn(i, ship.z - this.ahead[1], ship.z - this.ahead[0], null);
      // keep the start area clear
      const dx = this.pos[i * 3] - ship.x, dy = this.pos[i * 3 + 1] - ship.y, dz = this.pos[i * 3 + 2] - ship.z;
      if (dx * dx + dy * dy + dz * dz < this.clear * this.clear) this.pos[i * 3 + 2] -= this.clear * 1.5;
      // optional calm opening stretch: no obstacles in the first `safe` units ahead
      if (this.safe && this.pos[i * 3 + 2] > ship.z - this.safe) this.pos[i * 3 + 2] -= this.safe;
    }
  }
  update(dt, ship, collide) {
    let hit = null;
    const per = this.meshes[0].count;
    const hs = this.hitScale;
    for (let i = 0; i < this.n; i++) {
      let x = this.pos[i * 3] += this.vel[i * 3] * dt, y = this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt, z = this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (z > ship.z + 60) { this.spawn(i, ship.z - this.ahead[1], ship.z - this.ahead[1] * 0.75, ship); x = this.pos[i * 3]; y = this.pos[i * 3 + 1]; z = this.pos[i * 3 + 2]; }
      const s = this.scl[i];
      if (collide) {
        const dx = x - ship.x, dy = y - ship.y, dz = z - ship.z, rr = s * hs + 1.3;
        if (dx * dx + dy * dy + dz * dz < rr * rr && !hit) hit = { i, x, y, z, s };
      }
      const q = this.quat[i];
      this._q.copy(this.spin[i]); // spin by a fraction proportional to dt
      q.slerp(this._q.multiply(q), Math.min(1, dt));
      this._m.compose(this._p.set(x, y, z), q, this._s.set(s, s, s));
      this.meshes[(i / per) | 0].setMatrixAt(i % per, this._m);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
    if (hit) { // push the rock away so one hit = one event
      const i = hit.i; this.pos[i * 3 + 2] = ship.z + 200;
    }
    return hit;
  }
  // Rocks on a collision course: closest approach (ship moving at vel, rocks drifting) passes within
  // the hit radius plus a margin inside `horizon` seconds. Returns up to `max`, soonest first.
  threats(ship, vel, horizon, margin, max, out) {
    out.length = 0;
    const hs = this.hitScale;
    for (let i = 0; i < this.n; i++) {
      const rx = this.pos[i * 3] - ship.x, ry = this.pos[i * 3 + 1] - ship.y, rz = this.pos[i * 3 + 2] - ship.z;
      const vx = this.vel[i * 3] - vel.x, vy = this.vel[i * 3 + 1] - vel.y, vz = this.vel[i * 3 + 2] - vel.z;
      const vv = vx * vx + vy * vy + vz * vz; if (vv < 1) continue;
      const t = -(rx * vx + ry * vy + rz * vz) / vv;
      if (t <= 0.15 || t > horizon) continue;
      const cx = rx + vx * t, cy = ry + vy * t, cz = rz + vz * t, rr = this.scl[i] * hs + 1.3 + margin;
      if (cx * cx + cy * cy + cz * cz > rr * rr) continue;
      out.push({ i, t, x: this.pos[i * 3], y: this.pos[i * 3 + 1], z: this.pos[i * 3 + 2], s: this.scl[i], mx: cx, my: cy, mz: cz });
    }
    out.sort((a, b) => a.t - b.t);
    if (out.length > max) out.length = max;
    return out;
  }
  nearest(ship, maxD) {
    let best = null, bd = maxD * maxD;
    for (let i = 0; i < this.n; i++) {
      const s = this.scl[i]; if (s < this.maxS * 0.8) continue;
      const dx = this.pos[i * 3] - ship.x, dy = this.pos[i * 3 + 1] - ship.y, dz = this.pos[i * 3 + 2] - ship.z;
      if (dz > 0) continue;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = { x: this.pos[i * 3], y: this.pos[i * 3 + 1], z: this.pos[i * 3 + 2], s }; }
    }
    return best;
  }
  dispose() { this.meshes.forEach(m => { m.geometry.dispose(); m.dispose?.(); }); this.mat.dispose(); }
}

// Energy particles: strings of glowing motes ahead of the ship
export class EnergyField {
  constructor({ count = 60, axisFn = null, spread = 120, gain = 7 }) {
    this.count = count; this.axisFn = axisFn; this.spread = spread; this.gain = gain;
    const geo = new THREE.IcosahedronGeometry(0.55, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute float aPh; varying float vPh; varying vec3 vN; varying vec3 vV; varying float vNear; void main(){ vPh=aPh; vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.0); vN=normalize(normalMatrix*mat3(instanceMatrix)*normal); vV=normalize(-mv.xyz); vNear=smoothstep(140.0,50.0,-mv.z)*smoothstep(7.0,22.0,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uTime; varying float vPh; varying vec3 vN; varying vec3 vV; varying float vNear; void main(){ if(vNear<0.01) discard; float f=pow(abs(dot(vN,vV)),2.0); float p=0.9+0.1*sin(uTime*1.8+vPh*20.0); vec3 c=mix(vec3(0.35,0.6,1.0),vec3(0.9,0.96,1.0),f)*(1.0+f*2.2)*p*vNear; gl_FragColor=vec4(c,1.0);} `,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    const ph = new Float32Array(count); for (let i = 0; i < count; i++) ph[i] = Math.random();
    geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;
    this.mat = mat;
    // soft screen-space glow with a minimum pixel size, so distant motes never shimmer in and out
    this.haloMat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uTime: { value: 0 } },
      vertexShader: `uniform float uScale,uTime; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; float d=max(-mv.z,0.1); float s=4.0*uScale/d; gl_PointSize=clamp(s,5.0,90.0); vA=clamp(s/5.0,0.35,1.0)*smoothstep(1600.0,900.0,d)*smoothstep(7.0,22.0,d)*(0.92+0.08*sin(uTime*1.8+position.x*0.3)); }`,
      fragmentShader: `varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float r=length(c)*2.0; float a=(exp(-r*r*10.0)*0.9+exp(-r*3.5)*0.25)*vA; if(a<0.004) discard; gl_FragColor=vec4(vec3(0.42,0.62,1.1)*a,1.0); }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.halo = new THREE.Points(new THREE.BufferGeometry(), this.haloMat);
    this.haloPos = new Float32Array(count * 3);
    this.halo.geometry.setAttribute('position', new THREE.BufferAttribute(this.haloPos, 3));
    this.halo.frustumCulled = false;
    this.group = new THREE.Group(); this.group.add(this.mesh); this.group.add(this.halo);
    this.pos = new Float32Array(count * 3); this.alive = new Uint8Array(count);
    this.nextZ = 0; this.cursor = 0; this._m = new THREE.Matrix4(); this._c = { x: 0, y: 0 };
    this.enabled = true;
  }
  axis(z) { if (this.axisFn) return this.axisFn(z, this._c); this._c.x = 0; this._c.y = 0; return this._c; }
  spawnString(ship) {
    const n = 5 + (Math.random() * 5 | 0);
    const z0 = this.nextZ;
    const c = this.axis(z0);
    const ox = (c.x + (ship.x - c.x) * 0.8) + rand(-1, 1) * this.spread, oy = (c.y + (ship.y - c.y) * 0.8) + rand(-1, 1) * this.spread * 0.6;
    const ax = rand(-1, 1) * 20, ay = rand(-1, 1) * 14, ph = Math.random() * 6;
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.count;
      const z = z0 - k * 16;
      const cz = this.axis(z);
      this.pos[i * 3] = ox + (cz.x - c.x) + Math.sin(k * 0.5 + ph) * ax; this.pos[i * 3 + 1] = oy + (cz.y - c.y) + Math.cos(k * 0.5 + ph) * ay; this.pos[i * 3 + 2] = z;
      this.alive[i] = 1;
    }
    this.nextZ = z0 - n * 16 - rand(160, 420);
  }
  // a short string of motes straight ahead along `fwd` (tutorial pickup), offset a little to the side
  lineAhead(p, f, side, n = 7) {
    for (let k = 0; k < n; k++) {
      const i = this.cursor, d = 170 + k * 18; this.cursor = (this.cursor + 1) % this.count;
      this.pos[i * 3] = p.x + f.x * d + side * (1 - k / n) * 14; this.pos[i * 3 + 1] = p.y + f.y * d + 2; this.pos[i * 3 + 2] = p.z + f.z * d;
      this.alive[i] = 1;
    }
  }
  reset(ship) { this.alive.fill(0); this.nextZ = ship.z - 160; this.cursor = 0; for (let k = 0; k < 6; k++) this.spawnString(ship); }
  update(dt, t, ship) {
    this.mat.uniforms.uTime.value = t; this.haloMat.uniforms.uTime.value = t;
    if (this.enabled) while (this.nextZ > ship.z - 1500) this.spawnString(ship);
    let got = 0;
    for (let i = 0; i < this.count; i++) {
      let s = 0;
      if (this.alive[i]) {
        const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2];
        if (z > ship.z + 40) this.alive[i] = 0;
        else {
          const dx = x - ship.x, dy = y - ship.y, dz = z - ship.z, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < 49) { this.alive[i] = 0; got++; this.lastGot = [x, y, z]; }
          else if (d2 < 1100) { // magnet pull toward the ship
            const k = Math.min(1, dt * (d2 < 300 ? 6 : 2.5)); this.pos[i * 3] -= dx * k; this.pos[i * 3 + 1] -= dy * k; this.pos[i * 3 + 2] -= dz * k;
          }
          s = this.alive[i] ? 1 : 0;
        }
      }
      this._m.makeScale(s, s, s).setPosition(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      this.mesh.setMatrixAt(i, this._m);
      this.haloPos[i * 3] = this.pos[i * 3]; this.haloPos[i * 3 + 1] = s ? this.pos[i * 3 + 1] : -1e6; this.haloPos[i * 3 + 2] = this.pos[i * 3 + 2];
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.halo.geometry.attributes.position.needsUpdate = true;
    return got;
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.halo.geometry.dispose(); this.haloMat.dispose(); }
}

// GPU-friendly particle pool (sparks, bursts, engine trail)
export class Particles {
  constructor(cap = 600, additive = true) {
    this.cap = cap; this.pos = new Float32Array(cap * 3); this.vel = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3);
    this.life = new Float32Array(cap); this.max = new Float32Array(cap); this.size = new Float32Array(cap); this.alpha = new Float32Array(cap); this.i = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; uniform float uScale; varying vec3 vC; varying float vA; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=min(size*uScale/max(-mv.z,0.1),160.0); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float r=length(c)*2.0; float a=exp(-r*r*4.0)*vA; if(a<0.004) discard; gl_FragColor=vec4(vC*a,1.0);} `,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, transparent: true,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.mat = m;
    for (let i = 0; i < cap; i++) this.pos[i * 3 + 1] = -1e6;
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b) {
    const i = this.i; this.i = (this.i + 1) % this.cap;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.col.set([r, g, b], i * 3);
  }
  burst(x, y, z, n, speed, life, size, r, g, b, bv = null) {
    for (let k = 0; k < n; k++) {
      const u = rand(-1, 1), a = Math.random() * 6.283, s = Math.sqrt(1 - u * u), sp = speed * rand(0.3, 1);
      this.emit(x, y, z, Math.cos(a) * s * sp + (bv ? bv.x : 0), Math.sin(a) * s * sp + (bv ? bv.y : 0), u * sp + (bv ? bv.z : 0), life * rand(0.6, 1.2), size * rand(0.6, 1.3), r, g, b);
    }
  }
  update(dt, grow = 1.0) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = k * k;
      this.size[i] *= 1 + dt * grow;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.alpha.needsUpdate = a.size.needsUpdate = a.color.needsUpdate = true;
  }
  dispose() { this.points.geometry.dispose(); this.mat.dispose(); }
}

// Nebula volume: camera-facing soft clouds baked from fbm into a sprite atlas
export function createNebulaClouds(renderer, count, area, colors) {
  const tex = bakeCloudTex(renderer);
  const geo = new THREE.PlaneGeometry(1, 1);
  const off = new Float32Array(count), dark = new Float32Array(count);
  for (let i = 0; i < count; i++) { off[i] = (Math.random() * 4 | 0); dark[i] = Math.random() < 0.22 ? 1 : 0; }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(off, 1));
  geo.setAttribute('aDark', new THREE.InstancedBufferAttribute(dark, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tex }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      attribute float aCell; attribute float aDark; varying vec2 vUv; varying vec3 vCol; varying float vFade; varying float vDark;
      void main(){
        vec3 c=(instanceMatrix*vec4(0.0,0.0,0.0,1.0)).xyz; float s=length(instanceMatrix[0].xyz);
        vec4 mv=modelViewMatrix*vec4(c,1.0);
        float a=aCell*1.7; mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));
        mv.xy+=r*position.xy*s;
        gl_Position=projectionMatrix*mv;
        float cell=mod(aCell,4.0); vUv=(uv+vec2(mod(cell,2.0),floor(cell/2.0)))*0.5;
        vCol=instanceColor; vDark=aDark;
        float d=-mv.z; vFade=smoothstep(s*0.15,s*0.9,d)*smoothstep(9000.0,4000.0,d);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; varying vec2 vUv; varying vec3 vCol; varying float vFade; varying float vDark;
      void main(){ float a=texture2D(uTex,vUv).r*vFade; if(a<0.003) discard;
        if(vDark>0.5) gl_FragColor=vec4(vCol*0.02*a,a*0.55); else gl_FragColor=vec4(vCol*a*0.55,a*0.18); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.InstancedMesh(geo, m, count);
  const mtx = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const z = -Math.random() * area.len - 300;
    const s = rand(area.minS, area.maxS);
    const x = rand(-1, 1) * area.r, y = rand(-1, 1) * area.r * 0.7;
    mtx.makeScale(s, s, s).setPosition(x, y, z);
    mesh.setMatrixAt(i, mtx);
    const c = colors[(Math.random() * colors.length) | 0];
    col.setRGB(c[0], c[1], c[2]);
    mesh.setColorAt(i, col);
  }
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, dispose() { geo.dispose(); m.dispose(); tex.dispose(); } };
}

function bakeCloudTex(renderer) {
  const rt = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0);} `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float s=0.0,a=0.5;for(int i=0;i<6;i++){s+=a*n(p);p*=2.03;a*=0.5;}return s;}
      void main(){
        vec2 cell=floor(vUv*2.0); vec2 uv=fract(vUv*2.0)*2.0-1.0;
        vec2 o=cell*17.3;
        float r=length(uv);
        vec2 w=vec2(fbm(uv*2.0+o),fbm(uv*2.0+o+5.2));
        float f=fbm(uv*2.5+w*1.8+o);
        float a=smoothstep(0.35,0.85,f)*smoothstep(1.0,0.25,r);
        gl_FragColor=vec4(a,a,a,1.0);
      }`,
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), s = new THREE.Scene(); s.add(q);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(prev);
  q.geometry.dispose(); mat.dispose();
  return rt.texture;
}

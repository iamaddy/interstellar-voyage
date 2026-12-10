// Combat: hostile drones that hold station ahead of the ship and fire plasma bolts,
// and the ship's twin wing cannons that auto-fire at whatever sits in the aim cone.
import * as THREE from 'three';
import { glowTexture } from './ship.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const damp = (k, dt) => 1 - Math.exp(-k * dt);

// ---------- enemy drone model ----------
function droneModel() {
  const g = new THREE.Group();
  const hullM = new THREE.MeshStandardMaterial({ color: 0x4a505a, metalness: 0.8, roughness: 0.38, envMapIntensity: 1.4, emissive: 0x1e1719 });
  const edgeM = new THREE.MeshStandardMaterial({ color: 0x5b4a44, metalness: 0.9, roughness: 0.3 });
  const eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.5, 0.25), toneMapped: false });
  const ventM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.35, 0.15), toneMapped: false });
  // faceted core (nose toward -Z)
  const core = new THREE.OctahedronGeometry(1, 0); core.scale(1.1, 0.55, 1.9);
  g.add(new THREE.Mesh(core, hullM));
  // forward-swept blade wings
  const blade = new THREE.Shape([[0, 0.5], [2.9, -0.9], [3.1, -1.3], [0.4, -0.6]].map(p => new THREE.Vector2(p[0], p[1])));
  const bg = new THREE.ExtrudeGeometry(blade, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  bg.rotateX(Math.PI / 2); bg.translate(0, 0.04, 0.3);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(bg, edgeM); w.scale.x = s; w.rotation.z = s * 0.18; g.add(w);
    // glowing leading-edge strip so the silhouette reads against black space
    const le = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.05, 0.07), ventM);
    le.position.set(1.75, 0.08, -0.65); le.rotation.y = Math.atan2(0.7, 2.7); w.add(le);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.9), hullM); tip.position.set(s * 3.0, 0.05, -0.95); g.add(tip);
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.18), ventM); v.position.set(s * 0.75, 0, 1.45); g.add(v);
  }
  // red sensor eye
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), eyeM); eye.position.set(0, 0.08, -1.7); g.add(eye);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(1.6, 0.25, 0.12), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.setScalar(1.7); glow.position.copy(eye.position); g.add(glow);
  const eng = new THREE.Sprite(glow.material.clone()); eng.material.color.setRGB(1.2, 0.3, 0.15); eng.scale.setScalar(1.5); eng.position.set(0, 0, 1.7); g.add(eng);
  g.userData = { eyeM, glow, hullM };
  return g;
}

// ---------- bolt pools (instanced) ----------
class Bolts {
  constructor(cap, color, len, wid) {
    this.cap = cap; this.n = 0;
    this.p = []; this.v = []; this.life = new Float32Array(cap); this.alive = new Uint8Array(cap);
    for (let i = 0; i < cap; i++) { this.p.push(new V3()); this.v.push(new V3()); }
    const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1); geo.rotateX(Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, cap); this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.len = len; this.wid = wid;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new V3(); this._d = new V3(); this._z = new V3(0, 0, 1);
    this.i = 0;
  }
  fire(pos, vel, life) {
    const i = this.i; this.i = (this.i + 1) % this.cap;
    this.p[i].copy(pos); this.v[i].copy(vel); this.life[i] = life; this.alive[i] = 1;
  }
  clear() { this.alive.fill(0); this.mesh.count = 0; }
  // step positions; hit(i, p0, p1) returns true to consume the bolt
  update(dt, hit) {
    let k = 0;
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alive[i] = 0; continue; }
      this._d.copy(this.p[i]);
      this.p[i].addScaledVector(this.v[i], dt);
      if (hit && hit(this._d, this.p[i])) { this.alive[i] = 0; continue; }
      const sp = this.v[i].length();
      this._q.setFromUnitVectors(this._z, this._s.copy(this.v[i]).divideScalar(sp || 1));
      this._s.set(this.wid, this.wid, this.len);
      this._m.compose(this.p[i], this._q, this._s);
      this.mesh.setMatrixAt(k++, this._m);
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// distance from point c to segment a-b, squared
const _ab = new V3(), _ac = new V3();
function segDist2(a, b, c) {
  _ab.subVectors(b, a); _ac.subVectors(c, a);
  const t = Math.max(0, Math.min(1, _ac.dot(_ab) / (_ab.lengthSq() || 1)));
  return _ac.addScaledVector(_ab, -t).lengthSq();
}

export class Combat {
  constructor() {
    this.group = new THREE.Group();
    this.models = [];
    this.enemies = [];
    for (let i = 0; i < 5; i++) {
      const m = droneModel(); m.scale.setScalar(5.5); m.visible = false; this.group.add(m);
      this.enemies.push({ m, on: false, pos: m.position, vel: new V3(), off: new V3(), hp: 0, fireT: 0, age: 0, phase: 0, leave: false, flash: 0 });
    }
    this.shots = new Bolts(80, new THREE.Color(0.42, 0.9, 1.45), 5, 0.1);
    this.hostile = new Bolts(40, new THREE.Color(1.85, 0.4, 0.17), 2.6, 0.3);
    this.group.add(this.shots.mesh, this.hostile.mesh);
    this.cfg = null; this.spawnT = 0; this.gunT = 0; this.gunSide = 1; this.target = null; this.kills = 0; this.seen = false;
    this._t = new V3(); this._r = new V3(); this._u = new V3(); this._a = new V3(); this._b = new V3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._qz = new THREE.Quaternion(); this._z = new V3(0, 0, 1);
  }
  reset(cfg) {
    this.cfg = cfg || null; this.spawnT = cfg ? cfg.first ?? 8 : 0; this.target = null;
    for (const e of this.enemies) { e.on = false; e.m.visible = false; }
    this.shots.clear(); this.hostile.clear();
  }
  get active() { return this.enemies.filter(e => e.on); }

  spawn(s) {
    const e = this.enemies.find(x => !x.on); if (!e) return;
    const f = s.fwd, r = this._r.crossVectors(f, UP).normalize(), u = this._u.crossVectors(r, f).normalize();
    e.on = true; e.m.visible = true; e.hp = this.cfg.hp ?? 4; e.age = 0; e.leave = false; e.flash = 0; e.fb = false;
    e.phase = Math.random() * 6.28; e.fireT = rand(0.6, 1.2);
    // station-keeping slot ahead of the ship (ship frame: right, up, forward)
    e.off.set(rand(-1, 1) < 0 ? rand(-80, -35) : rand(35, 80), rand(-25, 35), rand(105, 170));
    e.pos.copy(s.pos).addScaledVector(f, rand(750, 950)).addScaledVector(r, rand(-260, 260)).addScaledVector(u, rand(-60, 120));
    e.vel.copy(s.vel).multiplyScalar(-0.2);
    return e;
  }

  // env: { ship, shipModel, playing, sparks, audio, damage(amount, why, pos), onKill(e), toast }
  update(dt, env) {
    const s = env.ship, cfg = this.cfg;
    const f = s.fwd, r = this._r.crossVectors(f, UP).normalize(), u = this._u.crossVectors(r, f).normalize();
    // spawning
    if (cfg && env.playing) {
      this.spawnT -= dt;
      const n = this.enemies.filter(e => e.on).length;
      if (this.spawnT <= 0 && n < cfg.max) {
        const k = Math.min(cfg.max - n, cfg.wave ?? 1);
        for (let i = 0; i < k; i++) this.spawn(s);
        this.spawnT = rand(cfg.every * 0.8, cfg.every * 1.25);
        if (!this.seen) { this.seen = true; env.toast && env.toast('敌方无人机接近', '把它们放在航向前方 · 自动锁定开火', 3.4); }
        env.audio && env.audio.alertBlip && env.audio.alertBlip();
      }
    }
    // enemies
    for (const e of this.enemies) {
      if (!e.on) continue;
      e.age += dt;
      if (!e.leave && e.age > (cfg ? cfg.stay ?? 16 : 0)) e.leave = true;
      const wob = e.age * 0.7 + e.phase;
      const ox = e.off.x + Math.sin(wob) * 40, oy = e.off.y + Math.sin(wob * 1.3 + 1) * 16;
      const oz = e.leave ? e.off.z - (e.age - (cfg ? cfg.stay ?? 16 : 0)) * 260 : e.off.z;
      this._t.copy(s.pos).addScaledVector(r, ox).addScaledVector(u, oy).addScaledVector(f, oz);
      // critically damped spring toward the slot, matching the ship's velocity
      this._a.subVectors(this._t, e.pos).multiplyScalar(1.6);
      this._a.addScaledVector(this._b.subVectors(e.vel, s.vel), -2.2);
      const am = this._a.length(), amax = e.leave ? 600 : 240; if (am > amax) this._a.multiplyScalar(amax / am);
      e.vel.addScaledVector(this._a, dt);
      e.pos.addScaledVector(e.vel, dt);
      // face the ship, bank with lateral motion
      this._m.lookAt(e.pos, s.pos, UP); this._q.setFromRotationMatrix(this._m);
      const bank = Math.max(-0.6, Math.min(0.6, -this._b.copy(e.vel).sub(s.vel).dot(r) * 0.01));
      this._q.multiply(this._qz.setFromAxisAngle(this._z, bank));
      e.m.quaternion.slerp(this._q, damp(5, dt));
      // hit flash
      e.flash = Math.max(0, e.flash - dt * 4);
      e.m.userData.hullM.emissive.setRGB(0.03 + e.flash * 1.0, 0.022 + e.flash * 0.5, 0.024 + e.flash * 0.25);
      const dShip = e.pos.distanceTo(s.pos);
      // fire at the ship with lead
      if (env.playing && !e.leave && dShip < 520) {
        e.fireT -= dt;
        if (e.fireT <= 0) {
          e.fireT = rand(cfg.fire * 0.75, cfg.fire * 1.3);
          // aimed in the ship's frame: a ship that holds its heading gets hit, steering dodges
          const sp = 150;
          this._a.copy(s.pos).add(this._b.set(rand(-8.5, 8.5), rand(-6, 6), rand(-8, 8))).sub(e.pos).normalize();
          this.hostile.fire(this._b.copy(e.pos).addScaledVector(this._a, 2.4), this._a.multiplyScalar(sp).add(s.vel), 5);
          env.audio && env.audio.enemyShot && env.audio.enemyShot(e.pos);
        }
      }
      // close pass: doppler whoosh once per approach
      if (dShip < 60 && !e.fb) { e.fb = true; env.audio && env.audio.droneFlyby && env.audio.droneFlyby(e.pos); } else if (dShip > 120) e.fb = false;
      // ramming
      if (dShip < 18 && env.playing) { env.damage(22, '飞船与敌方无人机相撞。', e.pos); this.kill(e, env, false); continue; }
      // despawn when far behind or far away
      const rel = this._b.subVectors(e.pos, s.pos);
      if ((e.leave && rel.dot(f) < -150) || rel.length() > 2200) { e.on = false; e.m.visible = false; }
    }
    // auto-aim: nearest drone inside the forward cone
    let best = null, bestA = cfg ? cfg.cone ?? 0.2 : 0.2;
    for (const e of this.enemies) {
      if (!e.on) continue;
      const d = this._b.subVectors(e.pos, s.pos); const dist = d.length();
      if (dist > 700 || dist < 18) continue;
      const a = f.angleTo(d);
      if (a < bestA) { bestA = a; best = e; }
    }
    if (best && best !== this.target && env.playing) env.audio && env.audio.lockOn && env.audio.lockOn();
    this.target = best;
    this.gunT -= dt; this.flyT = (this.flyT || 0) - dt;
    if (best && env.playing && this.gunT <= 0) {
      this.gunT = 0.16;
      this.gunSide = -this.gunSide;
      env.shipModel.body.updateMatrixWorld(true);
      const muzzle = this._a.set(this.gunSide * 1.35, -0.05, -0.6); env.shipModel.body.localToWorld(muzzle);
      const sp = 820, dist = best.pos.distanceTo(muzzle), tt = dist / sp;
      const aim = this._t.copy(best.pos).addScaledVector(best.vel, tt).addScaledVector(s.vel, -tt).sub(muzzle).normalize();
      this.shots.fire(muzzle, aim.multiplyScalar(sp).add(s.vel), 1.1);
      env.audio && env.audio.shoot && env.audio.shoot();
    }
    // player bolts vs drones
    this.shots.update(dt, (a, b) => {
      for (const e of this.enemies) {
        if (!e.on) continue;
        if (segDist2(a, b, e.pos) < 15 * 15) {
          e.hp -= 1; e.flash = 1;
          if (e.hp > 0) env.audio && env.audio.boltHit && env.audio.boltHit(e.pos);
          env.sparks.burst(b.x, b.y, b.z, 5, 12, 0.35, 0.4, 0.9, 1.0, 1.4, e.vel);
          if (e.hp <= 0) this.kill(e, env, true);
          return true;
        }
      }
      return false;
    });
    // hostile bolts vs ship
    this.hostile.update(dt, (a, b) => {
      if (!env.playing) return false;
      const d2 = segDist2(a, b, s.pos);
      if (d2 < 2.6 * 2.6) { env.damage(cfg ? cfg.dmg ?? 12 : 12, '飞船被敌方无人机的等离子炮击毁。', b); return true; }
      // near miss: whiz past (throttled so a volley doesn't stack)
      if (d2 < 12 * 12 && this.flyT <= 0) { this.flyT = 0.6; env.audio && env.audio.flyby && env.audio.flyby(b); }
      return false;
    });
  }

  kill(e, env, byPlayer) {
    const p = e.pos;
    env.sparks.burst(p.x, p.y, p.z, 60, 24, 1.1, 0.9, 1.45, 0.65, 0.32, e.vel);
    env.sparks.burst(p.x, p.y, p.z, 22, 8, 0.75, 1.7, 1.6, 1.3, 1.0, e.vel);
    e.on = false; e.m.visible = false;
    if (this.target === e) this.target = null;
    env.audio && env.audio.explode && env.audio.explode(p);
    if (byPlayer) { this.kills++; env.onKill && env.onKill(e); }
  }
}

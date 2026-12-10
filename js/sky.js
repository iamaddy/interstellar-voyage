import * as THREE from 'three';
import { NOISE } from './glsl.js';

// Each theme drives the procedural sky bake (milky way, nebula gas, dust lanes)
export const SKY_THEMES = {
  earth:   { base:[0.0016,0.0022,0.0045], c1:[0.10,0.16,0.38], c2:[0.38,0.24,0.14], c3:[0.20,0.30,0.55], neb:0.35, milky:1.1, band:[0.25,0.92,0.30], core:[-0.35,0.25,-0.9], nebDir:[-0.6,0.3,-0.7], seed:1.3 },
  belt:    { base:[0.0020,0.0018,0.0020], c1:[0.32,0.20,0.12], c2:[0.16,0.14,0.20], c3:[0.45,0.30,0.18], neb:0.45, milky:1.0, band:[0.6,0.75,0.25], core:[0.2,0.1,-1.0], nebDir:[0.5,-0.2,-0.8], seed:7.1 },
  saturn:  { base:[0.0012,0.0016,0.0030], c1:[0.12,0.18,0.34], c2:[0.42,0.30,0.18], c3:[0.30,0.36,0.55], neb:0.40, milky:1.3, band:[-0.2,0.95,0.25], core:[-0.7,0.1,-0.7], nebDir:[-0.4,0.5,-0.7], seed:3.9 },
  nebula:  { base:[0.0040,0.0030,0.0050], c1:[0.55,0.20,0.22], c2:[0.10,0.32,0.40], c3:[0.85,0.55,0.28], neb:2.6, milky:0.6, band:[0.1,0.9,0.4], core:[0.3,0.3,-0.9], nebDir:[0.0,0.1,-1.0], seed:11.7 },
  hole:    { base:[0.0010,0.0012,0.0022], c1:[0.18,0.20,0.36], c2:[0.40,0.26,0.14], c3:[0.30,0.25,0.40], neb:0.55, milky:1.6, band:[0.62,0.55,-0.55], core:[0.6,-0.1,-0.8], nebDir:[0.6,0.2,-0.8], seed:5.5 },
  eden:    { base:[0.0020,0.0026,0.0040], c1:[0.10,0.30,0.36], c2:[0.48,0.34,0.16], c3:[0.30,0.42,0.60], neb:0.9, milky:1.4, band:[0.4,0.85,-0.3], core:[-0.5,0.4,-0.75], nebDir:[0.5,0.3,-0.8], seed:9.2 },
  dest:    { base:[0.0040,0.0040,0.0060], c1:[0.55,0.38,0.16], c2:[0.12,0.30,0.42], c3:[0.75,0.62,0.40], neb:2.0, milky:2.2, band:[0.3,0.9,0.2], core:[0.0,0.2,-1.0], nebDir:[0.0,0.0,-1.0], seed:2.2 },
  tunnel:  { base:[0.0,0.0,0.0], c1:[0,0,0], c2:[0,0,0], c3:[0,0,0], neb:0.0, milky:0.0, band:[0,1,0], core:[0,0,-1], nebDir:[0,0,-1], seed:0 },
};

const v3 = a => new THREE.Vector3(...a).normalize();

const SKY_FRAG = /* glsl */`
uniform vec3 uBase,uC1,uC2,uC3,uBandN,uCore,uNebDir;
uniform float uNeb,uMilky,uSeed,uGain;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d=normalize(vDir);
  vec3 col=uBase;
  float h=dot(d,uBandN);
  float bandW=exp(-h*h/0.03);
  float warp=fbm(d*2.4+uSeed);
  float mw=bandW*(0.5+0.5*warp);
  float lanes=smoothstep(-0.05,0.45,fbm(d*7.0+vec3(uSeed*2.0)))*exp(-h*h/0.006);
  float coreD=max(dot(d,uCore),0.0);
  vec3 mwCol=mix(vec3(0.55,0.62,0.80),vec3(1.0,0.80,0.56),smoothstep(0.4,1.0,coreD));
  col+=mwCol*mw*uMilky*0.03*(1.0-0.85*lanes);
  col+=vec3(1.0,0.76,0.48)*pow(coreD,16.0)*0.14*uMilky*(1.0-0.75*lanes);
  col+=mwCol*pow(max(snoise(d*220.0),0.0),5.0)*bandW*0.15*uMilky;
  col+=mwCol*pow(max(snoise(d*90.0+3.0),0.0),4.0)*bandW*0.07*uMilky;
  // nebula gas, domain-warped
  vec3 q=d*1.6+uSeed;
  float n1=fbm(q);
  float n2=fbm(q*2.1+vec3(n1*2.0,-n1,n1*1.3));
  float dens=smoothstep(-0.05,0.8,n2+0.35*n1);
  float wisps=pow(max(fbm(q*5.0+n2*2.0),0.0),1.8);
  vec3 nc=mix(uC1,uC2,smoothstep(-0.45,0.6,n1));
  nc=mix(nc,uC3,smoothstep(0.15,0.8,wisps*2.2));
  float mask=smoothstep(-0.4,0.7,dot(d,uNebDir));
  col+=nc*(dens*0.55+wisps*1.1)*uNeb*mask*0.055;
  float dust=smoothstep(0.2,0.7,fbm(q*3.3-4.0));
  col*=1.0-dust*0.55*min(uNeb,1.0)*mask;
  col=uBase+(col-uBase)*uGain;
  gl_FragColor=vec4(col,1.0);
}`;

const STAR_VERT = /* glsl */`
attribute float size; attribute vec3 color; attribute float phase;
uniform float uTime,uPR;
varying vec3 vColor;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.0);
  gl_Position=projectionMatrix*mv;
  float tw=0.8+0.2*sin(uTime*(0.7+phase*2.5)+phase*40.0);
  gl_PointSize=size*uPR;
  vColor=color*tw;
}`;
const STAR_FRAG = /* glsl */`
varying vec3 vColor;
void main(){
  vec2 c=gl_PointCoord-0.5; float r=length(c)*2.0;
  float a=exp(-r*r*9.0)+exp(-r*5.0)*0.12;
  if(a<0.01) discard;
  gl_FragColor=vec4(vColor*a,1.0);
}`;

function starTemp(t) {
  // t 0..1 cold->hot
  const stops = [[1.0,0.55,0.35],[1.0,0.78,0.55],[1.0,0.95,0.86],[0.86,0.92,1.0],[0.66,0.78,1.0]];
  const x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  return stops[i].map((v, k) => v + (stops[i + 1][k] - v) * f);
}

export function makeStars(count, theme, rng = Math.random) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count), phase = new Float32Array(count);
  const band = v3(theme.band);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // half the stars concentrate toward the galactic band
    tmp.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize();
    if (rng() < 0.45 && theme.milky > 0) {
      const h = tmp.dot(band);
      tmp.addScaledVector(band, -h * (0.75 + rng() * 0.25)).normalize();
    }
    pos.set([tmp.x, tmp.y, tmp.z], i * 3);
    const m = Math.pow(rng(), 5.5); // power-law brightness
    const c = starTemp(Math.min(1, Math.max(0, 0.15 + rng() * 0.85 + (rng() - 0.5) * 0.2)));
    const b = 0.18 + m * 3.2;
    col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
    size[i] = 1.2 + m * 3.2 + rng() * 0.6;
    phase[i] = rng();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = -5;
  return pts;
}

// Speed streaks: wrapped line segments around the camera, stretched along velocity
export function makeDust(count, span) {
  const pos = new Float32Array(count * 6), end = new Float32Array(count * 2), sh = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * span, y = (Math.random() - 0.5) * span, z = (Math.random() - 0.5) * span;
    pos.set([x, y, z, x, y, z], i * 6);
    end[i * 2] = 0; end[i * 2 + 1] = 1;
    const s = Math.random(); sh[i * 2] = s; sh[i * 2 + 1] = s;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  g.setAttribute('aShade', new THREE.BufferAttribute(sh, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uSpan: { value: span }, uStreak: { value: 0.05 }, uColor: { value: new THREE.Color(0.55, 0.65, 0.85) }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float aEnd; attribute float aShade;
      uniform vec3 uCam,uVel; uniform float uSpan,uStreak;
      varying float vA;
      void main(){
        vec3 rel=mod(position-uCam+uSpan*0.5,uSpan)-uSpan*0.5;
        float d=length(rel);
        vec3 vd=length(uVel)>0.01?normalize(uVel):vec3(0.0,0.0,-1.0);
        vec3 wp=uCam+rel-(uVel*uStreak+vd*0.25)*aEnd;
        vA=smoothstep(uSpan*0.5,uSpan*0.15,d)*smoothstep(1.5,8.0,d)*(0.35+0.65*aShade)*(1.0-aEnd*0.85);
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0);
      }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uAlpha; varying float vA; void main(){ gl_FragColor=vec4(uColor*vA*uAlpha,1.0);}`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const l = new THREE.LineSegments(g, m);
  l.frustumCulled = false;
  return l;
}

// Bakes the procedural sky into cubemaps once per chapter; the live sky only samples the cube.
export function bakeSky(renderer, themeName, res, starCount) {
  const theme = SKY_THEMES[themeName];
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: new THREE.Vector3(...theme.base) }, uC1: { value: new THREE.Vector3(...theme.c1) }, uC2: { value: new THREE.Vector3(...theme.c2) }, uC3: { value: new THREE.Vector3(...theme.c3) },
      uBandN: { value: v3(theme.band) }, uCore: { value: v3(theme.core) }, uNebDir: { value: v3(theme.nebDir) },
      uNeb: { value: theme.neb }, uMilky: { value: theme.milky }, uSeed: { value: theme.seed }, uGain: { value: theme.gain ?? 0.22 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
  });
  const scene = new THREE.Scene();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mat);
  scene.add(sphere);
  const opts = { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
  const skyRT = new THREE.WebGLCubeRenderTarget(res, opts);
  const cam = new THREE.CubeCamera(1, 1000, skyRT);
  cam.update(renderer, scene);
  // second cube includes stars: used for lensing (black hole / wormhole) and reflections
  const lensRT = new THREE.WebGLCubeRenderTarget(res, opts);
  const stars = makeStars(starCount, theme);
  stars.scale.setScalar(90);
  stars.material.uniforms.uPR.value = res / 900;
  scene.add(stars);
  const cam2 = new THREE.CubeCamera(1, 1000, lensRT);
  cam2.update(renderer, scene);
  stars.geometry.dispose(); stars.material.dispose();
  sphere.geometry.dispose(); mat.dispose();
  return { skyRT, lensRT, theme };
}

export function makeSkyDome(cubeTex, gain = 1) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uCube: { value: cubeTex }, uGain: { value: gain } },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=p.xyww; }`,
    fragmentShader: `uniform samplerCube uCube; uniform float uGain; varying vec3 vDir; void main(){ gl_FragColor=vec4(textureCube(uCube,normalize(vDir)).rgb*uGain,1.0);}`,
    side: THREE.BackSide, depthWrite: false, depthTest: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

import * as THREE from 'three';
import { NOISE, EQUI } from './glsl.js';

// ---------- GPU baking of equirect surface maps (rgb = albedo, a = height) ----------
const BAKE_FRAG = /* glsl */`
uniform int uType; uniform float uSeed;
varying vec2 vUv;
${NOISE}
const float PI=3.14159265359;
vec3 voronoi(vec3 p){ // returns (F1, cell hash, F2)
  vec3 b=floor(p),f=fract(p); float d1=8.0,d2=8.0,id=0.0;
  for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec3 g=vec3(float(i),float(j),float(k));
    vec3 o=vec3(hash13(b+g),hash13(b+g+17.3),hash13(b+g+41.9));
    vec3 r=g+o-f; float d=dot(r,r);
    if(d<d1){d2=d1;d1=d;id=hash13(b+g+7.7);}else if(d<d2){d2=d;}
  }
  return vec3(sqrt(d1),id,sqrt(d2));
}
float craters(vec3 p){
  float h=0.0;
  for(int o=0;o<3;o++){
    float sc=3.0*pow(2.3,float(o));
    vec3 v=voronoi(p*sc+float(o)*13.1);
    float rad=0.25+0.35*v.y;
    float x=v.x/rad;
    float bowl=x<1.0?(x*x-1.0)*0.9:0.0;
    float rim=exp(-pow((x-1.0)*4.0,2.0))*0.35;
    h+=(bowl+rim)*step(0.45,v.y)/(1.0+float(o)*0.9);
  }
  return h;
}
void main(){
  float lon=(vUv.x-0.5)*2.0*PI, lat=(vUv.y-0.5)*PI;
  vec3 n=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));
  vec3 p=n+uSeed;
  vec3 col; float h;
  float alat=abs(n.y);
  if(uType==0||uType==4){ // terran (0) / ocean world eden (4)
    float sea=uType==0?0.02:0.12;
    float c=fbm(p*1.4)+0.45*fbm(p*3.1+3.0);
    float m=ridged(p*3.5+7.0);
    float e=c+smoothstep(0.0,0.6,c)*m*0.55-sea;
    h=clamp(e*0.5+0.5,0.0,1.0);
    if(e<0.0){
      float depth=clamp(-e*2.2,0.0,1.0);
      col=uType==0?mix(vec3(0.020,0.075,0.150),vec3(0.006,0.018,0.060),depth):mix(vec3(0.015,0.110,0.150),vec3(0.004,0.030,0.075),depth);
      h=0.4*(1.0-depth);
    } else {
      float moist=fbm(p*2.2+11.0)*0.5+0.5;
      float desert=smoothstep(0.55,0.85,1.0-abs(alat-0.3)*2.2)*(1.0-moist);
      vec3 green=uType==0?vec3(0.07,0.12,0.04):vec3(0.05,0.14,0.06);
      vec3 dry=vec3(0.42,0.33,0.20);
      vec3 rock=vec3(0.24,0.21,0.18);
      col=mix(green,dry,clamp(desert*1.6,0.0,1.0));
      col=mix(col,rock,smoothstep(0.25,0.55,e));
      col=mix(col,vec3(0.85,0.88,0.92),smoothstep(0.55,0.75,e+alat*0.25));
      col*=0.8+0.4*fbm(p*14.0);
      h=0.42+0.58*clamp(e/0.8,0.0,1.0);
    }
    float ice=smoothstep(0.80,0.88,alat+fbm(p*4.0)*0.08);
    col=mix(col,vec3(0.86,0.9,0.95),ice);
  } else if(uType==1){ // moon / rocky body
    float base=fbm(p*1.2);
    float maria=smoothstep(0.05,0.35,fbm(p*0.9+5.0));
    float cr=craters(n+uSeed*0.3);
    h=clamp(0.5+cr*0.35+base*0.15,0.0,1.0);
    vec3 hi=vec3(0.42,0.41,0.40), lo=vec3(0.16,0.16,0.17);
    col=mix(hi,lo,maria*0.85)*(0.75+0.5*h)*(0.85+0.3*fbm(p*12.0));
  } else if(uType==2){ // gas giant bands
    float t=fbm(vec3(n.x*2.0,n.y*7.0,n.z*2.0)+uSeed)*0.6;
    float turb=fbm(p*vec3(3.0,14.0,3.0));
    float b=n.y*9.0+t*2.2+turb*0.5;
    vec3 c1=vec3(0.86,0.74,0.52), c2=vec3(0.66,0.52,0.34), c3=vec3(0.93,0.86,0.70), c4=vec3(0.55,0.44,0.30);
    col=mix(c1,c2,0.5+0.5*sin(b*1.7));
    col=mix(col,c3,smoothstep(0.6,1.0,sin(b*0.9+1.3)));
    col=mix(col,c4,smoothstep(0.7,1.0,sin(b*3.1+0.4))*0.5);
    col=mix(col,vec3(0.55,0.62,0.68),smoothstep(0.78,0.95,alat)); // bluish poles
    col*=0.9+0.15*snoise(p*vec3(6.0,40.0,6.0));
    h=0.5;
  } else if(uType==3){ // icy moon
    float f=fbm(p*2.0);
    float cracks=1.0-smoothstep(0.0,0.04,abs(snoise(p*6.0)));
    col=mix(vec3(0.78,0.84,0.90),vec3(0.55,0.62,0.70),f*0.5+0.5);
    col=mix(col,vec3(0.55,0.40,0.30),cracks*0.6);
    h=0.5+f*0.2;
  } else { // 5: hazy orange moon (titan-like)
    float f=fbm(p*1.6);
    col=mix(vec3(0.62,0.42,0.18),vec3(0.75,0.55,0.25),f*0.5+0.5);
    h=0.5;
  }
  gl_FragColor=vec4(col,h);
}`;

const CLOUD_FRAG = /* glsl */`
uniform float uSeed; uniform float uCover;
varying vec2 vUv;
${NOISE}
const float PI=3.14159265359;
void main(){
  float lon=(vUv.x-0.5)*2.0*PI, lat=(vUv.y-0.5)*PI;
  vec3 n=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));
  vec3 p=n*2.0+uSeed;
  vec3 w=vec3(fbm4(p*1.5),fbm4(p*1.5+4.0),fbm4(p*1.5+8.0));
  float c=fbm(p*vec3(2.0,3.2,2.0)+w*1.4);
  float band=0.25*sin(n.y*11.0+w.x*3.0);
  float a=smoothstep(0.02-uCover,0.55-uCover,c+band);
  a*=0.55+0.45*smoothstep(-0.3,0.4,fbm4(p*6.0+w*2.0));
  gl_FragColor=vec4(a,a,a,a);
}`;

function bake(renderer, frag, uniforms, w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  rt.texture.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0);}`, fragmentShader: frag, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const sc = new THREE.Scene(); sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevRT = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  renderer.setRenderTarget(prevRT);
  quad.geometry.dispose(); mat.dispose();
  return rt;
}

const TYPE = { terran: 0, moon: 1, gas: 2, ice: 3, eden: 4, titan: 5 };

// ---------- Planet rendering ----------
const SURF_VERT = /* glsl */`varying vec3 vPos; void main(){ vPos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `;
const SURF_FRAG = /* glsl */`
uniform sampler2D uMap; uniform vec3 uSunObj,uCamObj,uSunCol,uAtmoCol; uniform float uOcean,uBump,uCity,uAtmo,uTexel,uRingIn,uRingOut,uRingShadow,uAmb;
varying vec3 vPos;
${EQUI}
${NOISE}
void main(){
  vec3 n0=normalize(vPos);
  vec4 tx=sampleEqui(uMap,n0);
  vec3 alb=tx.rgb; float h=tx.a;
  // bump from height gradient
  vec2 uv=dirToUv(n0);
  float lon=(uv.x-0.5)*2.0*PI, lat=(uv.y-0.5)*PI;
  vec3 east=vec3(-sin(lon),0.0,cos(lon));
  vec3 north=vec3(-sin(lat)*cos(lon),cos(lat),-sin(lat)*sin(lon));
  float hE=texture(uMap,uv+vec2(uTexel,0.0)).a, hN=texture(uMap,uv+vec2(0.0,uTexel*2.0)).a;
  vec3 n=normalize(n0-uBump*((hE-h)*east+(hN-h)*north)*60.0);
  vec3 L=normalize(uSunObj);
  vec3 V=normalize(uCamObj-vPos);
  float NdL=dot(n,L), NdL0=dot(n0,L);
  float diff=clamp((NdL+0.04)/1.04,0.0,1.0)*smoothstep(-0.12,0.08,NdL0);
  vec3 col=alb*diff*uSunCol;
  // ocean glint
  float ocean=uOcean*step(h,0.41);
  vec3 H=normalize(L+V);
  col+=uSunCol*pow(max(dot(n0,H),0.0),90.0)*ocean*1.4*smoothstep(0.0,0.1,NdL0);
  col+=uSunCol*pow(max(dot(n0,H),0.0),12.0)*ocean*0.05*smoothstep(0.0,0.1,NdL0);
  // ring shadow on the planet
  if(uRingShadow>0.5 && abs(L.y)>0.001){
    float t=-vPos.y/L.y;
    if(t>0.0){ vec3 q=n0+L*t; float r=length(q.xz);
      if(r>uRingIn&&r<uRingOut){ float band=0.55+0.45*sin(r*40.0); col*=1.0-0.55*band*smoothstep(uRingIn,uRingIn+0.1,r);} }
  }
  // night-side city lights
  if(uCity>0.0){
    float night=smoothstep(0.02,-0.18,NdL0);
    float land=step(0.43,h)*(1.0-step(0.85,abs(n0.y)));
    float c=pow(max(snoise(n0*90.0),0.0),3.0)*smoothstep(0.1,0.5,snoise(n0*9.0)*0.5+0.5);
    col+=vec3(1.0,0.62,0.30)*c*land*night*uCity;
  }
  // atmospheric limb scattering
  float mu=max(dot(n0,V),0.0);
  float rim=pow(1.0-mu,2.6);
  float day=smoothstep(-0.25,0.35,NdL0);
  vec3 sunset=vec3(1.0,0.45,0.2);
  vec3 scat=mix(sunset,uAtmoCol,smoothstep(-0.05,0.35,NdL0));
  col=mix(col,scat*day*1.1,rim*0.75*uAtmo);
  col+=scat*day*rim*0.35*uAtmo;
  col+=alb*uAmb;
  gl_FragColor=vec4(col,1.0);
}`;

const CLOUD_SHADER = /* glsl */`
uniform sampler2D uMap; uniform vec3 uSunObj,uCamObj,uSunCol; uniform float uOpacity;
varying vec3 vPos;
${EQUI}
void main(){
  vec3 n=normalize(vPos);
  float a=sampleEqui(uMap,n).r*uOpacity;
  vec3 L=normalize(uSunObj), V=normalize(uCamObj-vPos);
  float NdL=dot(n,L);
  float lit=smoothstep(-0.15,0.25,NdL);
  vec3 c=mix(vec3(1.0,0.55,0.35),vec3(1.0),smoothstep(-0.05,0.3,NdL))*uSunCol*lit;
  float mu=max(dot(n,V),0.0);
  a*=mix(1.0,0.35,pow(1.0-mu,4.0));
  gl_FragColor=vec4(c*a,a);
}`;

const ATMO_FRAG = /* glsl */`
uniform vec3 uSunObj,uCamObj,uAtmoCol,uSunCol; uniform float uR,uIntensity;
varying vec3 vPos;
void main(){
  vec3 V=normalize(vPos-uCamObj);
  float t=-dot(uCamObj,V);
  vec3 pc=uCamObj+V*t;
  float d=length(pc);
  if(d<1.0 && t>0.0) discard; // behind the planet disc: handled by surface rim
  float x=clamp((d-1.0)/(uR-1.0),0.0,1.0);
  float dens=pow(1.0-x,3.2);
  vec3 L=normalize(uSunObj);
  float litDot=dot(normalize(pc),L);
  float lit=smoothstep(-0.35,0.25,litDot);
  vec3 c=mix(vec3(1.0,0.42,0.18),uAtmoCol,smoothstep(-0.1,0.35,litDot));
  float mie=pow(max(dot(V,L),0.0),10.0)*0.8;
  vec3 col=(c*lit+uSunCol*mie*lit*vec3(1.0,0.8,0.6))*dens*uIntensity;
  gl_FragColor=vec4(col,1.0);
}`;

const RING_FRAG = /* glsl */`
uniform vec3 uSunObj,uCamObj,uSunCol; uniform float uIn,uOut,uSeed;
varying vec3 vPos;
float h11(float x){return fract(sin(x*127.1+uSeed)*43758.5453);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(h11(i),h11(i+1.0),f);}
void main(){
  float r=length(vPos.xz);
  float x=(r-uIn)/(uOut-uIn);
  if(x<0.0||x>1.0) discard;
  float d=0.35*n1(r*35.0)+0.25*n1(r*90.0)+0.25*n1(r*240.0)+0.15*n1(r*700.0);
  float prof=smoothstep(0.0,0.08,x)*(1.0-smoothstep(0.9,1.0,x));
  prof*=mix(0.35,1.0,smoothstep(0.12,0.28,x));           // faint inner C-ring
  prof*=1.0-0.92*(smoothstep(0.585,0.6,x)-smoothstep(0.64,0.655,x)); // main division
  prof*=1.0-0.7*(smoothstep(0.86,0.865,x)-smoothstep(0.875,0.88,x));  // narrow gap
  float dens=clamp(prof*(0.45+d*0.9),0.0,1.0);
  vec3 col=mix(vec3(0.72,0.62,0.48),vec3(0.92,0.86,0.76),n1(r*20.0+3.0));
  col=mix(col,vec3(0.55,0.5,0.45),smoothstep(0.7,1.0,x)*0.5);
  vec3 L=normalize(uSunObj);
  // planet shadow
  float b=dot(vPos,L), c=dot(vPos,vPos)-1.0, disc=b*b-c;
  float sh=(disc>0.0 && (-b-sqrt(disc))>0.0)?0.08:1.0;
  // lit vs unlit side
  float side=sign(uCamObj.y)*sign(L.y);
  float light=side>0.0?(0.25+0.85*abs(L.y)):(0.18+0.5*dens*(1.0-dens));
  vec3 lc=col*uSunCol*light*sh;
  float a=dens*0.92;
  gl_FragColor=vec4(lc*a,a);
}`;

export function createPlanet(renderer, opts) {
  const { type = 'terran', radius = 1000, seed = 1, atmo = 0, atmoCol = [0.35, 0.6, 1.0], city = 0, clouds = 0, rings = null, texW = 2048, spin = 0.004, tilt = 0, amb = 0.004 } = opts;
  const t = TYPE[type];
  const mapRT = bake(renderer, BAKE_FRAG, { uType: { value: t }, uSeed: { value: seed } }, texW, texW / 2);
  const group = new THREE.Group();
  const tiltG = new THREE.Group(); // tilt frame (rings live here)
  tiltG.rotation.z = tilt;
  group.add(tiltG);
  group.scale.setScalar(radius);
  const geo = new THREE.SphereGeometry(1, 128, 64);
  const surfU = {
    uMap: { value: mapRT.texture }, uSunObj: { value: new THREE.Vector3(1, 0, 0) }, uCamObj: { value: new THREE.Vector3() },
    uSunCol: { value: new THREE.Vector3(1.6, 1.55, 1.45) }, uAtmoCol: { value: new THREE.Vector3(...atmoCol) },
    uOcean: { value: t === 0 || t === 4 ? 1 : 0 }, uBump: { value: t === 1 ? 0.5 : t === 2 ? 0 : 0.25 }, uCity: { value: city }, uAtmo: { value: atmo ? 1 : 0 },
    uTexel: { value: 1 / texW }, uRingIn: { value: rings ? rings.inner : 0 }, uRingOut: { value: rings ? rings.outer : 0 }, uRingShadow: { value: rings ? 1 : 0 }, uAmb: { value: amb },
  };
  const surf = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: surfU, vertexShader: SURF_VERT, fragmentShader: SURF_FRAG }));
  tiltG.add(surf);
  const parts = { surf, clouds: null, atmo: null, ring: null };
  const disposables = [mapRT, geo, surf.material];

  if (clouds) {
    const cRT = bake(renderer, CLOUD_FRAG, { uSeed: { value: seed * 3.1 }, uCover: { value: clouds } }, texW, texW / 2);
    const cm = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: cRT.texture }, uSunObj: { value: new THREE.Vector3() }, uCamObj: { value: new THREE.Vector3() }, uSunCol: { value: surfU.uSunCol.value }, uOpacity: { value: 0.95 } },
      vertexShader: SURF_VERT, fragmentShader: CLOUD_SHADER, transparent: true, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const cmesh = new THREE.Mesh(geo, cm);
    cmesh.scale.setScalar(1.008);
    cmesh.renderOrder = 1;
    tiltG.add(cmesh);
    parts.clouds = cmesh;
    disposables.push(cRT, cm);
  }
  if (atmo) {
    const am = new THREE.ShaderMaterial({
      uniforms: { uSunObj: { value: new THREE.Vector3() }, uCamObj: { value: new THREE.Vector3() }, uAtmoCol: { value: surfU.uAtmoCol.value }, uSunCol: { value: surfU.uSunCol.value }, uR: { value: 1 + atmo }, uIntensity: { value: 1.3 } },
      vertexShader: SURF_VERT, fragmentShader: ATMO_FRAG, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const ag = new THREE.SphereGeometry(1 + atmo, 96, 48);
    const amesh = new THREE.Mesh(ag, am);
    amesh.renderOrder = 2;
    tiltG.add(amesh);
    parts.atmo = amesh;
    disposables.push(am, ag);
  }
  if (rings) {
    const rg = new THREE.RingGeometry(rings.inner, rings.outer, 256, 4);
    rg.rotateX(-Math.PI / 2);
    const rm = new THREE.ShaderMaterial({
      uniforms: { uSunObj: { value: new THREE.Vector3() }, uCamObj: { value: new THREE.Vector3() }, uSunCol: { value: surfU.uSunCol.value }, uIn: { value: rings.inner }, uOut: { value: rings.outer }, uSeed: { value: seed } },
      vertexShader: SURF_VERT, fragmentShader: RING_FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const rmesh = new THREE.Mesh(rg, rm);
    rmesh.renderOrder = 3;
    tiltG.add(rmesh);
    parts.ring = rmesh;
    disposables.push(rg, rm);
  }

  const inv = new THREE.Matrix4(), tmp = new THREE.Vector3();
  function setObj(mesh, sunWorld, camWorld) {
    const u = mesh.material.uniforms;
    inv.copy(mesh.matrixWorld).invert();
    u.uCamObj.value.copy(camWorld).applyMatrix4(inv);
    tmp.copy(sunWorld).transformDirection(inv);
    u.uSunObj.value.copy(tmp);
  }
  return {
    group, radius, parts, type,
    setSunColor(c) { surfU.uSunCol.value.set(c[0], c[1], c[2]); },
    update(dt, sunDir, camPos) {
      surf.rotation.y += spin * dt;
      if (parts.clouds) parts.clouds.rotation.y += spin * 1.35 * dt;
      group.updateMatrixWorld(true);
      setObj(surf, sunDir, camPos);
      if (parts.clouds) setObj(parts.clouds, sunDir, camPos);
      if (parts.atmo) setObj(parts.atmo, sunDir, camPos);
      if (parts.ring) setObj(parts.ring, sunDir, camPos);
    },
    dispose() { disposables.forEach(d => d.dispose()); },
  };
}

// ---------- Sun billboard ----------
export function createSun(color = [1.0, 0.86, 0.62], size = 900, intensity = 1) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Vector3(...color) }, uI: { value: intensity }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv*2.0-1.0; vec4 mv=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); float s=length(modelMatrix[0].xyz); mv.xy+=position.xy*s; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uI,uTime; varying vec2 vUv;
      void main(){
        float r=length(vUv);
        float core=smoothstep(0.03,0.02,r)*30.0;
        float glow=exp(-r*12.0)*2.5+exp(-r*4.0)*0.12;
        float streak=exp(-abs(vUv.y)*300.0)*exp(-abs(vUv.x)*3.0)*0.7;
        float rays=pow(max(0.0,cos(atan(vUv.y,vUv.x)*6.0+0.4)),30.0)*exp(-r*5.0)*0.4;
        vec3 c=uCol*(core+glow+rays)+vec3(0.65,0.78,1.0)*streak;
        gl_FragColor=vec4(c*uI*smoothstep(1.0,0.6,r),1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.scale.setScalar(size);
  mesh.frustumCulled = false;
  mesh.renderOrder = -4;
  return mesh;
}

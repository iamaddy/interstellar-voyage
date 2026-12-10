import * as THREE from 'three';
import { NOISE } from './glsl.js';

// ---------- Black hole: geodesic ray-marching inside a bounding sphere ----------
// Units inside the shader: Schwarzschild radius = 1. Photon bending uses the
// classic a = -1.5 h^2 r / |r|^5 form, the accretion disk lies on the local y=0 plane.
const BH_FRAG = /* glsl */`
uniform samplerCube uSky;
uniform vec3 uCam; uniform mat3 uRotInv; uniform mat3 uRot;
uniform float uR,uTime,uIn,uOut,uIntensity,uStepK; uniform int uSteps;
varying vec3 vWorld;
${NOISE}
vec4 diskSample(vec3 q, vec3 v){
  float rq=length(q.xz);
  float x=(rq-uIn)/(uOut-uIn);
  float omega=2.2/pow(rq,1.5);
  float ang=atan(q.z,q.x)-uTime*omega;
  vec3 np=vec3(cos(ang)*2.2,sin(ang)*2.2,rq*0.9);
  float n=fbm4(np);
  float s=snoise(vec3(cos(ang)*7.0,sin(ang)*7.0,rq*5.0));
  float dens=(0.55+0.5*n)*(0.75+0.25*s);
  dens*=smoothstep(0.0,0.06,x)*(1.0-smoothstep(0.35,1.0,x));
  dens=clamp(dens,0.0,1.0);
  float temp=pow(uIn/rq,1.1);
  vec3 dc=mix(vec3(0.95,0.32,0.06),vec3(1.0,0.72,0.38),smoothstep(0.12,0.55,temp));
  dc=mix(dc,vec3(1.0,0.93,0.82),smoothstep(0.62,1.0,temp));
  vec3 tang=normalize(vec3(-q.z,0.0,q.x));
  float dop=pow(clamp(1.0+0.45*dot(tang,-normalize(v)),0.3,1.6),2.6);
  float red=sqrt(max(1.0-1.0/rq,0.05));
  return vec4(dc*(0.12+temp*1.5)*dop*red*uIntensity, clamp(dens*1.05,0.0,0.97));
}
void main(){
  vec3 rdW=normalize(vWorld-cameraPosition);
  vec3 rd=uRotInv*rdW;
  vec3 ro=uCam;
  float b=dot(ro,rd), c=dot(ro,ro)-uR*uR, disc=b*b-c;
  if(disc<0.0) discard;
  float t0=max(-b-sqrt(disc),0.0);
  vec3 p=ro+rd*t0, v=rd;
  vec3 hv=cross(p,v); float h2=dot(hv,hv);
  float impact=sqrt(h2);
  // 1) march the bent ray; only remember where it pierces the disk plane
  bool hit=false; int nc=0;
  vec3 q0=vec3(0.0),q1=vec3(0.0),q2=vec3(0.0),v0=vec3(0.0),v1=vec3(0.0),v2=vec3(0.0);
  for(int i=0;i<400;i++){
    if(i>=uSteps) break;
    float r2=dot(p,p); float r=sqrt(r2);
    float dt=clamp(r*uStepK,0.04,3.0);
    vec3 pp=p;
    v+=-1.5*h2*p/(r2*r2*r)*dt;
    p+=v*dt;
    if(pp.y*p.y<0.0){
      vec3 q=mix(pp,p,pp.y/(pp.y-p.y));
      float rq=length(q.xz);
      if(rq>uIn&&rq<uOut){
        if(nc==0){q0=q;v0=v;}else if(nc==1){q1=q;v1=v;}else{q2=q;v2=v;}
        nc++;
        if(nc>=3) break;
      }
    }
    if(dot(p,p)<1.0){hit=true;break;}
    if(r>uR*1.02&&dot(p,v)>0.0) break;
  }
  // 2) shade the disk crossings front to back (noise runs at most 3x per pixel)
  vec3 col=vec3(0.0); float trans=1.0;
  for(int k=0;k<3;k++){
    if(k>=nc) break;
    vec3 q=k==0?q0:(k==1?q1:q2);
    vec3 vv=k==0?v0:(k==1?v1:v2);
    vec4 d=diskSample(q,vv);
    col+=trans*d.rgb*d.a;
    trans*=1.0-d.a;
  }
  if(!hit){
    float w=smoothstep(uR*0.97,uR*0.5,impact);
    vec3 dir=normalize(mix(rd,normalize(v),w));
    col+=trans*textureCube(uSky,uRot*dir).rgb;
  }
  gl_FragColor=vec4(col,1.0);
}`;

export function createBlackHole({ rs, position, sky, steps = 110, tiltX = 0.18, tiltZ = 0.12, diskIn = 2.6, diskOut = 16, intensity = 1, R = 40 }) {
  const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, 0, tiltZ));
  const rot3 = new THREE.Matrix3().setFromMatrix4(rot);
  const rotInv = rot3.clone().transpose();
  const stepK = steps >= 120 ? 0.07 : steps >= 90 ? 0.09 : 0.12;
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uSteps: { value: steps }, uStepK: { value: stepK },
      uSky: { value: sky }, uCam: { value: new THREE.Vector3() }, uRot: { value: rot3 }, uRotInv: { value: rotInv },
      uR: { value: R }, uTime: { value: 0 }, uIn: { value: diskIn }, uOut: { value: diskOut }, uIntensity: { value: intensity },
    },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: BH_FRAG, side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), m);
  mesh.scale.setScalar(R * rs);
  mesh.position.copy(position);
  mesh.renderOrder = -3;
  mesh.frustumCulled = false;
  const diskNormal = new THREE.Vector3(0, 1, 0).applyMatrix3(rot3).normalize();
  const tmp = new THREE.Vector3();
  return {
    mesh, rs, position: mesh.position, diskNormal, diskIn, diskOut, R,
    update(t, camPos) {
      m.uniforms.uTime.value = t;
      tmp.copy(camPos).sub(mesh.position).divideScalar(rs).applyMatrix3(rotInv);
      m.uniforms.uCam.value.copy(tmp);
    },
    dispose() { mesh.geometry.dispose(); m.dispose(); },
  };
}

// ---------- Wormhole: a spherical window onto another galaxy ----------
export function createWormhole({ radius, position, sky, dest }) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uSky: { value: sky }, uDest: { value: dest }, uCenter: { value: position.clone() }, uTime: { value: 0 }, uPulse: { value: 0 } },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
      uniform samplerCube uSky,uDest; uniform vec3 uCenter; uniform float uTime,uPulse;
      varying vec3 vWorld;
      ${NOISE}
      mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0.0,-s,0.0,1.0,0.0,s,0.0,c);}
      void main(){
        vec3 rd=normalize(vWorld-cameraPosition);
        vec3 n=normalize(vWorld-uCenter);
        float mu=clamp(-dot(rd,n),0.0,1.0);
        float k=1.0-mu;
        float wob=snoise(vec3(n*3.0+uTime*0.15))*0.04;
        // outer band: the surrounding sky, wrapped around the throat (Einstein ring)
        vec3 dOut=normalize(rd-n*(1.8*pow(k,0.7)+wob));
        vec3 sOut=textureCube(uSky,dOut).rgb*1.25;
        // inner: fish-eye view of the destination galaxy
        vec3 dIn=normalize(-n*0.9+rd*0.6+vec3(wob));
        dIn=rotY(uTime*0.03)*dIn;
        vec3 sIn=textureCube(uDest,dIn).rgb*2.2;
        float m=smoothstep(0.18,0.62,mu);
        vec3 col=mix(sOut,sIn,m);
        float ring=exp(-pow((mu-0.2)/0.05,2.0));
        col+=vec3(0.75,0.85,1.0)*ring*(0.25+uPulse*1.5);
        col+=vec3(1.0,0.9,0.75)*pow(mu,10.0)*0.2;
        gl_FragColor=vec4(col,1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 48), m);
  mesh.position.copy(position);
  return {
    mesh, radius, position: mesh.position,
    update(t) { m.uniforms.uTime.value = t; },
    dispose() { mesh.geometry.dispose(); m.dispose(); },
    material: m,
  };
}

// ---------- Wormhole interior tunnel ----------
export const tunnelCenter = (z, out) => {
  out.x = Math.sin(z * 0.0021) * 70 + Math.sin(z * 0.00071 + 1.3) * 90;
  out.y = Math.cos(z * 0.0017) * 55 + Math.sin(z * 0.00093) * 40;
  return out;
};
export function createTunnel(radius = 46, length = 1600) {
  const g = new THREE.CylinderGeometry(radius, radius, length, 64, 200, true);
  g.rotateX(Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uShipZ: { value: 0 }, uLen: { value: length }, uFlow: { value: 1 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uShipZ;
      varying vec3 vLocal; varying float vZ;
      vec2 cen(float z){ return vec2(sin(z*0.0021)*70.0+sin(z*0.00071+1.3)*90.0, cos(z*0.0017)*55.0+sin(z*0.00093)*40.0); }
      void main(){
        vec3 p=position;
        float z=p.z+uShipZ;
        vec2 c=cen(z);
        vLocal=p; vZ=z;
        vec4 w=vec4(p.x+c.x,p.y+c.y,z,1.0);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime,uShipZ,uLen,uFlow,uFade;
      varying vec3 vLocal; varying float vZ;
      ${NOISE}
      void main(){
        float a=atan(vLocal.y,vLocal.x);
        float tw=vZ*0.0045+uTime*0.7;
        float ca=cos(a+tw), sa=sin(a+tw);
        float zz=vZ*0.0028+uTime*1.6*uFlow;
        float s1=snoise(vec3(ca*5.0,sa*5.0,zz));
        float s2=snoise(vec3(ca*12.0,sa*12.0,zz*2.6+4.0));
        float streak=pow(max(s1*0.6+s2*0.5,0.0),2.4);
        float fine=pow(max(snoise(vec3(ca*40.0,sa*40.0,zz*5.0)),0.0),6.0);
        float rings=pow(0.5+0.5*sin(vZ*0.05+uTime*18.0),24.0)*0.35;
        vec3 cold=vec3(0.55,0.72,1.0), warm=vec3(1.0,0.78,0.48);
        vec3 col=mix(cold,warm,smoothstep(-0.3,0.6,snoise(vec3(ca*2.0,sa*2.0,zz*0.4+9.0))));
        float rel=(vLocal.z+uLen*0.5)/uLen; // 0 far ahead .. 1 behind
        float fade=smoothstep(0.0,0.25,rel)*smoothstep(1.0,0.8,rel);
        vec3 c=col*(streak*2.4+fine*3.0+rings)+vec3(0.008,0.012,0.03);
        gl_FragColor=vec4(c*fade*uFade,1.0);
      }`,
    side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return { mesh, material: m, radius, dispose() { g.dispose(); m.dispose(); } };
}

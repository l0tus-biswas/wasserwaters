import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {BokehPass} from 'three/addons/postprocessing/BokehPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Reflector} from 'three/addons/objects/Reflector.js';

const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
/* quality tier: phones / low-core machines get a lighter pipeline */
const LOW = matchMedia('(pointer:coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4 || innerWidth < 800;
const $ = id => document.getElementById(id);
const V2 = (a, b) => new THREE.Vector2(a, b);
const V3 = (a, b, c) => new THREE.Vector3(a, b, c);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function mkRenderer(canvas, alpha, tone = true) {
  const r = new THREE.WebGLRenderer({canvas, antialias: true, alpha, powerPreference: 'high-performance'});
  r.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1.25 : 1.75));
  if (tone) { r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; }
  r.outputColorSpace = THREE.SRGBColorSpace;
  return r;
}
function envFor(r) {
  const room = new RoomEnvironment();
  const box = (x, y, z, w, hh, lookY, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({color: new THREE.Color(1, 1, 1).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false}));
    m.position.set(x, y, z); m.lookAt(0, lookY, 0); room.add(m);
  };
  box(-10, 6, -1, 1.5, 14, 6, 12);   // tall strip, left (catches the left curve of the body)
  box(10, 6, -2, 2.6, 14, 6, 9);     // wider strip, right
  box(-6, 6, 9, 1.0, 12, 6, 7);      // thin front-left strip (face highlight)
  box(5, 5, 11, .7, 10, 5, 5);       // thin front-right strip
  const top = new THREE.Mesh(new THREE.PlaneGeometry(10, 3), new THREE.MeshBasicMaterial({color: new THREE.Color(1, 1, 1).multiplyScalar(5), side: THREE.DoubleSide, toneMapped: false}));
  top.position.set(0, 16, 2); top.rotation.x = Math.PI / 2; room.add(top);
  const p = new THREE.PMREMGenerator(r);
  const t = p.fromScene(room, 0.03).texture;
  p.dispose();
  return t;
}
function sizeTo(canvas, r, cam, comp) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return false;
  if (canvas.dataset.w == w && canvas.dataset.h == h) return true;
  canvas.dataset.w = w; canvas.dataset.h = h;
  r.setSize(w, h, false);
  if (comp) comp.setSize(w, h);
  if (cam) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
  return true;
}
function watch(el) {
  const o = {on: true};
  new IntersectionObserver(e => { o.on = e[0].isIntersecting; }).observe(el);
  return o;
}
function dotTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.4, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function glowTex(color = '34,228,255') {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, `rgba(${color},.9)`); g.addColorStop(.4, `rgba(${color},.25)`); g.addColorStop(1, `rgba(${color},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/* ================= 20 L JAR ================= */
const PROFILE = [[0, 0], [.15, 0], [.2, .006], [.243, .02], [.256, .05], [.258, .09], [.254, .125], [.236, .14], [.233, .2], [.233, .36], [.246, .385], [.262, .41], [.265, .44], [.262, .47], [.246, .488], [.24, .52], [.24, .62], [.249, .642], [.263, .662], [.266, .70], [.261, .735], [.246, .765], [.217, .795], [.168, .826], [.118, .852], [.09, .872], [.07, .888], [.058, .9], [.058, .955], [.066, .963], [.066, .975]];
function rAt(y) {
  for (let i = 1; i < PROFILE.length; i++) { const a = PROFILE[i - 1], b = PROFILE[i]; if (y <= b[1]) { const f = (y - a[1]) / Math.max(b[1] - a[1], 1e-6); return a[0] + (b[0] - a[0]) * f; } }
  return PROFILE[PROFILE.length - 1][0];
}
function bandGeo(y0, y1, grow = .003) {
  const pts = []; for (let y = y0; y <= y1 + 1e-6; y += .008) pts.push(V2(rAt(y) + grow, y));
  return new THREE.LatheGeometry(pts, 96);
}
function dimpleTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 1400; i++) { const px = Math.random() * 256, py = Math.random() * 64, r = 1.2 + Math.random() * 1.6; const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(128,128,128,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1.6); return t;
}
function knurlTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 8; const x = c.getContext('2d');
  for (let i = 0; i < 128; i += 4) { x.fillStyle = '#ffffff'; x.fillRect(i, 0, 2, 8); x.fillStyle = '#404040'; x.fillRect(i + 2, 0, 2, 8); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1); return t;
}
function waterGeo(level) {
  const pts = [V2(0, .02), V2(.15, .02)];
  let prev = [.15, .02];
  for (let i = 2; i < PROFILE.length; i++) {
    const r = Math.max(PROFILE[i][0] * .95 - .005, .01), y = PROFILE[i][1];
    if (y <= level) { pts.push(V2(r, y)); prev = [r, y]; }
    else { const f = (level - prev[1]) / (y - prev[1]); pts.push(V2(prev[0] + (r - prev[0]) * f, level)); break; }
  }
  pts.push(V2(0, level));
  return new THREE.LatheGeometry(pts, 64);
}
function glassify(mat, base, boost, key) {
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `
      { float fr = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.1);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(.46, .70, 1.05), fr * .85);
        float a0 = gl_FragColor.a * (${base.toFixed(2)} + ${boost.toFixed(2)} * fr);
        float lum = dot(gl_FragColor.rgb, vec3(.333));
        gl_FragColor.a = clamp(max(a0, smoothstep(.7, 1.3, lum)), 0.0, 1.0); }
      #include <dithering_fragment>`);
  };
  mat.customProgramCacheKey = () => 'glass' + key;
  return mat;
}
function mats() {
  const M = {
    jar: new THREE.MeshPhysicalMaterial({color: 0x2c86e6, transparent: true, opacity: .5, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.7, ior: 1.5, specularIntensity: 1}),
    band: new THREE.MeshPhysicalMaterial({color: 0x3a98f0, transparent: true, opacity: .66, roughness: .42, metalness: 0, bumpMap: dimpleTex(), bumpScale: 2.2, clearcoat: .25, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.2}),
    water: new THREE.MeshPhysicalMaterial({color: 0x2aa8f0, transparent: true, opacity: .34, roughness: .03, metalness: 0, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.7, ior: 1.33}),
    inner: new THREE.MeshPhysicalMaterial({color: 0x2a78d6, transparent: true, opacity: .22, roughness: .06, metalness: 0, clearcoat: 1, side: THREE.BackSide, depthWrite: false, envMapIntensity: 1.2}),
    cap: new THREE.MeshPhysicalMaterial({color: 0x26b4ec, roughness: .34, clearcoat: .6, clearcoatRoughness: .25, envMapIntensity: 1.3, transparent: true, bumpMap: knurlTex(), bumpScale: 1.6})
  };
  glassify(M.jar, .78, 1.05, 'jar'); glassify(M.band, .88, .45, 'band'); glassify(M.water, .85, .6, 'water'); glassify(M.inner, 1.0, 1.4, 'inner');
  return M;
}
/* brand label: white body, navy wordmark, drop mark, layered waves */
const DROP = 'M16 1C16 1 3 16 3 26a13 13 0 0 0 26 0C29 16 16 1 16 1z';
function drawLabel(x) {
  const W = 1280, H = 396;
  x.clearRect(0, 0, W, H);
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#e9f3fa');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const wave = (y, amp, col, ph) => { x.beginPath(); x.moveTo(0, H); for (let i = 0; i <= W; i += 8) x.lineTo(i, y + Math.sin(i / 120 + ph) * amp + Math.sin(i / 50 + ph * 2) * amp * .35); x.lineTo(W, H); x.closePath(); x.fillStyle = col; x.fill(); };
  wave(318, 12, '#7fd6f5', 0); wave(344, 10, '#1b86d6', 1.6); wave(368, 9, '#0a3d82', 3.1);
  x.save(); x.translate(150, 52); x.scale(3.6, 3.6); x.fillStyle = '#0a4a8f'; x.fill(new Path2D(DROP));
  x.strokeStyle = '#fff'; x.lineWidth = 2.2; x.lineCap = 'round'; x.beginPath(); x.moveTo(8, 27); x.quadraticCurveTo(12, 23, 16, 27); x.quadraticCurveTo(20, 31, 24, 27); x.stroke(); x.restore();
  x.textAlign = 'left'; x.fillStyle = '#061a33';
  try { x.letterSpacing = '20px'; } catch (e) {}
  x.font = '600 104px Manrope, Arial, sans-serif'; x.fillText('WASSER', 290, 165);
  try { x.letterSpacing = '7px'; } catch (e) {}
  x.fillStyle = '#0a4a8f'; x.font = '600 30px Manrope, Arial, sans-serif'; x.fillText('PURE DRINKING WATER', 294, 228);
  x.textAlign = 'right'; try { x.letterSpacing = '0px'; } catch (e) {}
  x.fillStyle = '#061a33'; x.font = '300 104px Manrope, Arial, sans-serif'; x.fillText('20', 1010, 165);
  x.font = '600 44px Manrope, Arial, sans-serif'; x.fillStyle = '#0a4a8f'; x.fillText('L', 1066, 165);
  x.fillStyle = '#fff'; x.font = '700 30px Manrope, Arial, sans-serif'; try { x.letterSpacing = '6px'; } catch (e) {} x.textAlign = 'center'; x.fillText('DRINKING WATER  \u00b7  20 LITRES', 640, 386);
}
let LABEL;
function labelTexture() {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 396;
  const x = c.getContext('2d'); drawLabel(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { drawLabel(x); t.needsUpdate = true; });
  return t;
}
function makeJar(m, {level = .85, capped = true} = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(PROFILE.map(p => V2(p[0], p[1])), 96), m.jar);
  body.renderOrder = 3;
  const water = new THREE.Mesh(waterGeo(level), m.water); water.renderOrder = 2;
  g.add(water, body);
  const inner = new THREE.Mesh(new THREE.LatheGeometry(PROFILE.map(p => V2(Math.max(p[0] * .962 - .004, 0), p[1] * .985 + .004)), 96), m.inner); inner.renderOrder = 3; g.add(inner);
  [[.0, .14], [.385, .488], [.64, .738]].forEach(([a, b]) => { const bd = new THREE.Mesh(bandGeo(a + .004, b), m.band); bd.renderOrder = 3; g.add(bd); });
  const cap = new THREE.Group();
  const cc = new THREE.Mesh(new THREE.CylinderGeometry(.068, .068, .058, 72), m.cap); cc.position.y = .972;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(.066, .068, .008, 72), m.cap); top.position.y = 1.0;
  const tam = new THREE.Mesh(new THREE.CylinderGeometry(.071, .071, .012, 72), m.cap); tam.position.y = .94;
  cap.add(cc, top, tam); cap.visible = capped; g.add(cap);
  LABEL = LABEL || labelTexture();
  const labelMat = new THREE.MeshStandardMaterial({map: LABEL, roughness: .4, metalness: 0, side: THREE.DoubleSide, envMapIntensity: .7, transparent: true});
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(.2425, .2425, .15, 72, 1, true, -1.05, 2.1), labelMat);
  lab.position.y = .565; g.add(lab);
  g.userData = {water, cap, level, labelMat, lab, body};
  return g;
}
function setLevel(g, l) {
  const u = g.userData;
  if (Math.abs(u.level - l) < .004) return;
  u.level = l; u.water.geometry.dispose();
  u.water.visible = l > .13;
  u.water.geometry = waterGeo(Math.max(l, .13));
}

/* ================= HERO: jar standing in reactive water ================= */
const WATER_VS = `
uniform float uT; uniform vec4 uR[10]; varying vec3 vN; varying vec3 vW;
float hgt(vec2 p){
  float h=sin(p.x*.8+uT*.6)*.014+sin(p.y*1.1-uT*.5)*.011+sin((p.x+p.y)*1.7+uT*.9)*.006;
  for(int i=0;i<10;i++){ vec4 r=uR[i]; float age=uT-r.w; if(age<0.||age>7.) continue;
    float d=length(p-r.xy); float f=age*1.5; float env=exp(-abs(d-f)*2.6)*exp(-age*.5);
    h+=sin((d-f)*13.)*env*.075*r.z; }
  return h; }
void main(){
  vec3 p=position; float e=.05; float h=hgt(p.xz); float hx=hgt(p.xz+vec2(e,0.)); float hz=hgt(p.xz+vec2(0.,e));
  p.y+=h; vN=normalize(vec3(-(hx-h)/e,1.,-(hz-h)/e));
  vW=(modelMatrix*vec4(p,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const WATER_FS = `
varying vec3 vN; varying vec3 vW;
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW); vec3 R=reflect(-V,N);
  float fres=pow(1.-max(dot(N,V),0.),3.);
  vec3 deep=vec3(.008,.07,.16), mid=vec3(.02,.30,.55);
  vec3 sky=mix(vec3(.03,.16,.34),vec3(.45,.88,1.),smoothstep(-.1,.9,R.y));
  vec3 col=mix(mix(deep,mid,.5+.5*N.x*.5),sky,.25+.75*fres);
  vec3 L=normalize(vec3(-.45,.4,-.55)); col+=vec3(.85,1.,1.)*pow(max(dot(R,L),0.),70.)*1.3;
  vec3 L2=normalize(vec3(.6,.3,-.3)); col+=vec3(.2,.7,1.)*pow(max(dot(R,L2),0.),40.)*.6;
  float d=length(vW.xz); float a=mix(.74,.97,fres)*(1.-smoothstep(9.,20.,d));
  gl_FragColor=vec4(col,a); }`;

function hero() {
  const c = $('heroGL'); if (!c) return;
  const r = mkRenderer(c, true); r.setClearColor(0x000000, 0);
  const s = new THREE.Scene(); s.environment = envFor(r);
  const cam = new THREE.PerspectiveCamera(30, 1, .1, 80); cam.position.set(0, 1.15, 4.9);
  const m = mats(), mr = mats(); mr.jar.opacity = .1; mr.inner.opacity = .05; mr.band.opacity = .12; mr.water.opacity = .14; mr.cap.opacity = .25;
  const root = new THREE.Group(); s.add(root);
  const jar = makeJar(m, {level: .8}); jar.position.y = -.015; root.add(jar);
  const refl = makeJar(mr, {level: .8}); refl.scale.y = -1; refl.position.y = .015; refl.userData.labelMat.opacity = .28; refl.renderOrder = -1; root.add(refl);
  refl.traverse(o => { if (o.isMesh) o.renderOrder = -2; });
  const key = new THREE.DirectionalLight(0xffffff, 2.8); key.position.set(2.5, 3.5, 3); s.add(key);
  const rim = new THREE.DirectionalLight(0x22d8ff, 5); rim.position.set(-3, 1.2, -2.5); s.add(rim);
  const rim2 = new THREE.DirectionalLight(0x4f8bff, 3); rim2.position.set(3, .6, -2); s.add(rim2);
  // reactive water surface
  const rp = Array.from({length: 10}, () => new THREE.Vector4(0, 0, 0, -100));
  const uni = {uT: {value: 0}, uR: {value: rp}};
  const water = new THREE.Mesh(new THREE.PlaneGeometry(46, 46, LOW ? 120 : 200, LOW ? 120 : 200).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({uniforms: uni, vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false}));
  water.renderOrder = 0; water.frustumCulled = false; s.add(water);
  let ri = 0;
  const ripple = (x, z, a) => { rp[ri].set(x, z, a, uni.uT.value); ri = (ri + 1) % rp.length; };
  // droplets + splash particles
  const dropGeo = new THREE.SphereGeometry(.035, 20, 14), drops = [];
  const SN = 90, sp = new Float32Array(SN * 3).fill(99), sv = Array.from({length: SN}, () => ({v: V3(), l: 0}));
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const spl = new THREE.Points(sg, new THREE.PointsMaterial({map: dotTex(), color: 0xcdf6ff, size: .07, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending}));
  spl.frustumCulled = false; spl.renderOrder = 6; s.add(spl);
  let si = 0;
  const splash = (x, z, n = 12) => { for (let i = 0; i < n; i++) { const o = sv[si]; const a = Math.random() * 6.28, v = .6 + Math.random() * 1.4; o.v.set(Math.cos(a) * v * .5, 1.6 + Math.random() * 1.8, Math.sin(a) * v * .5); o.l = 1; sp.set([x, .02, z], si * 3); si = (si + 1) % SN; } };
  const spawnDrop = x => { const d = new THREE.Mesh(dropGeo, m.water); d.scale.set(1, 1.5, 1); d.position.set(x, 3.2, (Math.random() - .3) * 1.4); d.userData.vy = 0; d.renderOrder = 4; s.add(d); drops.push(d); };
  // pointer → ripples
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(V3(0, 1, 0), 0), hit = V3(), last = V3(99, 0, 99), ndc = V2();
  let mx = 0, my = 0;
  addEventListener('pointermove', e => {
    mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5;
    const b = c.getBoundingClientRect(); if (e.clientY < b.top || e.clientY > b.bottom) return;
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    if (ray.ray.intersectPlane(plane, hit) && hit.distanceTo(cam.position) < 14 && hit.distanceTo(last) > .3) { ripple(hit.x, hit.z, .5); last.copy(hit); }
  });
  c.parentElement.addEventListener('pointerdown', e => {
    const b = c.getBoundingClientRect(); ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, cam); if (ray.ray.intersectPlane(plane, hit) && hit.distanceTo(cam.position) < 14) { ripple(hit.x, hit.z, 1.4); splash(hit.x, hit.z, 18); }
  });
  const vis = watch(c), clock = new THREE.Clock();
  let ry = 0, rx = 0, nextRing = 0, nextDrop = 1.2, frames = 0, lt = 0;
  (function loop() {
    requestAnimationFrame(loop);
    if (!vis.on || !sizeTo(c, r, cam)) return;
    const t = reduce ? 4 : clock.getElapsedTime(), dt = Math.min(t - lt, .05); lt = t;
    uni.uT.value = t;
    const asp = cam.aspect, wide = asp > 1.1;
    root.position.x += ((wide ? clamp(asp * .6, .95, 1.6) : 0) - root.position.x) * .1;
    root.scale.setScalar(wide ? 1.55 : 1.05);
    cam.lookAt(0, wide ? .7 : 1.0, 0);
    ry += ((Math.sin(t * .4) * .7 + mx * .6) - ry) * .05; rx += ((my * .12) - rx) * .05;
    root.rotation.y = ry; root.rotation.x = rx * .3;
    jar.position.y = -.015 + Math.sin(t * 1.1) * .008; refl.position.y = -jar.position.y;
    jar.userData.water.rotation.z = Math.sin(t * 1.7) * .016; jar.userData.water.rotation.x = Math.cos(t * 1.3) * .011;
    const jx = root.position.x;
    if (t > nextRing) { ripple(jx, 0, .9); nextRing = t + 2.6; }
    if (t > nextDrop && !reduce) { spawnDrop(jx + (Math.random() - .5) * 2.4); nextDrop = t + 2.2 + Math.random() * 2; }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.userData.vy -= 9 * dt; d.position.y += d.userData.vy * dt;
      if (d.position.y <= 0) { ripple(d.position.x, d.position.z, 1); splash(d.position.x, d.position.z, 10); s.remove(d); drops.splice(i, 1); }
    }
    const pa = sg.attributes.position;
    for (let i = 0; i < SN; i++) {
      const o = sv[i]; if (o.l <= 0) { pa.setXYZ(i, 0, -50, 0); continue; }
      o.v.y -= 6 * dt; o.l -= dt * .9; pa.setXYZ(i, pa.getX(i) + o.v.x * dt, Math.max(pa.getY(i) + o.v.y * dt, .0), pa.getZ(i) + o.v.z * dt);
      if (pa.getY(i) <= 0 && o.v.y < 0) o.l = 0;
    }
    pa.needsUpdate = true;
    r.render(s, cam);
    if (++frames === 3) window.__heroReady = true;
  })();
}

/* ================= PRODUCT: jar assembles as you scroll ================= */
function product() {
  const c = $('prodGL'); if (!c) return;
  const r = mkRenderer(c, true); r.setClearColor(0x000000, 0);
  const s = new THREE.Scene(); s.environment = envFor(r);
  const cam = new THREE.PerspectiveCamera(28, 1, .1, 50); cam.position.set(0, .05, 3.3); cam.lookAt(0, 0, 0);
  const m = mats(), root = new THREE.Group(), jar = makeJar(m, {level: .86}); jar.position.y = -.5; root.add(jar); s.add(root);
  const bp = new THREE.Mesh(new THREE.LatheGeometry(PROFILE.map(p => V2(p[0], p[1])), 40, 0, Math.PI * 2),
    new THREE.MeshBasicMaterial({color: 0x22d8ff, wireframe: true, transparent: true, opacity: .35, depthWrite: false}));
  bp.position.y = -.5; root.add(bp);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-2, 3, 3); s.add(key);
  const rim = new THREE.DirectionalLight(0x22d8ff, 5); rim.position.set(3, 1, -2.5); s.add(rim);
  const fill = new THREE.DirectionalLight(0x4f8bff, 2); fill.position.set(-3, 0, -1); s.add(fill);
  const ringM = new THREE.Mesh(new THREE.TorusGeometry(.5, .004, 8, 96), new THREE.MeshBasicMaterial({color: 0x22d8ff, transparent: true, opacity: .6}));
  ringM.rotation.x = Math.PI / 2; ringM.position.y = -.5; s.add(ringM);
  const story = $('story'), u = jar.userData, BASE = -.5;
  let target = .3, rot = .3, vel = 0, drag = false, lx = 0, idle = 0, done = false;
  c.addEventListener('pointerdown', e => { if (!done) return; drag = true; lx = e.clientX; c.setPointerCapture(e.pointerId); });
  addEventListener('pointerup', () => { drag = false; });
  c.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - lx; lx = e.clientX; vel = dx * .01; target += vel; idle = 0; });
  const vis = watch(c), clock = new THREE.Clock();
  (function loop() {
    requestAnimationFrame(loop);
    if (!vis.on || !sizeTo(c, r, cam)) return;
    const t = reduce ? 0 : clock.getElapsedTime();
    const rect = story.getBoundingClientRect();
    const p = clamp((innerHeight * .62 - rect.top) / (rect.height * .92), 0, 1);
    const a1 = smooth(0, .2, p), a2 = smooth(.18, .5, p), a3 = smooth(.46, .68, p), a4 = smooth(.64, .82, p);
    m.jar.opacity = .5 * a1; m.band.opacity = .66 * a1; m.inner.opacity = .22 * a1; jar.position.y = BASE - (1 - a1) * .3;
    bp.material.opacity = .35 * (1 - smooth(.1, .5, p)); bp.visible = bp.material.opacity > .01;
    setLevel(jar, a2 * .86); u.water.visible = a2 > .02;
    u.cap.visible = a3 > 0; u.cap.position.y = (1 - a3) * .7; u.cap.rotation.y = (1 - a3) * 18; m.cap.opacity = clamp(a3 * 3, 0, 1);
    u.labelMat.opacity = a4; u.lab.rotation.y = (1 - a4) * -1.3; u.lab.visible = a4 > .01;
    const wasDone = done; done = p > .985;
    if (!done) { const pr = smooth(0, .8, p); target = .3 * (1 - pr) + pr * Math.PI * 2; vel = 0; }
    else { if (!wasDone) target = Math.PI * 2; if (!drag) { target += vel; vel *= .94; } }
    const nowP = performance.now(), dtp = Math.min((nowP - (loop.last || nowP)) / 1000, .25); loop.last = nowP;
    rot += (target - rot) * (1 - Math.exp(-dtp * 8));
    root.rotation.y = rot; root.position.y = Math.sin(t * 1.2) * .015 * a1;
    u.water.rotation.z = Math.sin(t * 1.9) * .014;
    c.style.cursor = done ? 'grab' : 'default';
    r.render(s, cam);
  })();
}

/* ================= WATER CAUSTICS (about) ================= */
function caustics() {
  const c = $('causticGL'); if (!c) return;
  const r = mkRenderer(c, false, false);
  const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {t: {value: 0}, res: {value: new THREE.Vector2(1, 1)}},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 vUv;uniform float t;uniform vec2 res;
    #define TAU 6.28318530718
    float caustic(vec2 uv,float time){
      vec2 p=mod(uv*TAU,TAU)-250.;vec2 i=p;float c=1.;float inten=.005;
      for(int n=0;n<5;n++){float tt=time*(1.-(3.5/float(n+1)));
        i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
        c+=1./length(vec2(p.x/(sin(i.x+tt)/inten),p.y/(cos(i.y+tt)/inten)));}
      c/=5.;c=1.17-pow(c,1.4);return pow(abs(c),8.);}
    void main(){
      vec2 uv=vUv;float asp=res.x/res.y;vec2 p=vec2(uv.x*asp,uv.y);
      float cc=(caustic(p*.8,t*.5)+caustic(p*1.3+7.,t*.35+3.))*.5;
      vec3 deep=mix(vec3(.005,.04,.12),vec3(.03,.32,.55),pow(uv.y,1.2));
      vec3 col=deep+vec3(.25,.9,1.)*cc*(.25+.9*pow(uv.y,1.4));
      float ray=pow(max(0.,sin(uv.x*asp*5.+uv.y*3.+t*.35)*.5+.5),7.)*pow(uv.y,2.)*.16;
      col+=vec3(.45,.95,1.)*ray;
      float v=smoothstep(1.15,.15,length((uv-vec2(.5,.55))*vec2(asp*.8,1.)));
      col*=.25+.85*v;
      gl_FragColor=vec4(col,1.);}`
  });
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const vis = watch(c), clock = new THREE.Clock();
  (function loop() {
    requestAnimationFrame(loop);
    if (!vis.on || !sizeTo(c, r, null)) return;
    mat.uniforms.res.value.set(c.clientWidth, c.clientHeight);
    mat.uniforms.t.value = reduce ? 3 : clock.getElapsedTime();
    r.render(s, cam);
  })();
}

/* ================= FACTORY LINE ================= */
function beamTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.6, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  x.globalCompositeOperation = 'destination-in';
  const h = x.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = h; x.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}
function truckTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 320;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 320); g.addColorStop(0, '#fbfdff'); g.addColorStop(1, '#dcebf6'); x.fillStyle = g; x.fillRect(0, 0, 1024, 320);
  const wv = (y, a, col, ph) => { x.beginPath(); x.moveTo(0, 320); for (let i = 0; i <= 1024; i += 8) x.lineTo(i, y + Math.sin(i / 130 + ph) * a); x.lineTo(1024, 320); x.closePath(); x.fillStyle = col; x.fill(); };
  wv(230, 14, '#7fd6f5', 0); wv(258, 12, '#1b86d6', 1.5); wv(284, 10, '#0a3d82', 3);
  x.save(); x.translate(70, 60); x.scale(3.4, 3.4); x.fillStyle = '#0a4a8f'; x.fill(new Path2D(DROP)); x.strokeStyle = '#fff'; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(8, 27); x.quadraticCurveTo(12, 23, 16, 27); x.quadraticCurveTo(20, 31, 24, 27); x.stroke(); x.restore();
  x.fillStyle = '#061a33'; try { x.letterSpacing = '26px'; } catch (e) {} x.font = '600 120px Manrope, Arial, sans-serif'; x.textAlign = 'left'; x.fillText('WASSER', 230, 150);
  x.fillStyle = '#0a4a8f'; try { x.letterSpacing = '8px'; } catch (e) {} x.font = '600 34px Manrope, Arial, sans-serif'; x.fillText('20 LITRE JAR WATER · BULK SUPPLY', 234, 200);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { t.needsUpdate = true; });
  return t;
}

function factory() {
  const pin = $('pin'), c = $('facGL'); if (!pin || !c) return;
  const r = mkRenderer(c, false); r.setClearColor(0x030b1a); r.toneMappingExposure = .72;
  const s = new THREE.Scene(); s.background = new THREE.Color(0x030b1a); s.fog = new THREE.FogExp2(0x030b1a, .02); s.environment = envFor(r);
  const cam = new THREE.PerspectiveCamera(38, 1, .1, 140);
  let comp = null, bokeh = null;
  if (!LOW) {
    comp = new EffectComposer(r); comp.addPass(new RenderPass(s, cam));
    bokeh = new BokehPass(s, cam, {focus: 10, aperture: .00016, maxblur: .011});
    comp.addPass(bokeh);
    comp.addPass(new UnrealBloomPass(V2(256, 256), .32, .5, .96)); comp.addPass(new OutputPass());
  }

  const steel = new THREE.MeshStandardMaterial({color: 0xdde5ec, metalness: 1, roughness: .3, envMapIntensity: .75});
  const brushed = new THREE.MeshStandardMaterial({color: 0xaeb9c4, metalness: 1, roughness: .42, envMapIntensity: .9});
  const dark = new THREE.MeshStandardMaterial({color: 0x252e3a, metalness: .8, roughness: .45});
  const blue = new THREE.MeshStandardMaterial({color: 0x1b6fc2, metalness: .1, roughness: .3, envMapIntensity: 1});
  const glow = new THREE.MeshBasicMaterial({color: new THREE.Color(0x22e4ff).multiplyScalar(3), toneMapped: false});
  const pulseM = new THREE.MeshBasicMaterial({color: new THREE.Color(0x22e4ff).multiplyScalar(1.5), toneMapped: false});
  const glass = new THREE.MeshPhysicalMaterial({color: 0x9fdcff, transparent: true, opacity: .12, roughness: .05, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2});
  const m = mats();

  // floor: real-time mirror under a dark tinted overlay
  const refl = LOW ? {visible: true} : new Reflector(new THREE.PlaneGeometry(220, 90), {clipBias: .003, textureWidth: 1024, textureHeight: 512, color: 0x34415a});
  if (!LOW) { refl.rotation.x = -Math.PI / 2; s.add(refl); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 90), new THREE.MeshStandardMaterial({color: 0x07121f, metalness: .4, roughness: .35, transparent: !LOW, opacity: LOW ? 1 : .8, envMapIntensity: .6, depthWrite: LOW}));
  floor.rotation.x = -Math.PI / 2; floor.position.y = .006; s.add(floor);
  if (bokeh) { const _br = bokeh.render.bind(bokeh); bokeh.render = (...a) => { refl.visible = false; _br(...a); refl.visible = true; }; }
  const grid = new THREE.GridHelper(220, 110, 0x22e4ff, 0x22e4ff); grid.material.transparent = true; grid.material.opacity = .06; grid.position.y = .012; s.add(grid);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(220, 18), new THREE.MeshStandardMaterial({color: 0x0a2142, roughness: .85, metalness: .15})); wall.position.set(0, 9, -8); s.add(wall);
  for (let x = -60; x <= 60; x += 9) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(6, .12, .12), new THREE.MeshBasicMaterial({color: new THREE.Color(0xcfeeff).multiplyScalar(1.3), toneMapped: false})); strip.position.set(x, 7.6, -7.85); s.add(strip);
    const pil = new THREE.Mesh(new THREE.BoxGeometry(.5, 18, .5), dark); pil.position.set(x + 4.5, 9, -7.7); s.add(pil);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(.04, 18, .04), glow); edge.position.set(x + 4.5, 9, -7.4); s.add(edge);
  }
  // light shafts + dust
  const bt0 = beamTex(), shafts = [];
  for (let i = 0; i < (LOW ? 4 : 9); i++) {
    const bm = new THREE.MeshBasicMaterial({map: bt0, color: new THREE.Color(0x9fe6ff), transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false});
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4 + Math.random() * 1.6, 15), bm);
    b.position.set(-30 + i * 7 + Math.random() * 3, 7.2, -5.2); b.rotation.z = .42 + Math.random() * .08; b.userData = {ph: Math.random() * 6.28, base: .08 + Math.random() * .08};
    s.add(b); shafts.push(b);
  }
  const DN = LOW ? 140 : 420, dp = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) dp.set([-28 + Math.random() * 62, .3 + Math.random() * 8, -6 + Math.random() * 10], i * 3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({map: dotTex(), color: 0xbfeeff, size: .07, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending})); s.add(dust);

  const blobT = glowTex('0,0,0');
  const blob = (x, z, w, d, o = .6) => { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({map: blobT, transparent: true, opacity: o, depthWrite: false})); b.rotation.x = -Math.PI / 2; b.position.set(x, .02, z); s.add(b); };

  const cyl = (r1, r2, h, mat, seg = 48) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
  const UP = V3(0, 1, 0), FWD = V3(0, 0, 1);
  function seg(a, b, rad, mat = steel) {
    const A = V3(...a), B = V3(...b), d = B.clone().sub(A);
    const mm = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, d.length(), 20), mat);
    mm.position.copy(A).add(B).multiplyScalar(.5); mm.quaternion.setFromUnitVectors(UP, d.normalize()); return mm;
  }
  const flows = [];
  function pipe(pts, rad = .12, flow = true) {
    const g = new THREE.Group();
    for (let i = 0; i < pts.length - 1; i++) g.add(seg(pts[i], pts[i + 1], rad));
    for (let i = 1; i < pts.length - 1; i++) { const e = new THREE.Mesh(new THREE.SphereGeometry(rad, 20, 14), steel); e.position.set(...pts[i]); g.add(e); }
    for (let i = 0; i < pts.length - 1; i++) {
      const A = V3(...pts[i]), B = V3(...pts[i + 1]), L = A.distanceTo(B);
      for (let k = 1; k * 2.2 < L - .6; k++) {
        const f = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.18, rad * .3, 8, 24), steel);
        f.position.copy(A).lerp(B, (k * 2.2) / L); f.quaternion.setFromUnitVectors(FWD, B.clone().sub(A).normalize()); g.add(f);
      }
    }
    s.add(g);
    if (flow) {
      const segs = [], total = pts.reduce((a, p, i) => { if (!i) return 0; const L = V3(...p).distanceTo(V3(...pts[i - 1])); segs.push({a: V3(...pts[i - 1]), b: V3(...p), s0: a, L}); return a + L; }, 0);
      const n = Math.max(2, Math.round(total / 4)), items = [];
      for (let i = 0; i < n; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.04, rad * .1, 8, 24), pulseM); s.add(t); items.push({t, off: i / n}); }
      flows.push({segs, total, items});
    }
  }
  function tank(x, z, R, H) {
    const g = new THREE.Group();
    const cone = cyl(R, R * .2, .5, steel, 64); cone.position.y = 1.25;
    const body = cyl(R, R, H, steel, 64); body.position.y = 1.5 + H / 2;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2), steel); dome.scale.y = .38; dome.position.y = 1.5 + H;
    const lid = cyl(R * .28, R * .28, .08, steel, 32); lid.position.y = 1.5 + H + R * .38;
    g.add(cone, body, dome, lid);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, leg = cyl(.07, .07, 1.05, brushed, 12); leg.position.set(Math.cos(a) * R * .8, .5, Math.sin(a) * R * .8); g.add(leg); const foot = cyl(.14, .14, .04, brushed, 16); foot.position.set(Math.cos(a) * R * .8, .02, Math.sin(a) * R * .8); g.add(foot); }
    for (const y of [1.5 + H * .25, 1.5 + H * .6, 1.5 + H]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R + .004, .018, 8, 64), steel); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); }
    const sg = new THREE.Mesh(new THREE.BoxGeometry(.16, H * .72, .06), glow); sg.position.set(0, 1.5 + H * .48, R + .02); g.add(sg);
    const sgf = new THREE.Mesh(new THREE.BoxGeometry(.26, H * .78, .04), dark); sgf.position.set(0, 1.5 + H * .48, R); g.add(sgf);
    g.position.set(x, 0, z); s.add(g); blob(x, z, R * 3.4, R * 3.4, .75);
  }
  function column(x, z) {
    const g = new THREE.Group(), R = .55;
    const body = cyl(R, R, 2.2, blue, 48); body.position.y = 2.3;
    const d1 = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), blue); d1.scale.y = .5; d1.position.y = 3.4;
    const d2 = d1.clone(); d2.rotation.x = Math.PI; d2.position.y = 1.2;
    const head = cyl(.28, .28, .34, steel, 32); head.position.y = 3.85;
    const valve = new THREE.Mesh(new THREE.TorusGeometry(.18, .025, 8, 24), dark); valve.rotation.x = Math.PI / 2; valve.position.y = 4.05;
    const gauge = cyl(.1, .1, .05, steel, 24); gauge.rotation.x = Math.PI / 2; gauge.position.set(.3, 3.6, .24);
    const face = new THREE.Mesh(new THREE.CircleGeometry(.08, 24), new THREE.MeshBasicMaterial({color: 0xffffff})); face.position.set(.3, 3.6, .27);
    const base = cyl(.62, .62, .06, brushed, 32); base.position.y = .98;
    g.add(body, d1, d2, head, valve, gauge, face, base);
    for (const y of [1.9, 2.7]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R + .004, .02, 8, 48), steel); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); }
    g.position.set(x, 0, z); s.add(g); blob(x, z, 2, 2, .55);
  }
  tank(-14, -3, 1.3, 2.7); tank(-3.5, -3, 1.2, 2.6);
  [-9, -8, -7].forEach(x => column(x, -3));
  pipe([[-18, 3.4, -3], [-15.3, 3.4, -3]], .12);
  pipe([[-14, 1.0, -3], [-14, .7, -3], [-7, .7, -3]], .13);
  [-9, -8, -7].forEach(x => pipe([[x, .7, -3], [x, 1.0, -3]], .1, false));
  pipe([[-9, 3.95, -3], [-9, 4.5, -3], [-6, 4.5, -3], [-6, 3.4, -3], [-4.7, 3.4, -3]], .12);
  [-8, -7].forEach(x => pipe([[x, 3.95, -3], [x, 4.5, -3]], .1, false));
  pipe([[-3.5, 1.0, -3], [-3.5, .7, -3], [6, .7, -3], [6, 3.75, -3], [6, 3.75, 1]], .13);
  const pump = new THREE.Group(); const pb = cyl(.28, .28, .8, blue, 32); pb.rotation.z = Math.PI / 2; pump.add(pb); const pm = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, .5), dark); pm.position.x = .6; pump.add(pm); pump.position.set(-11.5, .6, -3); s.add(pump);

  // conveyor (z = 1)
  const CX0 = -25, CX1 = 16.5, CL = CX1 - CX0, CCX = (CX0 + CX1) / 2;
  const cframe = new THREE.Mesh(new THREE.BoxGeometry(CL, .22, 1.5), steel); cframe.position.set(CCX, .62, 1); s.add(cframe);
  for (const dz of [-.78, .78]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(CL, .12, .06), brushed); rail.position.set(CCX, .93, 1 + dz); s.add(rail); }
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 64; const bx = bc.getContext('2d'); bx.fillStyle = '#10151c'; bx.fillRect(0, 0, 64, 64); bx.fillStyle = '#1b2430'; bx.fillRect(0, 0, 6, 64);
  const bt = new THREE.CanvasTexture(bc); bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(CL * 2.2, 1); bt.colorSpace = THREE.SRGBColorSpace;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(CL, .05, 1.28), new THREE.MeshStandardMaterial({map: bt, roughness: .75, metalness: .1})); belt.position.set(CCX, .85, 1); s.add(belt);
  for (let x = CX0 + 2; x < CX1; x += 3) { const leg = cyl(.07, .07, .52, brushed, 12); leg.position.set(x, .26, 1.6); s.add(leg); const leg2 = leg.clone(); leg2.position.z = .4; s.add(leg2); }
  blob(CCX, 1, CL, 3, .5);

  // wash tunnel (x = 1)
  const WX = 1;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.7, .28, 2), steel); roof.position.set(WX, 2.55, 1); s.add(roof);
  for (const dx of [-1.8, 1.8]) for (const dz of [-.9, .9]) { const up = cyl(.07, .07, 1.7, brushed, 12); up.position.set(WX + dx, 1.7, 1 + dz); s.add(up); }
  for (const dz of [-.92, .92]) { const gp = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 1.55), glass); gp.position.set(WX, 1.7, 1 + dz); s.add(gp); }
  const wlight = new THREE.Mesh(new THREE.BoxGeometry(3.4, .05, .05), glow); wlight.position.set(WX, 2.38, 1.93); s.add(wlight);
  for (const dx of [-1, 0, 1]) s.add(seg([WX + dx, 2.42, 1], [WX + dx, 2.1, 1], .04, brushed));
  const SN = 260, sp = new Float32Array(SN * 3), sv = [];
  for (let i = 0; i < SN; i++) { sv.push(2.5 + Math.random() * 2.5); sp[i * 3] = WX + (Math.random() - .5) * 3.2; sp[i * 3 + 1] = 1 + Math.random() * 1.4; sp[i * 3 + 2] = 1 + (Math.random() - .5) * .9; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  s.add(new THREE.Points(sg, new THREE.PointsMaterial({map: dotTex(), color: 0xbff6ff, size: .09, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending})));
  const wl = new THREE.PointLight(0x22e4ff, 14, 7); wl.position.set(WX, 2.1, 1); s.add(wl);

  // filler (x = 6) + capper (x = 7.8)
  const FX = 6, CPX = 7.8;
  const fh = cyl(.58, .58, .62, steel, 48); fh.position.set(FX, 3.4, 1); s.add(fh);
  const fring = new THREE.Mesh(new THREE.TorusGeometry(.58, .03, 8, 48), glow); fring.rotation.x = Math.PI / 2; fring.position.set(FX, 3.12, 1); s.add(fring);
  const fn = cyl(.07, .07, 1.0, steel, 20); fn.position.set(FX, 2.6, 1); s.add(fn);
  const fnt = cyl(.07, .035, .12, steel, 20); fnt.position.set(FX, 2.04, 1); s.add(fnt);
  for (const dz of [-.8, .8]) { const up = cyl(.08, .08, 3.1, brushed, 12); up.position.set(FX - .9, 1.55, 1 + dz); s.add(up); }
  const fbeam = new THREE.Mesh(new THREE.BoxGeometry(.2, .2, 1.8), steel); fbeam.position.set(FX - .9, 3.1, 1); s.add(fbeam);
  const stream = cyl(.032, .032, 1, new THREE.MeshPhysicalMaterial({color: 0x9fe8ff, transparent: true, opacity: .7, roughness: .05, envMapIntensity: 2}), 12); stream.visible = false; s.add(stream);
  for (const dz of [-.8, .8]) { const up = cyl(.07, .07, 1.7, brushed, 12); up.position.set(CPX, 1.7, 1 + dz); s.add(up); }
  const cbeam = new THREE.Mesh(new THREE.BoxGeometry(.7, .55, 1.9), steel); cbeam.position.set(CPX, 2.55, 1); s.add(cbeam);
  const cpist = cyl(.05, .05, .5, brushed, 12); cpist.position.set(CPX, 2.1, 1); s.add(cpist);
  const cglow = new THREE.Mesh(new THREE.BoxGeometry(.72, .04, .04), glow); cglow.position.set(CPX, 2.8, 1.96); s.add(cglow);
  // QC gantry (x = 11)
  const QX = 11;
  for (const dz of [-.95, .95]) { const up = new THREE.Mesh(new THREE.BoxGeometry(.16, 2.2, .16), steel); up.position.set(QX, 1.7, 1 + dz); s.add(up); }
  const qb = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, 2.1), steel); qb.position.set(QX, 2.85, 1); s.add(qb);
  const cam1 = new THREE.Mesh(new THREE.BoxGeometry(.3, .22, .3), dark); cam1.position.set(QX, 2.55, 1); s.add(cam1);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.07, 20), glow); lens.rotation.x = Math.PI / 2; lens.position.set(QX, 2.43, 1); s.add(lens);
  const scanM = new THREE.MeshBasicMaterial({color: new THREE.Color(0x22e4ff).multiplyScalar(1.4), transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false});
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), scanM); scan.rotation.y = Math.PI / 2; scan.position.set(QX, 1.75, 1); s.add(scan);
  const ql = new THREE.PointLight(0x22e4ff, 9, 6); ql.position.set(QX, 2.2, 1); s.add(ql);
  // dispatch hood (jars roll into the loading bay)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 2.0), steel); hood.position.set(15.5, 1.85, 1); s.add(hood);
  const hg = new THREE.Mesh(new THREE.BoxGeometry(.05, 1.5, .05), glow); hg.position.set(14.2, 1.85, 2.02); s.add(hg);

  // delivery truck
  const truck = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({color: 0xf3f7fb, roughness: .35, metalness: .25, envMapIntensity: .9});
  const tt = truckTex();
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.7, 2.4), paint); cargo.position.set(-.9, 2.05, 0); truck.add(cargo);
  for (const dz of [-1.205, 1.205]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.9), new THREE.MeshStandardMaterial({map: tt, roughness: .4, metalness: .1})); side.position.set(-.9, 2.1, dz); if (dz < 0) side.rotation.y = Math.PI; truck.add(side); }
  const cabM = new THREE.MeshStandardMaterial({color: 0x0a3d82, roughness: .3, metalness: .5, envMapIntensity: 1});
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.1, 2.3), cabM); cab.position.set(3.25, 1.75, 0); truck.add(cab);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(.06, 1.0, 2.0), new THREE.MeshStandardMaterial({color: 0x0b1522, roughness: .05, metalness: .9, envMapIntensity: 2})); ws.position.set(4.22, 2.1, 0); truck.add(ws);
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(8.2, .3, 1.7), dark); chassis.position.set(.4, .75, 0); truck.add(chassis);
  for (const [wx, wz] of [[-2.6, 1.05], [-2.6, -1.05], [-1.3, 1.05], [-1.3, -1.05], [3.3, 1.05], [3.3, -1.05]]) {
    const w = cyl(.55, .55, .42, new THREE.MeshStandardMaterial({color: 0x10151c, roughness: .8}), 28); w.rotation.x = Math.PI / 2; w.position.set(wx, .55, wz); truck.add(w);
    const hub = cyl(.28, .28, .44, steel, 20); hub.rotation.x = Math.PI / 2; hub.position.set(wx, .55, wz); truck.add(hub);
  }
  for (const dz of [-.8, .8]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(.06, .22, .4), new THREE.MeshBasicMaterial({color: new THREE.Color(0xfff2c8).multiplyScalar(3), toneMapped: false})); hl.position.set(4.22, 1.2, dz); truck.add(hl); }
  for (const dz of [-.95, .95]) { const tl = new THREE.Mesh(new THREE.BoxGeometry(.06, .3, .14), new THREE.MeshBasicMaterial({color: new THREE.Color(0xff3b4e).multiplyScalar(2), toneMapped: false})); tl.position.set(-4.0, 1.2, dz); truck.add(tl); }
  truck.position.set(21.5, 0, -2.6); s.add(truck); blob(21.5, -2.6, 9.5, 4, .7);

  // jars
  const NJ = 13, LEN = 40, GAP = LEN / NJ, X0 = -24, jars = [];
  for (let i = 0; i < NJ; i++) {
    const jg = makeJar(m, {level: .14, capped: false}); jg.userData.water.visible = false; jg.userData.level = 0;
    jg.position.set(X0 + i * GAP, .875, 1); jg.userData.fill = 0; s.add(jg); jars.push(jg);
  }
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 9, 8); s.add(key); s.add(key.target);
  const fillL = new THREE.PointLight(0x4f8bff, 40, 24); s.add(fillL);

  const ST = [
    {x: -14, n: '01', t: 'Intake', p: 'Raw water is received into the plant’s stainless storage tank.'},
    {x: -8, n: '02', t: 'Filtration', p: 'Pressure vessels filter the water in stages before treatment.'},
    {x: -3.5, n: '03', t: 'Treatment', p: 'Filtered water is treated and held in the clean-water tank, ready for filling.'},
    {x: 1, n: '04', t: 'Jar wash', p: 'Every jar is washed and rinsed inside the tunnel before it is filled.'},
    {x: 6.6, n: '05', t: 'Fill & cap', p: 'Clean jars are filled, then capped and sealed on the line.'},
    {x: 11, n: '06', t: 'Quality check', p: 'Sealed jars are inspected before they are loaded for dispatch.'},
    {x: 19.5, z: 16, n: '07', t: 'Dispatch', p: 'Jars are loaded into our trucks and driven to your door.'}
  ];
  const hN = $('hN'), hT = $('hT'), hP = $('hP'), hud = $('hud');
  const dots = [...document.querySelectorAll('#rail i')];
  let cur = -1;
  function setStep(i) {
    if (i === cur) return; cur = i;
    hud.classList.remove('swap'); void hud.offsetWidth; hud.classList.add('swap');
    hN.textContent = ST[i].n + ' / 0' + ST.length; hT.textContent = ST[i].t; hP.textContent = ST[i].p;
    dots.forEach((d, k) => d.classList.toggle('on', k <= i));
  }
  dots.forEach((d, k) => d.addEventListener('click', () => {
    const top = pin.getBoundingClientRect().top + scrollY, span = pin.offsetHeight - innerHeight;
    scrollTo({top: top + span * (k / (ST.length - 1)), behavior: 'smooth'});
  }));

  let camZ = 10.2, first = true, camX = ST[0].x, camTX = camX, lastT = performance.now(), t = 0, speedF = 1;
  const vis = watch(pin), tmp = V3(), look = V3();
  function frame(now) {
    requestAnimationFrame(frame);
    if (!vis.on || !sizeTo(c, r, cam, comp)) return;
    const dt = Math.min((now - lastT) / 1000, .1); lastT = now; t += dt;
    const narrow = cam.aspect < 1;
    const rect = pin.getBoundingClientRect();
    const p = clamp(-rect.top / Math.max(rect.height - innerHeight, 1), 0, 1);
    const f = p * (ST.length - 1), i0 = Math.min(Math.floor(f), ST.length - 2), fr = smooth(0, 1, f - i0);
    camTX = ST[i0].x + (ST[i0 + 1].x - ST[i0].x) * fr;
    camZ += (((ST[i0].z || 10.2) + ((ST[i0 + 1].z || 10.2) - (ST[i0].z || 10.2)) * fr) - camZ) * .12;
    if (first) { camX = camTX; first = false; }
    camX += (camTX - camX) * .08;
    setStep(Math.round(f));
    const sway = reduce ? 0 : Math.sin(t * .35) * .5;
    cam.fov = narrow ? 58 : 38; cam.updateProjectionMatrix();
    cam.position.set(camX + 2.2 + sway, (narrow ? 5.2 : 4.1) + (camZ - 10.2) * .22, narrow ? camZ + 5 : camZ);
    look.set(camX, 2.1, -.4); cam.lookAt(look);
    if (bokeh) bokeh.uniforms.focus.value = cam.position.distanceTo(V3(camX, 1.8, 0));
    key.position.set(camX + 4, 9, 8); key.target.position.set(camX, 1, 0); fillL.position.set(camX - 3, 3.5, 4);

    let dmin = 99;
    jars.forEach(j => { const d = Math.abs(j.position.x - FX); if (d < dmin) dmin = d; });
    speedF += (.12 + .88 * smooth(.35, 1.4, dmin) - speedF) * .12;
    const v = (reduce ? 0 : 2.4) * speedF * dt;
    bt.offset.x -= v * 2.2;
    let filling = null;
    jars.forEach(j => {
      j.position.x += v;
      if (j.position.x > X0 + LEN) { j.position.x -= LEN; j.userData.fill = 0; j.userData.cap.visible = false; }
      const x = j.position.x, u = j.userData;
      if (x < FX - 1) u.fill = 0;
      else if (Math.abs(x - FX) < .5 && u.fill < 1) { u.fill = Math.min(1, u.fill + dt / 1.9); filling = j; }
      setLevel(j, u.fill > 0 ? .08 + u.fill * .78 : 0);
      u.water.visible = u.fill > .02;
      u.cap.visible = x > CPX - .25 && u.fill >= 1;
    });
    if (filling) { const lv = .875 + filling.userData.level, top = 2.02; stream.visible = true; stream.scale.y = Math.max(top - lv, .05); stream.position.set(FX, (top + lv) / 2, 1); }
    else stream.visible = false;
    cpist.position.y = 2.1 - (jars.some(j => Math.abs(j.position.x - CPX) < .35 && j.userData.fill >= 1) ? .12 : 0);
    flows.forEach(fl => fl.items.forEach(it => {
      const sPos = ((t * 1.7 + it.off * fl.total) % fl.total);
      let sg2 = fl.segs[fl.segs.length - 1];
      for (const sgm of fl.segs) if (sPos <= sgm.s0 + sgm.L) { sg2 = sgm; break; }
      const k = clamp((sPos - sg2.s0) / sg2.L, 0, 1);
      tmp.copy(sg2.a).lerp(sg2.b, k); it.t.position.copy(tmp);
      it.t.quaternion.setFromUnitVectors(FWD, sg2.b.clone().sub(sg2.a).normalize());
    }));
    const pa = sg.attributes.position;
    for (let i = 0; i < SN; i++) { let y = pa.getY(i) - sv[i] * dt; if (y < .95) y = 2.4; pa.setY(i, y); }
    pa.needsUpdate = true;
    const da = dg.attributes.position;
    for (let i = 0; i < DN; i += 3) da.setY(i, da.getY(i) + Math.sin(t * .4 + i) * .0015);
    da.needsUpdate = true;
    shafts.forEach(b => { b.material.opacity = b.userData.base * (.75 + .25 * Math.sin(t * .5 + b.userData.ph)); });
    truck.position.y = Math.sin(t * 5) * .004;
    scan.position.x = QX + Math.sin(t * 2.2) * .5;
    scanM.opacity = .14 + .1 * Math.sin(t * 4.4) ** 2;
    if (comp) comp.render(); else r.render(s, cam);
  }
  requestAnimationFrame(frame);
}

const lazy = (el, fn) => {
  if (!el) return;
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); Promise.resolve().then(fn).catch(e => { console.warn('3D init failed:', fn.name, e); document.documentElement.classList.add('nogl'); }); } }, {rootMargin: '900px 0px'});
  io.observe(el);
};
Promise.resolve().then(hero).catch(e => { console.warn('3D init failed: hero', e); document.documentElement.classList.add('nogl'); window.__heroReady = true; });
lazy($('causticGL'), caustics); lazy($('pin'), factory); lazy($('prodGL'), product);
setTimeout(() => { window.__heroReady = true; }, 3200);

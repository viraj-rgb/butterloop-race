// Looks at a finished car file without the game: node tools/build-cars-view.mjs <out.jpg> <file.glb> <mode> <view> [view ...]
// Modes: paint (studio light), zebra (stripes mirrored in the skin: they must flow without kinks, dents or breaks), clay (plain grey,
// edges of the light), wire. Join modes with a plus to draw each view in all of them. Views: front34 rear34 side front rear top low, or
// turn,tilt,distance[,x,y,z[,fov]] with turn 0 from the front, 90 from the right, 180 from behind; COLS=2 W=960 H=560 set the sheet.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const ROOT = path.join(import.meta.dirname, '..'), [out, file, modes = 'paint', ...rest] = process.argv.slice(2), W = Number(process.env.W ?? 960), H = Number(process.env.H ?? 560), COLS = Number(process.env.COLS ?? 2);
const NAMED = { front34: '38,10,6.4', rear34: '146,13,6.4', side: '90,3,6.8', front: '0,5,6', rear: '180,7,6', top: '90,89,7', low: '30,3,5.6' }, views = (rest.length ? rest : ['front34', 'rear34', 'side', 'top']).map((v) => (NAMED[v] ?? v).split(',').map(Number));
const TYPES = { js: 'text/javascript', html: 'text/html', glb: 'model/gltf-binary' };
const page = `<body style="margin:0;background:#888"><script type="importmap">{"imports":{"three":"/m/three/build/three.module.js","three/addons/":"/m/three/examples/jsm/"}}</script><script type="module">
import * as T from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(${W}, ${H}); document.body.append(r.domElement); r.toneMapping = T.ACESFilmicToneMapping; r.shadowMap.enabled = true;
// A photo studio: dark walls, a long soft box overhead, one along each side.
const room = new T.Scene(); room.background = new T.Color(0.10, 0.105, 0.115); const lamp = (w, d, x, y, z, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color: new T.Color(k, k, k * 1.02), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0.5, 0); room.add(m); };
lamp(5, 14, 0, 7, 0, 5); lamp(14, 1.6, -9, 3.2, 0, 4); lamp(14, 1.6, 9, 3.2, 0, 4); lamp(7, 2, 0, 3.5, -10, 2.5); lamp(7, 2, 0, 3.5, 10, 2.5); const g0 = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x3a3a3c })); g0.position.y = -0.4; room.add(g0);
const env = new T.PMREMGenerator(r).fromScene(room, 0.012).texture, s = new T.Scene(); s.environment = env; s.background = new T.Color('#8f969c');
const sun = new T.DirectionalLight('#fff', 1.6); sun.position.set(4, 7, -3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.01; s.add(sun);
const floor = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x77797b, roughness: 0.9 })); floor.receiveShadow = true; s.add(floor);
const paint = new T.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.02, side: T.DoubleSide }); paint.onBeforeCompile = (h) => { h.vertexShader = 'attribute vec4 _mat; varying vec4 vM;\\n' + h.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\\n vM = _mat;');
 h.fragmentShader = 'varying vec4 vM;\\n' + h.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\\n float kind = floor(vM.x * 8.0 + 0.5); if (kind == 1.0) diffuseColor.rgb *= vec3(0.52, 0.018, 0.012); if (kind == 2.0) diffuseColor.rgb *= 0.03; if (kind == 7.0) diffuseColor.rgb = vec3(0.016);')
 .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kind == 1.0 ? 0.36 : max(0.04, vM.y);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kind == 1.0 ? 0.55 : vM.z;').replace('#include <emissivemap_fragment>', 'if (kind == 3.0) totalEmissiveRadiance += vec3(3.0) * vColor.rgb; if (kind == 4.0) totalEmissiveRadiance += vec3(2.5, 0.04, 0.02);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\\n material.clearcoat = kind == 1.0 || kind == 2.0 || kind == 7.0 ? 1.0 : 0.0;'); };
const glass = new T.MeshPhysicalMaterial({ color: 0x080b0c, roughness: 0.02, transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide }), clay = new T.MeshStandardMaterial({ color: 0xb8b4ae, roughness: 0.55, side: T.DoubleSide }), wire = new T.MeshBasicMaterial({ color: 0x20303a, wireframe: true });
const zebra = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'varying vec3 n, p; void main() { n = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec3 n, p; void main() { vec3 m = normalize(n); if (!gl_FrontFacing) { gl_FragColor = vec4(1.0, 0.0, 0.8, 1.0); return; } vec3 v = reflect(normalize(p - cameraPosition), m); float a = atan(v.y, length(v.xz) * sign(v.x) * 0.0 + v.x) * 9.0; float k = sin(a * 1.6), w = fwidth(a) * 1.6; gl_FragColor = vec4(vec3(0.04 + 0.92 * smoothstep(-w, w, k)), 1.0); }' });
window.load = async (level) => { const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/f'), info = g.scene.userData.measured ?? {}, car = new T.Group(), part = {}; g.scene.traverse((o) => { if (o.isMesh) { part[o.name] = o; for (const k of Object.keys(o.geometry.attributes)) if (/^_mat$/i.test(k) && k !== '_mat') o.geometry.setAttribute('_mat', o.geometry.attributes[k]); } });
 const put = (n, x = 0, y = 0, z = 0, turn = 0, m = null) => { const o = part[n]; if (!o) return; const q = new T.Mesh(o.geometry, m ?? paint); q.scale.copy(o.scale); q.position.copy(o.position); q.castShadow = q.receiveShadow = !m; const h = new T.Group(); h.add(q); h.position.set(x, y, z); h.rotation.y = turn; q.userData.glass = !!m; car.add(h); };
 put('body' + level); put('glass' + Math.min(1, level), 0, 0, 0, 0, glass); if (!part['glass' + Math.min(1, level)]) put('glass0', 0, 0, 0, 0, glass);
 for (const sd of [-1, 1]) for (const f of [1, 0]) { const pre = !f && part.rtyre0 ? 'r' : '', at = [sd * (f ? info.trackFront : info.trackRear), f ? info.radiusFront : info.radiusRear, f ? -info.frontAxle : info.rearAxle, sd < 0 ? Math.PI : 0]; for (const n of ['rim' + level, level ? 'tyre2' : 'tyre0']) put(pre + n, ...at); put('caliper0', ...at); }
 s.add(car); window.car = car; };
const cam = new T.PerspectiveCamera(30, ${W} / ${H}, 0.05, 100);
window.shot = (mode, [turn, tilt, d, x = 0, y = 0.52, z = 0, fov = 30]) => { const a = turn * Math.PI / 180, e = tilt * Math.PI / 180; cam.fov = fov; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0); if (tilt > 85) cam.up.set(0, 0, -1); cam.position.set(x + Math.sin(a) * Math.cos(e) * d, y + Math.sin(e) * d, z - Math.cos(a) * Math.cos(e) * d); if (tilt > 85) { cam.up.set(1, 0, 0); cam.position.set(x, y + d, z); } cam.lookAt(x, y, z);
 car.traverse((o) => { if (o.isMesh) o.material = mode === 'zebra' ? zebra : mode === 'clay' ? clay : mode === 'wire' ? wire : o.userData.glass ? glass : paint; }); r.render(s, cam); };
window.ok = 1;</script>`;
const srv = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/favicon.ico') { a.statusCode = 204; return a.end(); } if (u === '/') { a.setHeader('content-type', 'text/html'); return a.end(page); } const f = u === '/f' ? file : `${ROOT}/node_modules/${u.slice(3)}`; if (!fs.existsSync(f)) { a.statusCode = 404; return a.end(); } a.setHeader('content-type', TYPES[f.split('.').pop()] ?? 'application/octet-stream'); fs.createReadStream(f).pipe(a); }).listen(0, '127.0.0.1');
await new Promise((ok) => srv.once('listening', ok));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', (e) => console.log(e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 600)); });
  await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForFunction('window.ok'); await p.evaluate(`load(${Number(process.env.LEVEL ?? 0)})`); const comps = [], all = views.flatMap((v) => modes.split('+').map((m) => [m, v]));
  for (const [i, [m, v]] of all.entries()) { await p.evaluate(`shot('${m}', ${JSON.stringify(v)})`); comps.push({ input: await p.screenshot(), left: (i % COLS) * W, top: Math.floor(i / COLS) * H }); }
  await sharp({ create: { width: W * Math.min(COLS, all.length), height: H * Math.ceil(all.length / COLS), channels: 3, background: '#fff' } }).composite(comps).jpeg({ quality: 85 }).toFile(out);
} finally { await b.close(); srv.close(); }

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import svgText from './token.svg';

// ---- config ----------------------------------------------------------------
const LAYER_GAP = 11;      // z distance between acrylic sheets
const DEPTH = 3;           // extrusion depth of each sheet
const MICRO = 0.16;        // intra-sheet paint-order offset (kills z-fighting)
const BASE_H = 26;         // acrylic base height
const EMBED = 6;           // how deep the sheets sit in the base slot
const BG_FALLBACK = '#50509e';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const canvas = document.getElementById('c');
if (new URLSearchParams(location.search).get('fade') === '0') canvas.style.transition = 'none';
const fallback = document.getElementById('fallback');

try {
  main();
} catch (err) {
  fallback.hidden = false;
  fallback.querySelector('.why').textContent = String(err && err.message || err);
  throw err;
}

function main() {
  // ---- renderer / scene ----------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const qs = new URLSearchParams(location.search);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x191521);
  scene.fog = new THREE.Fog(0x191521, 1900, 4400);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.28;

  const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 10, 6000);
  const azDeg = parseFloat(qs.get('az') || '-21');
  const sph = new THREE.Spherical(parseFloat(qs.get('d') || '1060'), 1.19, THREE.MathUtils.degToRad(azDeg));
  camera.position.setFromSpherical(sph).add(new THREE.Vector3(0, 275, 0));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 275, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 430;
  controls.maxDistance = 1900;
  controls.maxPolarAngle = 1.62;
  controls.autoRotate = !reduceMotion && qs.get('spin') !== '0';
  controls.autoRotateSpeed = 0.8;

  // ---- parse the on-chain SVG into layers ----------------------------------
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const root = doc.documentElement;
  const svgLoader = new SVGLoader();
  const ser = new XMLSerializer();
  const matCache = new Map();

  function matFor(fill, opacity) {
    const key = fill + '|' + opacity.toFixed(3);
    let m = matCache.get(key);
    if (m) return m;
    m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color().setStyle(fill),
      roughness: 0.34,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.16,
      side: THREE.DoubleSide,
      shadowSide: { back: THREE.BackSide, front: THREE.FrontSide, double: THREE.DoubleSide }[qs.get('ss') || 'back'],
      envMapIntensity: 0.7,
    });
    if (opacity < 1) { m.transparent = true; m.opacity = opacity; }
    matCache.set(key, m);
    return m;
  }

  function buildLayer(el) {
    const g = new THREE.Group();
    const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">' +
      ser.serializeToString(el) + '</svg>';
    const { paths } = svgLoader.parse(xml);
    paths.forEach((p, pi) => {
      const st = p.userData.style || {};
      if (!st.fill || st.fill === 'none') return;
      const op = (Number.isFinite(st.fillOpacity) ? st.fillOpacity : 1) *
                 (Number.isFinite(st.opacity) ? st.opacity : 1);
      const shapes = SVGLoader.createShapes(p);
      if (!shapes.length) return;
      const geo = new THREE.ExtrudeGeometry(shapes, { depth: DEPTH, bevelEnabled: false, curveSegments: 10 });
      const mesh = new THREE.Mesh(geo, matFor(st.fill, op));
      mesh.position.z = pi * MICRO;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    });
    return g;
  }

  // wrap a layer's meshes in a pivot centered on their bbox (for the blink squash)
  function pivotize(g) {
    const box = new THREE.Box3().setFromObject(g);
    const c = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.position.set(c.x, c.y, 0);
    [...g.children].forEach(m => { m.position.x -= c.x; m.position.y -= c.y; pivot.add(m); });
    g.add(pivot);
    return pivot;
  }

  let bgColor = BG_FALLBACK;
  const layers = [];               // { name, group, baseZ, pop }
  let eyePivot = null;

  const art = new THREE.Group();
  art.scale.y = -1;                // SVG is y-down

  let li = 0;
  for (const el of [...root.children]) {
    const tag = el.tagName;
    if (tag === 'defs' || tag === 'style' || tag === 'title') continue;
    const name = (el.getAttribute('data-name') || el.id || 'layer ' + li).replace(/_/g, ' ');
    if (el.id === 'bg') {          // die-cut standee: bg becomes room theming, not a sheet
      const m = ser.serializeToString(el).match(/fill:\s*([^;"']+)/);
      if (m) bgColor = m[1].trim();
      continue;
    }
    const g = buildLayer(el);
    if (!g.children.length) continue;
    if (el.id === 'eye') eyePivot = pivotize(g);
    g.position.z = li * LAYER_GAP;
    art.add(g);
    layers.push({ name, group: g, baseZ: li * LAYER_GAP, pop: 0, popT: 0 });
    li++;
  }

  // center the standee: feet at holder origin, sheet stack straddling z=0
  const holder = new THREE.Group();
  holder.add(art);
  art.updateMatrixWorld(true);
  const abox = new THREE.Box3().setFromObject(art);
  const ac = abox.getCenter(new THREE.Vector3());
  art.position.set(-ac.x, -abox.min.y, -ac.z);
  holder.position.y = BASE_H - EMBED;
  scene.add(holder);

  const artW = abox.max.x - abox.min.x;
  const artH = abox.max.y - abox.min.y;
  const stackD = abox.max.z - abox.min.z;

  // ---- acrylic base --------------------------------------------------------
  const baseW = Math.min(Math.max(artW * 0.66, 300), 480);
  const baseD = stackD + 96;
  const base = new THREE.Mesh(
    new RoundedBoxGeometry(baseW, BASE_H, baseD, 4, 9),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bgColor).lerp(new THREE.Color(0xffffff), 0.72),
      metalness: 0,
      roughness: 0.07,
      transparent: true,
      opacity: 0.5,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 2,
    })
  );
  base.position.y = BASE_H / 2;
  scene.add(base);

  // ---- room: wall + walnut shelf ------------------------------------------
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 3000),
    new THREE.MeshStandardMaterial({ color: 0x2d2547, roughness: 1 })
  );
  wall.position.set(0, 900, -640);
  wall.receiveShadow = true;
  scene.add(wall);

  function woodTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const x = cv.getContext('2d');
    x.fillStyle = '#5a3f2e';
    x.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 170; i++) {
      const y0 = Math.random() * 512;
      x.strokeStyle = Math.random() < 0.5
        ? 'rgba(38,24,16,' + (0.04 + Math.random() * 0.09).toFixed(3) + ')'
        : 'rgba(150,108,74,' + (0.04 + Math.random() * 0.08).toFixed(3) + ')';
      x.lineWidth = 1 + Math.random() * 3;
      x.beginPath();
      const amp = 2 + Math.random() * 6, ph = Math.random() * 6.3;
      for (let px = 0; px <= 1024; px += 16) x.lineTo(px, y0 + Math.sin(px / 90 + ph) * amp);
      x.stroke();
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(2400, 44, 900),
    new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.78 })
  );
  shelf.position.y = -22;
  shelf.receiveShadow = true;
  scene.add(shelf);

  // ---- lights: one warm lamp, indigo rim from the art's own bg -------------
  scene.add(new THREE.HemisphereLight(0x9aa0c8, 0x2c211a, 0.75));

  const lampTarget = new THREE.Object3D();
  lampTarget.position.set(0, artH * 0.45, 0);
  scene.add(lampTarget);

  const key = new THREE.SpotLight(0xffd9a8, parseFloat(qs.get('key') || '2.8'));
  key.decay = parseFloat(qs.get('dec') || '0');
  key.angle = 0.7;
  key.penumbra = 0.9;
  key.position.set(-460, 820, 640);
  key.target = lampTarget;
  key.castShadow = qs.get('shadow') !== '0';
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 600;
  key.shadow.camera.far = 2200;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 6;
  scene.add(key);

  const rim = new THREE.DirectionalLight(new THREE.Color(bgColor).lerp(new THREE.Color(0x8a8fff), 0.5), 1.7);
  rim.position.set(520, 430, -520);
  scene.add(rim);

  const bounce = new THREE.DirectionalLight(0xffe8d0, 1.1);
  bounce.position.set(620, 210, 520);
  scene.add(bounce);

  // ---- post: subtle bloom so the clearcoat glints --------------------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.45, 0.55);
  bloom.highPassUniforms['smoothWidth'].value = 2.5; // wide ramp: glint-weighted glow, no pop cliff, no full-body veil
  if (qs.get('bloom') !== '0') composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const usePost = qs.get('post') !== '0';

  // ---- HUD wiring ----------------------------------------------------------
  const nsheets = document.getElementById('nsheets');
  if (nsheets) nsheets.textContent = layers.length;
  const chipsEl = document.getElementById('chips');
  let hovered = -1;
  layers.forEach((L, i) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.type = 'button';
    b.textContent = L.name;
    b.addEventListener('mouseenter', () => { hovered = i; });
    b.addEventListener('mouseleave', () => { if (hovered === i) hovered = -1; });
    b.addEventListener('focus', () => { hovered = i; });
    b.addEventListener('blur', () => { if (hovered === i) hovered = -1; });
    chipsEl.appendChild(b);
  });

  let exploded = qs.get('explode') === '1';
  let gapScale = 1;
  const explodeBtn = document.getElementById('explode');
  if (exploded) { explodeBtn.setAttribute('aria-pressed', 'true'); explodeBtn.textContent = 'collapse'; }
  explodeBtn.addEventListener('click', () => {
    exploded = !exploded;
    explodeBtn.setAttribute('aria-pressed', String(exploded));
    explodeBtn.textContent = exploded ? 'collapse' : 'exploded view';
  });

  // ---- animation -----------------------------------------------------------
  const blinkTest = qs.get('blinktest') === '1';
  const clock = new THREE.Clock();
  let nextBlink = 2.2;
  let blinkStart = -1;
  let blinkDouble = false;

  function updateBlink(t) {
    if (!eyePivot || reduceMotion) return;
    if (blinkStart < 0 && t >= nextBlink) {
      blinkStart = t;
      blinkDouble = Math.random() < 0.2;
    }
    if (blinkStart >= 0) {
      const p = (t - blinkStart) / 0.24;
      if (p >= 1) {
        eyePivot.scale.y = 1;
        eyePivot.scale.x = 1;
        if (blinkDouble) { blinkStart = t + 0.06; blinkDouble = false; }
        else { blinkStart = -1; nextBlink = t + 2.6 + Math.random() * 2.8; }
      } else if (p >= 0) {
        const s = 1 - 0.92 * Math.sin(Math.PI * Math.min(Math.max(p, 0), 1));
        eyePivot.scale.y = s;
        eyePivot.scale.x = 1 + 0.05 * (1 - s);
      }
    }
  }

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
  });

  if (qs.get('gl') === '1') {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:50%;bottom:4px;transform:translateX(-50%);z-index:9;font:10px monospace;color:#fff;background:#000a;padding:2px 6px';
    const dbg = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    d.textContent = dbg ? renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'no-debug-info';
    document.body.appendChild(d);
  }

  let shown = false;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    gapScale += ((exploded ? 2.9 : 1) - gapScale) * Math.min(1, dt * 6);
    layers.forEach((L, i) => {
      L.popT += (((hovered === i) ? 1 : 0) - L.popT) * Math.min(1, dt * 8);
      L.group.position.z = L.baseZ * gapScale + 30 * L.popT;
    });

    if (blinkTest && eyePivot) { eyePivot.scale.y = 0.15; eyePivot.scale.x = 1.04; } else updateBlink(t);
    controls.update();
    if (usePost) composer.render(); else renderer.render(scene, camera);

    if (!shown) { shown = true; document.body.classList.add('ready'); }
  });
}

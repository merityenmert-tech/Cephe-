import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* CC0 (kamu malı) modeller: github.com/mintdotgg/free-3d-models */
const MODEL_FILES = {
  soldier: 'army-soldier-in-desert-camouflage.glb',
  gasmask: 'soldier-in-gas-mask.glb',
  medic: 'combat-medic.glb',
  helicopter: 'low-poly-military-helicopter.glb',
  drone: 'military-surveillance-drone.glb',
  quadcopter: 'quadcopter-drone.glb',
  truck: 'low-poly-army-truck.glb',
  sandbag: 'sandbag-wall-barricade.glb',
  bunker: 'concrete-bunker.glb',
  ruins: 'destroyed-building-ruins.glb',
};

const box = new THREE.Box3();
const sizeV = new THREE.Vector3();

/* Mobilde doku belleğini küçült: gömülü görselleri en fazla maxSize'a indir. */
function downscaleTextures(root, maxSize = 512) {
  const seen = new Map();
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
        const tex = m[key];
        if (!tex || !tex.image) continue;
        if (seen.has(tex)) { m[key] = seen.get(tex); continue; }
        const img = tex.image;
        const w = img.width || 0, h = img.height || 0;
        if (!w || !h || Math.max(w, h) <= maxSize) { seen.set(tex, tex); continue; }
        const k = maxSize / Math.max(w, h);
        const c = document.createElement('canvas');
        c.width = Math.round(w * k);
        c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const nt = new THREE.CanvasTexture(c);
        nt.colorSpace = tex.colorSpace;
        nt.wrapS = tex.wrapS;
        nt.wrapT = tex.wrapT;
        nt.flipY = tex.flipY;
        nt.needsUpdate = true;
        seen.set(tex, nt);
        m[key] = nt;
      }
      m.needsUpdate = true;
    }
  });
}

export async function loadModels({ base = './assets/models/', lowPower = false, onProgress = null } = {}) {
  const loader = new GLTFLoader();
  const models = {};
  const entries = Object.entries(MODEL_FILES);
  let done = 0;
  for (const [key, file] of entries) {
    const gltf = await loader.loadAsync(base + file);
    if (lowPower) downscaleTextures(gltf.scene);
    models[key] = gltf.scene;
    done++;
    onProgress?.(done, entries.length);
  }
  return models;
}

function prepare(template, { target = 2, mode = 'max', shadow = true } = {}) {
  const obj = template.clone(true);
  box.setFromObject(obj);
  box.getSize(sizeV);
  const from = mode === 'height' ? sizeV.y : Math.max(sizeV.x, sizeV.y, sizeV.z);
  const s = from > 0.0001 ? target / from : 1;
  obj.scale.setScalar(s);
  obj.traverse(o => {
    if (o.isMesh) {
      o.castShadow = shadow;
      o.receiveShadow = shadow;
    }
  });
  return { obj, size: sizeV.clone().multiplyScalar(s) };
}

/* Sabit model: isteğe bağlı çarpışma ve mermi engeli ile yerleştirir. */
export function placeStatic(scene, world, template, opts) {
  const { x, z, rotY = 0, y = 0, target = 2, mode = 'max', shadow = true, collide = false, block = false } = opts;
  const { obj, size } = prepare(template, { target, mode, shadow });
  obj.position.set(x, y, z);
  obj.rotation.y = rotY;
  /* modellerin orijini ayaklarında değil: zemine oturt */
  box.setFromObject(obj);
  obj.position.y = y - box.min.y;
  scene.add(obj);

  if (collide) {
    const hw = size.x / 2, hd = size.z / 2;
    const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY));
    const hx = hw * c + hd * s;
    const hz = hw * s + hd * c;
    world.colliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz });
  }
  if (block) obj.traverse(o => { if (o.isMesh) world.blockers.push(o); });
  return obj;
}

/* Uçan model: yatay daire çizer, hafifçe sallanır. */
export function placeFlying(scene, world, template, { x, z, y, radius, speed, phase = 0, target = 3, tilt = 0.1, yawOffset = 0 }) {
  const { obj } = prepare(template, { target, shadow: false });
  obj.position.set(x, y, z);
  scene.add(obj);
  world.updaters.push((dt, t) => {
    const a = t * speed + phase;
    obj.position.x = x + Math.cos(a) * radius;
    obj.position.z = z + Math.sin(a) * radius;
    obj.position.y = y + Math.sin(t * 0.6 + phase) * 0.7;
    obj.rotation.y = -a + yawOffset;
    obj.rotation.z = Math.sin(t * 0.8 + phase) * tilt;
    obj.rotation.x = Math.sin(t * 0.5 + phase) * tilt * 0.5;
  });
  return obj;
}

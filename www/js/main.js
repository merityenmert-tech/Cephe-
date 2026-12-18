import * as THREE from 'three';
import { buildWorld, radialTexture } from './world.js';
import { NPC, moveCircle } from './ai.js';
import { SoundSystem } from './audio.js';
import { HUD } from './hud.js';
import { loadModels, placeStatic, placeFlying } from './assets3d.js';
import { MISSIONS, SHOP, loadSave, persistSave } from './meta.js';
import { renderMissions as renderMissionsView, renderShop as renderShopView, buyShopItem } from './menu.js';

const save = loadSave();
let selectedMission = MISSIONS.find(m => m.id === save.selectedMission) || MISSIONS[0];

/* =========================================================
   Renderer / sahne / kamera
   ========================================================= */
const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.25 : 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
scene.add(camera);

const world = buildWorld(scene, { shadowMapSize: isTouch ? 1024 : 2048 });
world.applyEnv(selectedMission.env || 'day');
const hud = new HUD();
const audio = new SoundSystem();

/* =========================================================
   3B varlıklar (CC0 model kütüphanesi)
   ========================================================= */
let models = null;
let battlefieldPlaced = false;
let heliObj = null;
let heliStrike = 0;
let heliFireT = 0;

async function ensureModels() {
  if (models) return models;
  try {
    models = await loadModels({ lowPower: isTouch });
  } catch (e) {
    console.warn('3B modeller yüklenemedi:', e);
    models = null;
  }
  return models;
}

function placeBattlefield() {
  if (!models || battlefieldPlaced) return;
  battlefieldPlaced = true;

  /* havada devriye */
  heliObj = placeFlying(scene, world, models.helicopter, { x: -6, z: -28, y: 22, radius: 34, speed: 0.11, target: 12, tilt: 0.06, yawOffset: Math.PI / 2 });
  placeFlying(scene, world, models.drone, { x: 4, z: 6, y: 15, radius: 20, speed: -0.13, target: 3.4, tilt: 0.08 });
  placeFlying(scene, world, models.quadcopter, { x: 8, z: -8, y: 7, radius: 6, speed: 0.35, target: 1.1, tilt: 0.05 });

  /* statik sahne */
  placeStatic(scene, world, models.truck, { x: 11, z: 20, rotY: -0.6, target: 6.4, collide: true, block: true });
  placeStatic(scene, world, models.bunker, { x: -9.5, z: -47, rotY: 2.6, target: 5, collide: true, block: true });
  placeStatic(scene, world, models.ruins, { x: 25, z: 18, rotY: -0.4, target: 12, mode: 'height', collide: true, block: true });
  placeStatic(scene, world, models.sandbag, { x: -8.5, z: 8, rotY: 0.2, target: 3.4, collide: true, block: true });
  placeStatic(scene, world, models.sandbag, { x: 13.5, z: -17, rotY: -0.3, target: 3.0, collide: true, block: true });

  /* yeni siperler: AI da kullansın */
  world.coverSpots.push(
    { pos: new THREE.Vector3(-8.5, 0, 9.8), dir: new THREE.Vector3(0, 0, -1) },
    { pos: new THREE.Vector3(-8.5, 0, 6.2), dir: new THREE.Vector3(0, 0, 1) },
    { pos: new THREE.Vector3(13.5, 0, -15.2), dir: new THREE.Vector3(0, 0, -1) },
    { pos: new THREE.Vector3(13.5, 0, -18.8), dir: new THREE.Vector3(0, 0, 1) },
    { pos: new THREE.Vector3(-9.5, 0, -44.8), dir: new THREE.Vector3(0, 0, 1) },
  );
}

/* Köprü baskınında helikopter desteği: alçalır, düşman mevzilerini ateş altına alır. */
function updateHeliStrike(dt, t) {
  if (!heliObj || heliStrike <= 0) return;
  heliStrike -= dt;
  heliObj.position.set(
    Math.sin(t * 0.45) * 8,
    14 + Math.sin(t * 1.3) * 0.6,
    -37 + Math.cos(t * 0.45) * 12
  );
  heliObj.rotation.y = t * 0.6;
  heliObj.rotation.z = Math.sin(t * 0.9) * 0.09;
  heliObj.rotation.x = 0;

  heliFireT -= dt;
  if (heliFireT > 0) return;
  heliFireT = 0.15;

  const alive = game.enemies.filter(e => e.group === 'bridge' && e.alive && !e.dead && !e.gone);
  const targetPos = alive.length
    ? alive[Math.floor(Math.random() * alive.length)].pos.clone().setY(1.1)
    : new THREE.Vector3((Math.random() - 0.5) * 8, 1, -37 + (Math.random() - 0.5) * 8);
  targetPos.x += (Math.random() - 0.5) * 2.5;
  targetPos.z += (Math.random() - 0.5) * 2.5;

  const from = heliObj.position.clone();
  effects.tracer(from, targetPos, 0xffd27a);
  effects.muzzleFlash(from);
  audio.gunshot({ pan: panFor(from), dist: 16 });

  for (const e of alive) {
    if (e.pos.distanceTo(targetPos) < 7) e.addSuppression(7);
    if (e.pos.distanceTo(world.zones.bridge.center) < 18) e.morale -= 0.35;
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* =========================================================
   Ses mikrofonuna gerek yok: prosedürel SoundSystem yeterli
   ========================================================= */

/* =========================================================
   Oyuncu
   ========================================================= */
const player = {
  position: world.playerSpawn.clone(),
  yaw: 0,
  pitch: 0.02,
  hp: 100,
  maxHp: 100,
  alive: true,
  crouchWanted: false,
  crouch: 0,
  moving: 0,
  speedNow: 0,
  bobPhase: 0,
  hurtT: 99,
  eyePosition: new THREE.Vector3(),
  isPlayer: true,
  get eye() { return this.eyePosition; },
  damage(n) {
    if (!this.alive || game.over) return;
    this.hp -= n;
    this.hurtT = 0;
    hud.damageFlash(n / 10);
    audio.hurt();
    shake = Math.max(shake, 0.14);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      onPlayerDeath();
    }
  },
};

/* =========================================================
   Efektler (tracer, muzzle flash, kan, toz, patlama)
   ========================================================= */
const flashTex = radialTexture('rgba(255,244,200,1)', 'rgba(255,140,40,0)');
const bloodTex = radialTexture('rgba(150,18,8,0.95)', 'rgba(70,0,0,0)');
const dustTex = radialTexture('rgba(168,158,138,0.85)', 'rgba(110,100,85,0)');
const smokeTex = radialTexture('rgba(64,62,58,0.7)', 'rgba(40,38,35,0)');

const effects = {
  live: [],
  _add(obj, item) { scene.add(obj); this.live.push({ obj, ...item }); },
  tracer(from, to, color = 0xffd9a0) {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    this._add(line, { life: 0.07, max: 0.07, kind: 'fade' });
  },
  _sprite(pos, { tex = flashTex, color = 0xffffff, scale = 0.5, life = 0.05, vel = null, gravity = 0, grow = 0, opacity = 1 } = {}) {
    const mat = new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.setScalar(scale);
    this._add(sp, { life, max: life, kind: 'sprite', vel: vel ? vel.clone() : null, gravity, grow, baseScale: scale, baseOpacity: opacity });
  },
  muzzleFlash(pos) {
    this._sprite(pos, { scale: 0.55, life: 0.045 });
  },
  blood(pos) {
    for (let i = 0; i < 4; i++) {
      this._sprite(pos, {
        tex: bloodTex, scale: 0.12 + Math.random() * 0.16, life: 0.3 + Math.random() * 0.25,
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 1.8, (Math.random() - 0.5) * 2.4),
        gravity: 5, opacity: 0.9,
      });
    }
  },
  dust(pos) {
    for (let i = 0; i < 3; i++) {
      this._sprite(pos, {
        tex: dustTex, scale: 0.12 + Math.random() * 0.2, life: 0.25 + Math.random() * 0.2,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.2, (Math.random() - 0.5) * 1.6),
        gravity: 2, opacity: 0.7,
      });
    }
  },
  explosion(pos) {
    this._sprite(pos, { tex: flashTex, color: 0xffb060, scale: 1.2, life: 0.45, grow: 9, opacity: 1 });
    this._sprite(pos, { tex: dustTex, color: 0x8a7460, scale: 1.0, life: 0.9, grow: 5, opacity: 0.8 });
    for (let i = 0; i < 10; i++) {
      this._sprite(pos, {
        tex: smokeTex, color: 0x3a3632, scale: 0.8 + Math.random(),
        life: 0.9 + Math.random() * 0.8, grow: 2.5,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6, 1 + Math.random() * 4, (Math.random() - 0.5) * 6),
        gravity: -0.5, opacity: 0.6,
      });
    }
  },
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const it = this.live[i];
      it.life -= dt;
      if (it.life <= 0) {
        scene.remove(it.obj);
        if (it.obj.geometry) it.obj.geometry.dispose();
        if (it.obj.material) { if (it.obj.material.map && it.obj.material.map !== flashTex && it.obj.material.map !== bloodTex && it.obj.material.map !== dustTex && it.obj.material.map !== smokeTex) it.obj.material.map.dispose(); it.obj.material.dispose(); }
        this.live.splice(i, 1);
        continue;
      }
      const k = it.life / it.max;
      if (it.kind === 'fade') it.obj.material.opacity = 0.85 * k;
      else if (it.kind === 'sprite') {
        it.obj.material.opacity = (it.baseOpacity ?? 1) * k;
        if (it.vel) {
          it.vel.y -= (it.gravity || 0) * dt;
          it.obj.position.addScaledVector(it.vel, dt);
        }
        if (it.grow) it.obj.scale.setScalar(it.baseScale + (1 - k) * it.grow);
      }
    }
  },
};

/* =========================================================
   Oyun durumu
   ========================================================= */
const ALLY_DEFS = [
  { name: 'Çvş. Demir', slot: { x: -2.4, z: 0 } },
  { name: 'Onb. Yıldız', slot: { x: 2.4, z: 0 } },
  { name: 'Er Kaya', slot: { x: 0.2, z: 1.8 } },
];

const game = {
  started: false,
  paused: false,
  over: false,
  won: false,
  time: 0,
  kills: 0,
  routed: 0,
  shotsFired: 0,
  hits: 0,
  npcs: [],
  allies: [],
  enemies: [],
  coverClaims: new Set(),
  squadHold: false,
  allySlots: ALLY_DEFS.map(a => a.slot),
  phase: 1,
  capture: 0,
  reinforced: false,
  mission: MISSIONS[0],
  enemyAccuracy: 1,
  defendLeft: 0,
  waveT: 0,
  player: player,
  scene,
  world,
  hud,
  audio,
  effects,
  losClear,
  panFor,
  onNearMiss,
  onEnemyDown,
  onRouted,
  onAllyDown,
};

let shake = 0;
let suppressT = 0;

/* =========================================================
   Görüş hattı
   ========================================================= */
const losRaycaster = new THREE.Raycaster();
function losClear(from, to) {
  const dir = to.clone().sub(from);
  const dist = dir.length();
  if (dist < 0.01) return true;
  dir.divideScalar(dist);
  losRaycaster.set(from, dir);
  losRaycaster.far = Math.max(0.1, dist - 0.25);
  const hits = losRaycaster.intersectObjects(world.blockers, false);
  return hits.length === 0;
}

function panFor(worldPos) {
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const d = worldPos.clone().sub(camera.position);
  if (d.lengthSq() < 0.001) return 0;
  return THREE.MathUtils.clamp(d.normalize().dot(right), -1, 1);
}

/* =========================================================
   Birinci şahıs silah modeli
   ========================================================= */
const viewmodel = (() => {
  const g = new THREE.Group();
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x2d2a24, roughness: 0.5, metalness: 0.5, emissive: 0x0a0908 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4c3524, roughness: 0.85, emissive: 0x0a0705 });
  const handMat = new THREE.MeshStandardMaterial({ color: 0xa87a55, roughness: 0.8, emissive: 0x0a0705 });

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.36), gunMat);
  receiver.position.set(0, 0, 0);
  g.add(receiver);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.42, 8), gunMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.36);
  g.add(barrel);
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.2), woodMat);
  handguard.position.set(0, -0.005, -0.24);
  g.add(handguard);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.22), woodMat);
  stock.position.set(0, -0.02, 0.24);
  g.add(stock);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.07), gunMat);
  mag.position.set(0, -0.1, -0.05);
  mag.rotation.x = -0.18;
  g.add(mag);
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.02), gunMat);
  sight.position.set(0, 0.05, -0.3);
  g.add(sight);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.05), gunMat);
  grip.position.set(0, -0.07, 0.1);
  grip.rotation.x = 0.35;
  g.add(grip);
  const handR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.08), handMat);
  handR.position.set(0.005, -0.075, 0.095);
  g.add(handR);
  const handL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.09), handMat);
  handL.position.set(-0.01, -0.045, -0.24);
  g.add(handL);
  const sleeveR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.26), new THREE.MeshStandardMaterial({ color: 0x4a5347, roughness: 0.9 }));
  sleeveR.position.set(0.03, -0.1, 0.3);
  sleeveR.rotation.x = 0.5;
  g.add(sleeveR);
  const sleeveL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.28), sleeveR.material);
  sleeveL.position.set(-0.05, -0.09, -0.12);
  sleeveL.rotation.x = 0.35;
  sleeveL.rotation.y = -0.5;
  g.add(sleeveL);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, -0.58);
  g.add(muzzle);

  const basePos = new THREE.Vector3(0.19, -0.19, -0.32);
  const adsPos = new THREE.Vector3(0, -0.135, -0.26);
  g.position.copy(basePos);
  g.rotation.set(0.02, 0.1, 0.02);
  camera.add(g);

  return { group: g, muzzle, basePos, adsPos, sway: new THREE.Vector2(), kick: 0, sleeveMat: sleeveR.material };
})();

/* =========================================================
   Silahlar
   ========================================================= */
const WEAPON_DEFS = {
  rifle: {
    id: 'rifle', name: 'MTK-74', mode: 'OTOMATİK',
    damage: 34, headMult: 2.8, legMult: 0.72,
    fireRate: 9, magSize: 30, reserveMax: 240,
    hipDeg: 1.15, adsDeg: 0.2, pellets: 1,
    reloadTime: 2.2, spreadPerShot: 0.32, spreadMax: 3.4, recoil: 1,
    vmScale: [1, 1, 1],
  },
  smg: {
    id: 'smg', name: 'ARI-9', mode: 'OTOMATİK',
    damage: 21, headMult: 2.4, legMult: 0.7,
    fireRate: 13, magSize: 35, reserveMax: 315,
    hipDeg: 1.7, adsDeg: 0.32, pellets: 1,
    reloadTime: 1.8, spreadPerShot: 0.26, spreadMax: 4.2, recoil: 0.7,
    vmScale: [0.85, 0.85, 0.72],
  },
  shotgun: {
    id: 'shotgun', name: 'KIRICI-6', mode: 'POMPALI',
    damage: 13, headMult: 2.0, legMult: 0.65,
    fireRate: 1.15, magSize: 6, reserveMax: 54,
    hipDeg: 4.0, adsDeg: 2.8, pellets: 7,
    reloadTime: 2.6, spreadPerShot: 1.2, spreadMax: 6, recoil: 2.4,
    vmScale: [1.05, 1.05, 1.18],
  },
  lmg: {
    id: 'lmg', name: 'BORAN-M', mode: 'OTOMATİK',
    damage: 27, headMult: 2.3, legMult: 0.75,
    fireRate: 10.5, magSize: 75, reserveMax: 300,
    hipDeg: 2.1, adsDeg: 0.42, pellets: 1,
    reloadTime: 4.0, spreadPerShot: 0.3, spreadMax: 4.6, recoil: 1.15,
    vmScale: [1.0, 1.0, 1.3],
  },
  dmr: {
    id: 'dmr', name: 'KARTAL-X', mode: 'DÜRBÜNLÜ',
    damage: 95, headMult: 2.8, legMult: 0.85,
    fireRate: 1.9, magSize: 10, reserveMax: 60,
    hipDeg: 2.8, adsDeg: 0.04, pellets: 1,
    reloadTime: 2.6, spreadPerShot: 1.1, spreadMax: 3, recoil: 2.8,
    adsFov: 22,
    vmScale: [0.92, 0.92, 1.45],
  },
};

const weaponStates = {};
for (const [id, def] of Object.entries(WEAPON_DEFS)) {
  weaponStates[id] = {
    ...def,
    ammo: def.magSize,
    reserve: Math.round(def.reserveMax * 0.6),
    nextShot: 0,
    spreadShot: 0,
    reloading: false,
    reloadT: 0,
  };
}

let weaponOrder = ['rifle'];
let activeWeapon = 0;
let weapon = weaponStates.rifle;

function updateWeaponSlotsHud() {
  const el = document.getElementById('weapon-slots');
  if (!el) return;
  el.innerHTML = weaponOrder.map((id, i) =>
    `<span class="slot ${i === activeWeapon ? 'active' : ''}">${i + 1} ${WEAPON_DEFS[id].name}</span>`
  ).join('');
}

function equipWeapon(idx) {
  if (!weaponOrder.length) return;
  if (weapon) weapon.reloading = false;
  activeWeapon = ((idx % weaponOrder.length) + weaponOrder.length) % weaponOrder.length;
  weapon = weaponStates[weaponOrder[activeWeapon]];
  weapon.nextShot = 0;
  adsHeld = false;
  document.getElementById('weapon-name').textContent = weapon.name;
  document.getElementById('weapon-mode').textContent = weapon.mode;
  viewmodel.group.scale.set(...weapon.vmScale);
  updateWeaponSlotsHud();
}

let grenades = 2;
let firing = false;
let adsHeld = false;
let ads = false;
let recoilPitch = 0;
let recoilYaw = 0;

const grenadeList = [];

function currentSpreadDeg() {
  const base = ads ? weapon.adsDeg : weapon.hipDeg;
  const move = player.moving > 0.1 ? (ads ? 0.25 : 0.95) : 0;
  const crouch = player.crouch > 0.5 ? -0.3 : 0;
  return Math.max(0.06, base + weapon.spreadShot + move + crouch);
}

function startReload() {
  if (weapon.reloading || weapon.ammo >= weapon.magSize || weapon.reserve <= 0) return;
  weapon.reloading = true;
  weapon.reloadT = weapon.reloadTime;
  audio.reload();
}

function finishReload() {
  const need = weapon.magSize - weapon.ammo;
  const take = Math.min(need, weapon.reserve);
  weapon.ammo += take;
  weapon.reserve -= take;
  weapon.reloading = false;
}

function raySphere(origin, dir, center, radius) {
  const oc = center.clone().sub(origin);
  const t = oc.dot(dir);
  if (t < 0) return null;
  const d2 = oc.lengthSq() - t * t;
  const r2 = radius * radius;
  if (d2 > r2) return null;
  const thc = Math.sqrt(r2 - d2);
  return t - thc;
}

const shotRaycaster = new THREE.Raycaster();

function fireBullet() {
  game.shotsFired++;
  const muzzlePos = new THREE.Vector3();
  viewmodel.muzzle.getWorldPosition(muzzlePos);
  effects.muzzleFlash(muzzlePos);
  audio.gunshot({ pan: 0, dist: 0 });

  let anyHit = false;
  let anyKill = false;

  for (let p = 0; p < weapon.pellets; p++) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const pelletScale = weapon.pellets > 1 ? 0.5 + Math.random() * 1.1 : 1;
    const rad = currentSpreadDeg() * Math.PI / 180 * pelletScale;
    const r = Math.sqrt(Math.random()) * rad;
    const a = Math.random() * Math.PI * 2;
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();

    const origin = camera.position.clone();
    shotRaycaster.set(origin, dir);
    shotRaycaster.far = 160;
    const wallHits = shotRaycaster.intersectObjects(world.blockers, false);
    const wallDist = wallHits.length ? wallHits[0].distance : Infinity;

    /* asker isabetleri */
    let best = null;
    for (const npc of game.enemies) {
      if (!npc.alive || npc.dead || npc.gone) continue;
      const pos = npc.pos;
      const cr = npc.soldier.state.crouch;
      const zones = [
        { y: 1.62 - cr * 0.55, r: 0.17, mult: weapon.headMult },
        { y: 1.18 - cr * 0.42, r: 0.32, mult: 1 },
        { y: 0.52, r: 0.26, mult: weapon.legMult },
      ];
      for (const z of zones) {
        const center = new THREE.Vector3(pos.x, z.y, pos.z);
        const t = raySphere(origin, dir, center, z.r);
        if (t !== null && t > 0 && t < wallDist && (!best || t < best.t)) {
          best = { npc, t, mult: z.mult, point: origin.clone().addScaledVector(dir, t) };
        }
      }
    }

    const endPoint = best ? best.point : wallHits.length ? wallHits[0].point : origin.clone().addScaledVector(dir, 140);
    effects.tracer(muzzlePos, endPoint, 0xffe2a8);

    if (best) {
      game.hits++;
      anyHit = true;
      const killed = best.npc.damage(weapon.damage * best.mult, player);
      if (killed) anyKill = true;
      effects.blood(best.point);
    } else if (wallHits.length) {
      effects.dust(wallHits[0].point);
    }

    /* yakın ıska → baskı */
    for (const npc of game.enemies) {
      if (!npc.alive || npc.dead || npc.gone) continue;
      const toNpc = npc.pos.clone().setY(1.2).sub(origin);
      const t = toNpc.dot(dir);
      if (t < 0 || t > wallDist) continue;
      const closest = origin.clone().addScaledVector(dir, t);
      if (closest.distanceTo(npc.pos.clone().setY(1.2)) < 2.6) npc.addSuppression(best && best.npc === npc ? 14 : 6);
    }
  }

  if (anyHit) {
    hud.hitmarker(anyKill);
    audio.hit();
    if (anyKill) audio.kill();
  }

  /* geri tepme + yayılma */
  weapon.spreadShot = Math.min(weapon.spreadMax, weapon.spreadShot + weapon.spreadPerShot);
  recoilPitch += ((ads ? 0.006 : 0.0085) + Math.random() * 0.0035) * weapon.recoil;
  recoilYaw += (Math.random() - 0.5) * 0.0055 * weapon.recoil;
  shake = Math.max(shake, 0.05);
  viewmodel.kick = Math.min(1, viewmodel.kick + 0.5 * Math.min(1.6, weapon.recoil));
}

function throwGrenade() {
  if (grenades <= 0 || !player.alive || game.over) return;
  grenades--;
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0x2f3a28, roughness: 0.6, metalness: 0.3 }));
  mesh.position.copy(camera.position).addScaledVector(dir, 0.4);
  scene.add(mesh);
  grenadeList.push({
    mesh,
    vel: dir.multiplyScalar(13).add(new THREE.Vector3(0, 3.2, 0)),
    fuse: 2.7,
  });
}

function updateGrenades(dt) {
  for (let i = grenadeList.length - 1; i >= 0; i--) {
    const g = grenadeList[i];
    g.fuse -= dt;
    g.vel.y -= 14 * dt;
    const next = g.mesh.position.clone().addScaledVector(g.vel, dt);
    if (next.y < 0.12) {
      next.y = 0.12;
      g.vel.y *= -0.42;
      g.vel.x *= 0.6;
      g.vel.z *= 0.6;
    }
    /* kaba duvar kontrolü */
    let blocked = false;
    for (const c of world.colliders) {
      if (next.x > c.minX && next.x < c.maxX && next.z > c.minZ && next.z < c.maxZ) { blocked = true; break; }
    }
    if (!blocked) g.mesh.position.copy(next);
    else { g.vel.x *= -0.4; g.vel.z *= -0.4; }
    g.mesh.rotation.x += dt * 8;

    if (g.fuse <= 0) {
      explode(g.mesh.position.clone());
      scene.remove(g.mesh);
      g.mesh.geometry.dispose();
      g.mesh.material.dispose();
      grenadeList.splice(i, 1);
    }
  }
}

function explode(pos) {
  effects.explosion(pos);
  audio.explosion({ pan: panFor(pos), dist: pos.distanceTo(camera.position) });
  shake = Math.max(shake, 0.5);
  const radius = 8;
  for (const npc of game.npcs) {
    if (!npc.alive || npc.dead || npc.gone) continue;
    const d = npc.pos.distanceTo(pos);
    if (d < radius) npc.damage(130 * (1 - d / radius));
    else if (d < radius * 2) npc.addSuppression(30);
  }
  if (player.alive) {
    const d = player.position.distanceTo(pos);
    if (d < radius) player.damage(45 * (1 - d / radius));
  }
}

/* =========================================================
   Ekip / düşman üretimi
   ========================================================= */
function spawnEnemy(post, group, { heavy = false } = {}) {
  const npc = new NPC(game, heavy
    ? { faction: 'enemy', post, hp: 240, uniform: 0x2c3036, pants: 0x25282c }
    : { faction: 'enemy', post });
  npc.heavy = heavy;
  npc.group = group;
  game.npcs.push(npc);
  game.enemies.push(npc);
  return npc;
}

/* cephane / sağlık sandıkları */
const supplies = [];
function spawnSupply(kind, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.55, 0.9),
    new THREE.MeshStandardMaterial({ color: kind === 'ammo' ? 0x6d7a4a : 0xb54a3a, roughness: 0.8 })
  );
  box.position.y = 0.28;
  box.castShadow = true;
  g.add(box);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 0.94), new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.7 }));
  stripe.position.y = 0.44;
  g.add(stripe);
  const glowTex = radialTexture('rgba(255,224,150,0.9)', 'rgba(255,180,60,0)');
  const ring = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: kind === 'ammo' ? 0xffd98a : 0xff9a8a,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  ring.scale.set(2.4, 2.4, 1);
  ring.position.y = 1.15;
  g.add(ring);
  scene.add(g);
  const s = { kind, group: g, ring, taken: false };
  supplies.push(s);
  world.updaters.push((dt, t) => {
    if (s.taken) return;
    ring.position.y = 1.15 + Math.sin(t * 2 + x) * 0.12;
    ring.material.opacity = 0.55 + 0.25 * Math.sin(t * 2.4 + z);
  });
}

function updateSupplies() {
  for (const s of supplies) {
    if (s.taken) continue;
    if (player.position.distanceTo(s.group.position) < 2.2) {
      s.taken = true;
      s.group.visible = false;
      if (s.kind === 'ammo') {
        weapon.reserve = Math.min(weapon.reserveMax, weapon.reserve + Math.round(weapon.reserveMax * 0.4));
        grenades = Math.min(4, grenades + 1);
        hud.toast('Cephane takviyesi alındı', 'good');
      } else {
        player.hp = Math.min(player.maxHp, player.hp + 60);
        hud.toast('Sağlık çantası kullanıldı', 'good');
      }
      audio.click();
    }
  }
}

function spawnSquads() {
  const uniform = allyUniformColor();
  for (let i = 0; i < ALLY_DEFS.length; i++) {
    const def = ALLY_DEFS[i];
    const spawn = player.position.clone().add(new THREE.Vector3((i - 1) * 2.4, 0, 3));
    const npc = new NPC(game, { faction: 'ally', post: spawn, name: def.name, uniform });
    npc.slot = def.slot;
    game.npcs.push(npc);
    game.allies.push(npc);
  }

  if (game.mission.type !== 'defend') {
    world.enemyPosts.square.forEach(p => spawnEnemy(p, 'square'));
  }
  world.enemyPosts.bridge.forEach(p => spawnEnemy(p, 'bridge'));
  spawnEnemy(new THREE.Vector3(-9.5, 0, -49.4), 'bridge'); // sığınaktaki muhafız

  const mods = game.mission.mods;
  const extraPosts = [
    new THREE.Vector3(-14, 0, -12),
    new THREE.Vector3(14, 0, 2),
    new THREE.Vector3(-12, 0, -22),
    new THREE.Vector3(12, 0, -30),
  ];
  for (let i = 0; i < (mods.squareExtra || 0); i++) {
    spawnEnemy(extraPosts[i % extraPosts.length].clone().add(new THREE.Vector3(i * 1.5, 0, 0)), 'square');
  }
  for (let i = 0; i < (mods.bridgeExtra || 0); i++) {
    spawnEnemy(new THREE.Vector3(-6 + i * 3, 0, -31 - i * 2), 'bridge');
  }

  const heavyN = mods.heavy || 0;
  const heavyPosts = [new THREE.Vector3(-7, 0, -14), new THREE.Vector3(8, 0, -21), new THREE.Vector3(0, 0, -40), new THREE.Vector3(-2, 0, -33)];
  for (let i = 0; i < heavyN; i++) {
    const p = heavyPosts[i % heavyPosts.length];
    spawnEnemy(p.clone(), (game.mission.type === 'defend' || p.z < -30) ? 'bridge' : 'square', { heavy: true });
  }

  spawnSupply('ammo', 7.6, 22.6);
  spawnSupply('med', -7, -19);
  spawnSupply('ammo', 2, -30);
}

/* =========================================================
   Olay geri çağrıları
   ========================================================= */
function onNearMiss(missPoint, from, dist) {
  if (game.over) return;
  const d = missPoint.distanceTo(camera.position);
  if (d < 3.2) {
    audio.whiz({ pan: panFor(from) });
    shake = Math.max(shake, 0.09);
    suppressT = 1.2;
  }
}

function onEnemyDown(npc, how) {
  if (how === 'killed') game.kills++;
}

function onRouted(npc) {
  game.routed++;
  hud.toast('Bir düşman kaçtı', 'good');
}

function onAllyDown(npc) {
  hud.toast(`${npc.name} düştü! E ile kaldır`, 'warn');
  audio.hurt();
}

function onPlayerDeath() {
  if (game.over) return;
  game.over = true;
  document.exitPointerLock?.();
  setTimeout(() => {
    if (!game.won) {
      hud.showEnd(false, [
        { k: 'Süre', v: formatTime(game.time) },
        { k: 'Öldürülen', v: game.kills },
        { k: 'Kaçan düşman', v: game.routed },
        { k: 'İsabet', v: `${game.hits}/${game.shotsFired}` },
      ]);
    }
  }, 1200);
}

function formatTime(s) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60).toString().padStart(2, '0');
  return `${m}:${ss}`;
}

/* =========================================================
   Girdi
   ========================================================= */
const keys = {};
let pointerLocked = false;
let hadLock = false;
let testMode = false;

function requestLock() {
  if (testMode || isTouch) return;
  try { canvas.requestPointerLock?.(); } catch { /* ignore */ }
}

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) hadLock = true;
  else if (hadLock && game.started && !game.paused && !game.over) pauseGame();
});

function look(dx, dy) {
  const zoomScale = ads ? Math.tan((camera.fov * 0.5) * Math.PI / 180) / Math.tan((68 * 0.5) * Math.PI / 180) : 1;
  const sens = 0.0022 * zoomScale;
  player.yaw -= dx * sens;
  player.pitch -= dy * sens;
  player.pitch = THREE.MathUtils.clamp(player.pitch, -1.45, 1.45);
  viewmodel.sway.x = THREE.MathUtils.clamp(viewmodel.sway.x - dx * 0.00025, -0.03, 0.03);
  viewmodel.sway.y = THREE.MathUtils.clamp(viewmodel.sway.y - dy * 0.00025, -0.03, 0.03);
}

document.addEventListener('mousemove', (e) => {
  if (!game.started || game.paused || game.over) return;
  if (!pointerLocked && !testMode) return;
  look(e.movementX || 0, e.movementY || 0);
});

canvas.addEventListener('mousedown', (e) => {
  if (!game.started || game.paused || game.over) return;
  if (!pointerLocked && !testMode) requestLock();
  if (e.button === 0) firing = true;
  if (e.button === 2) adsHeld = true;
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) firing = false;
  if (e.button === 2) adsHeld = false;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!game.started) return;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyG') throwGrenade();
  if (e.code === 'KeyQ') toggleSquadOrder();
  if (e.code === 'KeyC') player.crouchWanted = !player.crouchWanted;
  if (e.code === 'Digit1') equipWeapon(0);
  if (e.code === 'Digit2') equipWeapon(1);
  if (e.code === 'Digit3') equipWeapon(2);
  if (e.code === 'Digit4') equipWeapon(3);
  if (e.code === 'Digit5') equipWeapon(4);
  if (e.code === 'Escape' && !game.paused) pauseGame();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function toggleSquadOrder() {
  game.squadHold = !game.squadHold;
  hud.toast(game.squadHold ? 'Ekip: MEVZİLEN' : 'Ekip: İLERLE');
  audio.click();
}

/* =========================================================
   Dokunmatik kontroller
   ========================================================= */
const touchMove = { active: false, id: null, x: 0, y: 0 };
const touchLook = { id: null, x: 0, y: 0 };

function setupTouch() {
  if (!isTouch) return;
  const ui = document.getElementById('touch-ui');
  ui.hidden = false;

  const joyZone = document.getElementById('joy-zone');
  const knob = document.getElementById('joy-knob');
  const lookZone = document.getElementById('look-zone');
  const R = 46;

  const updateJoy = (e) => {
    const rect = joyZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = dx / len * R; dy = dy / len * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchMove.x = dx / R;
    touchMove.y = dy / R;
  };

  joyZone.addEventListener('pointerdown', (e) => {
    if (!game.started || game.paused || game.over) return;
    e.preventDefault();
    touchMove.active = true;
    touchMove.id = e.pointerId;
    try { joyZone.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
    updateJoy(e);
  });
  joyZone.addEventListener('pointermove', (e) => {
    if (!touchMove.active || e.pointerId !== touchMove.id) return;
    updateJoy(e);
  });
  const endJoy = (e) => {
    if (e.pointerId !== touchMove.id) return;
    touchMove.active = false;
    touchMove.id = null;
    touchMove.x = 0; touchMove.y = 0;
    knob.style.transform = 'translate(0px, 0px)';
  };
  joyZone.addEventListener('pointerup', endJoy);
  joyZone.addEventListener('pointercancel', endJoy);

  lookZone.addEventListener('pointerdown', (e) => {
    if (!game.started || game.paused || game.over) return;
    if (touchLook.id !== null) return;
    touchLook.id = e.pointerId;
    touchLook.x = e.clientX;
    touchLook.y = e.clientY;
    try { lookZone.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touchLook.id) return;
    const dx = e.clientX - touchLook.x;
    const dy = e.clientY - touchLook.y;
    touchLook.x = e.clientX;
    touchLook.y = e.clientY;
    look(dx * 1.5, dy * 1.5);
  });
  const endLook = (e) => { if (e.pointerId === touchLook.id) touchLook.id = null; };
  lookZone.addEventListener('pointerup', endLook);
  lookZone.addEventListener('pointercancel', endLook);

  const fireBtn = document.getElementById('tbtn-fire');
  fireBtn.addEventListener('pointerdown', (e) => {
    if (!game.started || game.paused || game.over) return;
    e.preventDefault();
    firing = true;
    fireBtn.classList.add('on');
  });
  const stopFire = () => { firing = false; fireBtn.classList.remove('on'); };
  fireBtn.addEventListener('pointerup', stopFire);
  fireBtn.addEventListener('pointercancel', stopFire);
  fireBtn.addEventListener('pointerleave', stopFire);

  const adsBtn = document.getElementById('tbtn-ads');
  adsBtn.addEventListener('click', () => {
    adsHeld = !adsHeld;
    adsBtn.classList.toggle('on', adsHeld);
  });
  document.getElementById('tbtn-reload').addEventListener('click', () => startReload());
  document.getElementById('tbtn-grenade').addEventListener('click', () => throwGrenade());
  const crouchBtn = document.getElementById('tbtn-crouch');
  crouchBtn.addEventListener('click', () => {
    player.crouchWanted = !player.crouchWanted;
    crouchBtn.classList.toggle('on', player.crouchWanted);
  });
  document.getElementById('tbtn-order').addEventListener('click', toggleSquadOrder);
  document.getElementById('tbtn-weapon').addEventListener('click', () => equipWeapon(activeWeapon + 1));
  document.getElementById('tbtn-pause').addEventListener('click', () => pauseGame());

  ui.querySelectorAll('.tbtn').forEach(b => b.addEventListener('pointerdown', e => e.preventDefault()));
}
setupTouch();

/* =========================================================
   Duraklatma / arayüz
   ========================================================= */
const overlayStart = document.getElementById('overlay-start');
const overlayPause = document.getElementById('overlay-pause');

function pauseGame() {
  if (!game.started || game.over || game.paused) return;
  game.paused = true;
  firing = false;
  adsHeld = false;
  touchMove.active = false;
  touchMove.x = 0; touchMove.y = 0;
  touchLook.id = null;
  document.querySelectorAll('.tbtn.on').forEach(b => b.classList.remove('on'));
  overlayPause.hidden = false;
  document.exitPointerLock?.();
}

function resumeGame() {
  if (!game.started || game.over) return;
  game.paused = false;
  overlayPause.hidden = true;
  audio.resume();
  requestLock();
}

const btnStart = document.getElementById('btn-start');
btnStart.addEventListener('click', async () => {
  if (btnStart.disabled) return;
  btnStart.disabled = true;
  btnStart.textContent = 'YÜKLENİYOR…';
  audio.init();
  audio.resume();
  audio.startAmbient();
  audio.click();

  game.mission = selectedMission;
  world.applyEnv(selectedMission.env || 'day');
  game.enemyAccuracy = selectedMission.mods.accuracy || 1;
  applyLoadout();
  if (selectedMission.type === 'defend') {
    player.position.set(0, 0, -20);
    game.defendLeft = 90;
    game.waveT = 10;
  } else {
    player.position.copy(world.playerSpawn);
  }
  player.yaw = 0;
  player.pitch = 0.02;

  await ensureModels();
  placeBattlefield();
  overlayStart.hidden = true;
  hud.show();
  game.started = true;
  spawnSquads();
  hud.toast(`Görev: ${selectedMission.name}`, 'good');
  if (isTouch) {
    try { document.documentElement.requestFullscreen?.().catch?.(() => {}); } catch { /* ignore */ }
    try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch { /* ignore */ }
  }
  requestLock();
});

document.getElementById('btn-resume').addEventListener('click', resumeGame);
document.getElementById('btn-restart-pause').addEventListener('click', () => location.reload());
document.getElementById('btn-retry').addEventListener('click', () => location.reload());

/* =========================================================
   Görev seçimi / mağaza / kayıt
   ========================================================= */
function allyUniformColor() {
  if (save.cosmetics['camo-desert']) return 0x8a7a55;
  if (save.cosmetics['camo-night']) return 0x3c4658;
  if (save.cosmetics['camo-forest']) return 0x35502f;
  return 0x4a5347;
}

function applyLoadout() {
  player.maxHp = 100 + save.levels.hp * 15;
  player.hp = player.maxHp;
  grenades = 2 + save.levels.nade;
  for (const [id, def] of Object.entries(WEAPON_DEFS)) {
    const st = weaponStates[id];
    st.damage = def.damage * (1 + save.levels.dmg * 0.1);
    st.magSize = def.magSize + save.levels.mag * 5;
    st.ammo = st.magSize;
    st.reserve = Math.round(def.reserveMax * 0.6);
    st.reloading = false;
    st.spreadShot = 0;
  }
  weaponOrder = ['rifle', ...['smg', 'shotgun', 'lmg', 'dmr'].filter(id => save.owned[id])];
  equipWeapon(0);
  viewmodel.sleeveMat.color.setHex(allyUniformColor());
}

function updateMenuPoints() {
  document.getElementById('menu-points').textContent = save.points;
}

function renderMissions() {
  renderMissionsView(document.getElementById('mission-list'), {
    missions: MISSIONS,
    selectedId: selectedMission.id,
    missionsDone: save.missionsDone,
    onSelect: (id) => {
      selectedMission = MISSIONS.find(m => m.id === id) || MISSIONS[0];
      world.applyEnv(selectedMission.env || 'day');
      save.selectedMission = selectedMission.id;
      persistSave(save);
      renderMissions();
      audio.click();
    },
  });
}

function renderShop() {
  document.getElementById('shop-points').textContent = save.points;
  renderShopView(document.getElementById('shop-grid'), {
    shop: SHOP,
    save,
    onBuy: (id) => {
      if (buyShopItem(SHOP, save, id)) {
        audio.click();
        persistSave(save);
        renderShop();
        updateMenuPoints();
      }
    },
  });
}

document.getElementById('btn-shop').addEventListener('click', () => {
  renderShop();
  document.getElementById('overlay-shop').hidden = false;
});
document.getElementById('btn-shop-close').addEventListener('click', () => {
  document.getElementById('overlay-shop').hidden = true;
});

renderMissions();
updateMenuPoints();
updateWeaponSlotsHud();

/* =========================================================
   Oyuncu güncelleme
   ========================================================= */
function updatePlayer(dt) {
  if (!player.alive) return;

  const f = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const r = new THREE.Vector3(-f.z, 0, f.x);
  const wish = new THREE.Vector3();
  if (keys.KeyW) wish.add(f);
  if (keys.KeyS) wish.sub(f);
  if (keys.KeyD) wish.add(r);
  if (keys.KeyA) wish.sub(r);
  if (touchMove.active) {
    wish.addScaledVector(f, -touchMove.y);
    wish.addScaledVector(r, touchMove.x);
  }
  if (wish.lengthSq() > 0) wish.normalize();

  const sprinting = (keys.ShiftLeft || keys.ShiftRight) && !ads && !player.crouchWanted && wish.lengthSq() > 0;
  const speed = player.crouchWanted ? 2.4 : ads ? 2.9 : sprinting ? 7.1 : 4.8;
  if (wish.lengthSq() > 0) {
    moveCircle(world.colliders, player.position, wish.x * speed * dt, wish.z * speed * dt, 0.34, world.bounds);
  }
  player.moving = wish.lengthSq() > 0 ? speed : 0;
  player.speedNow += (player.moving - player.speedNow) * Math.min(1, dt * 9);
  player.bobPhase += player.speedNow * dt * 1.9;

  player.crouch += ((player.crouchWanted ? 1 : 0) - player.crouch) * Math.min(1, dt * 9);

  /* sağlık yenilenmesi */
  player.hurtT += dt;
  if (player.hurtT > 7 && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + 9 * dt);
  }
}

function updateCamera(dt, t) {
  const bob = player.speedNow > 0.2 && player.alive
    ? Math.sin(player.bobPhase * 2) * 0.022 * Math.min(1, player.speedNow / 5)
    : 0;
  const bobX = player.speedNow > 0.2 && player.alive
    ? Math.cos(player.bobPhase) * 0.018 * Math.min(1, player.speedNow / 5)
    : 0;

  const eyeH = 1.66 - player.crouch * 0.58;
  camera.position.set(player.position.x + bobX, eyeH + bob, player.position.z);
  player.eyePosition.copy(camera.position);

  recoilPitch *= Math.exp(-dt * 7);
  recoilYaw *= Math.exp(-dt * 7);
  shake = Math.max(0, shake - dt * 1.4);
  const sh = shake * shake * 3;
  const shakeP = (Math.random() - 0.5) * sh;
  const shakeY = (Math.random() - 0.5) * sh;

  let yaw = player.yaw + recoilYaw + shakeY;
  let pitch = player.pitch + recoilPitch + shakeP;
  if (!game.started) {
    yaw += Math.sin(t * 0.08) * 0.12;
    pitch += Math.sin(t * 0.05) * 0.02;
  }
  camera.rotation.set(THREE.MathUtils.clamp(pitch, -1.5, 1.5), yaw, 0, 'YXZ');

  const targetFov = ads ? (weapon.adsFov || 46) : 68;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

function updateViewmodel(dt) {
  const vm = viewmodel;
  const target = ads ? vm.adsPos : vm.basePos;
  vm.group.position.lerp(target, Math.min(1, dt * 14));

  vm.sway.multiplyScalar(Math.exp(-dt * 8));
  vm.kick *= Math.exp(-dt * 10);
  const bob = player.speedNow > 0.2 ? Math.sin(player.bobPhase * 2) * 0.006 * Math.min(1, player.speedNow / 5) : 0;

  vm.group.position.x += vm.sway.x + bob * 0.5;
  vm.group.position.y += vm.sway.y + bob - vm.kick * 0.01;
  vm.group.position.z += vm.kick * 0.05;
  vm.group.rotation.x = 0.02 + vm.kick * 0.08;
  vm.group.rotation.y = 0.1 - vm.sway.x * 1.5;
  vm.group.visible = player.alive;
}

/* =========================================================
   Silah güncelleme
   ========================================================= */
function updateWeapon(dt) {
  ads = adsHeld && !weapon.reloading && player.alive;

  if (weapon.reloading) {
    weapon.reloadT -= dt;
    if (weapon.reloadT <= 0) finishReload();
  }

  weapon.spreadShot = Math.max(0, weapon.spreadShot - dt * 2.6);

  if (firing && player.alive && !game.over) {
    if (weapon.ammo <= 0 && !weapon.reloading) startReload();
    const now = game.time;
    const interval = 1 / weapon.fireRate;
    if (weapon.nextShot < now - interval) weapon.nextShot = now;
    while (weapon.nextShot <= now && weapon.ammo > 0 && !weapon.reloading) {
      fireBullet();
      weapon.ammo--;
      weapon.nextShot += interval;
    }
  } else {
    weapon.nextShot = game.time;
  }
}

/* =========================================================
   Hayatta kalma / görevler
   ========================================================= */
function enemiesLeft(group) {
  return game.enemies.filter(e => e.group === group && e.alive && !e.dead && !e.routed && !e.gone).length;
}

function updateObjectives(dt) {
  if (!game.started || game.over) return;
  const inBridge = player.position.distanceTo(world.zones.bridge.center) < world.zones.bridge.radius;

  if (game.mission.type === 'eliminate') {
    const left = game.enemies.filter(e => e.alive && !e.dead && !e.routed && !e.gone).length;
    hud.setObjective('Düşmanı bozguna uğrat', `Kalan direniş: ${left}`);
    hud.setCapture(false);
    if (left === 0) winGame();
    return;
  }

  if (game.mission.type === 'defend') {
    if (inBridge && player.alive) {
      game.defendLeft = Math.max(0, game.defendLeft - dt);
      game.capture = 1 - game.defendLeft / 90;
    }
    hud.setObjective('Köprüyü savun', inBridge ? `Kalan: ${Math.ceil(game.defendLeft)} sn` : 'Köprü bölgesine dön');
    hud.setCapture(true, game.capture, 'SAVUNMA', inBridge ? `Kalan ${Math.ceil(game.defendLeft)} sn` : 'Bölgeye dön');
    game.waveT -= dt;
    if (game.waveT <= 0 && game.defendLeft > 0) {
      game.waveT = 20;
      const alive = game.enemies.filter(e => e.alive && !e.dead && !e.gone).length;
      if (alive < 14) {
        for (let i = 0; i < 2; i++) spawnEnemy(new THREE.Vector3(-8 + Math.random() * 16, 0, -50 - Math.random() * 3), 'bridge');
        hud.toast('Düşman dalgası!', 'warn');
      }
    }
    if (game.defendLeft <= 0) winGame();
    return;
  }

  if (game.phase === 1) {
    const left = enemiesLeft('square');
    hud.setObjective('Meydanı temizle', `Direnen düşman: ${left}`);
    if (left === 0) {
      game.phase = 2;
      world.squareRing.visible = false;
      hud.toast('Meydan temiz! Köprüye ilerle', 'good');
      weapon.reserve = Math.min(weapon.reserveMax, weapon.reserve + Math.round(weapon.reserveMax * 0.25));
      grenades = Math.min(4, grenades + 1);
      audio.click();
    }
    hud.setCapture(false);
  } else if (game.phase === 2) {
    const dist = Math.round(player.position.distanceTo(world.zones.bridge.center));
    hud.setObjective('Köprüyü ele geçir', inBridge ? 'Bölgede dur' : `Köprüye ilerle · ${dist} m`);
    const contesting = game.enemies.some(e => e.group === 'bridge' && e.alive && !e.dead && !e.routed && !e.gone && e.pos.distanceTo(world.zones.bridge.center) < world.zones.bridge.radius + 3);
    if (inBridge && player.alive) {
      if (game.capture > 0.12 && !game.reinforced) {
        game.reinforced = true;
        heliStrike = 14;
        heliFireT = 0;
        spawnEnemy(new THREE.Vector3(-4, 0, -52), 'bridge');
        spawnEnemy(new THREE.Vector3(5, 0, -53), 'bridge');
        hud.toast('Düşman takviyesi geliyor!', 'warn');
        hud.toast('Helikopter desteği mevzide!', 'good');
      }
      game.capture = Math.min(1, game.capture + dt * (contesting ? 0.055 : 0.13));
    }
    hud.setCapture(inBridge || game.capture > 0, game.capture,
      'KÖPRÜYÜ ELE GEÇİR',
      contesting ? 'Düşman direniyor — yavaş ilerliyor' : game.capture > 0 ? 'Bölgede dur' : 'Bölgede dur');
    if (game.capture >= 1) winGame();
  }
}

function winGame() {
  if (game.over) return;
  game.over = true;
  game.won = true;
  firing = false;
  document.exitPointerLock?.();
  audio.kill();
  hud.toast('GÖREV TAMAM', 'good');
  const reward = game.mission.reward + game.kills * 10 + game.routed * 8;
  save.points += reward;
  save.missionsDone[game.mission.id] = true;
  persistSave(save);
  updateMenuPoints();
  const alliesAlive = game.allies.filter(a => a.alive && !a.downed).length;
  hud.showEnd(true, [
    { k: 'Görev', v: game.mission.name },
    { k: 'Süre', v: formatTime(game.time) },
    { k: 'Öldürülen', v: game.kills },
    { k: 'Kaçan düşman', v: game.routed },
    { k: 'Sağlam yoldaş', v: `${alliesAlive}/3` },
    { k: 'Kazanılan puan', v: `+${reward}` },
  ]);
}

/* =========================================================
   Ekip HUD
   ========================================================= */
let squadT = 0;
function updateSquadHud(dt) {
  squadT -= dt;
  if (squadT > 0) return;
  squadT = 0.3;
  hud.setSquad(game.allies.map(a => {
    let status = 'SAĞLAM', cls = 'st-ok';
    if (a.downed) { status = 'DÜŞTÜ'; cls = 'st-down'; }
    else if (!a.alive) { status = 'KAYIP'; cls = 'st-down'; }
    else if (a.suppression > 40) { status = 'ATEŞ ALTINDA'; cls = 'st-hurt'; }
    else if (a.hp < 70) { status = 'YARALI'; cls = 'st-hurt'; }
    else if (game.squadHold) { status = 'MEVZİDE'; cls = 'st-hold'; }
    return { name: a.name, status, cls };
  }));
}

/* =========================================================
   Yoldaş kaldırma
   ========================================================= */
function updateRevive(dt) {
  let nearest = null, nd = 2.2;
  for (const a of game.allies) {
    if (!a.downed) continue;
    const d = a.pos.distanceTo(player.position);
    if (d < nd) { nd = d; nearest = a; }
  }
  if (nearest && keys.KeyE) {
    nearest.reviveProgress += dt;
    hud.setRevive(true, nearest.reviveProgress / 2.5);
    if (nearest.reviveProgress >= 2.5) {
      nearest.revive();
      nearest.reviveProgress = 0;
    }
  } else {
    if (nearest) hud.setRevive(true, nearest.reviveProgress / 2.5);
    else hud.setRevive(false);
    if (nearest) nearest.reviveProgress = Math.max(0, nearest.reviveProgress - dt * 0.5);
  }
}

/* =========================================================
   HUD güncelleme
   ========================================================= */
let lastHp = -1, lastAmmo = -1, lastReserve = -1, lastGren = -1, lastReload = null;
function updateHud(dt) {
  if (Math.abs(player.hp - lastHp) > 0.4) { hud.setHealth(player.hp, player.maxHp); lastHp = player.hp; }
  if (weapon.ammo !== lastAmmo || weapon.reserve !== lastReserve || grenades !== lastGren || weapon.reloading !== lastReload) {
    hud.setAmmo(weapon.ammo, weapon.reserve, grenades, weapon.reloading);
    lastAmmo = weapon.ammo; lastReserve = weapon.reserve; lastGren = grenades; lastReload = weapon.reloading;
  }
  hud.setSpread(currentSpreadDeg());
  hud.update(dt);
  suppressT = Math.max(0, suppressT - dt);
  hud.setSuppressed(suppressT > 0);
}

/* =========================================================
   Döngü
   ========================================================= */
const timer = new THREE.Timer();
timer.connect(document);

function update(dt, t) {
  renderer.toneMappingExposure = world.exposure;
  world.update(dt, t, camera.position);
  effects.update(dt);
  audio.update(dt);

  if (!game.started || game.paused || game.over) {
    updateCamera(dt, t);
    updateViewmodel(dt);
    return;
  }

  game.time += dt;
  updatePlayer(dt);
  updateSupplies();
  updateWeapon(dt);
  updateGrenades(dt);
  updateHeliStrike(dt, t);

  for (const npc of game.npcs) npc.update(dt, t);

  updateObjectives(dt);
  updateRevive(dt);
  updateSquadHud(dt);
  updateHud(dt);
  updateCamera(dt, t);
  updateViewmodel(dt);
}

renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.05);
  const t = timer.getElapsed();
  update(dt, t);
  renderer.render(scene, camera);
});

/* =========================================================
   Test kancaları (Playwright için)
   ========================================================= */
window.__game = {
  get started() { return game.started; },
  get over() { return game.over; },
  get won() { return game.won; },
  get phase() { return game.phase; },
  get capture() { return game.capture; },
  get kills() { return game.kills; },
  get routed() { return game.routed; },
  get enemyCount() { return game.enemies.filter(e => e.alive && !e.dead && !e.gone).length; },
  player,
  weapon,
  npcs: game.npcs,
  get npcsList() { return game.npcs; },
};
window.__test = {
  enableLook() { testMode = true; },
  look(dx, dy) { look(dx, dy); },
  teleport(x, z) { player.position.set(x, 0, z); },
  faceYaw(yaw) { player.yaw = yaw; },
  getState() {
    return {
      started: game.started, paused: game.paused, over: game.over, won: game.won,
      phase: game.phase, capture: game.capture, kills: game.kills, routed: game.routed,
      hp: player.hp, ammo: weapon.ammo, reserve: weapon.reserve, grenades,
      enemies: game.enemies.map(e => ({ alive: e.alive, dead: e.dead, routed: e.routed, hp: e.hp, x: e.pos.x, z: e.pos.z, supp: e.suppression, morale: e.morale })),
      allies: game.allies.map(a => ({ name: a.name, hp: a.hp, downed: a.downed, alive: a.alive })),
    };
  },
};

import * as THREE from 'three';

/* shared geometry cache */
const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `b${w}|${h}|${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function sphereGeo(r, s = 10) {
  const k = `s${r}|${s}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, s, Math.max(6, s - 2)));
  return geoCache.get(k);
}
function cylGeo(rt, rb, h, s = 8) {
  const k = `c${rt}|${rb}|${h}|${s}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, s));
  return geoCache.get(k);
}

const SKIN_TONES = [0xc79b73, 0xa87a55, 0x8a5f3f, 0xd8b08c, 0xb98a62];

const FACTIONS = {
  ally: {
    uniform: 0x4a5347,
    vest: 0x2a2e27,
    helmet: 0x3c4238,
    patch: 0x7391b5,
    pants: 0x444c41,
  },
  enemy: {
    uniform: 0x5d5546,
    vest: 0x2f2b23,
    helmet: 0x4a453a,
    patch: 0x8f2f24,
    pants: 0x544d40,
  },
};

export function createSoldier(opts = {}) {
  const faction = opts.faction || 'ally';
  const look = FACTIONS[faction];
  const skinColor = opts.skin ?? SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)];
  const uniformColor = opts.uniform ?? look.uniform;
  const pantsColor = opts.pants ?? look.pants;

  const mats = {
    uniform: new THREE.MeshStandardMaterial({ color: uniformColor, roughness: 0.9 }),
    pants: new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.9 }),
    vest: new THREE.MeshStandardMaterial({ color: look.vest, roughness: 0.8 }),
    helmet: new THREE.MeshStandardMaterial({ color: look.helmet, roughness: 0.7, metalness: 0.15 }),
    skin: new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.75 }),
    patch: new THREE.MeshStandardMaterial({ color: look.patch, roughness: 0.85 }),
    boot: new THREE.MeshStandardMaterial({ color: 0x1e1c18, roughness: 0.9 }),
    gun: new THREE.MeshStandardMaterial({ color: 0x24211d, roughness: 0.5, metalness: 0.55 }),
    gunWood: new THREE.MeshStandardMaterial({ color: 0x4c3626, roughness: 0.85 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.4 }),
  };
  const allMats = Object.values(mats);

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  function part(geo, mat, x, y, z, parent = body, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  /* ---- torso ---- */
  part(boxGeo(0.36, 0.18, 0.22), mats.pants, 0, 0.93, 0);          // pelvis
  part(boxGeo(0.42, 0.5, 0.24), mats.uniform, 0, 1.2, 0);           // torso
  part(boxGeo(0.46, 0.34, 0.3), mats.vest, 0, 1.24, 0);             // plate carrier
  part(boxGeo(0.1, 0.09, 0.05), mats.vest, -0.12, 1.16, -0.17);     // pouches
  part(boxGeo(0.1, 0.09, 0.05), mats.vest, 0.12, 1.16, -0.17);
  part(boxGeo(0.12, 0.12, 0.06), mats.vest, 0.31, 1.3, 0);          // shoulder pouch
  part(boxGeo(0.3, 0.32, 0.14), mats.vest, 0, 1.22, 0.19);          // backpack
  part(boxGeo(0.06, 0.05, 0.02), mats.patch, -0.19, 1.33, -0.13, body, false); // patch

  /* belt */
  part(boxGeo(0.4, 0.07, 0.26), mats.boot, 0, 0.99, 0);

  /* ---- head ---- */
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.48, 0);
  body.add(headPivot);

  part(cylGeo(0.05, 0.06, 0.1, 8), mats.skin, 0, 0.02, 0, headPivot);              // neck
  part(sphereGeo(0.115, 12), mats.skin, 0, 0.16, -0.01, headPivot);                 // head
  part(boxGeo(0.1, 0.04, 0.06), mats.skin, 0, 0.13, -0.1, headPivot, false);        // jaw/nose
  part(boxGeo(0.03, 0.025, 0.02), mats.eye, -0.045, 0.17, -0.105, headPivot, false);
  part(boxGeo(0.03, 0.025, 0.02), mats.eye, 0.045, 0.17, -0.105, headPivot, false);
  const helmet = part(sphereGeo(0.14, 12), mats.helmet, 0, 0.2, 0.005, headPivot);
  helmet.scale.set(1, 0.82, 1.06);
  part(cylGeo(0.145, 0.15, 0.03, 12), mats.helmet, 0, 0.155, 0.01, headPivot);      // brim
  part(boxGeo(0.02, 0.03, 0.05), mats.helmet, -0.1, 0.12, -0.03, headPivot, false); // strap

  /* ---- arms ---- */
  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.27, 1.4, 0);
    body.add(shoulder);
    part(boxGeo(0.11, 0.3, 0.12), mats.uniform, 0, -0.14, 0, shoulder);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    shoulder.add(elbow);
    part(boxGeo(0.095, 0.26, 0.1), mats.uniform, 0, -0.12, 0, elbow);
    const hand = new THREE.Group();
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);
    part(boxGeo(0.085, 0.1, 0.1), mats.skin, 0, -0.03, 0, hand);
    return { shoulder, elbow, hand };
  }
  const armR = makeArm(1);
  const armL = makeArm(-1);

  /* ---- rifle (child of torso, posed) ---- */
  const rifle = new THREE.Group();
  body.add(rifle);
  part(boxGeo(0.05, 0.09, 0.5), mats.gun, 0, 0, -0.16, rifle);         // receiver
  part(boxGeo(0.035, 0.035, 0.34), mats.gun, 0, 0.01, -0.52, rifle);    // barrel
  part(boxGeo(0.06, 0.13, 0.24), mats.gunWood, 0, -0.02, 0.14, rifle);  // stock
  part(boxGeo(0.045, 0.16, 0.07), mats.gun, 0, -0.11, -0.1, rifle);     // magazine
  part(boxGeo(0.02, 0.05, 0.02), mats.gun, 0, 0.07, -0.42, rifle, false); // front sight
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01, -0.71);
  rifle.add(muzzle);

  /* ---- legs ---- */
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.12, 0.88, 0);
    body.add(hip);
    part(boxGeo(0.15, 0.42, 0.16), mats.pants, 0, -0.2, 0, hip);
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);
    part(boxGeo(0.13, 0.4, 0.14), mats.pants, 0, -0.19, 0, knee);
    part(boxGeo(0.14, 0.1, 0.24), mats.boot, 0, -0.4, -0.04, knee);
    return { hip, knee };
  }
  const legR = makeLeg(1);
  const legL = makeLeg(-1);

  /* ---- state / animation ---- */
  const state = { phase: Math.random() * Math.PI * 2, aim: 0, crouch: 0, dead: 0, downed: 0, flash: 0, breath: Math.random() * 10 };
  const flashBase = allMats.map(m => m.emissive.clone());
  const basePos = { rifle: rifle.position.clone(), rifleRotX: 0.5 };

  function update(dt, o = {}) {
    const speed = o.speed || 0;
    const moveBlend = Math.min(1, speed / 2.2);
    state.phase += speed * dt * 2.6;
    state.breath += dt;

    const aimTarget = o.aiming ? 1 : 0;
    state.aim += (aimTarget - state.aim) * Math.min(1, dt * 9);
    const crouchTarget = o.crouched ? 1 : 0;
    state.crouch += (crouchTarget - state.crouch) * Math.min(1, dt * 7);
    const deadTarget = o.dead ? 1 : 0;
    state.dead += (deadTarget - state.dead) * Math.min(1, dt * 3.2);
    const downTarget = o.downed ? 1 : 0;
    state.downed += (downTarget - state.downed) * Math.min(1, dt * 5);

    if (state.flash > 0) {
      state.flash -= dt;
      const k = Math.max(0, state.flash / 0.09);
      allMats.forEach((m, i) => m.emissive.copy(flashBase[i]).lerp(new THREE.Color(0xff3018), k));
    }

    const sw = Math.sin(state.phase);
    const sw2 = Math.sin(state.phase + Math.PI);
    const walkAmp = 0.5 * moveBlend * (1 - state.aim * 0.4);

    /* legs */
    legR.hip.rotation.x = sw * walkAmp + state.crouch * 0.9;
    legL.hip.rotation.x = sw2 * walkAmp + state.crouch * 0.9;
    legR.knee.rotation.x = -Math.max(0, -sw) * 0.7 * moveBlend - state.crouch * 1.6;
    legL.knee.rotation.x = -Math.max(0, -sw2) * 0.7 * moveBlend - state.crouch * 1.6;

    /* arms */
    const armIdleR = sw2 * 0.35 * moveBlend;
    const armIdleL = sw * 0.35 * moveBlend;
    armR.shoulder.rotation.x = THREE.MathUtils.lerp(armIdleR, 1.1, state.aim);
    armR.shoulder.rotation.z = THREE.MathUtils.lerp(0.06, -0.18, state.aim);
    armR.elbow.rotation.x = THREE.MathUtils.lerp(-0.25, -0.45, state.aim);
    armL.shoulder.rotation.x = THREE.MathUtils.lerp(armIdleL, 1.3, state.aim);
    armL.shoulder.rotation.z = THREE.MathUtils.lerp(-0.06, 0.6, state.aim);
    armL.elbow.rotation.x = THREE.MathUtils.lerp(-0.25, -0.55, state.aim);

    /* rifle pose */
    rifle.position.set(
      THREE.MathUtils.lerp(0.06, 0.06, state.aim),
      THREE.MathUtils.lerp(1.02, 1.32, state.aim),
      THREE.MathUtils.lerp(-0.04, -0.3, state.aim)
    );
    rifle.rotation.x = THREE.MathUtils.lerp(0.55, 0.0, state.aim);
    rifle.rotation.z = THREE.MathUtils.lerp(0.12, 0.02, state.aim);

    /* torso breathing */
    const breath = Math.sin(state.breath * 1.6) * 0.006;
    body.position.y = -state.crouch * 0.33 + breath + state.downed * -0.5 + state.dead * -0.72;
    body.rotation.x = state.dead * -Math.PI / 2 + state.downed * -0.35;
    body.rotation.z = state.downed * -1.15;
    headPivot.rotation.x = THREE.MathUtils.lerp(0, 0.14, state.aim) + state.dead * 0.4;
  }

  function flash() { state.flash = 0.09; }

  function muzzleWorld(v = new THREE.Vector3()) {
    root.updateMatrixWorld(true);
    return muzzle.getWorldPosition(v);
  }

  function headWorld(v = new THREE.Vector3()) {
    root.updateMatrixWorld(true);
    v.setFromMatrixPosition(headPivot.matrixWorld);
    v.y += 0.16;
    return v;
  }

  root.traverse(o => { if (o.isMesh) o.frustumCulled = true; });

  return { root, body, update, flash, muzzleWorld, headWorld, state };
}

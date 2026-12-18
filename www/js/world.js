import * as THREE from 'three';

/* ---------- deterministic-ish noise texture ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function noiseTexture({ base = '#3a3833', speckles = 900, size = 256, spread = 20, opacity = 0.12, cracks = 0, seed = 7 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const r = rng(seed);
  for (let i = 0; i < speckles; i++) {
    const v = Math.floor(r() * spread * 2 - spread);
    ctx.fillStyle = `rgba(${128 + v},${124 + v},${116 + v},${opacity * (0.4 + r())})`;
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
  for (let i = 0; i < cracks; i++) {
    ctx.strokeStyle = 'rgba(16,14,12,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let x = r() * size, y = r() * size;
    ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) {
      x += (r() - 0.5) * 34;
      y += r() * 14;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(scene, opts = {}) {
  const colliders = [];   // { minX, maxX, minZ, maxZ } for movement
  const blockers = [];    // meshes that stop bullets
  const coverSpots = [];  // { pos: Vector3, dir: Vector3 }
  const updaters = [];
  const fireLights = [];
  const shadowMapSize = opts.shadowMapSize || 2048;

  const root = new THREE.Group();
  scene.add(root);

  /* ---------- atmosphere ---------- */
  scene.fog = new THREE.FogExp2(0xb6c1c3, 0.0072);

  const skyGeo = new THREE.SphereGeometry(220, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3f74b0) },
      midColor: { value: new THREE.Color(0x9db8d2) },
      horizonColor: { value: new THREE.Color(0xe6d5b2) },
      sunDir: { value: new THREE.Vector3(0.42, 0.5, -0.75).normalize() },
      sunColor: { value: new THREE.Color(0xfff1cf) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 topColor, midColor, horizonColor, sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.18, 0.65, h));
        float sun = pow(max(dot(normalize(vDir), sunDir), 0.0), 18.0);
        col += sunColor * sun * 0.55;
        float glow = pow(max(dot(normalize(vDir), sunDir), 0.0), 3.0);
        col += sunColor * glow * 0.10;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  root.add(sky);

  /* stars */
  let starsPts = null, sunSprite = null, sunDisc = null;
  {
    const n = 420;
    const pos = new Float32Array(n * 3);
    const r = rng(11);
    for (let i = 0; i < n; i++) {
      const theta = r() * Math.PI * 2;
      const y = 0.12 + r() * 0.85;
      const rad = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(theta) * rad * 200;
      pos[i * 3 + 1] = y * 200;
      pos[i * 3 + 2] = Math.sin(theta) * rad * 200;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0x9fb0d8, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    const stars = new THREE.Points(g, m);
    stars.visible = false; // gündüz gökyüzü
    root.add(stars);
    starsPts = stars;
  }

  /* güneş */
  {
    const glowTex = radialTexture('rgba(255,244,214,0.95)', 'rgba(255,224,160,0)');
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff3d6, transparent: true, depthWrite: false, fog: false }));
    sun.position.set(88, 96, -150);
    sun.scale.set(34, 34, 1);
    root.add(sun);
    sunSprite = sun;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(4.4, 32), new THREE.MeshBasicMaterial({ color: 0xfffbe9, fog: false }));
    disc.position.copy(sun.position).add(new THREE.Vector3(0, 0, 2));
    disc.lookAt(0, 8, 20);
    root.add(disc);
    sunDisc = disc;
  }

  /* ---------- lights ---------- */
  const hemi = new THREE.HemisphereLight(0xcfe0f5, 0x8a7a5c, 1.0);
  root.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xfff0d0, 2.1);
  sunLight.position.set(42, 55, -70);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 180;
  const sc = 62;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.02;
  root.add(sunLight);
  root.add(sunLight.target);

  const fill = new THREE.DirectionalLight(0x9fb4d8, 0.45);
  fill.position.set(-40, 20, 60);
  root.add(fill);

  const ambient = new THREE.AmbientLight(0xaab6c6, 0.35);
  scene.add(ambient);


  /* ---------- ortam ön ayarları: gün, alacakaranlık, gece, fırtına, sisli şafak ---------- */
  const ENVS = {
    day: {
      top: 0x3f74b0, mid: 0x9db8d2, horizon: 0xe6d5b2, sunDir: [0.42, 0.5, -0.75], sunCol: 0xfff1cf,
      fog: [0xb6c1c3, 0.0072], hemi: [0xcfe0f5, 0x8a7a5c, 1.0], sun: [0xfff0d0, 2.1, [42, 55, -70]],
      fill: [0x9fb4d8, 0.45], amb: [0xaab6c6, 0.35], exposure: 1.2, stars: false, sunVisible: true, rain: 0, fires: 1,
    },
    dusk: {
      top: 0x2c2a55, mid: 0xb9695a, horizon: 0xffa75a, sunDir: [0.75, 0.16, -0.62], sunCol: 0xff8a40,
      fog: [0xc07c5e, 0.0095], hemi: [0xf0b898, 0x7a6048, 1.25], sun: [0xff9a4d, 2.4, [70, 34, -50]],
      fill: [0x6f6fb0, 0.5], amb: [0x9a7a8a, 0.35], exposure: 1.15, stars: false, sunVisible: true, rain: 0, fires: 1.2,
    },
    night: {
      top: 0x04060f, mid: 0x0b1326, horizon: 0x1c2740, sunDir: [-0.5, 0.6, -0.6], sunCol: 0x1c2438,
      fog: [0x0a1122, 0.0105], hemi: [0x7f9cd8, 0x2a2e3c, 1.0], sun: [0x9ab6f0, 1.5, [-40, 60, -40]],
      fill: [0x4a5f9a, 0.5], amb: [0x34405e, 0.4], exposure: 1.4, stars: true, sunVisible: false, rain: 0, fires: 1.8,
    },
    storm: {
      top: 0x232a30, mid: 0x4d575e, horizon: 0x7b858a, sunDir: [0.2, 0.7, -0.6], sunCol: 0x3a4248,
      fog: [0x66707a, 0.0135], hemi: [0xb6c2ce, 0x5a5a54, 1.2], sun: [0xc8d2da, 1.2, [30, 60, -40]],
      fill: [0x7f95aa, 0.4], amb: [0x8a96a2, 0.3], exposure: 1.1, stars: false, sunVisible: false, rain: 1, fires: 1.3, lightning: true,
    },
    dawn: {
      top: 0x6c829c, mid: 0xbec7cc, horizon: 0xf3dcc2, sunDir: [-0.7, 0.12, -0.7], sunCol: 0xffd9a8,
      fog: [0xd4d2cb, 0.0185], hemi: [0xdfe6ee, 0x9a9078, 1.25], sun: [0xffdcae, 2.0, [-70, 36, -55]],
      fill: [0xa0b4cc, 0.4], amb: [0xb4bcc6, 0.35], exposure: 1.15, stars: false, sunVisible: true, rain: 0, fires: 1,
    },
  };

  /* yağmur: kamerayı takip eden çizgi demeti */
  const RAIN_N = 700;
  const rainPos = new Float32Array(RAIN_N * 6);
  const rainSeed = new Float32Array(RAIN_N * 3);
  {
    const r = rng(99);
    for (let i = 0; i < RAIN_N; i++) {
      rainSeed[i * 3] = (r() - 0.5) * 44;
      rainSeed[i * 3 + 1] = r() * 22;
      rainSeed[i * 3 + 2] = (r() - 0.5) * 44;
    }
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbfd0e0, transparent: true, opacity: 0.32, depthWrite: false }));
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);
  let rainT = 0;
  let lightningT = 6, lightningFlash = 0;
  let curEnv = ENVS.day;
  let baseHemi = 1.0;

  function applyEnv(name = 'day') {
    const e = ENVS[name] || ENVS.day;
    curEnv = e;
    skyMat.uniforms.topColor.value.setHex(e.top);
    skyMat.uniforms.midColor.value.setHex(e.mid);
    skyMat.uniforms.horizonColor.value.setHex(e.horizon);
    skyMat.uniforms.sunDir.value.set(...e.sunDir).normalize();
    skyMat.uniforms.sunColor.value.setHex(e.sunCol);
    scene.fog.color.setHex(e.fog[0]);
    scene.fog.density = e.fog[1];
    hemi.color.setHex(e.hemi[0]); hemi.groundColor.setHex(e.hemi[1]); hemi.intensity = e.hemi[2];
    baseHemi = e.hemi[2];
    sunLight.color.setHex(e.sun[0]); sunLight.intensity = e.sun[1]; sunLight.position.set(...e.sun[2]);
    fill.color.setHex(e.fill[0]); fill.intensity = e.fill[1];
    ambient.color.setHex(e.amb[0]); ambient.intensity = e.amb[1];
    if (starsPts) starsPts.visible = e.stars;
    if (sunSprite) sunSprite.visible = e.sunVisible;
    if (sunDisc) sunDisc.visible = e.sunVisible;
    if (sunSprite && e.sunVisible) {
      const d = skyMat.uniforms.sunDir.value;
      sunSprite.position.set(d.x * 170, Math.max(d.y, 0.05) * 170, d.z * 170);
      sunDisc.position.copy(sunSprite.position).add(new THREE.Vector3(0, 0, 2));
    }
    rain.visible = !!e.rain;
    for (const l of fireLights) l.userData.envBoost = e.fires;
    envExposure = e.exposure;
    // pencereler gece/akşam parlasın
    matWindow.emissive.setHex(name === 'night' || name === 'dusk' ? 0xffc870 : 0x11131a);
    matWindow.emissiveIntensity = name === 'night' ? 0.55 : name === 'dusk' ? 0.3 : 0.4;
  }
  let envExposure = 1.2;

  function updateEnv(dt, t, camPos) {
    if (rain.visible) {
      rainT += dt;
      const fall = 26;
      for (let i = 0; i < RAIN_N; i++) {
        const sx = rainSeed[i * 3], sy = rainSeed[i * 3 + 1], sz = rainSeed[i * 3 + 2];
        let y = (sy - rainT * fall) % 22; if (y < 0) y += 22;
        const o = i * 6;
        rainPos[o] = sx; rainPos[o + 1] = y; rainPos[o + 2] = sz;
        rainPos[o + 3] = sx - 0.12; rainPos[o + 4] = y - 0.7; rainPos[o + 5] = sz;
      }
      rainGeo.attributes.position.needsUpdate = true;
      if (camPos) rain.position.set(camPos.x, camPos.y - 8, camPos.z);
    }
    if (curEnv.lightning) {
      lightningT -= dt;
      if (lightningT <= 0) { lightningFlash = 1; lightningT = 7 + Math.random() * 9; }
    }
    lightningFlash = Math.max(0, lightningFlash - dt * 3.5);
    const flick = lightningFlash > 0 ? lightningFlash * (0.6 + 0.4 * Math.sin(t * 60)) : 0;
    hemi.intensity = baseHemi + flick * 2.2;
  }

  /* ---------- textures ---------- */
  const asphaltTex = noiseTexture({ base: '#56534b', speckles: 1400, spread: 26, opacity: 0.16, cracks: 22, seed: 3 });
  asphaltTex.repeat.set(26, 26);
  const dirtTex = noiseTexture({ base: '#5f5645', speckles: 1600, spread: 30, opacity: 0.18, seed: 9 });
  dirtTex.repeat.set(18, 18);
  const plasterTex = noiseTexture({ base: '#a89d8b', speckles: 1200, spread: 34, opacity: 0.2, cracks: 10, seed: 21 });
  plasterTex.repeat.set(2, 2);
  const woodTex = noiseTexture({ base: '#7d6242', speckles: 500, spread: 26, opacity: 0.25, seed: 5 });
  const waterTex = noiseTexture({ base: '#1d2a33', speckles: 300, spread: 14, opacity: 0.2, seed: 13 });
  waterTex.repeat.set(8, 2);

  const matAsphalt = new THREE.MeshStandardMaterial({ map: asphaltTex, color: 0xb8b2a6, roughness: 0.97, metalness: 0.0 });
  const matRoad = new THREE.MeshStandardMaterial({ map: asphaltTex, color: 0x8a867c, roughness: 0.95 });
  const matDirt = new THREE.MeshStandardMaterial({ map: dirtTex, color: 0xa89a82, roughness: 1.0 });
  const matPlaster = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xa89d8a, roughness: 0.92 });
  const matPlasterDark = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0x7a7263, roughness: 0.95 });
  const matStone = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0x8f8a7c, roughness: 0.9 });
  const matWood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xa8845a, roughness: 0.9 });
  const matSandbag = new THREE.MeshStandardMaterial({ color: 0x8a8062, roughness: 0.95 });
  const matSandbagDark = new THREE.MeshStandardMaterial({ color: 0x746b53, roughness: 0.95 });
  const matMetal = new THREE.MeshStandardMaterial({ color: 0x3a3d3a, roughness: 0.55, metalness: 0.6 });
  const matRust = new THREE.MeshStandardMaterial({ color: 0x5c3a24, roughness: 0.8, metalness: 0.25 });
  const matWater = new THREE.MeshStandardMaterial({ map: waterTex, color: 0x4a6673, roughness: 0.18, metalness: 0.65 });
  const matWindow = new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.4, metalness: 0.2, emissive: 0x11131a, emissiveIntensity: 0.4 });

  /* ---------- helpers ---------- */
  function addCollider(x, z, w, d, rotY = 0) {
    const hw = w / 2, hd = d / 2;
    const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY));
    const hx = hw * c + hd * s;
    const hz = hw * s + hd * c;
    colliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz });
  }

  function addBox({ w, h, d, x, y, z, mat, rotY = 0, collide = false, block = false, shadow = true, receive = true }) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = shadow;
    mesh.receiveShadow = receive;
    root.add(mesh);
    if (collide) addCollider(x, z, w, d, rotY);
    if (block) blockers.push(mesh);
    return mesh;
  }

  function addCover(x, z, dirX = 0, dirZ = -1) {
    coverSpots.push({ pos: new THREE.Vector3(x, 0, z), dir: new THREE.Vector3(dirX, 0, dirZ).normalize() });
  }

  /* ---------- ground, road, river, bridge ---------- */
  const groundS = new THREE.Mesh(new THREE.PlaneGeometry(260, 152), matAsphalt);
  groundS.rotation.x = -Math.PI / 2;
  groundS.position.set(0, 0, 46);
  groundS.receiveShadow = true;
  root.add(groundS);
  blockers.push(groundS);

  const groundN = new THREE.Mesh(new THREE.PlaneGeometry(260, 80), matAsphalt);
  groundN.rotation.x = -Math.PI / 2;
  groundN.position.set(0, 0, -80);
  groundN.receiveShadow = true;
  root.add(groundN);
  blockers.push(groundN);

  // dirt patches
  {
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(38, 30), matDirt);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(0, 0.012, 4);
    patch.receiveShadow = true;
    root.add(patch);
  }

  // main road strip
  const road = new THREE.Mesh(new THREE.PlaneGeometry(13, 116), matRoad);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, 2);
  road.receiveShadow = true;
  root.add(road);

  // faded center line
  {
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xb8a878, roughness: 0.9, transparent: true, opacity: 0.28 });
    for (let z = 44; z > -52; z -= 8) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 3.2), lineMat);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(0, 0.03, z);
      root.add(seg);
    }
  }

  // river
  const river = new THREE.Mesh(new THREE.PlaneGeometry(260, 14), matWater);
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, -2.9, -37);
  river.receiveShadow = true;
  root.add(river);

  // river shimmer strips
  {
    const shimmerMat = new THREE.MeshBasicMaterial({ color: 0x8fa7bd, transparent: true, opacity: 0.08, depthWrite: false });
    const strips = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(6 + Math.random() * 14, 0.12 + Math.random() * 0.2), shimmerMat.clone());
      s.rotation.x = -Math.PI / 2;
      s.position.set((Math.random() - 0.5) * 100, -2.85, -30.5 - Math.random() * 13);
      root.add(s);
      strips.push(s);
    }
    updaters.push((dt, t) => {
      for (let i = 0; i < strips.length; i++) {
        const s = strips[i];
        s.material.opacity = 0.04 + 0.06 * (0.5 + 0.5 * Math.sin(t * (0.6 + i * 0.13) + i * 2.1));
        s.position.x += Math.sin(t * 0.5 + i) * dt * 0.4;
      }
    });
  }

  // embankments (vertical walls down to the water)
  addBox({ w: 260, h: 3.2, d: 0.8, x: 0, y: -1.5, z: -29.8, mat: matStone, block: true });
  addBox({ w: 260, h: 3.2, d: 0.8, x: 0, y: -1.5, z: -44.2, mat: matStone, block: true });

  // invisible river guards (except bridge span)
  for (const z of [-29.6, -44.4]) {
    colliders.push({ minX: -130, maxX: -5.6, minZ: z - 0.5, maxZ: z + 0.5 });
    colliders.push({ minX: 5.6, maxX: 130, minZ: z - 0.5, maxZ: z + 0.5 });
  }

  // bridge deck
  addBox({ w: 11.4, h: 0.9, d: 15.6, x: 0, y: -0.45, z: -37, mat: matStone, block: true });
  // bridge arches (visual)
  for (const x of [-3.6, 0, 3.6]) {
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 11.2, 16, 1, true, 0, Math.PI), matStone);
    arch.rotation.z = Math.PI / 2;
    arch.position.set(x, -1.2, -37);
    arch.castShadow = true;
    root.add(arch);
  }
  // railings
  for (const side of [-1, 1]) {
    addBox({ w: 0.5, h: 1.05, d: 15.6, x: side * 5.6, y: 0.53, z: -37, mat: matStone, collide: true, block: true });
    for (let i = 0; i < 7; i++) {
      addBox({ w: 0.7, h: 1.3, d: 0.7, x: side * 5.6, y: 0.65, z: -30 - i * 2.33, mat: matStone, shadow: true });
    }
  }

  // bridge end pillars
  for (const side of [-1, 1]) {
    for (const z of [-29.6, -44.4]) {
      addBox({ w: 1.1, h: 2.2, d: 1.1, x: side * 5.4, y: 1.1, z, mat: matStone, collide: true, block: true });
    }
  }

  /* ---------- buildings ---------- */
  function building(cx, cz, w, d, h, doorSide = 'south', mat = matPlaster) {
    const t = 0.55;
    // helper to place a wall run along an axis with a door gap
    function wallRun(axis, fixed, from, to, isDoor) {
      // axis 'x': wall runs along x at z = fixed. axis 'z': runs along z at x = fixed.
      const len = to - from;
      const doorW = 1.8;
      if (!isDoor) {
        if (axis === 'x') addBox({ w: len, h, d: t, x: (from + to) / 2, y: h / 2, z: fixed, mat, collide: true, block: true });
        else addBox({ w: t, h, d: len, x: fixed, y: h / 2, z: (from + to) / 2, mat, collide: true, block: true });
        return;
      }
      const mid = (from + to) / 2;
      const a = { from, to: mid - doorW / 2 };
      const b = { from: mid + doorW / 2, to };
      for (const seg of [a, b]) {
        if (seg.to - seg.from < 0.3) continue;
        if (axis === 'x') addBox({ w: seg.to - seg.from, h, d: t, x: (seg.from + seg.to) / 2, y: h / 2, z: fixed, mat, collide: true, block: true });
        else addBox({ w: t, h, d: seg.to - seg.from, x: fixed, y: h / 2, z: (seg.from + seg.to) / 2, mat, collide: true, block: true });
      }
      // lintel above door
      if (axis === 'x') addBox({ w: doorW + 0.2, h: h - 2.2, d: t, x: mid, y: 2.2 + (h - 2.2) / 2, z: fixed, mat, collide: false, block: true });
      else addBox({ w: t, h: h - 2.2, d: doorW + 0.2, x: fixed, y: 2.2 + (h - 2.2) / 2, z: mid, mat, collide: false, block: true });
    }
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    wallRun('x', z0, x0, x1, doorSide === 'north');
    wallRun('x', z1, x0, x1, doorSide === 'south');
    wallRun('z', x0, z0, z1, doorSide === 'west');
    wallRun('z', x1, z0, z1, doorSide === 'east');

    // collapsed section: lower a stretch on one side
    addBox({ w: w * 0.45, h: 2.2, d: t + 0.1, x: cx - w * 0.18, y: 1.1, z: z0 - 0.05, mat: matPlasterDark, collide: true, block: true });

    // windows on the front
    const winMat = matWindow;
    const rows = h > 5.5 ? 2 : 1;
    for (let r = 0; r < rows; r++) {
      const wy = 1.6 + r * 2.4;
      for (let k = -1; k <= 1; k += 2) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.5), winMat);
        win.position.set(cx + k * w * 0.28, wy, z1 + t / 2 + 0.02);
        root.add(win);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 0.08), matPlasterDark);
        frame.position.copy(win.position);
        frame.position.z -= 0.03;
        root.add(frame);
      }
    }
    // rubble along the walls
    const r = rng(cx * 7 + cz * 13 + 3);
    for (let i = 0; i < 9; i++) {
      const s = 0.3 + r() * 0.7;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.6, 0), matPlasterDark);
      m.position.set(cx + (r() - 0.5) * w * 1.2, s * 0.3, cz + (r() - 0.5) * d * 1.2);
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
    }
  }

  building(-18, 6, 15, 12, 6.5, 'east');
  building(18, -9, 14, 11, 5.5, 'west');
  building(-17, -28, 12, 10, 7, 'east');
  building(18, -31, 14, 11, 6, 'west');
  building(-17, 33, 12, 10, 6, 'east', matPlasterDark);
  building(17, 31, 12, 10, 5.5, 'west', matPlasterDark);

  /* distant silhouettes */
  {
    const r = rng(31);
    for (let i = 0; i < 26; i++) {
      const w = 6 + r() * 14;
      const h = 6 + r() * 16;
      const x = (r() - 0.5) * 220;
      const z = -95 - r() * 40;
      addBox({ w, h, d: 8 + r() * 8, x, y: h / 2, z, mat: matPlasterDark, shadow: false, receive: false });
    }
  }

  /* ---------- sandbags ---------- */
  function sandbagWall(x, z, length, rotY = 0, rows = 2) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;
    root.add(group);
    const bagW = 0.62, bagH = 0.32, bagD = 0.34;
    const count = Math.max(2, Math.round(length / bagW));
    const r = rng(Math.round(x * 3 + z * 7 + length));
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bagW * 1.04, bagH, bagD), r() > 0.5 ? matSandbag : matSandbagDark);
        m.position.set(-length / 2 + (i + 0.5) * (length / count) + (row % 2 ? bagW * 0.3 : 0), bagH / 2 + row * bagH * 0.92, (r() - 0.5) * 0.06);
        m.rotation.y = (r() - 0.5) * 0.2;
        m.rotation.z = (r() - 0.5) * 0.08;
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      }
    }
    addCollider(x, z, length, 0.5, rotY);
    // one blocker approx
    const wall = new THREE.Mesh(new THREE.BoxGeometry(length, rows * bagH, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    wall.position.set(x, rows * bagH / 2, z);
    wall.rotation.y = rotY;
    root.add(wall);
    blockers.push(wall);
    return group;
  }

  sandbagWall(-6, 24, 7, 0, 2); addCover(-6, 25.2, 0, 1);
  sandbagWall(5, 24, 6, 0, 2); addCover(5, 25.2, 0, 1);

  sandbagWall(-4.5, -2, 7, 0, 2); addCover(-4.5, -3.4, 0, -1);
  sandbagWall(5.5, -2, 7, 0, 2); addCover(5.5, -3.4, 0, -1);

  sandbagWall(-7, -17, 5, 0, 2); addCover(-7, -18.2, 0, -1);
  sandbagWall(8, -17, 5, 0, 2); addCover(8, -18.2, 0, -1);

  sandbagWall(-4.6, -27, 6, 0, 2); addCover(-4.6, -28.3, 0, -1);
  sandbagWall(4.6, -27, 6, 0, 2); addCover(4.6, -28.3, 0, -1);

  sandbagWall(-3.6, -46, 5, 0, 2); addCover(-3.6, -47.3, 0, -1);
  sandbagWall(3.6, -46, 5, 0, 2); addCover(3.6, -47.3, 0, -1);

  // alley sandbags
  sandbagWall(-12, 14, 4, Math.PI / 2, 2); addCover(-13.2, 14, -1, 0);
  sandbagWall(12, 12, 4, Math.PI / 2, 2); addCover(13.2, 12, 1, 0);

  /* ---------- crates, barrels, rubble, fountain ---------- */
  function crate(x, z, s = 1, rot = 0.2) {
    addBox({ w: s, h: s, d: s, x, y: s / 2, z, mat: matWood, rotY: rot, collide: true, block: true });
    addCover(x, z + (s / 2 + 0.8), 0, 1);
    addCover(x, z - (s / 2 + 0.8), 0, -1);
  }
  crate(8, 14, 1.2, 0.15);
  crate(-8, -9, 1.1, -0.2);
  crate(12, -23, 1.3, 0.4);
  crate(-9, -34, 1.0, 0.1);
  crate(2, 12, 0.9, 0.5);
  crate(-13, -16, 1.2, 0.3);

  function barrel(x, z, burning = false) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 1.05, 14), matRust);
    b.position.set(x, 0.53, z);
    b.castShadow = true;
    root.add(b);
    addCollider(x, z, 0.8, 0.8);
    if (burning) {
      const flameTex = radialTexture('rgba(255,210,120,0.95)', 'rgba(255,80,10,0)');
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xff8a3a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      f.position.set(x, 1.45, z);
      f.scale.set(1.2, 1.7, 1);
      root.add(f);
      const light = new THREE.PointLight(0xff7a33, 9, 16, 2);
      light.position.set(x, 1.6, z);
      root.add(light);
      fireLights.push(light);
      updaters.push((dt, t) => {
        const fl = 0.75 + 0.25 * Math.sin(t * 9 + x) * Math.sin(t * 5.3 + z);
        light.intensity = 9 * fl * (light.userData.envBoost || 1);
        f.scale.set(1.1 + fl * 0.3, 1.5 + fl * 0.5, 1);
        f.material.opacity = 0.7 + fl * 0.3;
      });
      // smoke
      smokeColumn(x, z, 3);
    }
  }

  function smokeColumn(x, z, n = 2) {
    const tex = radialTexture('rgba(60,58,56,0.5)', 'rgba(60,58,56,0)');
    const puffs = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x2a2a2c, transparent: true, depthWrite: false, opacity: 0.35 }));
      s.position.set(x + (Math.random() - 0.5) * 0.6, 2 + Math.random() * 2, z + (Math.random() - 0.5) * 0.6);
      s.scale.set(2.5, 2.5, 1);
      root.add(s);
      puffs.push({ s, seed: Math.random() * 10, y0: s.position.y });
    }
    updaters.push((dt, t) => {
      for (const p of puffs) {
        const life = ((t * 0.12 + p.seed) % 1);
        p.s.position.y = p.y0 + life * 9;
        p.s.scale.setScalar(2.2 + life * 4.5);
        p.s.material.opacity = 0.3 * (1 - life);
      }
    });
  }

  barrel(-9, 13, true);
  barrel(9.5, -20, true);
  barrel(-4.5, -41, true);
  barrel(13, 28, false);
  barrel(-15, -7, false);
  smokeColumn(-30, -60, 3);
  smokeColumn(26, -74, 3);

  // fountain / broken monument in the square
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 0.6, 24), matStone);
    base.position.set(0, 0.3, 4);
    base.castShadow = true; base.receiveShadow = true;
    root.add(base);
    addCollider(0, 4, 5.4, 5.4);
    blockers.push(base);
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.6, 1.1), matStone);
    col.position.set(0, 1.6, 4);
    col.rotation.z = 0.16;
    col.castShadow = true;
    root.add(col);
    const top = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9), matStone);
    top.position.set(0.9, 3.6, 3.7);
    top.castShadow = true;
    root.add(top);
    addCover(-3.4, 4, -1, 0);
    addCover(3.4, 4, 1, 0);
  }

  // rubble piles
  {
    const r = rng(77);
    for (let i = 0; i < 40; i++) {
      const s = 0.2 + r() * 0.9;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), r() > 0.5 ? matPlasterDark : matStone);
      const x = (r() - 0.5) * 90;
      const z = 40 - r() * 100;
      if (Math.abs(x) < 4 && Math.abs(z + 37) < 10) continue;
      m.position.set(x, s * 0.35, z);
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
    }
  }

  // street lamps
  function lamp(x, z, lit = false) {
    addBox({ w: 0.16, h: 5.2, d: 0.16, x, y: 2.6, z, mat: matMetal, collide: false });
    addBox({ w: 1.2, h: 0.12, d: 0.12, x: x + 0.5, y: 5.1, z, mat: matMetal });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.3), lit ? new THREE.MeshStandardMaterial({ color: 0xffcf8a, emissive: 0xffb45a, emissiveIntensity: 2 }) : matMetal);
    head.position.set(x + 1.0, 5.0, z);
    root.add(head);
    if (lit) {
      const l = new THREE.PointLight(0xffb45a, 5, 14, 2);
      l.position.set(x + 1.0, 4.8, z);
      root.add(l);
    }
  }
  lamp(-7.5, 32, false);
  lamp(7.5, 8, true);
  lamp(-7.5, -21, false);

  // bridge flag marker
  {
    addBox({ w: 0.12, h: 4.6, d: 0.12, x: 3.4, y: 2.3, z: -37, mat: matMetal });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x8f2f24, roughness: 0.9, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.95, 6, 1), flagMat);
    flag.position.set(4.3, 4.1, -37);
    root.add(flag);
    const basePos = flag.geometry.attributes.position.array.slice();
    updaters.push((dt, t) => {
      const pos = flag.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = basePos[i * 3];
        pos.setZ(i, Math.sin(t * 4 + x * 3) * 0.12 * (x + 0.85));
      }
      pos.needsUpdate = true;
    });
  }

  /* ---------- tank enkazı ---------- */
  {
    const grp = new THREE.Group();
    grp.position.set(-13, 0, -41);
    grp.rotation.y = 0.65;
    root.add(grp);

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x4a4f42, roughness: 0.85, metalness: 0.3 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 6.4), hullMat);
    hull.position.y = 0.95;
    hull.castShadow = true;
    hull.receiveShadow = true;
    grp.add(hull);

    for (const side of [-1, 1]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.25, 6.8), matMetal);
      track.position.set(side * 1.85, 0.68, 0);
      track.castShadow = true;
      grp.add(track);
    }

    const turret = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.9, 2.9), hullMat);
    turret.position.set(0.1, 1.9, 0.4);
    turret.rotation.y = -0.35;
    turret.castShadow = true;
    grp.add(turret);

    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.4, 10), matMetal);
    gun.rotation.x = Math.PI / 2 - 0.12;
    gun.rotation.y = -0.35;
    gun.position.set(1.4, 2.05, -1.6);
    gun.castShadow = true;
    grp.add(gun);

    const scorch = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 20),
      new THREE.MeshStandardMaterial({ color: 0x1a1712, roughness: 1, transparent: true, opacity: 0.65 })
    );
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.035;
    grp.add(scorch);

    addCollider(-13, -41, 8, 8);
  }

  /* ---------- havada uçuşan toz ---------- */
  {
    const n = 260;
    const pos = new Float32Array(n * 3);
    const r = rng(5);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (r() - 0.5) * 80;
      pos[i * 3 + 1] = 0.5 + r() * 7;
      pos[i * 3 + 2] = (r() - 0.5) * 80;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0xffe6b8, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const motes = new THREE.Points(g, m);
    root.add(motes);
    updaters.push((dt, t) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i) + (Math.sin(t * 0.3 + i) * 0.15 + 0.1) * dt;
        let y = p.getY(i) + Math.sin(t * 0.5 + i * 1.7) * 0.1 * dt;
        let z = p.getZ(i) + Math.cos(t * 0.27 + i) * 0.15 * dt;
        if (x > 40) x = -40;
        if (y > 7.5) y = 0.5;
        if (z > 40) z = -40;
        p.setXYZ(i, x, y, z);
      }
      p.needsUpdate = true;
    });
  }

  /* ---------- zone rings ---------- */
  function zoneRing(cx, cz, radius, color) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.22, radius, 72),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.04, cz);
    root.add(ring);
    updaters.push((dt, t) => {
      ring.material.opacity = 0.18 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.2));
    });
    return ring;
  }

  const squareRing = zoneRing(0, -4, 14, 0xd9a441);
  const bridgeRing = zoneRing(0, -37, 7, 0xc8432f);

  /* ---------- result ---------- */
  scene.add(root);

  return {
    root,
    colliders,
    blockers,
    coverSpots,
    updaters,
    fireLights,
    squareRing,
    bridgeRing,
    zones: {
      square: { center: new THREE.Vector3(0, 0, -4), radius: 14 },
      bridge: { center: new THREE.Vector3(0, 0, -37), radius: 7 },
    },
    enemyPosts: {
      square: [
        new THREE.Vector3(-4.5, 0, -4.2),
        new THREE.Vector3(5.5, 0, -4.4),
        new THREE.Vector3(-10.5, 0, -10),
        new THREE.Vector3(11.5, 0, -12),
      ],
      bridge: [
        new THREE.Vector3(-4.6, 0, -28.6),
        new THREE.Vector3(4.6, 0, -28.6),
        new THREE.Vector3(1.5, 0, -35),
        new THREE.Vector3(-3.5, 0, -44),
        new THREE.Vector3(4.2, 0, -45),
        new THREE.Vector3(-0.5, 0, -49),
      ],
    },
    playerSpawn: new THREE.Vector3(0, 0, 46),
    allySpawns: [
      new THREE.Vector3(-2.6, 0, 48.5),
      new THREE.Vector3(2.6, 0, 48.5),
      new THREE.Vector3(0.4, 0, 50.5),
    ],
    bounds: { minX: -58, maxX: 58, minZ: -56, maxZ: 55 },
    applyEnv,
    get exposure() { return envExposure; },
    update(dt, t, camPos) {
      for (const u of updaters) u(dt, t);
      updateEnv(dt, t, camPos);
    },
  };
}

// Procedural Three.js weather & season atmosphere system for the plush-figure stage.
// Uses InstancedMesh and Points with zero per-frame allocations and smooth light transitions.
import * as THREE from "three";

export const SEASONS = ["spring", "summer", "autumn", "winter"];
export const WEATHERS = ["sunny", "rainy", "snowy", "windy", "stormy"];

// Lighting + palette presets per season (base mood before weather modifiers).
const SEASON_PRESETS = {
  spring: {
    hemiSky: 0xfff2f6,
    hemiGround: 0x3f4c45,
    hemiInt: 0.96,
    keyColor: 0xfff5ec,
    keyInt: 1.72,
    rimColor: 0xc2d4ff,
    rimInt: 1.0,
    fillColor: 0xffdce6,
    fillInt: 0.44,
    groundColor: 0x7bc496,
    groundOpacity: 0.2,
    particleColors: [0xffb7cf, 0xffd5e3, 0xfff0f5, 0xf79bb8],
    particleScale: [0.055, 0.032, 0.012],
    particleMode: "petal",
  },
  summer: {
    hemiSky: 0xfff8e6,
    hemiGround: 0x4b4636,
    hemiInt: 1.02,
    keyColor: 0xffecc9,
    keyInt: 1.92,
    rimColor: 0x9fd0ff,
    rimInt: 0.95,
    fillColor: 0xffd8a8,
    fillInt: 0.48,
    groundColor: 0xc8b560,
    groundOpacity: 0.17,
    particleColors: [0xfff0a8, 0xffe082, 0xfff9db, 0xffcc66],
    particleScale: [0.028, 0.028, 0.028],
    particleMode: "mote",
  },
  autumn: {
    hemiSky: 0xffead6,
    hemiGround: 0x46363c,
    hemiInt: 0.92,
    keyColor: 0xffd2a1,
    keyInt: 1.75,
    rimColor: 0xb7a0e8,
    rimInt: 1.05,
    fillColor: 0xffb982,
    fillInt: 0.46,
    groundColor: 0xc9733c,
    groundOpacity: 0.22,
    particleColors: [0xe66a2c, 0xf2a03d, 0xc93b2b, 0xedb847],
    particleScale: [0.068, 0.044, 0.014],
    particleMode: "leaf",
  },
  winter: {
    hemiSky: 0xe6f2ff,
    hemiGround: 0x323b52,
    hemiInt: 0.95,
    keyColor: 0xebf4ff,
    keyInt: 1.62,
    rimColor: 0x96c2ff,
    rimInt: 1.18,
    fillColor: 0xc9dcff,
    fillInt: 0.42,
    groundColor: 0xd8ecff,
    groundOpacity: 0.28,
    particleColors: [0xffffff, 0xd8f0ff, 0xc2e2ff, 0xeef7ff],
    particleScale: [0.026, 0.026, 0.026],
    particleMode: "frost",
  },
};

// Weather modifiers applied on top of the active season preset.
const WEATHER_MODIFIERS = {
  sunny: {
    keyMul: 1.12,
    hemiMul: 1.05,
    rimMul: 0.95,
    envInt: 0.74,
    exposure: 1.1,
    sunAlpha: 1,
    cloudAlpha: 0,
    cloudColor: 0xf4f6fb,
    windStrength: 0.12,
    tintColor: 0xfff5e0,
    tintAmount: 0.14,
  },
  rainy: {
    keyMul: 0.66,
    hemiMul: 0.84,
    rimMul: 1.15,
    envInt: 0.56,
    exposure: 0.98,
    sunAlpha: 0,
    cloudAlpha: 0.92,
    cloudColor: 0x6f7d99,
    windStrength: 0.38,
    tintColor: 0x7ea2d6,
    tintAmount: 0.3,
  },
  snowy: {
    keyMul: 0.84,
    hemiMul: 1.02,
    rimMul: 1.12,
    envInt: 0.68,
    exposure: 1.05,
    sunAlpha: 0,
    cloudAlpha: 0.78,
    cloudColor: 0xc8d4e8,
    windStrength: 0.25,
    tintColor: 0xcbe2ff,
    tintAmount: 0.28,
  },
  windy: {
    keyMul: 0.95,
    hemiMul: 0.96,
    rimMul: 1.08,
    envInt: 0.66,
    exposure: 1.04,
    sunAlpha: 0.35,
    cloudAlpha: 0.52,
    cloudColor: 0xb8c5db,
    windStrength: 1.0,
    tintColor: 0xd0e2f7,
    tintAmount: 0.12,
  },
  stormy: {
    keyMul: 0.46,
    hemiMul: 0.66,
    rimMul: 1.32,
    envInt: 0.44,
    exposure: 0.9,
    sunAlpha: 0,
    cloudAlpha: 1,
    cloudColor: 0x3b4257,
    windStrength: 1.15,
    tintColor: 0x566c9c,
    tintAmount: 0.45,
  },
};

// Self-check: every season and weather must have a preset.
for (const s of SEASONS) {
  if (!SEASON_PRESETS[s]) throw new Error(`weather: missing season preset ${s}`);
}
for (const w of WEATHERS) {
  if (!WEATHER_MODIFIERS[w]) throw new Error(`weather: missing weather modifier ${w}`);
}

function makeRadialTexture(size, stops) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSunRayTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  const gradY = g.createLinearGradient(0, 0, 0, 256);
  gradY.addColorStop(0, "rgba(255, 240, 196, 0.36)");
  gradY.addColorStop(0.55, "rgba(255, 236, 180, 0.14)");
  gradY.addColorStop(1, "rgba(255, 236, 180, 0)");
  g.fillStyle = gradY;
  g.fillRect(0, 0, 64, 256);

  // Soften left/right edges with destination-in horizontal gradient
  g.globalCompositeOperation = "destination-in";
  const gradX = g.createLinearGradient(0, 0, 64, 0);
  gradX.addColorStop(0, "rgba(255,255,255,0)");
  gradX.addColorStop(0.5, "rgba(255,255,255,1)");
  gradX.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gradX;
  g.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCloudCluster(material, scale = 1) {
  const group = new THREE.Group();
  const puffs = [
    [0, 0, 0, 0.38],
    [-0.3, -0.05, 0.04, 0.29],
    [0.32, -0.04, -0.02, 0.31],
    [-0.14, 0.14, -0.04, 0.28],
    [0.16, 0.12, 0.05, 0.26],
  ];
  const geo = new THREE.SphereGeometry(1, 14, 12);
  for (const [x, y, z, r] of puffs) {
    const puff = new THREE.Mesh(geo, material);
    puff.position.set(x, y, z);
    puff.scale.set(r * 1.15, r * 0.84, r * 0.9);
    group.add(puff);
  }
  group.scale.setScalar(scale);
  return { group, geo };
}

function buildSpringProps() {
  const group = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5fa66c, roughness: 0.88 });
  const petalColors = [0xffb7cf, 0xffd5e5, 0xfff2a6, 0xd8c2ff];
  const centerMat = new THREE.MeshStandardMaterial({ color: 0xffd15c, roughness: 0.7 });
  const bladeGeo = new THREE.ConeGeometry(0.032, 0.16, 5);
  const petalGeo = new THREE.SphereGeometry(0.036, 8, 6);
  const centerGeo = new THREE.SphereGeometry(0.024, 8, 6);

  const clusters = [
    [-2.45, 0, 0.25],
    [-2.15, 0, -0.45],
    [2.45, 0, 0.18],
    [2.18, 0, -0.48],
  ];

  clusters.forEach(([cx, cy, cz], idx) => {
    const tuft = new THREE.Group();
    tuft.position.set(cx, cy, cz);

    for (let b = 0; b < 5; b++) {
      const blade = new THREE.Mesh(bladeGeo, stemMat);
      const a = (b / 5) * Math.PI * 2 + idx;
      blade.position.set(Math.cos(a) * 0.06, 0.07, Math.sin(a) * 0.06);
      blade.rotation.set(Math.sin(a) * 0.22, a, -Math.cos(a) * 0.22);
      tuft.add(blade);
    }

    const petalMat = new THREE.MeshStandardMaterial({
      color: petalColors[idx % petalColors.length],
      roughness: 0.75,
    });
    const flower = new THREE.Group();
    flower.position.set(0.03, 0.15, 0.02);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.scale.set(1, 0.45, 1);
      petal.position.set(Math.cos(a) * 0.042, 0, Math.sin(a) * 0.042);
      flower.add(petal);
    }
    const center = new THREE.Mesh(centerGeo, centerMat);
    center.position.y = 0.012;
    flower.add(center);
    tuft.add(flower);

    group.add(tuft);
  });

  return group;
}

function buildSummerProps() {
  const group = new THREE.Group();
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ca35a, roughness: 0.85 });
  const sunPetalMat = new THREE.MeshStandardMaterial({ color: 0xffcc33, roughness: 0.7 });
  const sunCenterMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1e, roughness: 0.85 });
  const bladeGeo = new THREE.ConeGeometry(0.035, 0.2, 5);
  const stemGeo = new THREE.CylinderGeometry(0.012, 0.015, 0.26, 6);
  const petalGeo = new THREE.SphereGeometry(0.034, 8, 6);
  const centerGeo = new THREE.SphereGeometry(0.042, 10, 8);

  const spots = [
    [-2.5, 0, 0.15, 1.0],
    [-2.18, 0, -0.5, 0.85],
    [2.52, 0, 0.22, 1.05],
    [2.16, 0, -0.46, 0.82],
  ];

  spots.forEach(([sx, sy, sz, sc], idx) => {
    const patch = new THREE.Group();
    patch.position.set(sx, sy, sz);
    patch.scale.setScalar(sc);

    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2 + idx;
      const blade = new THREE.Mesh(bladeGeo, grassMat);
      blade.position.set(Math.cos(a) * 0.07, 0.09, Math.sin(a) * 0.07);
      blade.rotation.set(Math.sin(a) * 0.28, a, -Math.cos(a) * 0.28);
      patch.add(blade);
    }

    const stem = new THREE.Mesh(stemGeo, grassMat);
    stem.position.set(0, 0.13, 0);
    patch.add(stem);

    const head = new THREE.Group();
    head.position.set(0, 0.27, 0.02);
    head.rotation.x = 0.45;
    for (let p = 0; p < 7; p++) {
      const a = (p / 7) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, sunPetalMat);
      petal.scale.set(1.1, 0.4, 0.7);
      petal.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0);
      petal.rotation.z = a;
      head.add(petal);
    }
    const center = new THREE.Mesh(centerGeo, sunCenterMat);
    center.scale.set(1, 1, 0.55);
    head.add(center);
    patch.add(head);

    group.add(patch);
  });

  return group;
}

function buildAutumnProps() {
  const group = new THREE.Group();
  const leafGeo = new THREE.CircleGeometry(0.065, 6);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const count = 24;
  const fallen = new THREE.InstancedMesh(leafGeo, leafMat, count);
  const dummy = new THREE.Object3D();
  const palette = [0xe66a2c, 0xf2a03d, 0xc93b2b, 0xd98a2b, 0xedb847];
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const angle = (i * 1.618033) % (Math.PI * 2);
    const radius = 1.9 + (i % 5) * 0.26;
    const x = side * (1.8 + ((i * 0.37) % 1.25));
    const z = Math.sin(angle) * (0.65 + (radius - 1.9) * 0.35);
    dummy.position.set(x, 0.014 + (i % 3) * 0.002, z);
    dummy.rotation.set(-Math.PI / 2, 0, angle);
    const sc = 0.75 + (i % 4) * 0.22;
    dummy.scale.set(sc * 1.2, sc * 0.82, 1);
    dummy.updateMatrix();
    fallen.setMatrixAt(i, dummy.matrix);
    color.setHex(palette[i % palette.length]);
    fallen.setColorAt(i, color);
  }
  fallen.instanceMatrix.needsUpdate = true;
  if (fallen.instanceColor) fallen.instanceColor.needsUpdate = true;
  group.add(fallen);

  // Cute plush autumn mushrooms on the outer corners
  const capMat = new THREE.MeshStandardMaterial({ color: 0xc94a38, roughness: 0.75 });
  const spotMat = new THREE.MeshStandardMaterial({ color: 0xfff2e0, roughness: 0.85 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xebd9c0, roughness: 0.9 });
  const capGeo = new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const mStemGeo = new THREE.CylinderGeometry(0.036, 0.048, 0.12, 10);
  const spotGeo = new THREE.SphereGeometry(0.018, 8, 6);

  for (const [mx, mz, sc] of [
    [-2.48, 0.2, 1.0],
    [-2.28, 0.32, 0.68],
    [2.46, 0.16, 0.92],
  ]) {
    const mush = new THREE.Group();
    mush.position.set(mx, 0, mz);
    mush.scale.setScalar(sc);
    const stem = new THREE.Mesh(mStemGeo, stemMat);
    stem.position.y = 0.06;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.1;
    mush.add(stem, cap);
    for (let s = 0; s < 3; s++) {
      const a = s * 2.1 + 0.5;
      const dot = new THREE.Mesh(spotGeo, spotMat);
      dot.position.set(Math.cos(a) * 0.072, 0.155, Math.sin(a) * 0.072);
      mush.add(dot);
    }
    group.add(mush);
  }

  return group;
}

function buildWinterProps() {
  const group = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xeaf4ff,
    roughness: 0.86,
    metalness: 0.02,
  });
  const moundGeo = new THREE.SphereGeometry(0.45, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);

  const mounds = [
    [-2.55, 0, 0.15, 1.15, 0.42, 0.9],
    [-2.18, 0, -0.52, 0.85, 0.32, 0.78],
    [2.52, 0, 0.18, 1.1, 0.4, 0.88],
    [2.16, 0, -0.48, 0.82, 0.3, 0.72],
  ];
  for (const [x, y, z, sx, sy, sz] of mounds) {
    const m = new THREE.Mesh(moundGeo, snowMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.receiveShadow = true;
    group.add(m);
  }

  // Tiny frosted pine tree on each outer edge
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x3b6e6c, roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4c38, roughness: 0.9 });
  const coneGeo = new THREE.ConeGeometry(0.16, 0.28, 7);
  const trunkGeo = new THREE.CylinderGeometry(0.03, 0.035, 0.12, 7);

  for (const [px, pz, sc] of [
    [-2.62, -0.32, 0.95],
    [2.6, -0.28, 0.88],
  ]) {
    const tree = new THREE.Group();
    tree.position.set(px, 0, pz);
    tree.scale.setScalar(sc);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.06;
    const tier1 = new THREE.Mesh(coneGeo, pineMat);
    tier1.position.y = 0.22;
    const tier2 = new THREE.Mesh(coneGeo, pineMat);
    tier2.position.y = 0.36;
    tier2.scale.setScalar(0.76);
    const cap = new THREE.Mesh(coneGeo, snowMat);
    cap.position.y = 0.45;
    cap.scale.set(0.46, 0.36, 0.46);
    tree.add(trunk, tier1, tier2, cap);
    group.add(tree);
  }

  return group;
}

export function createWeatherSystem({
  scene,
  renderer,
  lights,
  reducedMotion = false,
}) {
  const root = new THREE.Group();
  root.name = "weather-atmosphere";
  scene.add(root);

  let currentSeason = "spring";
  let currentWeather = "sunny";
  let windStrength = WEATHER_MODIFIERS.sunny.windStrength;

  // Scratch objects reused every frame (zero per-frame allocations)
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const targetKeyColor = new THREE.Color();
  const targetRimColor = new THREE.Color();
  const targetFillColor = new THREE.Color();
  const targetGroundColor = new THREE.Color();
  const targetCloudColor = new THREE.Color();
  const tintColor = new THREE.Color();
  const lightningColor = new THREE.Color(0xdbe8ff);

  // --- 1. Ground seasonal glow / frost disc ---
  const groundTex = makeRadialTexture(128, [
    [0, "rgba(255,255,255,0.92)"],
    [0.55, "rgba(255,255,255,0.42)"],
    [1, "rgba(255,255,255,0)"],
  ]);
  const groundDiscMat = new THREE.MeshBasicMaterial({
    color: SEASON_PRESETS.spring.groundColor,
    map: groundTex,
    transparent: true,
    opacity: SEASON_PRESETS.spring.groundOpacity,
    depthWrite: false,
  });
  const groundDisc = new THREE.Mesh(new THREE.CircleGeometry(3.7, 32), groundDiscMat);
  groundDisc.rotation.x = -Math.PI / 2;
  groundDisc.position.set(0, 0.005, -0.05);
  root.add(groundDisc);

  // --- 2. Seasonal edge props ---
  const seasonPropGroups = {
    spring: buildSpringProps(),
    summer: buildSummerProps(),
    autumn: buildAutumnProps(),
    winter: buildWinterProps(),
  };
  const seasonScales = { spring: 1, summer: 0, autumn: 0, winter: 0 };
  for (const [key, grp] of Object.entries(seasonPropGroups)) {
    grp.visible = key === currentSeason;
    root.add(grp);
  }

  // --- 3. Sun orb + soft volumetric rays ---
  const sunGroup = new THREE.Group();
  sunGroup.position.set(2.35, 2.55, -2.3);
  root.add(sunGroup);

  const sunTex = makeRadialTexture(128, [
    [0, "rgba(255, 252, 232, 1)"],
    [0.26, "rgba(255, 236, 175, 0.92)"],
    [0.58, "rgba(255, 214, 130, 0.32)"],
    [1, "rgba(255, 200, 110, 0)"],
  ]);
  const sunMat = new THREE.SpriteMaterial({
    map: sunTex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sunSprite = new THREE.Sprite(sunMat);
  sunSprite.scale.set(1.55, 1.55, 1);
  sunGroup.add(sunSprite);

  const rayTex = makeSunRayTexture();
  const rayGeo = new THREE.PlaneGeometry(0.95, 3.8);
  const rayMats = [];
  const rays = [];
  for (let i = 0; i < 3; i++) {
    const rm = new THREE.MeshBasicMaterial({
      map: rayTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ray = new THREE.Mesh(rayGeo, rm);
    ray.position.set(-0.65 - i * 0.55, -1.25, 0.1 + i * 0.05);
    ray.rotation.z = -0.58 - i * 0.09;
    sunGroup.add(ray);
    rayMats.push(rm);
    rays.push(ray);
  }

  // --- 4. Stylized 3D plush clouds ---
  const cloudGroup = new THREE.Group();
  root.add(cloudGroup);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xb8c5db,
    roughness: 0.94,
    metalness: 0,
    transparent: true,
    opacity: 0,
  });
  const cloudConfigs = [
    { x: -2.05, y: 2.74, z: -1.85, scale: 0.92, speed: 0.09 },
    { x: -0.15, y: 2.9, z: -2.05, scale: 1.08, speed: 0.07 },
    { x: 1.85, y: 2.7, z: -1.78, scale: 0.88, speed: 0.1 },
    { x: 3.4, y: 2.84, z: -2.15, scale: 0.82, speed: 0.08 },
  ];
  const clouds = cloudConfigs.map((cfg) => {
    const built = buildCloudCluster(cloudMat, cfg.scale);
    built.group.position.set(cfg.x, cfg.y, cfg.z);
    cloudGroup.add(built.group);
    return { ...cfg, group: built.group, baseY: cfg.y };
  });

  // --- 5. Rain streaks (InstancedMesh) + floor ripples (InstancedMesh) ---
  const RAIN_COUNT = 160;
  const rainGeo = new THREE.BoxGeometry(0.011, 0.26, 0.011);
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xaad2ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  root.add(rainMesh);

  const rainPos = new Float32Array(RAIN_COUNT * 3);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 8.2;
    rainPos[i * 3 + 1] = Math.random() * 3.6;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 3.0;
    rainSpeed[i] = 4.6 + Math.random() * 2.4;
  }

  const RIPPLE_COUNT = 22;
  const rippleGeo = new THREE.RingGeometry(0.04, 0.064, 16);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xb8dcff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT);
  rippleMesh.frustumCulled = false;
  rippleMesh.visible = false;
  root.add(rippleMesh);

  const rippleData = new Float32Array(RIPPLE_COUNT * 4); // x, z, phase, speed
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    rippleData[i * 4] = (Math.random() - 0.5) * 6.2;
    rippleData[i * 4 + 1] = (Math.random() - 0.5) * 2.2;
    rippleData[i * 4 + 2] = Math.random();
    rippleData[i * 4 + 3] = 0.75 + Math.random() * 0.6;
  }

  // --- 6. Snowflakes (Points with soft procedural radial texture) ---
  const SNOW_COUNT = 210;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowSeeds = new Float32Array(SNOW_COUNT * 2); // speed, phase
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPositions[i * 3] = (Math.random() - 0.5) * 8.2;
    snowPositions[i * 3 + 1] = Math.random() * 3.5;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 3.2;
    snowSeeds[i * 2] = 0.42 + Math.random() * 0.48;
    snowSeeds[i * 2 + 1] = Math.random() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPositions, 3));
  const snowTex = makeRadialTexture(64, [
    [0, "rgba(255,255,255,1)"],
    [0.45, "rgba(235,246,255,0.85)"],
    [1, "rgba(220,240,255,0)"],
  ]);
  const snowMat = new THREE.PointsMaterial({
    map: snowTex,
    color: 0xffffff,
    size: 0.085,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  root.add(snowPoints);

  // --- 7. Wind streaks (InstancedMesh) ---
  const WIND_COUNT = 26;
  const windGeo = new THREE.PlaneGeometry(0.75, 0.022);
  const windTex = makeRadialTexture(64, [
    [0, "rgba(255,255,255,0.8)"],
    [0.5, "rgba(230,242,255,0.35)"],
    [1, "rgba(230,242,255,0)"],
  ]);
  const windMat = new THREE.MeshBasicMaterial({
    map: windTex,
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const windMesh = new THREE.InstancedMesh(windGeo, windMat, WIND_COUNT);
  windMesh.frustumCulled = false;
  windMesh.visible = false;
  root.add(windMesh);

  const windData = new Float32Array(WIND_COUNT * 4); // x, y, z, speed
  for (let i = 0; i < WIND_COUNT; i++) {
    windData[i * 4] = (Math.random() - 0.5) * 9.0;
    windData[i * 4 + 1] = 0.35 + Math.random() * 2.55;
    windData[i * 4 + 2] = (Math.random() - 0.5) * 2.6;
    windData[i * 4 + 3] = 3.2 + Math.random() * 2.2;
  }

  // --- 8. Seasonal particles (petals / sun motes / autumn leaves / winter frost) ---
  const SEASON_PARTICLE_COUNT = 54;
  const particleGeo = new THREE.BoxGeometry(1, 1, 1);
  const particleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.05,
    transparent: true,
    opacity: 0.88,
  });
  const seasonParticles = new THREE.InstancedMesh(
    particleGeo,
    particleMat,
    SEASON_PARTICLE_COUNT,
  );
  seasonParticles.frustumCulled = false;
  root.add(seasonParticles);

  const spPos = new Float32Array(SEASON_PARTICLE_COUNT * 3);
  const spMeta = new Float32Array(SEASON_PARTICLE_COUNT * 4); // speed, phase, rotSpeed, scale
  for (let i = 0; i < SEASON_PARTICLE_COUNT; i++) {
    spPos[i * 3] = (Math.random() - 0.5) * 7.8;
    spPos[i * 3 + 1] = 0.2 + Math.random() * 3.1;
    spPos[i * 3 + 2] = (Math.random() - 0.5) * 2.8;
    spMeta[i * 4] = 0.32 + Math.random() * 0.42;
    spMeta[i * 4 + 1] = Math.random() * Math.PI * 2;
    spMeta[i * 4 + 2] = (Math.random() - 0.5) * 3.2;
    spMeta[i * 4 + 3] = 0.7 + Math.random() * 0.65;
  }

  function applySeasonParticleColors(season) {
    const preset = SEASON_PRESETS[season];
    for (let i = 0; i < SEASON_PARTICLE_COUNT; i++) {
      tmpColor.setHex(preset.particleColors[i % preset.particleColors.length]);
      seasonParticles.setColorAt(i, tmpColor);
    }
    if (seasonParticles.instanceColor) {
      seasonParticles.instanceColor.needsUpdate = true;
    }
  }
  applySeasonParticleColors(currentSeason);

  // Lightning state for stormy weather
  let nextLightningAt = 3.2;
  let lightningFlash = 0;

  // Smoothed visual weights
  let sunOpacity = 1;
  let cloudOpacity = 0;
  let rainOpacity = 0;
  let snowOpacity = 0;
  let windOpacity = 0;

  function setAtmosphere(season, weather) {
    const nextSeason = SEASONS.includes(season) ? season : currentSeason;
    const nextWeather = WEATHERS.includes(weather) ? weather : currentWeather;
    if (nextSeason !== currentSeason) {
      currentSeason = nextSeason;
      applySeasonParticleColors(currentSeason);
    }
    if (nextWeather !== currentWeather) {
      currentWeather = nextWeather;
    }
  }

  function update(elapsed, delta) {
    const dt = Math.min(delta, 0.05);
    const sp = SEASON_PRESETS[currentSeason];
    const wm = WEATHER_MODIFIERS[currentWeather];
    const motionDt = reducedMotion ? 0 : dt;

    // 1. Smoothly damp wind strength & weather visibility weights
    windStrength = THREE.MathUtils.damp(windStrength, wm.windStrength, 3.5, dt);
    sunOpacity = THREE.MathUtils.damp(sunOpacity, wm.sunAlpha, 3.5, dt);
    cloudOpacity = THREE.MathUtils.damp(cloudOpacity, wm.cloudAlpha, 3.5, dt);

    const isRain = currentWeather === "rainy" || currentWeather === "stormy";
    const isSnow = currentWeather === "snowy";
    const isWind = currentWeather === "windy" || currentWeather === "stormy";

    rainOpacity = THREE.MathUtils.damp(
      rainOpacity,
      currentWeather === "stormy" ? 0.68 : isRain ? 0.52 : 0,
      4.5,
      dt,
    );
    snowOpacity = THREE.MathUtils.damp(snowOpacity, isSnow ? 0.92 : 0, 4.0, dt);
    windOpacity = THREE.MathUtils.damp(
      windOpacity,
      currentWeather === "windy" ? 0.42 : currentWeather === "stormy" ? 0.3 : 0,
      4.0,
      dt,
    );

    // 2. Storm lightning flash (disabled under prefers-reduced-motion)
    if (currentWeather === "stormy" && !reducedMotion) {
      if (elapsed >= nextLightningAt) {
        lightningFlash = 1.0;
        nextLightningAt = elapsed + 4.2 + Math.random() * 4.5;
      }
      lightningFlash = Math.max(0, lightningFlash - dt * 5.2);
    } else {
      lightningFlash = THREE.MathUtils.damp(lightningFlash, 0, 8, dt);
    }
    const flashBoost =
      lightningFlash > 0.55
        ? 1.0
        : lightningFlash > 0.25 && lightningFlash < 0.42
          ? 0.65
          : lightningFlash * 0.4;

    // 3. Smooth lighting + exposure transitions
    tintColor.setHex(wm.tintColor);
    targetHemiSky.setHex(sp.hemiSky).lerp(tintColor, wm.tintAmount);
    targetHemiGround.setHex(sp.hemiGround);
    targetKeyColor.setHex(sp.keyColor).lerp(tintColor, wm.tintAmount * 0.7);
    targetRimColor.setHex(sp.rimColor).lerp(tintColor, wm.tintAmount * 0.5);
    targetFillColor.setHex(sp.fillColor);

    if (flashBoost > 0.01) {
      targetKeyColor.lerp(lightningColor, Math.min(1, flashBoost * 0.85));
      targetRimColor.lerp(lightningColor, Math.min(1, flashBoost * 0.9));
    }

    const lerpRate = 1 - Math.exp(-3.2 * dt);
    lights.hemi.color.lerp(targetHemiSky, lerpRate);
    lights.hemi.groundColor.lerp(targetHemiGround, lerpRate);
    lights.hemi.intensity = THREE.MathUtils.damp(
      lights.hemi.intensity,
      sp.hemiInt * wm.hemiMul + flashBoost * 0.65,
      4,
      dt,
    );

    lights.key.color.lerp(targetKeyColor, lerpRate);
    lights.key.intensity = THREE.MathUtils.damp(
      lights.key.intensity,
      sp.keyInt * wm.keyMul + flashBoost * 2.6,
      5,
      dt,
    );

    lights.rim.color.lerp(targetRimColor, lerpRate);
    lights.rim.intensity = THREE.MathUtils.damp(
      lights.rim.intensity,
      sp.rimInt * wm.rimMul + flashBoost * 1.8,
      5,
      dt,
    );

    lights.warmFill.color.lerp(targetFillColor, lerpRate);
    lights.warmFill.intensity = THREE.MathUtils.damp(
      lights.warmFill.intensity,
      sp.fillInt * wm.hemiMul,
      4,
      dt,
    );

    scene.environmentIntensity = THREE.MathUtils.damp(
      scene.environmentIntensity,
      wm.envInt + flashBoost * 0.25,
      3.5,
      dt,
    );
    renderer.toneMappingExposure = THREE.MathUtils.damp(
      renderer.toneMappingExposure,
      wm.exposure + flashBoost * 0.22,
      4,
      dt,
    );

    // 4. Ground disc tint (snowy overlays white frost; rainy darkens slightly)
    targetGroundColor.setHex(sp.groundColor);
    let targetGroundOp = sp.groundOpacity;
    if (isSnow) {
      targetGroundColor.lerp(lightningColor, 0.72);
      targetGroundOp = Math.max(targetGroundOp, 0.32);
    } else if (isRain) {
      targetGroundColor.lerp(tintColor, 0.45);
      targetGroundOp = Math.max(targetGroundOp, 0.22);
    }
    groundDiscMat.color.lerp(targetGroundColor, lerpRate);
    groundDiscMat.opacity = THREE.MathUtils.damp(
      groundDiscMat.opacity,
      targetGroundOp,
      3.5,
      dt,
    );

    // 5. Seasonal ground props smooth scale in/out
    for (const key of SEASONS) {
      const targetScale = key === currentSeason ? 1 : 0;
      seasonScales[key] = THREE.MathUtils.damp(seasonScales[key], targetScale, 7, dt);
      const grp = seasonPropGroups[key];
      if (seasonScales[key] < 0.01 && targetScale === 0) {
        grp.visible = false;
      } else {
        grp.visible = true;
        grp.scale.setScalar(Math.max(0.001, seasonScales[key]));
        // Gentle wind sway on flora
        if (!reducedMotion && (key === "spring" || key === "summer")) {
          grp.rotation.z = Math.sin(elapsed * (1.8 + windStrength * 3.5)) * (0.015 + windStrength * 0.04);
        }
      }
    }

    // 6. Sun + rays
    sunGroup.visible = sunOpacity > 0.01;
    if (sunGroup.visible) {
      const pulse = reducedMotion ? 1 : 1 + Math.sin(elapsed * 1.4) * 0.05;
      sunSprite.scale.setScalar(1.55 * pulse);
      sunMat.opacity = sunOpacity * 0.92;
      for (let i = 0; i < rayMats.length; i++) {
        const wave = reducedMotion ? 1 : 0.75 + Math.sin(elapsed * 0.9 + i * 1.7) * 0.25;
        rayMats[i].opacity = sunOpacity * 0.22 * wave;
      }
    }

    // 7. Clouds
    cloudGroup.visible = cloudOpacity > 0.01;
    if (cloudGroup.visible) {
      targetCloudColor.setHex(wm.cloudColor);
      if (flashBoost > 0.05) {
        targetCloudColor.lerp(lightningColor, Math.min(0.7, flashBoost * 0.6));
      }
      cloudMat.color.lerp(targetCloudColor, lerpRate);
      cloudMat.opacity = cloudOpacity * 0.9;
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.group.position.x += motionDt * c.speed * (1 + windStrength * 2.4);
        if (c.group.position.x > 4.6) c.group.position.x = -4.6;
        c.group.position.y =
          c.baseY + (reducedMotion ? 0 : Math.sin(elapsed * 0.65 + i * 1.4) * 0.045);
      }
    }

    // 8. Rain streaks + puddle ripples
    rainMesh.visible = rainOpacity > 0.01;
    rippleMesh.visible = rainOpacity > 0.01;
    if (rainMesh.visible) {
      rainMat.opacity = rainOpacity;
      rippleMat.opacity = rainOpacity * 0.45;
      const tilt = -(0.12 + windStrength * 0.28);
      const windPushX = (0.8 + windStrength * 2.4) * (currentWeather === "stormy" ? 1.4 : 1);

      for (let i = 0; i < RAIN_COUNT; i++) {
        const idx = i * 3;
        const speed = rainSpeed[i] * (currentWeather === "stormy" ? 1.35 : 1);
        rainPos[idx] += motionDt * windPushX;
        rainPos[idx + 1] -= motionDt * speed;
        if (rainPos[idx + 1] < 0.05) {
          rainPos[idx + 1] = 3.3 + Math.random() * 0.4;
          rainPos[idx] = (Math.random() - 0.5) * 8.2 - windPushX * 0.35;
        }
        if (rainPos[idx] > 4.4) rainPos[idx] -= 8.8;

        dummy.position.set(rainPos[idx], rainPos[idx + 1], rainPos[idx + 2]);
        dummy.rotation.set(0, 0, tilt);
        dummy.scale.set(1, currentWeather === "stormy" ? 1.3 : 1, 1);
        dummy.updateMatrix();
        rainMesh.setMatrixAt(i, dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < RIPPLE_COUNT; i++) {
        const rIdx = i * 4;
        rippleData[rIdx + 2] += motionDt * rippleData[rIdx + 3];
        if (rippleData[rIdx + 2] >= 1) {
          rippleData[rIdx + 2] -= 1;
          rippleData[rIdx] = (Math.random() - 0.5) * 6.2;
          rippleData[rIdx + 1] = (Math.random() - 0.5) * 2.2;
        }
        const p = rippleData[rIdx + 2];
        const sc = 0.25 + p * 2.3;
        dummy.position.set(rippleData[rIdx], 0.011, rippleData[rIdx + 1]);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(sc, sc, 1);
        dummy.updateMatrix();
        rippleMesh.setMatrixAt(i, dummy.matrix);
      }
      rippleMesh.instanceMatrix.needsUpdate = true;
    }

    // 9. Snowflakes
    snowPoints.visible = snowOpacity > 0.01;
    if (snowPoints.visible) {
      snowMat.opacity = snowOpacity;
      const posAttr = snowGeo.attributes.position;
      for (let i = 0; i < SNOW_COUNT; i++) {
        const idx = i * 3;
        const speed = snowSeeds[i * 2];
        const phase = snowSeeds[i * 2 + 1];
        snowPositions[idx] +=
          motionDt * (windStrength * 0.85 + Math.sin(elapsed * 1.3 + phase) * 0.24);
        snowPositions[idx + 1] -= motionDt * speed;
        if (snowPositions[idx + 1] < 0.04) {
          snowPositions[idx + 1] = 3.35 + Math.random() * 0.3;
          snowPositions[idx] = (Math.random() - 0.5) * 8.2;
        }
        if (snowPositions[idx] > 4.3) snowPositions[idx] -= 8.6;
        if (snowPositions[idx] < -4.3) snowPositions[idx] += 8.6;
      }
      posAttr.needsUpdate = true;
    }

    // 10. Wind streaks
    windMesh.visible = windOpacity > 0.01;
    if (windMesh.visible) {
      windMat.opacity = windOpacity;
      for (let i = 0; i < WIND_COUNT; i++) {
        const wIdx = i * 4;
        const spd = windData[wIdx + 3] * (0.7 + windStrength * 0.7);
        windData[wIdx] += motionDt * spd;
        if (windData[wIdx] > 4.8) {
          windData[wIdx] = -4.8;
          windData[wIdx + 1] = 0.35 + Math.random() * 2.55;
        }
        const waveY = reducedMotion ? 0 : Math.sin(elapsed * 4.5 + i) * 0.06;
        dummy.position.set(
          windData[wIdx],
          windData[wIdx + 1] + waveY,
          windData[wIdx + 2],
        );
        dummy.rotation.set(0, 0, Math.cos(elapsed * 4.5 + i) * 0.08);
        dummy.scale.set(0.75 + (i % 4) * 0.25, 1, 1);
        dummy.updateMatrix();
        windMesh.setMatrixAt(i, dummy.matrix);
      }
      windMesh.instanceMatrix.needsUpdate = true;
    }

    // 11. Seasonal ambient particles (petals, motes, leaves, frost)
    const [sx, sy, sz] = sp.particleScale;
    const isMote = sp.particleMode === "mote";
    const particleTargetOp =
      isMote && (isRain || currentWeather === "stormy") ? 0.25 : 0.88;
    particleMat.opacity = THREE.MathUtils.damp(
      particleMat.opacity,
      particleTargetOp,
      3.5,
      dt,
    );

    for (let i = 0; i < SEASON_PARTICLE_COUNT; i++) {
      const idx = i * 3;
      const mIdx = i * 4;
      const speed = spMeta[mIdx];
      const phase = spMeta[mIdx + 1];
      const rotSpeed = spMeta[mIdx + 2];
      const sc = spMeta[mIdx + 3];

      const horizDrift =
        windStrength * (isMote ? 0.75 : 2.15) +
        Math.sin(elapsed * 1.5 + phase) * (isMote ? 0.16 : 0.38);

      spPos[idx] += motionDt * horizDrift;
      if (isMote) {
        spPos[idx + 1] += motionDt * speed * 0.42;
        if (spPos[idx + 1] > 3.25) {
          spPos[idx + 1] = 0.15;
          spPos[idx] = (Math.random() - 0.5) * 7.8;
        }
      } else {
        spPos[idx + 1] -= motionDt * speed * (sp.particleMode === "frost" ? 0.55 : 0.92);
        if (spPos[idx + 1] < 0.06) {
          spPos[idx + 1] = 3.2 + Math.random() * 0.3;
          spPos[idx] = (Math.random() - 0.5) * 7.8;
        }
      }
      if (spPos[idx] > 4.2) spPos[idx] -= 8.4;
      if (spPos[idx] < -4.2) spPos[idx] += 8.4;

      dummy.position.set(spPos[idx], spPos[idx + 1], spPos[idx + 2]);
      if (isMote || sp.particleMode === "frost") {
        const twinkle = reducedMotion ? 1 : 0.65 + Math.sin(elapsed * 3.4 + phase) * 0.35;
        dummy.rotation.set(0, elapsed * 0.6 + phase, 0);
        dummy.scale.set(sx * sc * twinkle, sy * sc * twinkle, sz * sc * twinkle);
      } else {
        dummy.rotation.set(
          elapsed * rotSpeed + phase,
          elapsed * rotSpeed * 0.7,
          Math.sin(elapsed * 2.2 + phase) * 0.8,
        );
        dummy.scale.set(sx * sc, sy * sc, sz * sc);
      }
      dummy.updateMatrix();
      seasonParticles.setMatrixAt(i, dummy.matrix);
    }
    seasonParticles.instanceMatrix.needsUpdate = true;
  }

  // Initial placement so reduced-motion users immediately see particles & props
  update(0, 0.016);

  return {
    setAtmosphere,
    update,
    getWindStrength() {
      return windStrength;
    },
    getState() {
      return { season: currentSeason, weather: currentWeather };
    },
    dispose() {
      scene.remove(root);
      const disposedGeos = new Set();
      const disposedMats = new Set();
      const disposedTex = new Set();
      root.traverse((child) => {
        if (child.geometry && !disposedGeos.has(child.geometry)) {
          disposedGeos.add(child.geometry);
          child.geometry.dispose();
        }
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (!m || disposedMats.has(m)) continue;
            disposedMats.add(m);
            for (const value of Object.values(m)) {
              if (value?.isTexture && !disposedTex.has(value)) {
                disposedTex.add(value);
                value.dispose();
              }
            }
            m.dispose();
          }
        }
      });
    },
  };
}

// Plush-figure stage: two seated characters (userA = flat-cap & glasses,
// userB = fluffy hat & knit scarf) that act out each user's activity status.
// Procedural posing only — no model files, no build step.
import * as THREE from "three";

export const USER_STATUSES = [
  "working",
  "eating",
  "sleeping",
  "reading",
  "coffee",
];

const REDUCED_MOTION = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

const OMER = {
  skin: 0xf2e3ce,
  jacket: 0xa9c3dc,
  pants: 0xcfc2a2,
  scarfBase: "#e9dcb8",
  scarfA: "rgba(196,150,60,0.85)",
  scarfB: "rgba(120,120,130,0.55)",
  capBase: "#b9a894",
  capA: "rgba(150,140,150,0.7)",
  capB: "rgba(214,178,140,0.8)",
  hair: 0x5d4630,
  glass: 0x3c3a45,
};

const SEVGI = {
  skin: 0xf6e7d6,
  coat: 0x2e2b2e,
  mint: 0xbfe0d0,
  scarf: 0xb49fce,
  hat: 0xf4f1ec,
  hair: 0xb08a63,
  cheek: 0xf0a6b4,
  eye: 0x4a2e26,
};

function mat(color, roughness = 0.95) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}

function plaidTexture(base, stripeA, stripeB) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = stripeA;
  for (let i = 0; i < 128; i += 32) {
    g.fillRect(i, 0, 14, 128);
    g.fillRect(0, i, 128, 14);
  }
  g.fillStyle = stripeB;
  for (let i = 16; i < 128; i += 32) {
    g.fillRect(i, 0, 6, 128);
    g.fillRect(0, i, 128, 6);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function letterSpriteTexture(letter) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "rgba(120,110,140,1)";
  g.font = "bold 48px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(letter, 32, 36);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildFigure(kind) {
  const p = kind === "omer" ? OMER : SEVGI;
  const root = new THREE.Group();
  const lean = new THREE.Group(); // slump/lean pivot at the hips
  root.add(lean);

  const torso = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 24, 18),
    mat(kind === "omer" ? p.jacket : p.coat),
  );
  torso.scale.set(1, 0.88, 0.9);
  torso.position.y = 0.62;
  lean.add(torso);

  const legGeo = new THREE.CapsuleGeometry(0.18, 0.34, 4, 10);
  const legMat = mat(kind === "omer" ? p.pants : p.coat);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.rotation.x = Math.PI / 2.15;
    leg.position.set(0.27 * s, 0.2, 0.3);
    lean.add(leg);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), legMat);
    foot.position.set(0.29 * s, 0.16, 0.56);
    lean.add(foot);
  }

  const armGeo = new THREE.CapsuleGeometry(0.14, 0.34, 4, 10);
  const handGeo = new THREE.SphereGeometry(0.16, 16, 12);
  const handMat = mat(p.skin);
  const arms = {};
  for (const [key, s] of [
    ["L", -1],
    ["R", 1],
  ]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.5 * s, 0.98, 0.02);
    const sleeve =
      kind === "sevgi" ? (key === "L" ? p.mint : p.coat) : p.jacket;
    const arm = new THREE.Mesh(armGeo, mat(sleeve));
    arm.position.y = -0.26;
    shoulder.add(arm);
    const hand = new THREE.Mesh(handGeo, handMat);
    hand.position.y = -0.52;
    shoulder.add(hand);
    lean.add(shoulder);
    arms[key] = { shoulder, hand };
  }

  const head = new THREE.Group();
  head.position.y = 1.42;
  lean.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 20), mat(p.skin));
  skull.scale.set(1, 0.96, 0.94);
  head.add(skull);

  const eyeGeo = new THREE.SphereGeometry(0.062, 12, 10);
  const eyeMat = mat(kind === "omer" ? 0x2b2b31 : p.eye, 0.6);
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.17 * s, 0.06, 0.44);
    head.add(eye);
    eyes.push(eye);
  }

  if (kind === "omer") {
    const glassMat = mat(p.glass, 0.5);
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 24), glassMat);
      rim.position.set(0.18 * s, 0.06, 0.45);
      head.add(rim);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.05), mat(p.hair));
      brow.position.set(0.18 * s, 0.28, 0.42);
      brow.rotation.z = -0.15 * s;
      head.add(brow);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 8), glassMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.08, 0.47);
    head.add(bridge);
    for (const s of [-1, 1]) {
      const stache = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), mat(p.hair));
      stache.scale.set(1.5, 0.5, 0.6);
      stache.position.set(0.09 * s, -0.1, 0.45);
      stache.rotation.z = -0.3 * s;
      head.add(stache);
    }
    const capMat = new THREE.MeshStandardMaterial({
      map: plaidTexture(p.capBase, p.capA, p.capB),
      roughness: 0.95,
    });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.52, 24, 16), capMat);
    cap.scale.set(1.04, 0.55, 1.04);
    cap.position.y = 0.3;
    head.add(cap);
    const brim = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 10), capMat);
    brim.scale.set(1.1, 0.18, 0.8);
    brim.position.set(0, 0.14, 0.42);
    head.add(brim);
  } else {
    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), mat(p.cheek));
      cheek.scale.set(1.2, 0.8, 0.4);
      cheek.position.set(0.3 * s, -0.06, 0.38);
      head.add(cheek);
    }
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.018, 8, 16, Math.PI),
      mat(p.eye, 0.6),
    );
    smile.position.set(0, -0.08, 0.45);
    smile.rotation.z = Math.PI;
    head.add(smile);
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), mat(p.hat));
    hat.scale.set(1.12, 0.78, 1.12);
    hat.position.y = 0.4;
    head.add(hat);
    const fluffGeo = new THREE.SphereGeometry(0.17, 10, 8);
    const fluffMat = mat(p.hat);
    for (const [fx, fy, fz] of [
      [0.3, 0.62, 0.2], [-0.28, 0.66, 0.15], [0.05, 0.75, -0.1],
      [-0.1, 0.68, 0.32], [0.35, 0.5, -0.2], [-0.38, 0.52, -0.1],
    ]) {
      const fluff = new THREE.Mesh(fluffGeo, fluffMat);
      fluff.position.set(fx, fy, fz);
      head.add(fluff);
    }
    const hairGeo = new THREE.SphereGeometry(0.15, 12, 10);
    const hairMat = mat(p.hair);
    for (const [hx, hy, hz] of [
      [0.44, 0.02, 0.12], [-0.44, 0.02, 0.12],
      [0.34, -0.2, 0.22], [-0.34, -0.2, 0.22],
      [0.16, 0.3, 0.36], [-0.16, 0.3, 0.36], [0, 0.34, 0.38],
    ]) {
      const lock = new THREE.Mesh(hairGeo, hairMat);
      lock.position.set(hx, hy, hz);
      head.add(lock);
    }
    const buttonGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12);
    const buttonMat = mat(0x6b6560, 0.4);
    for (const by of [0.62, 0.4]) {
      const button = new THREE.Mesh(buttonGeo, buttonMat);
      button.rotation.x = Math.PI / 2;
      button.position.set(0.08, by, 0.5);
      lean.add(button);
    }
  }

  // Scarf: torus around the neck plus a hanging tail.
  const scarfMat =
    kind === "omer"
      ? new THREE.MeshStandardMaterial({
          map: plaidTexture(p.scarfBase, p.scarfA, p.scarfB),
          roughness: 0.95,
        })
      : mat(p.scarf);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.15, 12, 24), scarfMat);
  scarf.position.y = 1.02;
  scarf.rotation.x = 0.12;
  lean.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.52, 0.1), scarfMat);
  tail.position.set(kind === "omer" ? 0.14 : -0.16, 0.72, 0.42);
  tail.rotation.z = kind === "omer" ? 0.08 : -0.08;
  lean.add(tail);

  // Props, one per status; visibility is toggled by setStatus.
  const props = {};

  const laptop = new THREE.Group();
  const shellMat = mat(0x8f98a3, 0.5);
  const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.38), shellMat);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.03), shellMat);
  lid.position.set(0, 0.18, 0.18);
  lid.rotation.x = -0.32;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.3),
    new THREE.MeshStandardMaterial({
      color: 0x0e1420,
      emissive: 0x9ecbff,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    }),
  );
  screen.position.set(0, 0.18, 0.163);
  screen.rotation.y = Math.PI;
  screen.rotation.x = -0.32;
  laptop.add(laptopBase, lid, screen);
  laptop.position.set(0, 0.88, 0.44);
  laptop.rotation.x = -0.1;
  lean.add(laptop);
  props.laptop = laptop;

  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    mat(0xe8e2d8, 0.6),
  );
  bowl.position.set(-0.14, 0.86, 0.44);
  lean.add(bowl);
  props.bowl = bowl;

  const spoon = new THREE.Group();
  const spoonStick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8), mat(0xd8d3ca, 0.5));
  const spoonTip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat(0xd8d3ca, 0.5));
  spoonTip.position.y = 0.14;
  spoonTip.scale.set(1, 0.5, 1.3);
  spoon.add(spoonStick, spoonTip);
  spoon.position.set(0, -0.62, 0.08);
  spoon.rotation.x = 0.6;
  arms.R.hand.add(spoon);
  props.spoon = spoon;

  const book = new THREE.Group();
  const coverMat = mat(kind === "omer" ? 0x7a4a3a : 0x6a5a8a, 0.7);
  const pageMat = mat(0xf7f3ea, 0.9);
  for (const s of [-1, 1]) {
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.02, 0.36), coverMat);
    cover.position.x = 0.135 * s;
    cover.rotation.z = -0.12 * s;
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.025, 0.34), pageMat);
    page.position.set(0.13 * s, 0.015, 0);
    page.rotation.z = -0.12 * s;
    book.add(cover, page);
  }
  const flipPage = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.32), pageMat);
  flipPage.position.set(0.12, 0.035, 0);
  flipPage.rotation.x = -Math.PI / 2;
  const flipPivot = new THREE.Group();
  flipPivot.add(flipPage);
  book.add(flipPivot);
  book.position.set(0, 1.02, 0.46);
  book.rotation.x = -0.95;
  lean.add(book);
  props.book = book;

  const mug = new THREE.Group();
  const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.17, 16), mat(0xc98a3d, 0.6));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16), mat(0xc98a3d, 0.6));
  handle.position.set(0.11, 0, 0);
  handle.rotation.y = Math.PI / 2;
  mug.add(mugBody, handle);
  const steam = [];
  const steamGeo = new THREE.SphereGeometry(0.035, 8, 8);
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(
      steamGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }),
    );
    puff.position.set((i - 1) * 0.04, 0.12, 0);
    mug.add(puff);
    steam.push(puff);
  }
  mug.position.set(0, -0.66, 0.1);
  arms.R.hand.add(mug);
  props.mug = mug;

  const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), mat(0xe7c8c8));
  pillow.scale.set(1.1, 0.55, 0.85);
  pillow.position.set(-0.66, 0.28, 0.05);
  root.add(pillow);
  props.pillow = pillow;

  const zzz = [];
  const zTexture = letterSpriteTexture("z");
  for (let i = 0; i < 3; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: zTexture, transparent: true, opacity: 0 }),
    );
    sprite.position.set(0.45, 0.6, 0.3);
    head.add(sprite);
    zzz.push(sprite);
  }
  props.zzz = zzz;

  for (const prop of Object.values(props)) {
    if (Array.isArray(prop)) {
      for (const item of prop) item.visible = false;
    } else {
      prop.visible = false;
    }
  }

  const figure = {
    root,
    lean,
    torso,
    head,
    arms,
    eyes,
    props,
    steam,
    zzz,
    flipPivot,
    status: "working",
    ready: false,
    celebrateUntil: 0,
    blinkSeed: kind === "omer" ? 0 : 1.7,
    cur: { armLx: -0.1, armRx: -0.1, armLz: -0.12, armRz: 0.12, headX: 0.02, headZ: 0, leanZ: 0 },
  };

  // self-check: every animated part the loop touches must exist
  for (const key of ["root", "lean", "torso", "head", "flipPivot"]) {
    if (!figure[key]) throw new Error(`figures: ${kind} missing part ${key}`);
  }
  if (!figure.arms.L || !figure.arms.R || figure.eyes.length !== 2) {
    throw new Error(`figures: ${kind} missing arms or eyes`);
  }

  return figure;
}

const REST_POSE = { armLx: -0.1, armRx: -0.1, armLz: -0.12, armRz: 0.12, headX: 0.02, headZ: 0, leanZ: 0 };

const ANIMATORS = {
  working(_fig, t, pose) {
    pose.armLx = -0.85 + Math.sin(t * 9) * 0.05;
    pose.armRx = -0.85 + Math.sin(t * 9 + Math.PI) * 0.05;
    pose.headX = 0.14;
  },
  eating(_fig, t, pose) {
    pose.armLx = -0.75;
    pose.armRx = -1.55 + Math.sin(t * 2.8) * 0.4;
    pose.headX = 0.06 + Math.sin(t * 6) * 0.03;
  },
  sleeping(_fig, _t, pose) {
    pose.armLx = -0.12;
    pose.armRx = -0.18;
    pose.headX = 0.22;
    pose.headZ = 0.45;
    pose.leanZ = 0.3;
  },
  reading(_fig, _t, pose) {
    pose.armLx = -1.05;
    pose.armRx = -1.05;
    pose.armLz = 0.5;
    pose.armRz = -0.5;
    pose.headX = 0.32;
  },
  coffee(_fig, t, pose) {
    const sip = Math.max(0, Math.sin(t * 0.9));
    pose.armLx = -0.15;
    pose.armRx = -1.15 - sip * 0.55;
    pose.headX = 0.05 - sip * 0.18;
  },
};

// self-check: every status the Worker can send has an animator
for (const status of USER_STATUSES) {
  if (typeof ANIMATORS[status] !== "function") {
    throw new Error(`figures: missing animator for status ${status}`);
  }
}

const PROP_BY_STATUS = {
  working: ["laptop"],
  eating: ["bowl", "spoon"],
  sleeping: ["pillow", "zzz"],
  reading: ["book"],
  coffee: ["mug"],
};

function buildMiya() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const fur = mat(0xfbf9f5, 0.92);
  const furBelly = mat(0xffffff, 0.95);
  const pink = mat(0xf4a9b8, 0.75);
  const eyeMat = mat(0x2d3a2e, 0.35);
  const whiskerMat = mat(0xd8d2c8, 0.8);

  // Obese round body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), fur);
  torso.scale.set(1.15, 0.92, 1.38);
  torso.position.set(0, 0.44, 0);
  bodyGroup.add(torso);

  // Fluffy belly/chest tuft
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), furBelly);
  belly.scale.set(1.05, 0.85, 0.9);
  belly.position.set(0, 0.38, 0.28);
  bodyGroup.add(belly);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.68, 0.46);
  bodyGroup.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.28, 22, 18), fur);
  skull.scale.set(1.12, 0.96, 1.0);
  head.add(skull);

  // Chubby cheeks
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), furBelly);
    cheek.position.set(s * 0.14, -0.05, 0.19);
    head.add(cheek);
  }

  // Ears
  const earGeo = new THREE.ConeGeometry(0.095, 0.19, 4);
  const innerEarGeo = new THREE.ConeGeometry(0.055, 0.12, 4);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, fur);
    ear.position.set(s * 0.17, 0.24, 0.02);
    ear.rotation.z = -s * 0.28;
    ear.rotation.y = s * 0.3;
    head.add(ear);

    const inner = new THREE.Mesh(innerEarGeo, pink);
    inner.position.set(s * 0.17, 0.23, 0.045);
    inner.rotation.z = -s * 0.28;
    inner.rotation.y = s * 0.3;
    head.add(inner);
  }

  // Eyes
  const eyes = [];
  const eyeGeo = new THREE.SphereGeometry(0.042, 12, 10);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(s * 0.11, 0.04, 0.245);
    head.add(eye);
    eyes.push(eye);
  }

  // Pink nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), pink);
  nose.scale.set(1.2, 0.85, 0.8);
  nose.position.set(0, -0.02, 0.275);
  head.add(nose);

  // Whiskers
  const whiskerGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.2, 6);
  for (const s of [-1, 1]) {
    for (const dy of [-0.02, 0.02]) {
      const w = new THREE.Mesh(whiskerGeo, whiskerMat);
      w.position.set(s * 0.22, -0.03 + dy, 0.21);
      w.rotation.z = Math.PI / 2 + s * dy * 2.5;
      w.rotation.y = -s * 0.2;
      head.add(w);
    }
  }

  // 4 stubby legs
  const legGeo = new THREE.CapsuleGeometry(0.085, 0.14, 4, 10);
  const legs = [];
  for (const [lx, lz] of [
    [-0.22, 0.26],
    [0.22, 0.26],
    [-0.24, -0.26],
    [0.24, -0.26],
  ]) {
    const leg = new THREE.Mesh(legGeo, fur);
    leg.position.set(lx, 0.14, lz);
    bodyGroup.add(leg);
    legs.push(leg);
  }

  // Fluffy tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.45, -0.5);
  bodyGroup.add(tailPivot);
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.36, 4, 10), fur);
  tail.position.set(0, 0.18, -0.08);
  tail.rotation.x = -0.55;
  tailPivot.add(tail);

  // Shadow blob
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.09 }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.015;
  root.add(blob);

  root.visible = false;
  return { root, bodyGroup, head, eyes, legs, tailPivot };
}

function applyStatusProps(figure) {
  const active = PROP_BY_STATUS[figure.status] || [];
  for (const [name, prop] of Object.entries(figure.props)) {
    const visible = active.includes(name);
    if (Array.isArray(prop)) {
      for (const item of prop) item.visible = visible;
    } else {
      prop.visible = visible;
    }
  }
}

export function createFigureScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 1.35, 6.4);
  camera.lookAt(0, 0.95, 0);

  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a7f72, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(2, 4, 3);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe9d0, 0.5);
  fill.position.set(-3, 2, -2);
  scene.add(fill);

  const figures = {
    userA: buildFigure("omer"),
    userB: buildFigure("sevgi"),
  };
  const blobGeo = new THREE.CircleGeometry(0.85, 24);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.07 });
  for (const [id, x, rotY] of [
    ["userA", -1.15, 0.16],
    ["userB", 1.15, -0.16],
  ]) {
    const figure = figures[id];
    figure.baseX = x;
    figure.root.position.x = x;
    figure.root.rotation.y = rotY;
    scene.add(figure.root);
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(x, 0.01, 0.1);
    scene.add(blob);
  }

  const miya = buildMiya();
  scene.add(miya.root);
  let miyaStart = -1;
  const miyaDuration = 5.5;
  let miyaOnEnd = null;

  function resize() {
    const host = canvas.parentElement;
    if (!host || host.clientWidth === 0) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  const observer = new ResizeObserver(resize);
  if (canvas.parentElement) observer.observe(canvas.parentElement);

  const timer = new THREE.Timer();
  timer.connect(document);

  function tickFigure(figure, t, elapsed, delta) {
    const pose = { ...REST_POSE };
    (ANIMATORS[figure.status] || ANIMATORS.working)(figure, t, pose);

    if (figure.ready) {
      pose.armRx = -2.4;
      pose.armRz = Math.sin(t * 7) * 0.3;
    }

    const celebrating = elapsed < figure.celebrateUntil;
    if (celebrating) {
      pose.armLx = -2.7;
      pose.armRx = -2.7;
      pose.headX = -0.1;
      pose.leanZ = 0;
    }

    for (const keyName of Object.keys(pose)) {
      figure.cur[keyName] = THREE.MathUtils.damp(
        figure.cur[keyName],
        pose[keyName],
        6,
        delta,
      );
    }

    figure.arms.L.shoulder.rotation.set(figure.cur.armLx, 0, figure.cur.armLz);
    figure.arms.R.shoulder.rotation.set(figure.cur.armRx, 0, figure.cur.armRz);
    figure.head.rotation.set(figure.cur.headX, 0, figure.cur.headZ);
    figure.lean.rotation.z = figure.cur.leanZ;

    figure.torso.scale.y = 0.88 * (1 + 0.025 * Math.sin(t * 1.9));
    figure.head.position.y = 1.42 + 0.015 * Math.sin(t * 1.9 + 0.5);

    const blinkPhase = (t + figure.blinkSeed) % 3.2;
    const eyeOpen = figure.status === "sleeping" ? 0.12 : blinkPhase < 0.12 ? 0.15 : 1;
    for (const eye of figure.eyes) eye.scale.y = eyeOpen;

    figure.zzz.forEach((sprite, i) => {
      const phase = (t * 0.45 + i / 3) % 1;
      sprite.position.set(0.45, 0.5 + phase * 0.9, 0.3);
      sprite.material.opacity = Math.sin(phase * Math.PI) * 0.9;
      sprite.scale.setScalar(0.5 + phase * 0.7);
    });
    figure.steam.forEach((puff, i) => {
      const phase = (t * 0.6 + i / 3) % 1;
      puff.position.y = 0.12 + phase * 0.5;
      puff.material.opacity = (1 - phase) * 0.5;
    });
    const flipPhase = (t % 5) / 5;
    figure.flipPivot.rotation.y =
      flipPhase > 0.8 ? -((flipPhase - 0.8) / 0.2) * Math.PI * 0.9 : 0;

    if (celebrating) {
      figure.root.position.y = Math.abs(Math.sin(elapsed * 9)) * 0.28;
      figure.root.rotation.y += Math.sin(elapsed * 5) * 0.004;
    } else {
      figure.root.position.y = THREE.MathUtils.damp(figure.root.position.y, 0, 6, delta);
    }

    if (miyaStart >= 0 && !REDUCED_MOTION) {
      const seed = figure.blinkSeed;
      figure.root.position.x = figure.baseX + Math.sin(elapsed * 55 + seed) * 0.045;
      figure.root.position.y += Math.cos(elapsed * 62 + seed) * 0.03;
      figure.root.rotation.z = Math.sin(elapsed * 48 + seed) * 0.045;
    } else {
      figure.root.position.x = THREE.MathUtils.damp(figure.root.position.x, figure.baseX, 10, delta);
      figure.root.rotation.z = THREE.MathUtils.damp(figure.root.rotation.z, 0, 10, delta);
    }
  }

  function tickMiya(elapsed) {
    if (miyaStart < 0) return;
    const u = (elapsed - miyaStart) / miyaDuration;
    if (u >= 1) {
      miya.root.visible = false;
      miyaStart = -1;
      const done = miyaOnEnd;
      miyaOnEnd = null;
      if (done) done();
      return;
    }
    miya.root.visible = true;
    const x = -3.4 + u * 6.8;
    miya.root.position.set(x, 0, 0.72);
    miya.root.rotation.y = Math.PI / 2;

    if (!REDUCED_MOTION) {
      miya.bodyGroup.rotation.z = Math.sin(elapsed * 10) * 0.08;
      miya.bodyGroup.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.04;
      miya.legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(elapsed * 12 + (i % 2 ? Math.PI : 0)) * 0.35;
      });
      miya.tailPivot.rotation.z = Math.sin(elapsed * 6) * 0.35;
      miya.head.rotation.z = Math.sin(elapsed * 5) * 0.1;
    }
  }

  renderer.setAnimationLoop(() => {
    timer.update();
    const delta = timer.getDelta();
    const elapsed = timer.getElapsed();
    const t = REDUCED_MOTION ? 0 : elapsed;
    for (const figure of Object.values(figures)) {
      tickFigure(figure, t, elapsed, delta);
    }
    tickMiya(elapsed);
    renderer.render(scene, camera);
  });

  return {
    setStatus(userId, status) {
      const figure = figures[userId];
      if (!figure) return;
      figure.status = USER_STATUSES.includes(status) ? status : "working";
      applyStatusProps(figure);
    },
    setReady(userId, ready) {
      const figure = figures[userId];
      if (figure) figure.ready = Boolean(ready);
    },
    celebrate() {
      const until = timer.getElapsed() + 2.4;
      for (const figure of Object.values(figures)) {
        figure.celebrateUntil = until;
      }
    },
    summonMiya(onEnd) {
      if (miyaStart >= 0) return false;
      miyaStart = timer.getElapsed();
      miyaOnEnd = typeof onEnd === "function" ? onEnd : null;
      return true;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      timer.dispose();
      scene.traverse((child) => {
        if (child.isMesh || child.isSprite) {
          child.geometry?.dispose();
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const material of materials) {
            for (const value of Object.values(material)) {
              if (value?.isTexture) value.dispose();
            }
            material.dispose();
          }
        }
      });
      renderer.dispose();
    },
  };
}

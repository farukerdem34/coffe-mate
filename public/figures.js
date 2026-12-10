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
  "shopping",
  "gym",
  "tennis",
  "gaming",
  "metrobus",
];

const REDUCED_MOTION = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

const OMER = {
  skin: 0xf2e1cc,
  jacket: 0x8fb0d0,
  jacketTrim: 0x6f8fad,
  shirt: 0xf4eee3,
  pants: 0xcabca0,
  boot: 0x6d4c3d,
  sole: 0x2c2523,
  scarfBase: "#e9dcb8",
  scarfA: "rgba(196,150,60,0.85)",
  scarfB: "rgba(120,120,130,0.55)",
  capBase: "#b9a894",
  capA: "rgba(150,140,150,0.7)",
  capB: "rgba(214,178,140,0.8)",
  hair: 0x5d4630,
  glass: 0x36343f,
  cheek: 0xebb1a6,
};

const SEVGI = {
  skin: 0xf6e6d5,
  coat: 0x332e34,
  coatTrim: 0x453f46,
  mint: 0xb7dfd0,
  scarf: 0xb49fce,
  hat: 0xf6f3ee,
  hatTrim: 0xe6e0d6,
  boot: 0xe6ddd2,
  sole: 0x433b38,
  hair: 0xb08a63,
  cheek: 0xf0a6b4,
  eye: 0x432922,
};

function mat(color, roughness = 0.9, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function fabricMat(color, roughness = 0.92, sheenColor = 0xffffff) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0,
    sheen: 0.4,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(sheenColor),
  });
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

function createSpeechBubble() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.visible = false;
  mesh.renderOrder = 20;

  return {
    mesh,
    canvas,
    texture,
    material,
    text: "",
    open: 0,
    targetOpen: 0,
    aspectW: 1.5,
    aspectH: 0.75,
  };
}

function wrapBubbleLines(ctx, text, maxWidth, maxLines) {
  const words = text.trim().split(/\s+/);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let clipped = word;
        while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        current = `${clipped}…`;
      } else {
        current = word;
      }
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const joined = lines.join(" ");
    if (joined.length < text.trim().length) {
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      if (!last.endsWith("…")) lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}

function drawSpeechBubble(bubble, text) {
  const canvas = bubble.canvas;
  const ctx = canvas.getContext("2d");
  const w = 512;
  const font = "700 40px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.font = font;

  const lines = wrapBubbleLines(ctx, text, w - 72, 3);
  const lineHeight = 48;
  const boxH = Math.max(96, lines.length * lineHeight + 44);
  const tailH = 24;
  const pad = 16;
  const totalH = boxH + tailH + pad * 2;

  if (canvas.height !== totalH) {
    canvas.height = totalH;
  }
  ctx.clearRect(0, 0, w, totalH);
  ctx.font = font;

  const bx = pad;
  const by = pad;
  const bw = w - pad * 2;
  const bh = boxH;
  const r = 26;
  const cx = w / 2;

  ctx.save();
  ctx.shadowColor = "rgba(40, 28, 18, 0.2)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;

  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.lineTo(bx + bw - r, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
  ctx.lineTo(bx + bw, by + bh - r);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
  ctx.lineTo(cx + 16, by + bh);
  ctx.lineTo(cx, by + bh + tailH);
  ctx.lineTo(cx - 16, by + bh);
  ctx.lineTo(bx + r, by + bh);
  ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
  ctx.lineTo(bx, by + r);
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.closePath();

  ctx.fillStyle = "#fffdf9";
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 4;
  ctx.strokeStyle = "#e3d6c4";
  ctx.stroke();

  ctx.fillStyle = "#2f2620";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const textStartY = by + bh / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, textStartY + idx * lineHeight);
  });

  bubble.texture.needsUpdate = true;
  const worldW = 2.05;
  bubble.aspectW = worldW;
  bubble.aspectH = (worldW * totalH) / w;
}

function buildHand(skinMat, cuffColor) {
  const hand = new THREE.Group();

  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.15, 0.06, 16),
    fabricMat(cuffColor, 0.9),
  );
  cuff.position.y = 0.08;
  hand.add(cuff);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12), skinMat);
  palm.scale.set(1, 0.95, 0.9);
  hand.add(palm);

  const fingers = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), skinMat);
  fingers.scale.set(1.05, 0.85, 0.78);
  fingers.position.set(0, -0.055, 0.035);
  hand.add(fingers);

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.055, 4, 8), skinMat);
  thumb.position.set(0.09, -0.01, 0.07);
  thumb.rotation.z = -0.55;
  hand.add(thumb);

  return hand;
}

function buildBoot(bootColor, soleColor, cuffColor) {
  const boot = new THREE.Group();
  const bootMat = mat(bootColor, 0.72);
  const soleMat = mat(soleColor, 0.9);

  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 12), bootMat);
  upper.scale.set(0.95, 0.88, 1.28);
  upper.position.set(0, 0.02, 0.04);
  boot.add(upper);

  const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.055, 16), soleMat);
  sole.scale.set(0.95, 1, 1.32);
  sole.position.set(0, -0.1, 0.04);
  boot.add(sole);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.04, 10, 18),
    fabricMat(cuffColor, 0.92),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.12, -0.02);
  boot.add(collar);

  return boot;
}

function buildShoppingCart() {
  const cart = new THREE.Group();
  const metalMat = mat(0xb8c0c8, 0.28, 0.82);
  const handleMat = mat(0xd95f52, 0.55);
  const wheelMat = mat(0x2d2d34, 0.85);

  const basket = new THREE.Group();
  basket.position.y = 0.48;
  cart.add(basket);

  // Wireframe-style basket bars
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.64), metalMat);
  bottom.position.y = -0.16;
  basket.add(bottom);

  for (const s of [-1, 1]) {
    for (const wy of [-0.06, 0.05, 0.16]) {
      const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.64, 8), metalMat);
      sideBar.rotation.x = Math.PI / 2;
      sideBar.position.set(0.27 * s, wy, 0);
      basket.add(sideBar);
    }
    const frontPost = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8), metalMat);
    frontPost.position.set(0.27 * s, 0, 0.31);
    basket.add(frontPost);
    const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 8), metalMat);
    backPost.position.set(0.27 * s, 0.05, -0.31);
    backPost.rotation.x = -0.12;
    basket.add(backPost);
  }

  for (const wy of [-0.06, 0.05, 0.16]) {
    const frontBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.54, 8), metalMat);
    frontBar.rotation.z = Math.PI / 2;
    frontBar.position.set(0, wy, 0.31);
    basket.add(frontBar);
  }

  // Handlebar facing the character
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.58, 12), handleMat);
  grip.rotation.z = Math.PI / 2;
  grip.position.set(0, 0.28, -0.34);
  basket.add(grip);

  // Cute groceries inside
  const milk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), mat(0xf6f8fc, 0.6));
  milk.position.set(-0.1, -0.03, 0.05);
  const apple = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), mat(0xe35449, 0.5));
  apple.position.set(0.11, -0.07, 0.1);
  const baguette = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.24, 4, 8), mat(0xd89f55, 0.85));
  baguette.position.set(0.04, 0.06, -0.08);
  baguette.rotation.set(0.4, 0.2, 0.3);
  basket.add(milk, apple, baguette);

  // Undercarriage & 4 wheels
  const wheelGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14);
  for (const wx of [-0.24, 0.24]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8), metalMat);
    leg.position.set(wx, 0.2, -0.24);
    cart.add(leg);
    const fLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8), metalMat);
    fLeg.position.set(wx, 0.2, 0.24);
    cart.add(fLeg);

    for (const wz of [-0.24, 0.24]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.065, wz);
      cart.add(wheel);
    }
  }

  return cart;
}

function buildDumbbell() {
  const db = new THREE.Group();
  const barMat = mat(0xc4ccd4, 0.25, 0.85);
  const plateMat = mat(0x2f323a, 0.65, 0.2);
  const accentMat = mat(0xe05b4f, 0.5);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 12), barMat);
  bar.rotation.z = Math.PI / 2;
  db.add(bar);

  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.065, 16), plateMat);
    plate.rotation.z = Math.PI / 2;
    plate.position.x = 0.16 * s;
    db.add(plate);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.016, 16), accentMat);
    ring.rotation.z = Math.PI / 2;
    ring.position.x = 0.16 * s;
    db.add(ring);
  }
  return db;
}

function buildTennisRacket() {
  const racket = new THREE.Group();
  const frameMat = mat(0x3ba89a, 0.4, 0.2);
  const gripMat = mat(0xf5f5f2, 0.85);
  const stringMat = mat(0xfaf8f2, 0.6);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.26, 10), gripMat);
  handle.position.y = 0.13;
  racket.add(handle);

  const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.12, 8), frameMat);
  throat.position.y = 0.3;
  racket.add(throat);

  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 10, 24), frameMat);
  hoop.scale.set(0.84, 1.15, 1);
  hoop.position.y = 0.54;
  racket.add(hoop);

  const stringMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.165, 18),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.35,
      wireframe: true,
      side: THREE.DoubleSide,
    }),
  );
  stringMesh.scale.set(0.84, 1.15, 1);
  stringMesh.position.y = 0.54;
  racket.add(stringMesh);

  // Center cross-bar for extra visibility
  const midString = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.34, 6), stringMat);
  midString.position.y = 0.54;
  racket.add(midString);

  return racket;
}

function buildGameController() {
  const pad = new THREE.Group();
  const bodyMat = mat(0x2b2d36, 0.45, 0.15);
  const stickMat = mat(0x181920, 0.7);

  const center = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.15), bodyMat);
  pad.add(center);

  for (const s of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.1, 4, 10), bodyMat);
    grip.position.set(0.14 * s, -0.02, 0.04);
    grip.rotation.set(0.45, 0, 0.32 * s);
    pad.add(grip);

    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.035, 10), stickMat);
    stick.position.set(0.05 * s, 0.038, 0.02);
    pad.add(stick);
  }

  const buttonColors = [0x5ec27a, 0xe85d5d, 0x5d9ce8, 0xe8c75d];
  const buttonOffsets = [
    [0.09, 0.035, -0.03],
    [0.12, 0.035, 0],
    [0.09, 0.035, 0.03],
    [0.06, 0.035, 0],
  ];
  buttonColors.forEach((col, i) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), mat(col, 0.4));
    btn.position.set(...buttonOffsets[i]);
    pad.add(btn);
  });

  return pad;
}

function buildMiniMonitor() {
  const monitor = new THREE.Group();
  const frameMat = mat(0x252830, 0.4, 0.3);

  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.24, 10), frameMat);
  stand.position.y = -0.22;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.025, 16), frameMat);
  base.position.y = -0.33;
  monitor.add(stand, base);

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.04), frameMat);
  monitor.add(bezel);

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const g = canvas.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, "#19264d");
  grad.addColorStop(1, "#3b1d5e");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = "#5eead4";
  g.fillRect(24, 118, 208, 12);
  g.fillStyle = "#f472b6";
  g.beginPath();
  g.arc(92, 76, 20, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#facc15";
  g.fillRect(154, 54, 42, 42);

  const screenTex = new THREE.CanvasTexture(canvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.61, 0.37),
    new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: 0x6296ff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    }),
  );
  screen.position.z = 0.022;
  monitor.add(screen);

  return monitor;
}

function buildMetrobusStrap() {
  const group = new THREE.Group();
  const poleMat = mat(0xf4b41a, 0.35, 0.4);
  const strapMat = mat(0x2a2d36, 0.85);
  const handleMat = mat(0xf4b41a, 0.45, 0.15);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.3, 12), poleMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 0.42;
  group.add(bar);

  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.015), strapMat);
  strap.position.set(0, 0.28, 0);
  group.add(strap);

  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 18), handleMat);
  loop.position.set(0, 0.12, 0);
  group.add(loop);

  return group;
}

function buildFigure(kind) {
  const p = kind === "omer" ? OMER : SEVGI;
  const root = new THREE.Group();
  const lean = new THREE.Group(); // slump/lean pivot at the hips
  root.add(lean);

  const torso = new THREE.Mesh(
    new THREE.SphereGeometry(0.54, 28, 20),
    fabricMat(kind === "omer" ? p.jacket : p.coat),
  );
  torso.scale.set(1.02, 0.88, 0.88);
  torso.position.y = 0.62;
  lean.add(torso);

  // Layered clothing details on torso
  if (kind === "omer") {
    const shirtFront = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 18, 14),
      fabricMat(p.shirt, 0.9),
    );
    shirtFront.scale.set(0.85, 0.95, 0.5);
    shirtFront.position.set(0, 0.72, 0.34);
    lean.add(shirtFront);

    for (const s of [-1, 1]) {
      const lapel = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.32, 0.08),
        fabricMat(p.jacketTrim, 0.9),
      );
      lapel.position.set(0.16 * s, 0.72, 0.41);
      lapel.rotation.z = 0.2 * s;
      lean.add(lapel);

      const pocket = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.13, 0.05),
        fabricMat(p.jacketTrim, 0.92),
      );
      pocket.position.set(0.26 * s, 0.48, 0.42);
      lean.add(pocket);
    }

    const hem = new THREE.Mesh(
      new THREE.TorusGeometry(0.43, 0.05, 10, 24),
      fabricMat(p.jacketTrim, 0.92),
    );
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.26;
    lean.add(hem);
  } else {
    const coatFlare = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.56, 0.28, 22),
      fabricMat(p.coat, 0.92),
    );
    coatFlare.position.y = 0.28;
    lean.add(coatFlare);

    const mintPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, 0.05),
      fabricMat(p.mint, 0.9),
    );
    mintPocket.position.set(-0.26, 0.46, 0.43);
    lean.add(mintPocket);

    const buttonGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.024, 14);
    const buttonMat = mat(0x7c7065, 0.35, 0.2);
    for (const by of [0.68, 0.48, 0.28]) {
      const button = new THREE.Mesh(buttonGeo, buttonMat);
      button.rotation.x = Math.PI / 2;
      button.position.set(0.07, by, 0.49);
      lean.add(button);
    }
  }

  // Seated legs & boots
  const legGeo = new THREE.CapsuleGeometry(0.175, 0.34, 4, 12);
  const legMat = fabricMat(kind === "omer" ? p.pants : p.coat, 0.92);
  const bootCuffColor = kind === "omer" ? p.pants : p.mint;
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.rotation.x = Math.PI / 2.15;
    leg.position.set(0.27 * s, 0.2, 0.28);
    lean.add(leg);

    const boot = buildBoot(p.boot, p.sole, bootCuffColor);
    boot.position.set(0.28 * s, 0.14, 0.56);
    lean.add(boot);
  }

  // Arms & articulated hands
  const armGeo = new THREE.CapsuleGeometry(0.135, 0.34, 4, 12);
  const handMat = mat(p.skin, 0.68);
  const arms = {};
  for (const [key, s] of [
    ["L", -1],
    ["R", 1],
  ]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.5 * s, 0.98, 0.02);
    const sleeve =
      kind === "sevgi" ? (key === "L" ? p.mint : p.coat) : p.jacket;
    const cuffColor =
      kind === "sevgi" ? (key === "L" ? p.coat : p.mint) : p.jacketTrim;
    const arm = new THREE.Mesh(armGeo, fabricMat(sleeve, 0.9));
    arm.position.y = -0.25;
    shoulder.add(arm);

    const hand = buildHand(handMat, cuffColor);
    hand.position.y = -0.52;
    shoulder.add(hand);

    lean.add(shoulder);
    arms[key] = { shoulder, hand };
  }

  // Head & expressive face details
  const head = new THREE.Group();
  head.position.y = 1.42;
  lean.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.49, 32, 24), mat(p.skin, 0.66));
  skull.scale.set(1, 0.96, 0.94);
  head.add(skull);

  // Ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), mat(p.skin, 0.7));
    ear.scale.set(0.55, 1.0, 0.75);
    ear.position.set(0.48 * s, 0.0, 0.02);
    head.add(ear);
  }

  // Cute button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), mat(p.skin, 0.62));
  nose.scale.set(1.1, 0.85, 0.95);
  nose.position.set(0, -0.015, 0.465);
  head.add(nose);

  // Eyes with glossy catchlights
  const eyeGeo = new THREE.SphereGeometry(0.062, 14, 12);
  const eyeMat = mat(kind === "omer" ? 0x282830 : p.eye, 0.25);
  const catchGeo = new THREE.SphereGeometry(0.018, 8, 8);
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    const baseX = 0.17 * s;
    const baseY = 0.06;
    eye.position.set(baseX, baseY, 0.435);
    eye.userData = { baseX, baseY };

    const iris = new THREE.Mesh(eyeGeo, eyeMat);
    eye.add(iris);

    const catchlight = new THREE.Mesh(catchGeo, catchMat);
    catchlight.position.set(0.02, 0.022, 0.052);
    eye.add(catchlight);

    head.add(eye);
    eyes.push(eye);
  }

  // Expressive eyebrows
  const brows = [];
  const browMat = mat(p.hair, 0.85);
  for (const s of [-1, 1]) {
    const brow = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.02, kind === "omer" ? 0.13 : 0.1, 4, 8),
      browMat,
    );
    brow.rotation.z = Math.PI / 2 - 0.14 * s;
    const baseY = kind === "omer" ? 0.26 : 0.21;
    brow.position.set(0.175 * s, baseY, 0.42);
    brow.userData = { baseY, side: s };
    head.add(brow);
    brows.push(brow);
  }

  // Soft rosy cheeks for both
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), mat(p.cheek, 0.88));
    cheek.scale.set(1.2, 0.78, 0.35);
    cheek.position.set(0.29 * s, -0.06, 0.38);
    head.add(cheek);
  }

  if (kind === "omer") {
    const glassMat = mat(p.glass, 0.32, 0.55);
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 10, 26), glassMat);
      rim.position.set(0.18 * s, 0.06, 0.45);
      head.add(rim);

      const temple = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), glassMat);
      temple.rotation.x = Math.PI / 2;
      temple.position.set(0.34 * s, 0.07, 0.28);
      head.add(temple);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8), glassMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.08, 0.47);
    head.add(bridge);

    for (const s of [-1, 1]) {
      const stache = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), browMat);
      stache.scale.set(1.5, 0.48, 0.6);
      stache.position.set(0.09 * s, -0.1, 0.45);
      stache.rotation.z = -0.3 * s;
      head.add(stache);
    }

    const capMat = new THREE.MeshStandardMaterial({
      map: plaidTexture(p.capBase, p.capA, p.capB),
      roughness: 0.9,
    });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.51, 24, 16), capMat);
    cap.scale.set(1.04, 0.55, 1.04);
    cap.position.y = 0.3;
    head.add(cap);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), capMat);
    capButton.scale.set(1, 0.5, 1);
    capButton.position.y = 0.58;
    head.add(capButton);

    const brim = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 10), capMat);
    brim.scale.set(1.12, 0.18, 0.82);
    brim.position.set(0, 0.14, 0.42);
    head.add(brim);
  } else {
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.018, 8, 16, Math.PI),
      mat(p.eye, 0.5),
    );
    smile.position.set(0, -0.08, 0.45);
    smile.rotation.z = Math.PI;
    head.add(smile);

    const hatMat = fabricMat(p.hat, 0.95);
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 22, 16), hatMat);
    hat.scale.set(1.12, 0.78, 1.12);
    hat.position.y = 0.4;
    head.add(hat);

    const hatBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.49, 0.06, 10, 24),
      fabricMat(p.hatTrim, 0.95),
    );
    hatBand.rotation.x = Math.PI / 2;
    hatBand.position.y = 0.25;
    head.add(hatBand);

    const fluffGeo = new THREE.SphereGeometry(0.16, 12, 10);
    for (const [fx, fy, fz] of [
      [0.3, 0.62, 0.2],
      [-0.28, 0.66, 0.15],
      [0.05, 0.75, -0.1],
      [-0.1, 0.68, 0.32],
      [0.35, 0.5, -0.2],
      [-0.38, 0.52, -0.1],
    ]) {
      const fluff = new THREE.Mesh(fluffGeo, hatMat);
      fluff.position.set(fx, fy, fz);
      head.add(fluff);
    }

    const hairGeo = new THREE.SphereGeometry(0.15, 12, 10);
    const hairMat = fabricMat(p.hair, 0.85);
    for (const [hx, hy, hz] of [
      [0.44, 0.02, 0.12],
      [-0.44, 0.02, 0.12],
      [0.34, -0.2, 0.22],
      [-0.34, -0.2, 0.22],
      [0.16, 0.3, 0.36],
      [-0.16, 0.3, 0.36],
      [0, 0.34, 0.38],
      [0, 0.05, -0.44],
      [0.24, -0.12, -0.34],
      [-0.24, -0.12, -0.34],
    ]) {
      const lock = new THREE.Mesh(hairGeo, hairMat);
      lock.position.set(hx, hy, hz);
      head.add(lock);
    }
  }

  // Scarf: torus around the neck plus a hanging tail.
  const scarfMat =
    kind === "omer"
      ? new THREE.MeshStandardMaterial({
          map: plaidTexture(p.scarfBase, p.scarfA, p.scarfB),
          roughness: 0.92,
        })
      : fabricMat(p.scarf, 0.92);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.14, 12, 24), scarfMat);
  scarf.position.y = 1.02;
  scarf.rotation.x = 0.12;
  lean.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.52, 0.1), scarfMat);
  tail.position.set(kind === "omer" ? 0.14 : -0.16, 0.72, 0.42);
  tail.rotation.z = kind === "omer" ? 0.08 : -0.08;
  lean.add(tail);

  // Props, one set per status; visibility is toggled by setStatus.
  const props = {};

  const laptop = new THREE.Group();
  const shellMat = mat(0x8f98a3, 0.42, 0.35);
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
    mat(0xe8e2d8, 0.55),
  );
  bowl.position.set(-0.14, 0.86, 0.44);
  lean.add(bowl);
  props.bowl = bowl;

  const spoon = new THREE.Group();
  const spoonStick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8),
    mat(0xd8d3ca, 0.35, 0.6),
  );
  const spoonTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 10, 8),
    mat(0xd8d3ca, 0.35, 0.6),
  );
  spoonTip.position.y = 0.14;
  spoonTip.scale.set(1, 0.5, 1.3);
  spoon.add(spoonStick, spoonTip);
  spoon.position.set(0, -0.1, 0.08);
  spoon.rotation.x = 0.6;
  arms.R.hand.add(spoon);
  props.spoon = spoon;

  const book = new THREE.Group();
  const coverMat = mat(kind === "omer" ? 0x7a4a3a : 0x6a5a8a, 0.72);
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
  const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.17, 16), mat(0xc98a3d, 0.55));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16), mat(0xc98a3d, 0.55));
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
  mug.position.set(0, -0.14, 0.1);
  arms.R.hand.add(mug);
  props.mug = mug;

  const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), fabricMat(0xe7c8c8, 0.95));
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

  // Shopping prop
  const cart = buildShoppingCart();
  cart.position.set(0, 0.08, 0.96);
  root.add(cart);
  props.cart = cart;

  // Gym props (dumbbells in both hands)
  const dumbbellL = buildDumbbell();
  dumbbellL.position.set(0, -0.08, 0.05);
  arms.L.hand.add(dumbbellL);
  const dumbbellR = buildDumbbell();
  dumbbellR.position.set(0, -0.08, 0.05);
  arms.R.hand.add(dumbbellR);
  props.dumbbells = [dumbbellL, dumbbellR];

  // Tennis props (racket + bouncing ball)
  const racket = buildTennisRacket();
  racket.position.set(0, -0.06, 0.06);
  racket.rotation.x = Math.PI / 2.2;
  arms.R.hand.add(racket);
  props.racket = racket;

  const tennisBall = new THREE.Group();
  const ballSphere = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), mat(0xd8ef3c, 0.85));
  const ballSeam = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 18), mat(0xffffff, 0.9));
  tennisBall.add(ballSphere, ballSeam);
  tennisBall.position.set(0.55, 0.8, 0.65);
  root.add(tennisBall);
  props.tennisBall = tennisBall;

  // Gaming props (controller + angled glowing mini monitor)
  const controller = buildGameController();
  controller.position.set(0, 0.92, 0.56);
  controller.rotation.x = 0.25;
  lean.add(controller);
  props.controller = controller;

  const monitor = buildMiniMonitor();
  monitor.position.set(0.52, 0.98, 0.78);
  monitor.rotation.y = -Math.PI * 0.74;
  root.add(monitor);
  props.monitor = monitor;

  // Metrobus prop (overhead rail + hanging strap)
  const handrail = buildMetrobusStrap();
  handrail.position.set(0.32, 1.72, 0.22);
  root.add(handrail);
  props.handrail = handrail;

  for (const prop of Object.values(props)) {
    if (Array.isArray(prop)) {
      for (const item of prop) item.visible = false;
    } else {
      prop.visible = false;
    }
  }

  const bubble = createSpeechBubble();
  bubble.mesh.position.set(0, 2.42, 0.08);
  root.add(bubble.mesh);

  const figure = {
    root,
    lean,
    torso,
    head,
    arms,
    eyes,
    brows,
    props,
    steam,
    zzz,
    flipPivot,
    cart,
    tennisBall,
    controller,
    bubble,
    status: "working",
    ready: false,
    celebrateUntil: 0,
    blinkSeed: kind === "omer" ? 0 : 1.7,
    cur: {
      armLx: -0.1,
      armRx: -0.1,
      armLz: -0.12,
      armRz: 0.12,
      headX: 0.02,
      headZ: 0,
      leanX: 0,
      leanZ: 0,
      lookX: 0,
      lookY: 0,
    },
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

const REST_POSE = {
  armLx: -0.1,
  armRx: -0.1,
  armLz: -0.12,
  armRz: 0.12,
  headX: 0.02,
  headZ: 0,
  leanX: 0,
  leanZ: 0,
};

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
  shopping(_fig, t, pose) {
    pose.armLx = -1.08 + Math.sin(t * 5) * 0.05;
    pose.armRx = -1.08 - Math.sin(t * 5) * 0.05;
    pose.armLz = 0.06;
    pose.armRz = -0.06;
    pose.leanX = 0.08 + Math.sin(t * 5) * 0.025;
    pose.leanZ = Math.sin(t * 2.5) * 0.04;
    pose.headX = 0.04 + Math.sin(t * 5) * 0.03;
  },
  gym(_fig, t, pose) {
    const liftL = (Math.sin(t * 3.2) + 1) * 0.5;
    const liftR = (Math.sin(t * 3.2 + Math.PI) + 1) * 0.5;
    pose.armLx = -0.45 - liftL * 1.45;
    pose.armRx = -0.45 - liftR * 1.45;
    pose.armLz = -0.22;
    pose.armRz = 0.22;
    pose.leanZ = Math.sin(t * 3.2) * 0.05;
    pose.headX = -0.04 + Math.sin(t * 6.4) * 0.04;
  },
  tennis(_fig, t, pose) {
    const swing = Math.sin(t * 3.4);
    pose.armLx = -0.42;
    pose.armLz = -0.24;
    pose.armRx = -1.05 + swing * 0.65;
    pose.armRz = 0.35 + Math.cos(t * 3.4) * 0.45;
    pose.leanZ = -swing * 0.08;
    pose.headX = 0.04;
    pose.headZ = -swing * 0.08;
  },
  gaming(_fig, t, pose) {
    pose.armLx = -1.02 + Math.sin(t * 14) * 0.04;
    pose.armRx = -1.02 + Math.cos(t * 15) * 0.04;
    pose.armLz = 0.34;
    pose.armRz = -0.34;
    pose.leanX = 0.14 + Math.sin(t * 4.5) * 0.03;
    pose.headX = 0.18 + Math.sin(t * 4.5) * 0.03;
  },
  metrobus(_fig, t, pose) {
    pose.armLx = -0.35;
    pose.armLz = -0.1;
    pose.armRx = -2.35 + Math.sin(t * 2.1) * 0.04;
    pose.armRz = 0.08;
    pose.leanZ = Math.sin(t * 2.1) * 0.06;
    pose.leanX = Math.sin(t * 5.2) * 0.03;
    pose.headZ = Math.sin(t * 2.1 + 0.4) * 0.05;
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
  shopping: ["cart"],
  gym: ["dumbbells"],
  tennis: ["racket", "tennisBall"],
  gaming: ["controller", "monitor"],
  metrobus: ["handrail"],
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
  camera.position.set(0, 1.38, 6.6);
  camera.lookAt(0, 0.98, 0);

  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a7f72, 1.18));
  const key = new THREE.DirectionalLight(0xffffff, 1.72);
  key.position.set(2, 4, 3);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe9d0, 0.52);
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
    figure.baseRotY = rotY;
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

  let myUserId = null;
  const cursorTarget = { x: 0, y: 0 };
  let dancing = false;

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

  function tickFigure(id, figure, t, elapsed, delta) {
    const pose = { ...REST_POSE };
    (ANIMATORS[figure.status] || ANIMATORS.working)(figure, t, pose);

    const celebrating = elapsed < figure.celebrateUntil;
    const isDancing = dancing && !REDUCED_MOTION && !celebrating;
    const beat = elapsed * 6.8 + figure.blinkSeed * 0.35;

    if (isDancing) {
      pose.leanZ = Math.sin(beat) * 0.14;
      pose.armLx = -0.95 + Math.sin(beat) * 0.45;
      pose.armRx = -0.95 - Math.sin(beat) * 0.45;
      pose.armLz = 0.25 + Math.cos(beat) * 0.22;
      pose.armRz = -0.25 + Math.cos(beat) * 0.22;
      pose.headX += Math.abs(Math.sin(beat)) * 0.12 - 0.04;
      pose.headZ = Math.sin(beat * 0.5) * 0.14;
    }

    if (figure.ready) {
      pose.armRx = -2.4;
      pose.armRz = Math.sin(t * 7) * 0.3;
    }

    if (celebrating) {
      pose.armLx = -2.7;
      pose.armRx = -2.7;
      pose.headX = -0.1;
      pose.leanX = 0;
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

    const trackCursor = id === myUserId && figure.status !== "sleeping";
    const targetLookX = trackCursor ? cursorTarget.x : 0;
    const targetLookY = trackCursor ? cursorTarget.y : 0;
    figure.cur.lookX = THREE.MathUtils.damp(figure.cur.lookX, targetLookX, 8, delta);
    figure.cur.lookY = THREE.MathUtils.damp(figure.cur.lookY, targetLookY, 8, delta);

    figure.arms.L.shoulder.rotation.set(figure.cur.armLx, 0, figure.cur.armLz);
    figure.arms.R.shoulder.rotation.set(figure.cur.armRx, 0, figure.cur.armRz);
    figure.head.rotation.set(
      figure.cur.headX - figure.cur.lookY * 0.24,
      figure.cur.lookX * 0.42,
      figure.cur.headZ,
    );
    figure.lean.rotation.set(figure.cur.leanX, 0, figure.cur.leanZ);

    figure.torso.scale.y = 0.88 * (1 + 0.025 * Math.sin(t * 1.9));
    figure.head.position.y = 1.42 + 0.015 * Math.sin(t * 1.9 + 0.5);

    const blinkPhase = (t + figure.blinkSeed) % 3.2;
    const eyeOpen = figure.status === "sleeping" ? 0.12 : blinkPhase < 0.12 ? 0.15 : 1;
    for (const eye of figure.eyes) {
      eye.scale.y = eyeOpen;
      eye.position.x = eye.userData.baseX + figure.cur.lookX * 0.02;
      eye.position.y = eye.userData.baseY + figure.cur.lookY * 0.016;
    }

    const browLift = celebrating
      ? 0.035
      : figure.status === "working" || figure.status === "gaming"
        ? -0.015
        : 0;
    for (const brow of figure.brows) {
      brow.position.y = brow.userData.baseY + browLift + figure.cur.lookY * 0.012;
    }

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

    if (figure.status === "shopping") {
      figure.cart.position.z = 0.96 + Math.sin(t * 5) * 0.04;
      figure.cart.rotation.z = Math.sin(t * 2.5) * 0.025;
    }
    if (figure.status === "tennis") {
      figure.tennisBall.position.set(
        0.55 + Math.cos(t * 3.4) * 0.2,
        0.72 + Math.abs(Math.sin(t * 3.4)) * 0.65,
        0.68 + Math.sin(t * 3.4) * 0.15,
      );
      figure.tennisBall.rotation.x = t * 6;
      figure.tennisBall.rotation.y = t * 4;
    }
    if (figure.status === "gaming") {
      figure.controller.position.y = 0.92 + Math.sin(t * 14) * 0.012;
      figure.controller.rotation.z = Math.sin(t * 10) * 0.05;
    }

    // Speech bubble pop-in & billboarding
    const bubble = figure.bubble;
    bubble.open = THREE.MathUtils.damp(bubble.open, bubble.targetOpen, 10, delta);
    if (bubble.open < 0.01 && bubble.targetOpen === 0) {
      bubble.mesh.visible = false;
    } else {
      bubble.mesh.visible = true;
      const s = bubble.open;
      bubble.mesh.scale.set(bubble.aspectW * s, bubble.aspectH * s, 1);
      bubble.material.opacity = THREE.MathUtils.clamp(bubble.open * 1.15, 0, 1);
      bubble.mesh.position.y = 2.48 + Math.sin(t * 2.2 + figure.blinkSeed) * 0.03;
      bubble.mesh.quaternion.copy(figure.root.quaternion).invert().multiply(camera.quaternion);
    }

    if (celebrating) {
      figure.root.position.y = Math.abs(Math.sin(elapsed * 9)) * 0.28;
      figure.root.rotation.y += Math.sin(elapsed * 5) * 0.004;
    } else if (isDancing) {
      figure.root.position.y = Math.abs(Math.sin(beat)) * 0.11;
      figure.root.rotation.y = THREE.MathUtils.damp(
        figure.root.rotation.y,
        figure.baseRotY + Math.sin(beat * 0.5) * 0.14,
        10,
        delta,
      );
    } else {
      figure.root.position.y = THREE.MathUtils.damp(figure.root.position.y, 0, 6, delta);
      figure.root.rotation.y = THREE.MathUtils.damp(figure.root.rotation.y, figure.baseRotY, 6, delta);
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
    for (const [id, figure] of Object.entries(figures)) {
      tickFigure(id, figure, t, elapsed, delta);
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
    setMessage(userId, text) {
      const figure = figures[userId];
      if (!figure) return;
      const clean = typeof text === "string" ? text.trim() : "";
      if (clean === figure.bubble.text) return;
      figure.bubble.text = clean;
      if (!clean) {
        figure.bubble.targetOpen = 0;
        return;
      }
      drawSpeechBubble(figure.bubble, clean);
      figure.bubble.mesh.visible = true;
      figure.bubble.targetOpen = 1;
    },
    setMyUser(userId) {
      myUserId = userId === "userA" || userId === "userB" ? userId : null;
    },
    setCursor(nx, ny) {
      if (typeof nx === "number" && Number.isFinite(nx)) {
        cursorTarget.x = THREE.MathUtils.clamp(nx, -1, 1);
      }
      if (typeof ny === "number" && Number.isFinite(ny)) {
        cursorTarget.y = THREE.MathUtils.clamp(ny, -1, 1);
      }
    },
    setDancing(next) {
      dancing = Boolean(next);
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

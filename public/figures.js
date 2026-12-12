// Plush-figure stage: two seated characters (userA = flat-cap & glasses,
// userB = fluffy hat & knit scarf) that act out each user's activity status.
// Procedural posing only — no model files, no build step.
import * as THREE from "three";
import { createWeatherSystem, SEASONS, WEATHERS } from "./weather.js";

export { SEASONS, WEATHERS };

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
  "chess",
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

function mat(color, roughness = 0.85, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function skinMat(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xffe4d6),
    clearcoat: 0.08,
    clearcoatRoughness: 0.6,
  });
}

function fabricMat(color, roughness = 0.9, sheenColor = 0xffffff, map = null) {
  return new THREE.MeshPhysicalMaterial({
    color: map ? 0xffffff : color,
    map,
    roughness,
    metalness: 0,
    sheen: 0.45,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(sheenColor),
  });
}

function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1b1d28);

  const panels = [
    // Warm overhead key softbox
    { pos: [3.5, 5.0, 4.5], rot: [0.6, -0.6, 0], size: [5, 4], color: new THREE.Color(2.2, 2.05, 1.85) },
    // Cool Dusk periwinkle rim panel
    { pos: [-5.0, 3.2, -3.5], rot: [0.2, 2.3, 0], size: [6, 4], color: new THREE.Color(1.05, 1.2, 1.95) },
    // Soft overhead hair-light strip
    { pos: [0, 6.0, -0.5], rot: [Math.PI / 2, 0, 0], size: [7, 2.5], color: new THREE.Color(1.45, 1.45, 1.6) },
    // Warm lower bounce
    { pos: [0, -3.5, 3.0], rot: [-Math.PI / 2.5, 0, 0], size: [6, 4], color: new THREE.Color(0.55, 0.46, 0.4) },
  ];

  const createdGeos = [];
  const createdMats = [];
  for (const p of panels) {
    const geo = new THREE.PlaneGeometry(p.size[0], p.size[1]);
    const m = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    envScene.add(mesh);
    createdGeos.push(geo);
    createdMats.push(m);
  }

  const envRT = pmrem.fromScene(envScene, 0.04);
  for (const g of createdGeos) g.dispose();
  for (const m of createdMats) m.dispose();
  pmrem.dispose();
  return envRT;
}

function plaidTexture(base, stripeA, stripeB) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);

  g.fillStyle = stripeA;
  for (let i = 0; i < 256; i += 64) {
    g.fillRect(i, 0, 26, 256);
    g.fillRect(0, i, 256, 26);
  }
  g.fillStyle = stripeB;
  for (let i = 32; i < 256; i += 64) {
    g.fillRect(i, 0, 10, 256);
    g.fillRect(0, i, 256, 10);
  }
  // Subtle woven wool twill texture
  g.fillStyle = "rgba(255,255,255,0.06)";
  for (let y = 0; y < 256; y += 4) {
    for (let x = (y % 8) / 2; x < 256; x += 8) {
      g.fillRect(x, y, 4, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function knitTexture(baseHex, ribHex) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = ribHex;
  for (let x = 0; x < 128; x += 8) {
    g.fillRect(x, 0, 3, 128);
  }
  g.fillStyle = "rgba(255,255,255,0.08)";
  for (let y = 0; y < 128; y += 6) {
    g.fillRect(0, y, 128, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 2);
  return texture;
}

function softShadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, "rgba(6, 8, 16, 0.48)");
  grad.addColorStop(0.55, "rgba(6, 8, 16, 0.22)");
  grad.addColorStop(1, "rgba(6, 8, 16, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function blushTexture(hexStr) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, hexStr);
  grad.addColorStop(0.55, hexStr.replace(/[\d.]+\)$/, "0.45)"));
  grad.addColorStop(1, hexStr.replace(/[\d.]+\)$/, "0)"));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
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

function buildBubbleShellGeometry(w, h, tailH) {
  const hw = w / 2;
  const r = Math.min(h * 0.44, 0.22);
  const tailHalf = Math.min(0.11, w * 0.14);
  const y0 = tailH;
  const y1 = tailH + h;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, y0);
  shape.lineTo(-tailHalf, y0);
  // Soft organic curved pointer tail ending at (0, 0)
  shape.quadraticCurveTo(-tailHalf * 0.35, y0 * 0.52, 0, 0);
  shape.quadraticCurveTo(tailHalf * 0.35, y0 * 0.52, tailHalf, y0);
  shape.lineTo(hw - r, y0);
  shape.quadraticCurveTo(hw, y0, hw, y0 + r);
  shape.lineTo(hw, y1 - r);
  shape.quadraticCurveTo(hw, y1, hw - r, y1);
  shape.lineTo(-hw + r, y1);
  shape.quadraticCurveTo(-hw, y1, -hw, y1 - r);
  shape.lineTo(-hw, y0 + r);
  shape.quadraticCurveTo(-hw, y0, -hw + r, y0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.024,
    bevelSegments: 5,
    curveSegments: 16,
  });
  // Center extrusion depth around z = 0
  geo.translate(0, 0, -0.0275);
  return geo;
}

function createBubbleTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function createSpeechBubble() {
  const group = new THREE.Group();
  group.visible = false;

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbf8f3,
    roughness: 0.26,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    sheen: 0.35,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0xd9e0ff),
    transparent: true,
    opacity: 0,
  });

  const shellMesh = new THREE.Mesh(
    buildBubbleShellGeometry(1.1, 0.42, 0.14),
    shellMat,
  );
  shellMesh.renderOrder = 19;
  group.add(shellMesh);

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;

  const texture = createBubbleTexture(canvas);

  const textMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });

  const textMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.36), textMat);
  textMesh.position.set(0, 0.14 + 0.21, 0.062);
  textMesh.renderOrder = 20;
  group.add(textMesh);

  return {
    mesh: group,
    shellMesh,
    shellMat,
    textMesh,
    textMat,
    canvas,
    texture,
    text: "",
    open: 0,
    targetOpen: 0,
    baseY: 2.26,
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
  const maxCanvasW = 920;
  const font = "600 64px 'Wix Madefor Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.font = font;

  const padX = 76;
  const lines = wrapBubbleLines(ctx, text, maxCanvasW - padX * 2, 3);
  const widestLine = Math.max(
    180,
    ...lines.map((line) => ctx.measureText(line).width),
  );
  const canvasW = Math.min(maxCanvasW, Math.max(360, Math.ceil(widestLine + padX * 2)));
  const lineHeight = 76;
  const canvasH = Math.max(152, lines.length * lineHeight + 68);

  const sizeChanged = canvas.width !== canvasW || canvas.height !== canvasH;
  if (sizeChanged) {
    canvas.width = canvasW;
    canvas.height = canvasH;
  }
  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.font = font;
  ctx.fillStyle = "#1f1c24";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const startY = canvasH / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, canvasW / 2, startY + idx * lineHeight);
  });

  if (sizeChanged) {
    // WebGL2 allocates CanvasTexture with immutable texStorage2D; resizing the
    // canvas without replacing the texture fails texSubImage2D on the GPU.
    const oldTexture = bubble.texture;
    const nextTexture = createBubbleTexture(canvas);
    bubble.texture = nextTexture;
    bubble.textMat.map = nextTexture;
    bubble.textMat.needsUpdate = true;
    oldTexture.dispose();
  } else {
    bubble.texture.needsUpdate = true;
  }

  // Map canvas dimensions to clean world units; short messages get a compact pill.
  const pxToWorld = 1 / 460;
  const worldW = THREE.MathUtils.clamp(canvasW * pxToWorld, 0.88, 2.04);
  const worldH = THREE.MathUtils.clamp(canvasH * pxToWorld, 0.36, 0.72);
  const tailH = 0.14;

  const oldShellGeo = bubble.shellMesh.geometry;
  bubble.shellMesh.geometry = buildBubbleShellGeometry(worldW, worldH, tailH);
  oldShellGeo.dispose();

  const oldTextGeo = bubble.textMesh.geometry;
  bubble.textMesh.geometry = new THREE.PlaneGeometry(worldW - 0.08, worldH - 0.04);
  oldTextGeo.dispose();
  bubble.textMesh.position.set(0, tailH + worldH / 2, 0.064);
}

function buildHand(handSkinMat, cuffColor) {
  const hand = new THREE.Group();

  const cuff = new THREE.Mesh(
    new THREE.TorusGeometry(0.118, 0.036, 12, 24),
    fabricMat(cuffColor, 0.88),
  );
  cuff.rotation.x = Math.PI / 2;
  cuff.position.y = 0.085;
  hand.add(cuff);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.128, 20, 16), handSkinMat);
  palm.scale.set(1.0, 0.94, 0.9);
  hand.add(palm);

  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.036, 0.052, 6, 10),
    handSkinMat,
  );
  thumb.position.set(0.088, -0.012, 0.068);
  thumb.rotation.z = -0.58;
  thumb.rotation.x = 0.2;
  hand.add(thumb);

  return hand;
}

function buildBoot(bootColor, soleColor, cuffColor) {
  const boot = new THREE.Group();
  const bootMat = new THREE.MeshPhysicalMaterial({
    color: bootColor,
    roughness: 0.56,
    metalness: 0.04,
    clearcoat: 0.16,
    clearcoatRoughness: 0.55,
  });
  const soleMat = mat(soleColor, 0.88);

  // Rounded vinyl-toy boot body
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.178, 22, 16), bootMat);
  upper.scale.set(0.94, 0.86, 1.28);
  upper.position.set(0, 0.025, 0.045);
  boot.add(upper);

  // Chunky beveled sole + welt rim
  const sole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.166, 0.176, 0.058, 24),
    soleMat,
  );
  sole.scale.set(0.95, 1, 1.32);
  sole.position.set(0, -0.095, 0.045);
  boot.add(sole);

  const welt = new THREE.Mesh(
    new THREE.TorusGeometry(0.168, 0.016, 10, 24),
    mat(0x3a312d, 0.78),
  );
  welt.rotation.x = Math.PI / 2;
  welt.scale.set(0.95, 1.31, 1);
  welt.position.set(0, -0.068, 0.045);
  boot.add(welt);

  // Cozy folded knit sock collar
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.132, 0.042, 12, 24),
    fabricMat(cuffColor, 0.9),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.125, -0.015);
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

function chessBoardTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");

  const cell = size / 8;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const isLight = (row + col) % 2 === 0;
      g.fillStyle = isLight ? "#f0e1c6" : "#6b4328";
      g.fillRect(col * cell, row * cell, cell, cell);
    }
  }

  // Subtle wood grain lines across the board
  g.fillStyle = "rgba(40, 20, 8, 0.055)";
  for (let y = 0; y < size; y += 6) {
    g.fillRect(0, y, size, 2);
  }

  // Crisp brass inlay border
  g.strokeStyle = "rgba(218, 180, 102, 0.72)";
  g.lineWidth = 4;
  g.strokeRect(2, 2, size - 4, size - 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const CHESS_CYCLE_SEC = 5.6;

function chessMoveState(t) {
  const cycleIndex = Math.floor(t / CHESS_CYCLE_SEC);
  const phase = (t % CHESS_CYCLE_SEC) / CHESS_CYCLE_SEC; // 0..1
  const isWhiteTurn = phase < 0.5;
  const local = isWhiteTurn ? phase * 2 : (phase - 0.5) * 2; // 0..1 within turn
  // 0..0.52 = pondering, 0.52..0.86 = piece moves in arc, 0.86..1.0 = clock press & settle
  const rawMove = THREE.MathUtils.clamp((local - 0.52) / 0.34, 0, 1);
  const moveU = rawMove * rawMove * (3 - 2 * rawMove); // smoothstep
  const reach =
    local >= 0.42 && local <= 0.94
      ? Math.sin(((local - 0.42) / 0.52) * Math.PI)
      : 0;
  const reverse = cycleIndex % 2 === 1;
  return { isWhiteTurn, local, moveU, reach, reverse };
}

function buildChessSet({ collab = false } = {}) {
  const group = new THREE.Group();

  const walnutMat = new THREE.MeshPhysicalMaterial({
    color: 0x4f301c,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.28,
  });
  const brassMat = mat(0xd4af5a, 0.3, 0.78);
  const ivoryMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7efe0,
    roughness: 0.32,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });
  const ebonyMat = new THREE.MeshPhysicalMaterial({
    color: 0x26211f,
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 0.48,
    clearcoatRoughness: 0.22,
  });

  // Turned wooden pedestal table (LatheGeometry)
  const pedestalProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.21, 0.032),
    new THREE.Vector2(0.11, 0.075),
    new THREE.Vector2(0.055, 0.14),
    new THREE.Vector2(0.046, 0.34),
    new THREE.Vector2(0.085, 0.41),
    new THREE.Vector2(0.16, 0.47),
    new THREE.Vector2(0.16, 0.495),
    new THREE.Vector2(0.0, 0.495),
  ];
  const pedestal = new THREE.Mesh(
    new THREE.LatheGeometry(pedestalProfile, 20),
    walnutMat,
  );
  group.add(pedestal);

  // Tabletop frame + brass inlay lip
  const frameY = 0.52;
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.052, 0.68),
    walnutMat,
  );
  frame.position.y = frameY;
  group.add(frame);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(0.585, 0.008, 0.585),
    brassMat,
  );
  trim.position.y = frameY + 0.024;
  group.add(trim);

  // 8x8 procedural chessboard surface
  const boardSize = 0.56;
  const boardY = frameY + 0.029;
  const boardTex = chessBoardTexture();
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(boardSize, boardSize),
    new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.38,
      metalness: 0.04,
    }),
  );
  boardMesh.rotation.x = -Math.PI / 2;
  boardMesh.position.y = boardY;
  group.add(boardMesh);

  // Shared LatheGeometry profiles for Staunton chess pieces
  const pawnGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.022, 0.0),
      new THREE.Vector2(0.02, 0.012),
      new THREE.Vector2(0.013, 0.024),
      new THREE.Vector2(0.009, 0.046),
      new THREE.Vector2(0.014, 0.052),
      new THREE.Vector2(0.015, 0.064),
      new THREE.Vector2(0.009, 0.073),
      new THREE.Vector2(0.0, 0.075),
    ],
    14,
  );
  const rookGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.025, 0.0),
      new THREE.Vector2(0.022, 0.016),
      new THREE.Vector2(0.015, 0.03),
      new THREE.Vector2(0.014, 0.07),
      new THREE.Vector2(0.022, 0.078),
      new THREE.Vector2(0.022, 0.095),
      new THREE.Vector2(0.015, 0.095),
      new THREE.Vector2(0.015, 0.088),
      new THREE.Vector2(0.0, 0.088),
    ],
    14,
  );
  const bishopGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.024, 0.0),
      new THREE.Vector2(0.021, 0.016),
      new THREE.Vector2(0.014, 0.034),
      new THREE.Vector2(0.011, 0.066),
      new THREE.Vector2(0.018, 0.084),
      new THREE.Vector2(0.011, 0.102),
      new THREE.Vector2(0.006, 0.109),
      new THREE.Vector2(0.0, 0.111),
    ],
    14,
  );
  const queenGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.026, 0.0),
      new THREE.Vector2(0.023, 0.018),
      new THREE.Vector2(0.015, 0.038),
      new THREE.Vector2(0.012, 0.082),
      new THREE.Vector2(0.022, 0.102),
      new THREE.Vector2(0.014, 0.112),
      new THREE.Vector2(0.008, 0.122),
      new THREE.Vector2(0.0, 0.124),
    ],
    16,
  );
  const kingGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.028, 0.0),
      new THREE.Vector2(0.025, 0.018),
      new THREE.Vector2(0.016, 0.04),
      new THREE.Vector2(0.013, 0.09),
      new THREE.Vector2(0.023, 0.112),
      new THREE.Vector2(0.016, 0.124),
      new THREE.Vector2(0.0, 0.126),
    ],
    16,
  );
  const crossVGeo = new THREE.BoxGeometry(0.006, 0.024, 0.006);
  const crossHGeo = new THREE.BoxGeometry(0.018, 0.006, 0.006);

  const pieceGeos = {
    pawn: pawnGeo,
    rook: rookGeo,
    bishop: bishopGeo,
    queen: queenGeo,
    king: kingGeo,
  };

  const cell = boardSize / 8;
  const squarePos = (col, row) => ({
    x: (col - 3.5) * cell,
    z: (row - 3.5) * cell,
  });

  function makePiece(type, isWhite) {
    const pieceMat = isWhite ? ivoryMat : ebonyMat;
    if (type !== "king") {
      return new THREE.Mesh(pieceGeos[type], pieceMat);
    }
    const kingGroup = new THREE.Group();
    kingGroup.add(new THREE.Mesh(kingGeo, pieceMat));
    const v = new THREE.Mesh(crossVGeo, pieceMat);
    v.position.y = 0.136;
    const h = new THREE.Mesh(crossHGeo, pieceMat);
    h.position.y = 0.14;
    kingGroup.add(v, h);
    return kingGroup;
  }

  // Static mid-game layout: White on rows 5-7 (-z / near player), Black on rows 0-2 (+z / opposite)
  const staticPieces = [
    ["king", true, 6, 7],
    ["rook", true, 5, 7],
    ["bishop", true, 2, 5],
    ["pawn", true, 5, 6],
    ["pawn", true, 6, 6],
    ["pawn", true, 4, 4],
    ["pawn", true, 1, 5],
    ["king", false, 6, 0],
    ["rook", false, 3, 0],
    ["queen", false, 2, 1],
    ["pawn", false, 5, 1],
    ["pawn", false, 6, 2],
    ["pawn", false, 3, 3],
    ["pawn", false, 1, 2],
  ];
  for (const [type, isWhite, col, row] of staticPieces) {
    const p = makePiece(type, isWhite);
    const pos = squarePos(col, row);
    p.position.set(pos.x, boardY, pos.z);
    group.add(p);
  }

  // Animated pieces (white queen & black bishop) that glide in parabolic arcs
  const whiteFrom = squarePos(3, 5);
  const whiteTo = squarePos(5, 3);
  const activeWhite = makePiece("queen", true);
  activeWhite.position.set(whiteFrom.x, boardY, whiteFrom.z);
  group.add(activeWhite);

  const blackFrom = squarePos(4, 1);
  const blackTo = squarePos(2, 3);
  const activeBlack = makePiece("bishop", false);
  activeBlack.position.set(blackFrom.x, boardY, blackFrom.z);
  group.add(activeBlack);

  // Mini wooden chess clock resting beside the board
  const clockGroup = new THREE.Group();
  const clockBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.056, 0.16),
    walnutMat,
  );
  clockBody.position.y = 0.028;
  clockGroup.add(clockBody);

  const dialGeo = new THREE.CircleGeometry(0.02, 14);
  const dialMat = mat(0xf7f1e1, 0.5);
  const handGeo = new THREE.BoxGeometry(0.004, 0.015, 0.003);
  const handMat = mat(0x2a2320, 0.6);
  for (const dz of [-0.038, 0.038]) {
    const dial = new THREE.Mesh(dialGeo, dialMat);
    dial.rotation.y = Math.PI / 2;
    dial.position.set(0.0435, 0.03, dz);
    clockGroup.add(dial);

    const hand = new THREE.Mesh(handGeo, handMat);
    hand.rotation.y = Math.PI / 2;
    hand.rotation.x = dz < 0 ? 0.55 : -0.8;
    hand.position.set(0.045, 0.034, dz);
    clockGroup.add(hand);
  }

  const plungerGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.018, 12);
  const plungerWhite = new THREE.Mesh(plungerGeo, brassMat);
  plungerWhite.position.set(0, 0.064, -0.038);
  const plungerBlack = new THREE.Mesh(plungerGeo, brassMat);
  plungerBlack.position.set(0, 0.064, 0.038);
  clockGroup.add(plungerWhite, plungerBlack);

  clockGroup.position.set(0.305, frameY + 0.026, 0);
  if (collab) {
    clockGroup.position.set(0.305, frameY + 0.026, 0.14);
  }
  group.add(clockGroup);

  group.traverse((child) => {
    if (child.isMesh && child.material && !child.material.transparent) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  return {
    group,
    boardY,
    activeWhite,
    whiteFrom,
    whiteTo,
    activeBlack,
    blackFrom,
    blackTo,
    plungerWhite,
    plungerBlack,
  };
}

function animateChessSet(chessSet, t) {
  const { isWhiteTurn, local, moveU, reverse } = chessMoveState(t);

  // White piece moves during first half of cycle; rests at end position during second half
  const wProgress = isWhiteTurn ? moveU : 1;
  const wT = reverse ? 1 - wProgress : wProgress;
  const wArc = isWhiteTurn ? Math.sin(moveU * Math.PI) * 0.13 : 0;
  chessSet.activeWhite.position.set(
    THREE.MathUtils.lerp(chessSet.whiteFrom.x, chessSet.whiteTo.x, wT),
    chessSet.boardY + wArc,
    THREE.MathUtils.lerp(chessSet.whiteFrom.z, chessSet.whiteTo.z, wT),
  );

  // Black piece moves during second half of cycle; rests at start/end during first half
  const bProgress = isWhiteTurn ? 0 : moveU;
  const bT = reverse ? 1 - bProgress : bProgress;
  const bArc = !isWhiteTurn ? Math.sin(moveU * Math.PI) * 0.13 : 0;
  chessSet.activeBlack.position.set(
    THREE.MathUtils.lerp(chessSet.blackFrom.x, chessSet.blackTo.x, bT),
    chessSet.boardY + bArc,
    THREE.MathUtils.lerp(chessSet.blackFrom.z, chessSet.blackTo.z, bT),
  );

  // Chess clock plungers alternate once each move lands
  const whiteClockDown = (isWhiteTurn && local > 0.86) || (!isWhiteTurn && local <= 0.86);
  chessSet.plungerWhite.position.y = whiteClockDown ? 0.058 : 0.066;
  chessSet.plungerBlack.position.y = whiteClockDown ? 0.066 : 0.058;
}

function metrobusLedTexture(label = "34AS SÖĞÜTLÜÇEŞME • YER YOK! • ") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "#14110f";
  g.fillRect(0, 0, 512, 64);

  // Subtle LED matrix grid
  g.fillStyle = "rgba(255, 168, 24, 0.08)";
  for (let x = 0; x < 512; x += 6) {
    for (let y = 0; y < 64; y += 6) {
      g.fillRect(x, y, 4, 4);
    }
  }

  g.fillStyle = "#ffb01f";
  g.font = "bold 30px monospace";
  g.textBaseline = "middle";
  g.fillText(label, 12, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function metrobusBrake(t) {
  const brakeCycle = t % 6.5;
  return brakeCycle > 5.2 && brakeCycle < 5.95
    ? Math.sin(((brakeCycle - 5.2) / 0.75) * Math.PI)
    : 0;
}

function metrobusWindowTexture(kind) {
  const canvas = document.createElement("canvas");
  canvas.width = kind === "front" ? 256 : 512;
  canvas.height = 128;
  const g = canvas.getContext("2d");

  // Tinted bus glass gradient
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#1c2636");
  grad.addColorStop(1, "#2a394e");
  g.fillStyle = grad;
  g.fillRect(0, 0, canvas.width, canvas.height);

  // Hanging yellow interior straps in the background
  g.strokeStyle = "rgba(244, 180, 26, 0.65)";
  g.lineWidth = 4;
  const strapCount = kind === "front" ? 3 : 7;
  for (let i = 0; i < strapCount; i++) {
    const sx = (canvas.width / (strapCount + 1)) * (i + 1);
    g.beginPath();
    g.moveTo(sx, 0);
    g.lineTo(sx, 24);
    g.stroke();
    g.beginPath();
    g.arc(sx, 31, 7, 0, Math.PI * 2);
    g.stroke();
  }

  // Helper to draw a hilariously squished passenger pressed against the glass
  const drawSquishedFace = (x, y, r, skin, expr, hasCap = false) => {
    // Little shoulders
    g.fillStyle = "rgba(32, 38, 52, 0.85)";
    g.beginPath();
    g.arc(x, y + r * 1.45, r * 1.15, Math.PI, 0);
    g.fill();

    // Squished head pressed flat on window
    g.fillStyle = skin;
    g.beginPath();
    g.ellipse(x, y, r * 1.08, r * 0.96, 0, 0, Math.PI * 2);
    g.fill();

    if (hasCap) {
      g.fillStyle = "#222938";
      g.beginPath();
      g.arc(x, y - r * 0.3, r * 1.05, Math.PI, 0);
      g.fill();
      g.fillRect(x - r * 1.1, y - r * 0.35, r * 2.2, 6);
    }

    // Squished facial expression
    g.strokeStyle = "#221d24";
    g.fillStyle = "#221d24";
    g.lineWidth = 3;
    g.lineCap = "round";
    if (expr === "dizzy") {
      // > < eyes + wavy mouth
      g.beginPath();
      g.moveTo(x - 10, y - 5);
      g.lineTo(x - 4, y - 1);
      g.lineTo(x - 10, y + 3);
      g.moveTo(x + 10, y - 5);
      g.lineTo(x + 4, y - 1);
      g.lineTo(x + 10, y + 3);
      g.stroke();
      g.beginPath();
      g.arc(x, y + 9, 4, 0, Math.PI * 2);
      g.stroke();
    } else if (expr === "wide") {
      // O_O wide shocked eyes
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(x - 8, y - 2, 5.5, 0, Math.PI * 2);
      g.arc(x + 8, y - 2, 5.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#1c1a22";
      g.beginPath();
      g.arc(x - 8, y - 2, 2.2, 0, Math.PI * 2);
      g.arc(x + 8, y - 2, 2.2, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(x, y + 10, 5, 3, 0, 0, Math.PI * 2);
      g.fill();
    } else if (expr === "driver") {
      // Determined brows + steering wheel
      g.beginPath();
      g.moveTo(x - 12, y - 7);
      g.lineTo(x - 3, y - 4);
      g.moveTo(x + 12, y - 7);
      g.lineTo(x + 3, y - 4);
      g.stroke();
      g.beginPath();
      g.arc(x - 7, y, 2.6, 0, Math.PI * 2);
      g.arc(x + 7, y, 2.6, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(x - 6, y + 10);
      g.lineTo(x + 6, y + 10);
      g.stroke();
      // Steering wheel arc
      g.strokeStyle = "#12151c";
      g.lineWidth = 6;
      g.beginPath();
      g.arc(x, y + 36, 20, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    } else {
      // Squished cheek press
      g.beginPath();
      g.arc(x - 7, y - 2, 2.5, 0, Math.PI * 2);
      g.arc(x + 7, y - 2, 2.5, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(x - 5, y + 8);
      g.quadraticCurveTo(x, y + 5, x + 5, y + 8);
      g.stroke();
    }

    // Little flat palm pressed against the glass
    if (!hasCap) {
      g.fillStyle = skin;
      g.beginPath();
      g.ellipse(x + r * 0.95, y + r * 0.45, 7, 9, 0.2, 0, Math.PI * 2);
      g.fill();
    }
  };

  if (kind === "front") {
    // Determined IETT driver on left, two squished commuters by the door on right
    drawSquishedFace(74, 72, 24, "#f0d4bc", "driver", true);
    drawSquishedFace(156, 74, 21, "#f3dfd0", "wide");
    drawSquishedFace(208, 78, 20, "#e6c3a8", "dizzy");
  } else {
    // Packed side window: commuters squeezed shoulder-to-shoulder
    const crowd = [
      [52, 74, 22, "#f3dfd0", "dizzy"],
      [112, 70, 23, "#e6c2a5", "wide"],
      [172, 76, 21, "#f5e2d2", "flat"],
      [234, 72, 23, "#deb496", "dizzy"],
      [296, 75, 22, "#f2d8c2", "wide"],
      [356, 71, 22, "#e8c4a8", "flat"],
      [418, 76, 21, "#f4e1d1", "dizzy"],
      [470, 73, 21, "#e2bc9f", "wide"],
    ];
    for (const [cx, cy, cr, skin, expr] of crowd) {
      drawSquishedFace(cx, cy, cr, skin, expr);
    }
  }

  // Diagonal glossy glass reflection streaks
  g.fillStyle = "rgba(255, 255, 255, 0.12)";
  for (let x = -40; x < canvas.width; x += 110) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 28, 0);
    g.lineTo(x - 16, 128);
    g.lineTo(x - 44, 128);
    g.closePath();
    g.fill();
  }

  // Window pillar dividers
  if (kind === "side") {
    g.fillStyle = "#191e28";
    g.fillRect(162, 0, 10, 128);
    g.fillRect(336, 0, 10, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function metrobusPlateTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "#f4f6f9";
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = "#1652b8";
  g.fillRect(0, 0, 36, 64);
  g.fillStyle = "#ffffff";
  g.font = "bold 18px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("TR", 18, 42);
  g.fillStyle = "#17191f";
  g.font = "bold 34px monospace";
  g.fillText("34 İBB 034", 146, 35);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function metrobusRoadTextures() {
  const roadCanvas = document.createElement("canvas");
  roadCanvas.width = 256;
  roadCanvas.height = 256;
  const g = roadCanvas.getContext("2d");

  // Asphalt base
  g.fillStyle = "#2b2f3a";
  g.fillRect(0, 0, 256, 256);

  // Subtle asphalt grain
  g.fillStyle = "rgba(255,255,255,0.04)";
  for (let i = 0; i < 180; i++) {
    g.fillRect((i * 73) % 256, (i * 41) % 256, 3, 3);
  }

  // Yellow Metrobüs dedicated lane edge lines
  g.fillStyle = "#f5be2e";
  g.fillRect(14, 0, 8, 256);
  g.fillRect(234, 0, 8, 256);

  // Scrolling dashed center lane markings
  g.fillStyle = "#e6ebf4";
  g.fillRect(122, 16, 12, 88);
  g.fillRect(122, 144, 12, 88);

  const roadTex = new THREE.CanvasTexture(roadCanvas);
  roadTex.colorSpace = THREE.SRGBColorSpace;
  roadTex.wrapS = THREE.ClampToEdgeWrapping;
  roadTex.wrapT = THREE.RepeatWrapping;
  roadTex.repeat.set(1, 2.2);

  // Static soft edge alpha mask so the road fades cleanly into the transparent stage
  const alphaCanvas = document.createElement("canvas");
  alphaCanvas.width = 128;
  alphaCanvas.height = 128;
  const ag = alphaCanvas.getContext("2d");
  ag.fillStyle = "#ffffff";
  ag.fillRect(0, 0, 128, 128);

  // Fade top & bottom (front & rear of road)
  const vGrad = ag.createLinearGradient(0, 0, 0, 128);
  vGrad.addColorStop(0, "rgba(0,0,0,1)");
  vGrad.addColorStop(0.18, "rgba(0,0,0,0)");
  vGrad.addColorStop(0.82, "rgba(0,0,0,0)");
  vGrad.addColorStop(1, "rgba(0,0,0,1)");
  ag.fillStyle = vGrad;
  ag.fillRect(0, 0, 128, 128);

  // Soft side fade
  const hGrad = ag.createLinearGradient(0, 0, 128, 0);
  hGrad.addColorStop(0, "rgba(0,0,0,1)");
  hGrad.addColorStop(0.1, "rgba(0,0,0,0)");
  hGrad.addColorStop(0.9, "rgba(0,0,0,0)");
  hGrad.addColorStop(1, "rgba(0,0,0,1)");
  ag.fillStyle = hGrad;
  ag.fillRect(0, 0, 128, 128);

  const alphaTex = new THREE.CanvasTexture(alphaCanvas);
  return { roadTex, alphaTex };
}

function buildIstanbulkart() {
  const card = new THREE.Group();
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 100;
  const g = canvas.getContext("2d");

  // Classic Istanbulkart warm yellow + turquoise wave
  g.fillStyle = "#f7c81c";
  g.fillRect(0, 0, 160, 100);
  g.fillStyle = "#1c8bd6";
  g.beginPath();
  g.moveTo(0, 58);
  g.quadraticCurveTo(80, 32, 160, 62);
  g.lineTo(160, 100);
  g.lineTo(0, 100);
  g.closePath();
  g.fill();
  g.fillStyle = "#e6492d";
  g.beginPath();
  g.arc(34, 34, 14, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.font = "bold 16px sans-serif";
  g.fillText("İSTANBULKART", 22, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const bodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.24, 0.15, 0.02), {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.005);
  const body = new THREE.Mesh(bodyGeo, mat(0xf7c81c, 0.35, 0.1));
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 });
  const faceGeo = new THREE.PlaneGeometry(0.22, 0.135);
  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.z = 0.011;
  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.z = -0.011;
  back.rotation.y = Math.PI;

  card.add(body, front, back);
  return card;
}

function buildMetrobus({ collab = false } = {}) {
  const group = new THREE.Group();

  // Scrolling Metrobüs dedicated lane strip underneath
  const { roadTex, alphaTex } = metrobusRoadTextures();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(collab ? 1.56 : 1.36, collab ? 3.6 : 2.6),
    new THREE.MeshBasicMaterial({
      map: roadTex,
      alphaMap: alphaTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.012, collab ? -0.14 : -0.02);
  group.add(road);

  const chassis = new THREE.Group();
  group.add(chassis);

  // Materials (IETT Istanbul Metrobüs livery: glossy white + yellow + vermilion accent)
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f6f9,
    roughness: 0.32,
    metalness: 0.06,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
  });
  const yellowMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5b818,
    roughness: 0.35,
    metalness: 0.08,
    clearcoat: 0.35,
  });
  const accentMat = mat(0xe54d2e, 0.42, 0.05);
  const darkMat = mat(0x272b35, 0.72, 0.12);
  const bellowsMat = mat(0x3a3f4b, 0.85, 0.05);
  const chromeMat = mat(0xcad2de, 0.25, 0.75);

  const frontWindowTex = metrobusWindowTexture("front");
  const sideWindowTex = metrobusWindowTexture("side");
  const frontGlassMat = new THREE.MeshPhysicalMaterial({
    map: frontWindowTex,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: 0.85,
  });
  const sideGlassMat = new THREE.MeshPhysicalMaterial({
    map: sideWindowTex,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: 0.85,
  });

  // --- Front section (z from -0.08 to +0.92, y from 0.14 to 0.62) ---
  const frontSection = new THREE.Group();
  chassis.add(frontSection);

  const frontBodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.84, 0.44, 0.08), {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.022,
    bevelSegments: 4,
    curveSegments: 10,
  });
  frontBodyGeo.translate(0, 0, -0.48);
  const frontBody = new THREE.Mesh(frontBodyGeo, bodyMat);
  frontBody.position.set(0, 0.38, 0.42);
  frontSection.add(frontBody);

  // Iconic yellow lower band + orange-red pinstripe on front section
  const frontYellowBand = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.11, 0.96), yellowMat);
  frontYellowBand.position.set(0, 0.22, 0.42);
  frontSection.add(frontYellowBand);

  const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(0.905, 0.024, 0.965), accentMat);
  frontStripe.position.set(0, 0.285, 0.42);
  frontSection.add(frontStripe);

  // Front windshield with determined driver & squished commuters
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.22), frontGlassMat);
  windshield.position.set(0, 0.385, 0.935);
  frontSection.add(windshield);

  // Windshield wiper
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.012), darkMat);
  wiper.position.set(-0.14, 0.295, 0.942);
  wiper.rotation.z = 0.22;
  frontSection.add(wiper);

  // Scrolling amber LED route display ("34AS SÖĞÜTLÜÇEŞME • YER YOK!")
  const ledBezel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.095, 0.026), darkMat);
  ledBezel.position.set(0, 0.545, 0.922);
  frontSection.add(ledBezel);

  const ledTex = metrobusLedTexture(
    collab
      ? "34AS SÖĞÜTLÜÇEŞME • BİRLİKTE! • "
      : "34AS SÖĞÜTLÜÇEŞME • YER YOK! • ",
  );
  const ledScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.64, 0.072),
    new THREE.MeshStandardMaterial({
      map: ledTex,
      emissive: 0xffa61a,
      emissiveMap: ledTex,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    }),
  );
  ledScreen.position.set(0, 0.545, 0.938);
  frontSection.add(ledScreen);

  // Front bumper + "34 İBB 034" plate + glowing headlights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.085, 0.07), darkMat);
  frontBumper.position.set(0, 0.175, 0.925);
  frontSection.add(frontBumper);

  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.056),
    new THREE.MeshBasicMaterial({ map: metrobusPlateTexture() }),
  );
  plate.position.set(0, 0.175, 0.963);
  frontSection.add(plate);

  const headlightGeo = new THREE.SphereGeometry(0.045, 14, 12);
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff7dc,
    emissive: 0xffe49c,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  for (const s of [-1, 1]) {
    const lamp = new THREE.Mesh(headlightGeo, headlightMat);
    lamp.scale.set(1.15, 0.78, 0.5);
    lamp.position.set(s * 0.31, 0.225, 0.935);
    frontSection.add(lamp);

    // Side mirrors on curved stalks
    const stalkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.43, 0.44, 0.88),
      new THREE.Vector3(s * 0.52, 0.46, 0.94),
      new THREE.Vector3(s * 0.52, 0.39, 0.96),
    ]);
    const stalk = new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 10, 0.011, 6, false), darkMat);
    frontSection.add(stalk);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.032), darkMat);
    mirror.position.set(s * 0.52, 0.38, 0.96);
    frontSection.add(mirror);
  }

  // Packed side windows on front section (left & right)
  const frontSideWinGeo = new THREE.PlaneGeometry(0.86, 0.21);
  for (const s of [-1, 1]) {
    const win = new THREE.Mesh(frontSideWinGeo, sideGlassMat);
    win.position.set(s * 0.452, 0.425, 0.42);
    win.rotation.y = s * (Math.PI / 2);
    frontSection.add(win);
  }

  // Yellow rooftop safety grab rail in front of the character
  const railCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.62, 0.78),
    new THREE.Vector3(-0.34, 0.70, 0.78),
    new THREE.Vector3(0.34, 0.70, 0.78),
    new THREE.Vector3(0.34, 0.62, 0.78),
  ]);
  const roofRail = new THREE.Mesh(
    new THREE.TubeGeometry(railCurve, 20, 0.016, 8, false),
    yellowMat,
  );
  frontSection.add(roofRail);

  // --- Articulated Accordion Bellows (Körük) at z = -0.18 ---
  const bellowsGroup = new THREE.Group();
  bellowsGroup.position.set(0, 0.38, -0.18);
  chassis.add(bellowsGroup);

  const pleatGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.80, 0.42, 0.06), {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 8,
  });
  pleatGeo.translate(0, 0, -0.018);
  for (let i = 0; i < 4; i++) {
    const pleat = new THREE.Mesh(pleatGeo, bellowsMat);
    pleat.position.z = 0.085 - i * 0.058;
    bellowsGroup.add(pleat);
  }

  // --- Rear articulated section (pivots at the körük!) ---
  const rearSection = new THREE.Group();
  rearSection.position.set(0, 0, -0.26);
  chassis.add(rearSection);

  const rearLen = collab ? 0.96 : 0.66;
  const rearCenterZ = collab ? -0.50 : -0.36;
  const rearBackZ = rearCenterZ - rearLen / 2;

  const rearBodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.84, 0.44, 0.08), {
    depth: rearLen,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.022,
    bevelSegments: 4,
    curveSegments: 10,
  });
  rearBodyGeo.translate(0, 0, -rearLen / 2);
  const rearBody = new THREE.Mesh(rearBodyGeo, bodyMat);
  rearBody.position.set(0, 0.38, rearCenterZ);
  rearSection.add(rearBody);

  const rearYellowBand = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.11, rearLen), yellowMat);
  rearYellowBand.position.set(0, 0.22, rearCenterZ);
  rearSection.add(rearYellowBand);

  const rearStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.905, 0.024, rearLen + 0.005),
    accentMat,
  );
  rearStripe.position.set(0, 0.285, rearCenterZ);
  rearSection.add(rearStripe);

  const rearSideWinGeo = new THREE.PlaneGeometry(collab ? 0.86 : 0.58, 0.21);
  for (const s of [-1, 1]) {
    const win = new THREE.Mesh(rearSideWinGeo, sideGlassMat);
    win.position.set(s * 0.452, 0.425, rearCenterZ);
    win.rotation.y = s * (Math.PI / 2);
    rearSection.add(win);
  }

  // Second rooftop grab rail for the rear co-rider in collaborated mode
  if (collab) {
    const rearRailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.62, -0.10),
      new THREE.Vector3(-0.34, 0.70, -0.10),
      new THREE.Vector3(0.34, 0.70, -0.10),
      new THREE.Vector3(0.34, 0.62, -0.10),
    ]);
    const rearRail = new THREE.Mesh(
      new THREE.TubeGeometry(rearRailCurve, 20, 0.016, 8, false),
      yellowMat,
    );
    rearSection.add(rearRail);
  }

  // Rear brake lights (flare bright red during "ani fren"!)
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xcc2222,
    emissive: 0xff261b,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });
  const brakeLightGeo = new THREE.BoxGeometry(0.14, 0.055, 0.025);
  const brakeLights = [];
  for (const s of [-1, 1]) {
    const bl = new THREE.Mesh(brakeLightGeo, brakeLightMat);
    bl.position.set(s * 0.30, 0.24, rearBackZ - 0.035);
    rearSection.add(bl);
    brakeLights.push(bl);
  }

  // Exhaust pipe at rear-left
  const rearExhaustZ = rearBackZ - 0.05;
  const exhaustPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.03, 0.12, 10),
    chromeMat,
  );
  exhaustPipe.rotation.x = Math.PI / 2;
  exhaustPipe.position.set(-0.30, 0.14, rearExhaustZ);
  rearSection.add(exhaustPipe);

  // Roof AC unit (Klima) on the rear section (pushed back when co-rider sits on rear roof)
  const acZ = collab ? -0.82 : -0.36;
  const acDepth = collab ? 0.28 : 0.42;
  const acGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.54, 0.08, 0.025), {
    depth: acDepth,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 3,
  });
  acGeo.translate(0, 0, -acDepth / 2);
  const acUnit = new THREE.Mesh(acGeo, bodyMat);
  acUnit.position.set(0, 0.655, acZ);
  rearSection.add(acUnit);

  const ventMat = mat(0x3a404c, 0.8);
  for (const dz of collab ? [-0.06, 0.06] : [-0.1, 0.0, 0.1]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.012, 0.045), ventMat);
    vent.position.set(0, 0.708, acZ + dz);
    rearSection.add(vent);
  }

  // Wind-bent roof whip antenna
  const antZ = rearBackZ + 0.11;
  const antCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.26, 0.63, antZ),
    new THREE.Vector3(-0.26, 0.80, antZ - 0.08),
    new THREE.Vector3(-0.26, 0.88, antZ - 0.24),
  ]);
  const antenna = new THREE.Mesh(
    new THREE.TubeGeometry(antCurve, 10, 0.008, 6, false),
    darkMat,
  );
  rearSection.add(antenna);

  // Tiny Istanbul Seagull (Martı) hitching a free ride on the rear AC unit!
  const marti = new THREE.Group();
  const martiWhite = mat(0xfbfbfd, 0.85);
  const martiWingMat = mat(0x9aa4b4, 0.85);
  const martiBeakMat = mat(0xf59f1a, 0.45);
  const martiBody = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), martiWhite);
  martiBody.scale.set(0.85, 0.8, 1.35);
  martiBody.position.y = 0.06;
  const martiHead = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), martiWhite);
  martiHead.position.set(0, 0.135, 0.065);
  const martiBeak = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 8), martiBeakMat);
  martiBeak.rotation.x = Math.PI / 2;
  martiBeak.position.set(0, 0.13, 0.13);
  const martiEyeGeo = new THREE.SphereGeometry(0.009, 8, 6);
  const martiEyeMat = mat(0x181a20, 0.2);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(martiEyeGeo, martiEyeMat);
    eye.position.set(s * 0.032, 0.145, 0.102);
    marti.add(eye);
    const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.08, 4, 8), martiWingMat);
    wing.rotation.x = Math.PI / 2 - 0.15;
    wing.position.set(s * 0.062, 0.065, -0.01);
    marti.add(wing);
  }
  marti.add(martiBody, martiHead, martiBeak);
  marti.position.set(0.16, 0.71, acZ + 0.02);
  marti.rotation.y = 0.25;
  rearSection.add(marti);

  // Rooftop rider seat anchors (used in collaborated mode so riders inherit bus pitch & körük flex)
  const frontSeat = new THREE.Object3D();
  frontSeat.position.set(0, 0.60, 0.48);
  frontSection.add(frontSeat);

  const rearSeat = new THREE.Object3D();
  rearSeat.position.set(0, 0.60, -0.44);
  rearSection.add(rearSeat);

  // --- 6 Spinning Wheels (shared geometries) ---
  const tireGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.075, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.082, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const lugGeo = new THREE.BoxGeometry(0.086, 0.09, 0.018);
  const tireMat = mat(0x1f222a, 0.92);

  const wheels = [];
  const wheelDefs = [
    { parent: frontSection, z: 0.64 },
    { parent: frontSection, z: 0.04 },
    { parent: rearSection, z: collab ? -0.68 : -0.44 },
  ];
  for (const def of wheelDefs) {
    for (const s of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.add(
        new THREE.Mesh(tireGeo, tireMat),
        new THREE.Mesh(rimGeo, chromeMat),
        new THREE.Mesh(lugGeo, darkMat),
      );
      wheel.position.set(s * 0.42, 0.118, def.z);
      def.parent.add(wheel);
      wheels.push(wheel);
    }
  }

  // --- Comic Exhaust Puffs (Egzoz Dumanı) ---
  const puffGeo = new THREE.SphereGeometry(0.052, 10, 8);
  const exhaustPuffs = [];
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(
      puffGeo,
      new THREE.MeshBasicMaterial({
        color: 0xcbd2dc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    rearSection.add(puff);
    exhaustPuffs.push(puff);
  }

  // --- Speed / Wind Streaks zipping past ---
  const streakGeo = new THREE.CapsuleGeometry(0.008, 0.28, 4, 6);
  streakGeo.rotateX(Math.PI / 2);
  const windStreaks = [];
  const streakSeeds = [
    { x: -0.62, y: 1.55, phase: 0.0 },
    { x: 0.65, y: 1.85, phase: 0.23 },
    { x: -0.58, y: 0.95, phase: 0.47 },
    { x: 0.60, y: 1.25, phase: 0.71 },
    { x: 0.08, y: 2.18, phase: 0.88 },
  ];
  for (const seed of streakSeeds) {
    const streak = new THREE.Mesh(
      streakGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    streak.userData = seed;
    group.add(streak);
    windStreaks.push(streak);
  }

  // Cast & receive soft shadows on opaque bus meshes
  chassis.traverse((child) => {
    if (child.isMesh && child.material && !child.material.transparent) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  return {
    group,
    chassis,
    rearSection,
    bellowsGroup,
    frontSeat,
    rearSeat,
    rearExhaustZ,
    wheels,
    ledTex,
    roadTex,
    brakeLightMat,
    wiper,
    exhaustPuffs,
    windStreaks,
    marti,
  };
}

function animateMetrobus(mb, t, braking) {
  // Engine rumble + road bounce + periodic comic "ani fren" nose-dive
  const busBounceY = Math.sin(t * 15) * 0.01 + Math.sin(t * 6.3) * 0.018;
  mb.chassis.position.y = busBounceY;
  mb.chassis.rotation.x = braking * 0.085 + Math.sin(t * 6.3) * 0.014;
  mb.chassis.rotation.z = Math.sin(t * 3.1) * 0.032;

  // Articulated rear section & körük flexes smoothly behind
  mb.rearSection.rotation.y = Math.sin(t * 2.4) * 0.065;
  mb.rearSection.rotation.z = Math.sin(t * 3.1 - 0.6) * 0.035;
  mb.bellowsGroup.rotation.y = mb.rearSection.rotation.y * 0.5;

  // Brake lights flare bright red during sudden braking
  mb.brakeLightMat.emissiveIntensity = 0.55 + braking * 2.6;

  // Occasional wiper swipe
  mb.wiper.rotation.z = 0.22 + Math.sin(t * 3.2) * 0.16;

  // Fast-spinning wheels, scrolling LED route sign & scrolling Metrobüs lane
  for (const wheel of mb.wheels) {
    wheel.rotation.x = t * 14;
  }
  mb.ledTex.offset.x = (t * 0.16) % 1;
  mb.roadTex.offset.y = -(t * 1.85) % 1;

  // Comic exhaust puffs drifting backward & fading out
  const exhaustStartZ = mb.rearExhaustZ - 0.06;
  mb.exhaustPuffs.forEach((puff, i) => {
    const phase = (t * 1.15 + i / mb.exhaustPuffs.length) % 1;
    puff.position.set(
      -0.30 - phase * 0.12 + Math.sin(t * 4 + i) * 0.025,
      0.14 + phase * 0.28,
      exhaustStartZ - phase * 0.52,
    );
    puff.scale.setScalar(0.55 + phase * 1.35);
    puff.material.opacity = Math.sin(phase * Math.PI) * 0.55;
  });

  // Wind speed streaks zipping past the roof-riders
  mb.windStreaks.forEach((streak) => {
    const { x, y, phase: offset } = streak.userData;
    const phase = (t * 1.6 + offset) % 1;
    streak.position.set(x, y, 1.15 - phase * 2.55);
    streak.material.opacity = Math.sin(phase * Math.PI) * 0.42;
  });

  // Perched Istanbul Martı bobs happily on the rear AC unit
  mb.marti.position.y = 0.71 + Math.abs(Math.sin(t * 6.3 + 0.5)) * 0.022;
  mb.marti.rotation.x = Math.sin(t * 6.3) * 0.08 + braking * 0.18;

  return busBounceY;
}

function buildFigure(kind) {
  const p = kind === "omer" ? OMER : SEVGI;
  const root = new THREE.Group();
  const lean = new THREE.Group(); // slump/lean pivot at the hips
  root.add(lean);

  const figSkinMat = skinMat(p.skin);

  // Sculpted LatheGeometry torso/coat silhouette (no crude squashed spheres)
  const torsoProfile =
    kind === "omer"
      ? [
          new THREE.Vector2(0.0, 0.16),
          new THREE.Vector2(0.36, 0.17),
          new THREE.Vector2(0.49, 0.28),
          new THREE.Vector2(0.53, 0.50),
          new THREE.Vector2(0.49, 0.76),
          new THREE.Vector2(0.40, 0.96),
          new THREE.Vector2(0.28, 1.07),
          new THREE.Vector2(0.0, 1.08),
        ]
      : [
          new THREE.Vector2(0.0, 0.14),
          new THREE.Vector2(0.55, 0.15),
          new THREE.Vector2(0.52, 0.34),
          new THREE.Vector2(0.49, 0.56),
          new THREE.Vector2(0.46, 0.78),
          new THREE.Vector2(0.39, 0.96),
          new THREE.Vector2(0.27, 1.07),
          new THREE.Vector2(0.0, 1.08),
        ];

  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 36);
  // Subtle front-back depth shaping so the torso feels plush and tailored
  torsoGeo.scale(1.02, 1.0, 0.88);
  const torso = new THREE.Mesh(
    torsoGeo,
    fabricMat(kind === "omer" ? p.jacket : p.coat, 0.88),
  );
  lean.add(torso);

  // Layered clothing details on torso
  if (kind === "omer") {
    // Soft cream knit sweater front peeking between jacket lapels
    const shirtFront = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 22, 16),
      fabricMat(p.shirt, 0.9),
    );
    shirtFront.scale.set(0.82, 1.05, 0.45);
    shirtFront.position.set(0, 0.72, 0.36);
    lean.add(shirtFront);

    const lapelGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.13, 0.34, 0.04), {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 3,
    });
    const pocketGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.14, 0.12, 0.03), {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 3,
    });
    const trimMat = fabricMat(p.jacketTrim, 0.88);

    for (const s of [-1, 1]) {
      const lapel = new THREE.Mesh(lapelGeo, trimMat);
      lapel.position.set(0.16 * s, 0.72, 0.41);
      lapel.rotation.z = 0.22 * s;
      lapel.rotation.y = 0.22 * s;
      lean.add(lapel);

      const pocket = new THREE.Mesh(pocketGeo, trimMat);
      pocket.position.set(0.27 * s, 0.46, 0.41);
      pocket.rotation.y = 0.42 * s;
      lean.add(pocket);
    }

    const hem = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.044, 12, 32),
      trimMat,
    );
    hem.rotation.x = Math.PI / 2;
    hem.scale.set(1.02, 0.88, 1);
    hem.position.y = 0.24;
    lean.add(hem);
  } else {
    const mintPocketGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.16, 0.14, 0.035), {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 3,
    });
    const mintPocket = new THREE.Mesh(mintPocketGeo, fabricMat(p.mint, 0.88));
    mintPocket.position.set(-0.27, 0.46, 0.42);
    mintPocket.rotation.y = -0.45;
    lean.add(mintPocket);

    const buttonGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.022, 20);
    const buttonMat = new THREE.MeshPhysicalMaterial({
      color: 0x8a796b,
      roughness: 0.28,
      metalness: 0.15,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    });
    for (const [by, bz] of [
      [0.72, 0.435],
      [0.52, 0.455],
      [0.32, 0.472],
    ]) {
      const button = new THREE.Mesh(buttonGeo, buttonMat);
      button.rotation.x = Math.PI / 2 - 0.06;
      button.position.set(0.08, by, bz);
      lean.add(button);
    }
  }

  // Seated legs & sculpted boots (positioned cleanly outside the coat hem)
  const legGeo = new THREE.CapsuleGeometry(0.165, 0.34, 8, 16);
  const legMat = fabricMat(kind === "omer" ? p.pants : p.coat, 0.9);
  const bootCuffColor = kind === "omer" ? p.pants : p.mint;
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.rotation.x = Math.PI / 2.12;
    leg.position.set(0.26 * s, 0.19, 0.30);
    lean.add(leg);

    const boot = buildBoot(p.boot, p.sole, bootCuffColor);
    boot.position.set(0.27 * s, 0.145, 0.58);
    boot.rotation.y = 0.08 * s;
    lean.add(boot);
  }

  // Arms & articulated hands
  const armGeo = new THREE.CapsuleGeometry(0.128, 0.34, 8, 16);
  const arms = {};
  for (const [key, s] of [
    ["L", -1],
    ["R", 1],
  ]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.49 * s, 0.95, 0.02);
    const sleeve =
      kind === "sevgi" ? (key === "L" ? p.mint : p.coat) : p.jacket;
    const cuffColor =
      kind === "sevgi" ? (key === "L" ? p.coat : p.mint) : p.jacketTrim;
    const arm = new THREE.Mesh(armGeo, fabricMat(sleeve, 0.88));
    arm.position.y = -0.24;
    shoulder.add(arm);

    const hand = buildHand(figSkinMat, cuffColor);
    hand.position.y = -0.50;
    shoulder.add(hand);

    lean.add(shoulder);
    arms[key] = { shoulder, hand };
  }

  // Head & expressive face details
  const head = new THREE.Group();
  head.position.y = 1.42;
  lean.add(head);

  // Smooth sculpted chibi head via LatheGeometry (soft cheek fullness + gentle chin)
  const headProfile = [
    new THREE.Vector2(0.0, -0.44),
    new THREE.Vector2(0.24, -0.42),
    new THREE.Vector2(0.42, -0.30),
    new THREE.Vector2(0.50, -0.10),
    new THREE.Vector2(0.49, 0.12),
    new THREE.Vector2(0.43, 0.32),
    new THREE.Vector2(0.26, 0.45),
    new THREE.Vector2(0.0, 0.48),
  ];
  const skullGeo = new THREE.LatheGeometry(headProfile, 36);
  skullGeo.scale(1.0, 1.0, 0.94);
  const skull = new THREE.Mesh(skullGeo, figSkinMat);
  head.add(skull);

  // Sculpted ears with subtle warm inner-ear dimple
  const innerEarMat = skinMat(0xe8c7b4);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 12), figSkinMat);
    ear.scale.set(0.52, 1.0, 0.72);
    ear.position.set(0.48 * s, -0.02, 0.01);
    head.add(ear);

    const innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), innerEarMat);
    innerEar.scale.set(0.4, 0.9, 0.55);
    innerEar.position.set(0.495 * s, -0.02, 0.03);
    head.add(innerEar);
  }

  // Soft sculpted button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 12), figSkinMat);
  nose.scale.set(1.12, 0.82, 0.92);
  nose.position.set(0, -0.02, 0.468);
  head.add(nose);

  // Glossy designer-toy eyes with dual specular catchlights
  const eyeGeo = new THREE.SphereGeometry(0.062, 18, 14);
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: kind === "omer" ? 0x22202a : p.eye,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const catchMainGeo = new THREE.SphereGeometry(0.018, 10, 8);
  const catchSubGeo = new THREE.SphereGeometry(0.0085, 8, 6);
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    const baseX = 0.168 * s;
    const baseY = 0.055;
    eye.position.set(baseX, baseY, 0.438);
    eye.userData = { baseX, baseY };

    const iris = new THREE.Mesh(eyeGeo, eyeMat);
    eye.add(iris);

    const catchMain = new THREE.Mesh(catchMainGeo, catchMat);
    catchMain.position.set(0.019, 0.022, 0.052);
    eye.add(catchMain);

    const catchSub = new THREE.Mesh(catchSubGeo, catchMat);
    catchSub.position.set(-0.018, -0.016, 0.054);
    eye.add(catchSub);

    if (kind === "sevgi") {
      // Delicate curved upper lash arc
      const lashCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.055 * s, 0.045, 0.032),
        new THREE.Vector3(0.0, 0.068, 0.044),
        new THREE.Vector3(0.065 * s, 0.058, 0.028),
      ]);
      const lash = new THREE.Mesh(
        new THREE.TubeGeometry(lashCurve, 12, 0.009, 6, false),
        mat(p.eye, 0.45),
      );
      eye.add(lash);
    }

    head.add(eye);
    eyes.push(eye);
  }

  // Expressive eyebrows
  const brows = [];
  const browMat = mat(p.hair, 0.82);
  for (const s of [-1, 1]) {
    const brow = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.019, kind === "omer" ? 0.125 : 0.095, 6, 10),
      browMat,
    );
    brow.rotation.z = Math.PI / 2 - 0.14 * s;
    const baseY = kind === "omer" ? 0.255 : 0.205;
    brow.position.set(0.172 * s, baseY, 0.428);
    brow.userData = { baseY, side: s };
    head.add(brow);
    brows.push(brow);
  }

  // Airbrushed soft radial-gradient cheek blush (no protruding pink balls)
  const blushMat = new THREE.MeshBasicMaterial({
    map: blushTexture(
      kind === "omer" ? "rgba(235, 162, 152, 0.65)" : "rgba(242, 148, 172, 0.78)",
    ),
    transparent: true,
    depthWrite: false,
  });
  const blushGeo = new THREE.PlaneGeometry(0.19, 0.13);
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(blushGeo, blushMat);
    cheek.position.set(0.285 * s, -0.065, 0.395);
    cheek.rotation.y = 0.54 * s;
    cheek.rotation.x = 0.12;
    head.add(cheek);
  }

  if (kind === "omer") {
    // Sleek glasses with reflective translucent lenses & curved TubeGeometry temples
    const glassFrameMat = new THREE.MeshPhysicalMaterial({
      color: p.glass,
      roughness: 0.22,
      metalness: 0.6,
      clearcoat: 0.7,
    });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f0ff,
      roughness: 0.05,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.18,
    });
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.142, 0.019, 12, 32),
        glassFrameMat,
      );
      rim.position.set(0.175 * s, 0.055, 0.462);
      head.add(rim);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.134, 24), lensMat);
      lens.position.set(0.175 * s, 0.055, 0.462);
      head.add(lens);

      const templeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.315 * s, 0.065, 0.44),
        new THREE.Vector3(0.46 * s, 0.068, 0.22),
        new THREE.Vector3(0.48 * s, 0.04, 0.02),
        new THREE.Vector3(0.46 * s, -0.03, -0.06),
      ]);
      const temple = new THREE.Mesh(
        new THREE.TubeGeometry(templeCurve, 16, 0.011, 8, false),
        glassFrameMat,
      );
      head.add(temple);
    }

    const bridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.07, 0.47),
      new THREE.Vector3(0, 0.092, 0.482),
      new THREE.Vector3(0.04, 0.07, 0.47),
    ]);
    const bridge = new THREE.Mesh(
      new THREE.TubeGeometry(bridgeCurve, 10, 0.014, 8, false),
      glassFrameMat,
    );
    head.add(bridge);

    // Sculpted curved chevron mustache via TubeGeometry
    for (const s of [-1, 1]) {
      const stacheCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.012 * s, -0.088, 0.466),
        new THREE.Vector3(0.085 * s, -0.095, 0.462),
        new THREE.Vector3(0.165 * s, -0.132, 0.425),
      ]);
      const stache = new THREE.Mesh(
        new THREE.TubeGeometry(stacheCurve, 14, 0.036, 10, false),
        browMat,
      );
      head.add(stache);
    }

    // Warm little smile tucked below the mustache
    const omerSmileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.055, -0.158, 0.438),
      new THREE.Vector3(0, -0.175, 0.448),
      new THREE.Vector3(0.055, -0.158, 0.438),
    ]);
    const omerSmile = new THREE.Mesh(
      new THREE.TubeGeometry(omerSmileCurve, 10, 0.011, 6, false),
      mat(0x523930, 0.6),
    );
    head.add(omerSmile);

    // Sculpted plaid newsboy / flat cap via LatheGeometry + beveled ExtrudeGeometry visor
    const capTex = plaidTexture(p.capBase, p.capA, p.capB);
    const capMat = fabricMat(0xffffff, 0.88, 0xfff0dd, capTex);
    const capProfile = [
      new THREE.Vector2(0.46, 0.16),
      new THREE.Vector2(0.55, 0.25),
      new THREE.Vector2(0.54, 0.38),
      new THREE.Vector2(0.42, 0.49),
      new THREE.Vector2(0.22, 0.55),
      new THREE.Vector2(0.0, 0.57),
    ];
    const cap = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 36), capMat);
    cap.scale.set(1.03, 1.0, 1.06);
    head.add(cap);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), capMat);
    capButton.scale.set(1, 0.52, 1);
    capButton.position.y = 0.58;
    head.add(capButton);

    // Curved flat-cap visor
    const visorShape = new THREE.Shape();
    visorShape.moveTo(-0.32, 0);
    visorShape.quadraticCurveTo(0, 0.36, 0.32, 0);
    visorShape.quadraticCurveTo(0, 0.08, -0.32, 0);
    const visorGeo = new THREE.ExtrudeGeometry(visorShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 16,
    });
    visorGeo.rotateX(Math.PI / 2 + 0.16);
    const brim = new THREE.Mesh(visorGeo, capMat);
    brim.position.set(0, 0.21, 0.33);
    head.add(brim);
  } else {
    // Expressive curved smile via TubeGeometry
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.085, -0.092, 0.448),
      new THREE.Vector3(0, -0.128, 0.465),
      new THREE.Vector3(0.085, -0.092, 0.448),
    ]);
    const smile = new THREE.Mesh(
      new THREE.TubeGeometry(smileCurve, 14, 0.014, 8, false),
      mat(p.eye, 0.4),
    );
    head.add(smile);

    // Cohesive sculpted slouchy knit beret via LatheGeometry + ribbed cuff + plush pom-pom
    const hatMat = fabricMat(p.hat, 0.92, 0xffffff);
    const cuffMat = fabricMat(
      0xffffff,
      0.92,
      0xffffff,
      knitTexture("#ece6dc", "#dcd4c8"),
    );

    const beretProfile = [
      new THREE.Vector2(0.47, 0.20),
      new THREE.Vector2(0.58, 0.30),
      new THREE.Vector2(0.61, 0.44),
      new THREE.Vector2(0.55, 0.58),
      new THREE.Vector2(0.38, 0.67),
      new THREE.Vector2(0.16, 0.70),
      new THREE.Vector2(0.0, 0.71),
    ];
    const hat = new THREE.Mesh(new THREE.LatheGeometry(beretProfile, 36), hatMat);
    hat.rotation.z = -0.08;
    hat.rotation.x = -0.08;
    head.add(hat);

    const hatBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.062, 14, 36),
      cuffMat,
    );
    hatBand.rotation.x = Math.PI / 2 - 0.08;
    hatBand.rotation.y = -0.06;
    hatBand.position.y = 0.23;
    head.add(hatBand);

    // Single plush sculpted pom-pom on top (replacing the lumpy snowman spheres)
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.135, 22, 16), hatMat);
    pom.position.set(0.06, 0.77, -0.05);
    head.add(pom);

    // Sculpted flowing hair locks & bangs via TubeGeometry
    const hairMat = fabricMat(p.hair, 0.78, 0xe8d0b5);
    const sideCurves = [
      // Outer flowing cheek curls
      [
        [0.44, 0.16, 0.06],
        [0.50, -0.04, 0.14],
        [0.42, -0.24, 0.20],
        [0.32, -0.34, 0.18],
      ],
      // Back-side volume waves
      [
        [0.42, 0.18, -0.14],
        [0.46, -0.08, -0.16],
        [0.36, -0.30, -0.10],
      ],
    ];
    for (const s of [-1, 1]) {
      for (const pts of sideCurves) {
        const curve = new THREE.CatmullRomCurve3(
          pts.map(([x, y, z]) => new THREE.Vector3(x * s, y, z)),
        );
        const lock = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 18, 0.105, 12, false),
          hairMat,
        );
        head.add(lock);
      }

      // Soft curved bangs framing forehead under the beret
      const bangCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.02 * s, 0.27, 0.42),
        new THREE.Vector3(0.18 * s, 0.25, 0.41),
        new THREE.Vector3(0.36 * s, 0.16, 0.31),
      ]);
      const bang = new THREE.Mesh(
        new THREE.TubeGeometry(bangCurve, 12, 0.058, 10, false),
        hairMat,
      );
      head.add(bang);
    }

    // Smooth back hair cap so there are no gaps from any angle
    const backHair = new THREE.Mesh(
      new THREE.SphereGeometry(0.49, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.72),
      hairMat,
    );
    backHair.rotation.x = -0.35;
    backHair.position.set(0, 0.0, -0.08);
    head.add(backHair);
  }

  // Scarf: plush neck wrap + beveled draped tail + fringe tassels
  const scarfMat =
    kind === "omer"
      ? fabricMat(0xffffff, 0.9, 0xfff0dd, plaidTexture(p.scarfBase, p.scarfA, p.scarfB))
      : fabricMat(p.scarf, 0.9, 0xeadfff);
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.125, 16, 32),
    scarfMat,
  );
  scarf.position.y = 1.03;
  scarf.rotation.x = Math.PI / 2 + 0.12;
  lean.add(scarf);

  const tailGroup = new THREE.Group();
  const tailGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.20, 0.44, 0.045), {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 4,
  });
  const tailMesh = new THREE.Mesh(tailGeo, scarfMat);
  tailGroup.add(tailMesh);

  // Cute scarf fringe tassels
  const tasselGeo = new THREE.CapsuleGeometry(0.015, 0.05, 4, 8);
  for (let i = 0; i < 4; i += 1) {
    const tassel = new THREE.Mesh(tasselGeo, scarfMat);
    tassel.position.set(-0.075 + i * 0.05, -0.25, 0.022);
    tailGroup.add(tassel);
  }
  tailGroup.position.set(kind === "omer" ? 0.16 : -0.17, 0.73, 0.45);
  tailGroup.rotation.z = kind === "omer" ? 0.09 : -0.09;
  tailGroup.rotation.y = kind === "omer" ? 0.22 : -0.22;
  tailGroup.userData.baseRot = { x: 0, y: tailGroup.rotation.y, z: tailGroup.rotation.z };
  lean.add(tailGroup);

  // Props, one set per status; visibility is toggled by setStatus.
  const props = {};

  const laptop = new THREE.Group();
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xa6aeb9,
    roughness: 0.3,
    metalness: 0.65,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });
  const keyDeckMat = mat(0x23262e, 0.65, 0.1);

  const baseGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.46, 0.3, 0.035), {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.007,
    bevelSegments: 3,
    curveSegments: 10,
  });
  baseGeo.rotateX(Math.PI / 2);
  const laptopBase = new THREE.Mesh(baseGeo, shellMat);
  laptopBase.position.y = 0.012;

  const keyDeck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.006, 0.14), keyDeckMat);
  keyDeck.position.set(0, 0.02, -0.02);

  const trackpad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.005, 0.07), mat(0x88919e, 0.35, 0.4));
  trackpad.position.set(0, 0.02, 0.09);

  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.02, 0.135);
  lidGroup.rotation.x = -0.36;

  const lidGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.46, 0.27, 0.032), {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 10,
  });
  const lid = new THREE.Mesh(lidGeo, shellMat);
  lid.position.set(0, 0.135, 0);

  // Subtle glowing badge on the back of the lid facing the viewer
  const lidLogo = new THREE.Mesh(
    new THREE.CircleGeometry(0.024, 16),
    new THREE.MeshBasicMaterial({ color: 0xe9eef8 }),
  );
  lidLogo.position.set(0, 0.14, 0.022);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.41, 0.22),
    new THREE.MeshStandardMaterial({
      color: 0x101828,
      emissive: 0x8bbdff,
      emissiveIntensity: 0.62,
      roughness: 0.25,
    }),
  );
  screen.position.set(0, 0.135, -0.008);
  screen.rotation.y = Math.PI;
  lidGroup.add(lid, lidLogo, screen);

  laptop.add(laptopBase, keyDeck, trackpad, lidGroup);
  // Seated comfortably on the lap so the character's face & smile are completely unobstructed
  laptop.position.set(0, 0.48, 0.58);
  laptop.rotation.x = 0.06;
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
  book.position.set(0, 0.76, 0.52);
  book.rotation.x = -0.92;
  lean.add(book);
  props.book = book;

  const mug = new THREE.Group();
  const ceramicMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4924b,
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });
  // Hollow sculpted ceramic mug via LatheGeometry
  const mugProfile = [
    new THREE.Vector2(0.0, -0.09),
    new THREE.Vector2(0.082, -0.09),
    new THREE.Vector2(0.096, -0.072),
    new THREE.Vector2(0.104, 0.068),
    new THREE.Vector2(0.098, 0.088),
    new THREE.Vector2(0.084, 0.088),
    new THREE.Vector2(0.084, 0.052),
    new THREE.Vector2(0.0, 0.052),
  ];
  const mugBody = new THREE.Mesh(new THREE.LatheGeometry(mugProfile, 28), ceramicMat);
  const coffeeLiquid = new THREE.Mesh(
    new THREE.CircleGeometry(0.083, 20),
    new THREE.MeshPhysicalMaterial({
      color: 0x3b2316,
      roughness: 0.12,
      clearcoat: 0.9,
    }),
  );
  coffeeLiquid.rotation.x = -Math.PI / 2;
  coffeeLiquid.position.y = 0.056;
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.096, 0.052, 0),
    new THREE.Vector3(0.155, 0.042, 0),
    new THREE.Vector3(0.155, -0.038, 0),
    new THREE.Vector3(0.092, -0.05, 0),
  ]);
  const handle = new THREE.Mesh(
    new THREE.TubeGeometry(handleCurve, 18, 0.017, 10, false),
    ceramicMat,
  );
  mug.add(mugBody, coffeeLiquid, handle);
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

  // Metrobus props (articulated Istanbul Metrobüs + İstanbulkart in left hand)
  const metrobus = buildMetrobus();
  root.add(metrobus.group);
  props.metrobus = metrobus.group;

  const istanbulkart = buildIstanbulkart();
  istanbulkart.position.set(0, -0.09, 0.06);
  istanbulkart.rotation.set(0.3, 0.25, -0.2);
  arms.L.hand.add(istanbulkart);
  props.istanbulkart = istanbulkart;

  // Chess prop (solo walnut pedestal chessboard + LatheGeometry Staunton pieces + clock)
  const chessSet = buildChessSet();
  chessSet.group.position.set(0, 0, 0.88);
  chessSet.group.rotation.y = Math.PI;
  root.add(chessSet.group);
  props.chess = chessSet.group;

  for (const prop of Object.values(props)) {
    if (Array.isArray(prop)) {
      for (const item of prop) item.visible = false;
    } else {
      prop.visible = false;
    }
  }

  // Enable soft shadows for all opaque character & prop meshes
  lean.traverse((child) => {
    if (child.isMesh && child.material && !child.material.transparent) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  const bubble = createSpeechBubble();
  bubble.baseY = kind === "omer" ? 2.12 : 2.26;
  bubble.mesh.position.set(0, bubble.baseY, 0.08);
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
    metrobus,
    chessSet,
    tailGroup,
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
    pose.armLx = -0.78 + Math.sin(t * 9) * 0.045;
    pose.armRx = -0.78 + Math.sin(t * 9 + Math.PI) * 0.045;
    pose.armLz = 0.22;
    pose.armRz = -0.22;
    pose.headX = 0.12;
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
    // Periodic comic "ani fren" (sudden Metrobüs brake) every 6.5s
    const braking = metrobusBrake(t);

    // Left arm proudly flashes İstanbulkart in the wind; right arm grips the roof rail
    pose.armLx = -1.35 + Math.sin(t * 4.5) * 0.14 - braking * 0.35;
    pose.armLz = -0.45 + Math.sin(t * 3.1) * 0.08;
    pose.armRx = -0.68 + Math.sin(t * 6.2) * 0.05;
    pose.armRz = 0.22;
    pose.leanX = -0.06 + braking * 0.28 + Math.sin(t * 6.3) * 0.025;
    pose.leanZ = Math.sin(t * 3.1) * 0.07;
    pose.headX = -0.04 + braking * 0.18 + Math.sin(t * 4.5) * 0.03;
    pose.headZ = Math.sin(t * 3.1 + 0.4) * 0.06;
  },
  chess(fig, t, pose) {
    const { isWhiteTurn, reach } = chessMoveState(t + fig.blinkSeed);
    const activeReach = isWhiteTurn ? reach : 0;
    // Left arm rests thoughtfully near chin; right arm reaches forward to move a piece
    pose.armLx = -1.25 + Math.sin(t * 1.4) * 0.03;
    pose.armLz = 0.42;
    pose.armRx = -0.62 - activeReach * 0.68;
    pose.armRz = -0.18 - activeReach * 0.16;
    pose.leanX = 0.12 + activeReach * 0.09;
    pose.leanZ = Math.sin(t * 1.1) * 0.025;
    pose.headX = 0.28 + activeReach * 0.06;
    pose.headZ = (isWhiteTurn ? -0.05 : 0.06) + Math.sin(t * 1.3) * 0.03;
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
  metrobus: ["metrobus", "istanbulkart"],
  chess: ["chess"],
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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const envRT = createStudioEnvMap(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.68;

  // Generous headroom so 3D speech bubbles above both hats never clip at the top edge.
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 1.48, 7.65);
  camera.lookAt(0, 1.24, 0);

  // 3-point studio rig: warm key with soft shadows + cool Dusk rim + soft ambient bounce
  const hemi = new THREE.HemisphereLight(0xfff5e9, 0x3b3d52, 0.92);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff6ea, 1.75);
  key.position.set(2.4, 4.8, 3.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -3.4;
  key.shadow.camera.right = 3.4;
  key.shadow.camera.top = 3.4;
  key.shadow.camera.bottom = -1.2;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 4;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xa9bcff, 1.05);
  rim.position.set(-3.2, 3.1, -3.4);
  scene.add(rim);

  const warmFill = new THREE.DirectionalLight(0xffdfc2, 0.42);
  warmFill.position.set(-2.5, 1.6, 2.8);
  scene.add(warmFill);

  const weatherSystem = createWeatherSystem({
    scene,
    renderer,
    lights: { hemi, key, rim, warmFill },
    reducedMotion: REDUCED_MOTION,
  });

  // Invisible shadow catcher floor so characters cast soft real shadows
  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.ShadowMaterial({ opacity: 0.28 }),
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.004;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  const figures = {
    userA: buildFigure("omer"),
    userB: buildFigure("sevgi"),
  };
  const blobGeo = new THREE.PlaneGeometry(1.75, 1.75);
  const blobMat = new THREE.MeshBasicMaterial({
    map: softShadowTexture(),
    transparent: true,
    depthWrite: false,
  });
  const shadowBlobs = [];
  for (const [id, x, rotY] of [
    ["userA", -1.16, 0.16],
    ["userB", 1.16, -0.16],
  ]) {
    const figure = figures[id];
    figure.baseX = x;
    figure.baseRotY = rotY;
    figure.root.position.x = x;
    figure.root.rotation.y = rotY;
    scene.add(figure.root);
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(x, 0.008, 0.12);
    scene.add(blob);
    shadowBlobs.push(blob);
  }

  // Shared collaborated Metrobüs when both users are on "metrobus"
  const sharedMetrobus = buildMetrobus({ collab: true });
  sharedMetrobus.group.position.set(0.12, 0, 0.04);
  sharedMetrobus.group.rotation.y = 1.16;
  sharedMetrobus.group.scale.setScalar(0.001);
  sharedMetrobus.group.visible = false;
  scene.add(sharedMetrobus.group);

  // Shared collaborated chess table when both users are on "chess"
  const sharedChess = buildChessSet({ collab: true });
  sharedChess.group.position.set(0, 0, 0.44);
  sharedChess.group.rotation.y = -Math.PI / 2;
  sharedChess.group.scale.setScalar(0.001);
  sharedChess.group.visible = false;
  scene.add(sharedChess.group);

  let sharedBusScale = 0;
  let sharedChessScale = 0;
  const collabFrontSeatPos = new THREE.Vector3();
  const collabRearSeatPos = new THREE.Vector3();

  function isCollabMetrobus() {
    return figures.userA.status === "metrobus" && figures.userB.status === "metrobus";
  }

  function isCollabChess() {
    return figures.userA.status === "chess" && figures.userB.status === "chess";
  }

  function syncCollabProps() {
    const collabBus = isCollabMetrobus();
    const collabChess = isCollabChess();
    for (const figure of Object.values(figures)) {
      applyStatusProps(figure);
      if (collabBus && figure.props.metrobus) {
        figure.props.metrobus.visible = false;
      }
      if (collabChess && figure.props.chess) {
        figure.props.chess.visible = false;
      }
    }
    for (const blob of shadowBlobs) {
      blob.visible = !collabBus && !collabChess;
    }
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

  function tickFigure(id, figure, t, elapsed, delta, collabSeatPos, inCollabChess) {
    const pose = { ...REST_POSE };
    (ANIMATORS[figure.status] || ANIMATORS.working)(figure, t, pose);

    const onMetrobus = figure.status === "metrobus";
    const inCollabMetrobus = Boolean(collabSeatPos);
    const braking = onMetrobus ? metrobusBrake(t) : 0;

    // Collaborated two-player chess choreography: alternating turns across the shared table
    if (inCollabChess) {
      const { isWhiteTurn, reach } = chessMoveState(t);
      const myTurn = id === "userA" ? isWhiteTurn : !isWhiteTurn;
      const activeReach = myTurn ? reach : 0;
      pose.armLx = -1.22 + Math.sin(t * 1.4 + figure.blinkSeed) * 0.03;
      pose.armLz = 0.42;
      pose.armRx = -0.58 - activeReach * 0.72;
      pose.armRz = -0.18 - activeReach * 0.16;
      pose.leanX = 0.14 + activeReach * 0.1;
      pose.leanZ = Math.sin(t * 1.1 + figure.blinkSeed) * 0.025;
      pose.headX = 0.28 + activeReach * 0.06;
      pose.headZ = (myTurn ? -0.05 : 0.06) + Math.sin(t * 1.2 + figure.blinkSeed) * 0.025;
    }

    // Collaborated two-rider Metrobüs choreography: synchronized braking + İstanbulkart cheer
    if (inCollabMetrobus) {
      const cheer = Math.pow(Math.max(0, Math.sin(t * 1.65)), 2);
      const isFrontRider = id === "userB";
      pose.armLx = -1.45 - cheer * 0.52 + Math.sin(t * 5.2 + (isFrontRider ? 0 : 0.6)) * 0.16 - braking * 0.32;
      pose.armLz = (isFrontRider ? -0.38 : -0.52) - cheer * 0.18;
      pose.armRx = -0.72 + Math.sin(t * 6.3) * 0.04;
      pose.armRz = 0.24;
      pose.leanX = -0.05 + braking * 0.30 + Math.sin(t * 6.3) * 0.022;
      pose.leanZ = Math.sin(t * 3.1) * 0.065 + (isFrontRider ? -cheer * 0.06 : cheer * 0.06);
      pose.headX = -0.04 + braking * 0.18 - cheer * 0.06;
      pose.headZ = (isFrontRider ? -0.10 : 0.10) * cheer + Math.sin(t * 3.1 + 0.4) * 0.05;
    }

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

    figure.torso.scale.y = 1 + 0.02 * Math.sin(t * 1.9);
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
      : figure.status === "working" ||
          figure.status === "gaming" ||
          figure.status === "chess"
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
    if (figure.status === "chess" && !inCollabChess) {
      animateChessSet(figure.chessSet, t + figure.blinkSeed);
    }

    let busBounceY = 0;
    if (onMetrobus) {
      if (!inCollabMetrobus) {
        busBounceY = animateMetrobus(figure.metrobus, t, braking);
      }

      // Character's scarf tail whips backward in the E-5 breeze
      const baseRot = figure.tailGroup.userData.baseRot;
      figure.tailGroup.rotation.x = THREE.MathUtils.damp(
        figure.tailGroup.rotation.x,
        -0.55 + Math.sin(t * 14) * 0.14,
        10,
        delta,
      );
      figure.tailGroup.rotation.z = THREE.MathUtils.damp(
        figure.tailGroup.rotation.z,
        baseRot.z + Math.cos(t * 11) * 0.12,
        10,
        delta,
      );
    } else {
      const baseRot = figure.tailGroup.userData.baseRot;
      const wind = weatherSystem.getWindStrength();
      const windFlutter =
        !REDUCED_MOTION && wind > 0.3
          ? (wind - 0.3) * 0.52
          : 0;
      figure.tailGroup.rotation.x = THREE.MathUtils.damp(
        figure.tailGroup.rotation.x,
        baseRot.x - windFlutter * (0.45 + Math.sin(t * 11 + figure.blinkSeed) * 0.2),
        8,
        delta,
      );
      figure.tailGroup.rotation.z = THREE.MathUtils.damp(
        figure.tailGroup.rotation.z,
        baseRot.z + windFlutter * (0.65 + Math.cos(t * 9.5 + figure.blinkSeed) * 0.3),
        8,
        delta,
      );
    }

    // Seat character smoothly onto the Metrobüs roof (solo or shared) or back to ground
    const targetScale = inCollabMetrobus ? 0.78 : onMetrobus ? 0.8 : 1;
    const nextScale = THREE.MathUtils.damp(
      figure.root.scale.x,
      targetScale,
      8,
      delta,
    );
    figure.root.scale.setScalar(nextScale);

    figure.lean.position.y = THREE.MathUtils.damp(
      figure.lean.position.y,
      onMetrobus && !inCollabMetrobus ? 0.59 + busBounceY : 0,
      8,
      delta,
    );
    figure.lean.position.z = THREE.MathUtils.damp(
      figure.lean.position.z,
      onMetrobus && !inCollabMetrobus ? 0.16 : 0,
      8,
      delta,
    );

    // Speech bubble pop-in & billboarding (anchored at tail tip above the hat)
    const bubble = figure.bubble;
    bubble.open = REDUCED_MOTION
      ? bubble.targetOpen
      : THREE.MathUtils.damp(bubble.open, bubble.targetOpen, 11, delta);
    if (bubble.open < 0.01 && bubble.targetOpen === 0) {
      bubble.mesh.visible = false;
    } else {
      bubble.mesh.visible = true;
      const overshoot = 1 + Math.sin(bubble.open * Math.PI) * 0.09;
      const s = Math.max(0.001, bubble.open * overshoot) * (onMetrobus ? 1.06 : 1);
      bubble.mesh.scale.setScalar(s);
      const opacity = THREE.MathUtils.clamp(bubble.open * 1.25, 0, 1);
      bubble.shellMat.opacity = opacity;
      bubble.textMat.opacity = opacity;
      const popLift = -(1 - bubble.open) * 0.14;
      bubble.mesh.position.y =
        bubble.baseY +
        figure.lean.position.y +
        popLift +
        Math.sin(t * 2.1 + figure.blinkSeed) * 0.025;
      bubble.mesh.quaternion
        .copy(figure.root.quaternion)
        .invert()
        .multiply(camera.quaternion);
    }

    const targetRotY = inCollabMetrobus
      ? id === "userA"
        ? 0.92
        : 0.78
      : inCollabChess
        ? id === "userA"
          ? 0.96
          : -0.96
        : onMetrobus
          ? figure.baseRotY >= 0
            ? 0.50
            : -0.50
          : figure.baseRotY;

    const targetPosX = inCollabMetrobus
      ? collabSeatPos.x
      : inCollabChess
        ? id === "userA"
          ? -0.84
          : 0.84
        : figure.baseX;
    const targetPosY = inCollabMetrobus ? collabSeatPos.y : 0;
    const targetPosZ = inCollabMetrobus
      ? collabSeatPos.z
      : inCollabChess
        ? 0.24
        : 0;

    if (celebrating) {
      figure.root.position.y = targetPosY + Math.abs(Math.sin(elapsed * 9)) * 0.28;
      figure.root.rotation.y += Math.sin(elapsed * 5) * 0.004;
    } else if (isDancing) {
      figure.root.position.y = targetPosY + Math.abs(Math.sin(beat)) * 0.11;
      figure.root.rotation.y = THREE.MathUtils.damp(
        figure.root.rotation.y,
        targetRotY + Math.sin(beat * 0.5) * 0.14,
        10,
        delta,
      );
    } else {
      figure.root.position.y = THREE.MathUtils.damp(figure.root.position.y, targetPosY, 10, delta);
      figure.root.rotation.y = THREE.MathUtils.damp(figure.root.rotation.y, targetRotY, 6, delta);
    }

    if (miyaStart >= 0 && !REDUCED_MOTION) {
      const seed = figure.blinkSeed;
      figure.root.position.x = targetPosX + Math.sin(elapsed * 55 + seed) * 0.045;
      figure.root.position.y += Math.cos(elapsed * 62 + seed) * 0.03;
      figure.root.rotation.z = Math.sin(elapsed * 48 + seed) * 0.045;
    } else {
      figure.root.position.x = THREE.MathUtils.damp(figure.root.position.x, targetPosX, 10, delta);
      figure.root.rotation.z = THREE.MathUtils.damp(figure.root.rotation.z, 0, 10, delta);
    }
    figure.root.position.z = THREE.MathUtils.damp(figure.root.position.z, targetPosZ, 10, delta);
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

    const collab = isCollabMetrobus();
    const targetBusScale = collab ? 1.04 : 0;
    sharedBusScale = REDUCED_MOTION
      ? targetBusScale
      : THREE.MathUtils.damp(sharedBusScale, targetBusScale, 8, delta);
    if (sharedBusScale > 0.01) {
      sharedMetrobus.group.visible = true;
      sharedMetrobus.group.scale.setScalar(sharedBusScale);
      sharedMetrobus.group.position.x = 0.12 + Math.sin(t * 1.4) * 0.05;
      animateMetrobus(sharedMetrobus, t, metrobusBrake(t));
      sharedMetrobus.group.updateMatrixWorld(true);
      sharedMetrobus.frontSeat.getWorldPosition(collabFrontSeatPos);
      sharedMetrobus.rearSeat.getWorldPosition(collabRearSeatPos);
    } else {
      sharedMetrobus.group.visible = false;
    }

    const collabChess = isCollabChess();
    const targetChessScale = collabChess ? 1.16 : 0;
    sharedChessScale = REDUCED_MOTION
      ? targetChessScale
      : THREE.MathUtils.damp(sharedChessScale, targetChessScale, 8, delta);
    if (sharedChessScale > 0.01) {
      sharedChess.group.visible = true;
      sharedChess.group.scale.setScalar(sharedChessScale);
      animateChessSet(sharedChess, t);
    } else {
      sharedChess.group.visible = false;
    }

    for (const [id, figure] of Object.entries(figures)) {
      const seatPos = collab
        ? id === "userA"
          ? collabRearSeatPos
          : collabFrontSeatPos
        : null;
      tickFigure(id, figure, t, elapsed, delta, seatPos, collabChess);
    }
    tickMiya(elapsed);
    weatherSystem.update(elapsed, delta);
    renderer.render(scene, camera);
  });

  return {
    setStatus(userId, status) {
      const figure = figures[userId];
      if (!figure) return;
      figure.status = USER_STATUSES.includes(status) ? status : "working";
      syncCollabProps();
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
      figure.bubble.open = REDUCED_MOTION ? 1 : 0;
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
    setAtmosphere(season, weather) {
      weatherSystem.setAtmosphere(season, weather);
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
      weatherSystem.dispose();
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
      envRT.dispose();
      renderer.dispose();
    },
  };
}

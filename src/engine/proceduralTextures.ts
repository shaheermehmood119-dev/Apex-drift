import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormalMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  carbonNormalMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  guardrailSteelMap: THREE.CanvasTexture;
  chevronSignMap: THREE.CanvasTexture;
  gantryStartMap: THREE.CanvasTexture;
  gantrySectorMap: THREE.CanvasTexture;
  rampChevronMap: THREE.CanvasTexture;
  pineBranchMap: THREE.CanvasTexture;
  grassTerrainMap: THREE.CanvasTexture;
  licensePlateMap: THREE.CanvasTexture;
  decalSideMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  particleGlowMap: THREE.CanvasTexture;
  smokePuffMap: THREE.CanvasTexture;
  skidMarkMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi);
  const b = hash2d(xi + 1, yi);
  const c = hash2d(xi, yi + 1);
  const d = hash2d(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return val;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const textures: THREE.Texture[] = [];

  const register = <T extends THREE.Texture>(tex: T, isSrgb: boolean, repeatX = 1, repeatY = 1): T => {
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Dark Grey Multi-Lane Alpine Highway Asphalt (#2c3036 base + subtle tire wear + crisp markings)
  const roadSize = 1024;
  const [asphaltCanvas, aCtx] = makeCanvas(roadSize, roadSize);
  const [roughCanvas, rCtx] = makeCanvas(roadSize, roadSize);
  const [normCanvas, nCtx] = makeCanvas(roadSize, roadSize);

  const aImg = aCtx.createImageData(roadSize, roadSize);
  const rImg = rCtx.createImageData(roadSize, roadSize);
  const heightField = new Float32Array(roadSize * roadSize);

  // Target asphalt color: #2c3036 -> RGB (44, 48, 54)
  for (let y = 0; y < roadSize; y++) {
    for (let x = 0; x < roadSize; x++) {
      const idx = y * roadSize + x;
      const p = idx * 4;
      const u = x / roadSize;
      const v = y / roadSize;

      const grain = hash2d(x * 1.9, y * 1.9);
      const wear = fbm(u * 8.0, v * 8.0);
      const micro = fbm(u * 26.0, v * 26.0);

      // Subtle dark tire wear tracks centered in each of the 4 highway lanes (u = 0.14, 0.37, 0.63, 0.86)
      const g1 = Math.exp(-Math.pow((u - 0.14) * 16, 2));
      const g2 = Math.exp(-Math.pow((u - 0.37) * 16, 2));
      const g3 = Math.exp(-Math.pow((u - 0.63) * 16, 2));
      const g4 = Math.exp(-Math.pow((u - 0.86) * 16, 2));
      const tireWear = Math.min(1, (g1 + g2 + g3 + g4) * 0.55);

      const base = 44 + grain * 10 + wear * 8 - micro * 5 - tireWear * 10;
      aImg.data[p] = Math.max(22, Math.min(255, base));
      aImg.data[p + 1] = Math.max(24, Math.min(255, base + 4));
      aImg.data[p + 2] = Math.max(28, Math.min(255, base + 10));
      aImg.data[p + 3] = 255;

      // High-roughness matte-satin asphalt (no mirror specular glare!)
      const roughVal = Math.max(150, Math.min(242, (0.86 - tireWear * 0.16 - wear * 0.06 + (grain - 0.5) * 0.06) * 255));
      rImg.data[p] = roughVal;
      rImg.data[p + 1] = roughVal;
      rImg.data[p + 2] = roughVal;
      rImg.data[p + 3] = 255;

      heightField[idx] = grain * 0.55 + micro * 0.3 + wear * 0.15;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle hairline tar seams
  aCtx.strokeStyle = 'rgba(20, 22, 26, 0.35)';
  aCtx.lineWidth = 1.4;
  for (let c = 0; c < 14; c++) {
    let cx = hash2d(c, 3.1) * roadSize;
    let cy = hash2d(c, 7.7) * roadSize;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (hash2d(c * 10 + s, 1.3) - 0.5) * 44;
      cy += hash2d(c * 10 + s, 5.9) * 42;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }

  // Crisp solid white outer shoulder edge lines
  aCtx.fillStyle = 'rgba(244, 246, 248, 0.92)';
  aCtx.fillRect(28, 0, 14, roadSize);
  aCtx.fillRect(roadSize - 42, 0, 14, roadSize);

  // Bright yellow highway center dividing line (continuous double-strip look or crisp highway yellow)
  aCtx.fillStyle = '#f5be18';
  aCtx.fillRect(roadSize / 2 - 7, 0, 14, roadSize);

  // Crisp dashed white lane dividers on left and right carriageways
  aCtx.fillStyle = 'rgba(244, 246, 248, 0.85)';
  for (let y = 24; y < roadSize; y += 170) {
    aCtx.fillRect(roadSize * 0.255 - 4, y, 8, 76);
    aCtx.fillRect(roadSize * 0.745 - 4, y, 8, 76);
  }

  // Compute asphalt normal map from heightField
  const nImg = nCtx.createImageData(roadSize, roadSize);
  const strength = 2.4;
  for (let y = 0; y < roadSize; y++) {
    for (let x = 0; x < roadSize; x++) {
      const xm = (x - 1 + roadSize) % roadSize;
      const xp = (x + 1) % roadSize;
      const ym = (y - 1 + roadSize) % roadSize;
      const yp = (y + 1) % roadSize;

      const dx = (heightField[y * roadSize + xp] - heightField[y * roadSize + xm]) * strength;
      const dy = (heightField[yp * roadSize + x] - heightField[ym * roadSize + x]) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + nz * nz);

      const p = (y * roadSize + x) * 4;
      nImg.data[p] = ((-dx * invLen) * 0.5 + 0.5) * 255;
      nImg.data[p + 1] = ((-dy * invLen) * 0.5 + 0.5) * 255;
      nImg.data[p + 2] = (nz * invLen * 0.5 + 0.5) * 255;
      nImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const asphaltMap = register(new THREE.CanvasTexture(asphaltCanvas), true, 1, 1);
  const asphaltNormalMap = register(new THREE.CanvasTexture(normCanvas), false, 1, 1);
  const asphaltRoughnessMap = register(new THREE.CanvasTexture(roughCanvas), false, 1, 1);

  // 2. Carbon Fiber 2x2 Twill Weave (128x128)
  const [cCanvas, cCtx] = makeCanvas(128, 128);
  const [cnCanvas, cnCtx] = makeCanvas(128, 128);
  const cell = 16;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const diag = ((x / cell + y / cell) % 2) === 0;
      const grad = diag
        ? cCtx.createLinearGradient(x, y, x + cell, y)
        : cCtx.createLinearGradient(x, y, x, y + cell);
      grad.addColorStop(0, '#191c24');
      grad.addColorStop(0.5, '#303644');
      grad.addColorStop(1, '#14171e');
      cCtx.fillStyle = grad;
      cCtx.fillRect(x, y, cell, cell);

      cnCtx.fillStyle = diag ? 'rgb(142, 128, 255)' : 'rgb(114, 142, 255)';
      cnCtx.fillRect(x, y, cell, cell);
    }
  }
  const carbonMap = register(new THREE.CanvasTexture(cCanvas), true, 6, 6);
  const carbonNormalMap = register(new THREE.CanvasTexture(cnCanvas), false, 6, 6);

  // 3. Tire Tread Texture (256x256)
  const [tCanvas, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = '#1f2126';
  tCtx.fillRect(0, 0, 256, 256);
  tCtx.fillStyle = '#111317';
  tCtx.fillRect(58, 0, 12, 256);
  tCtx.fillRect(122, 0, 12, 256);
  tCtx.fillRect(186, 0, 12, 256);
  tCtx.strokeStyle = '#13151a';
  tCtx.lineWidth = 6;
  for (let y = -32; y < 288; y += 28) {
    tCtx.beginPath();
    tCtx.moveTo(0, y);
    tCtx.lineTo(128, y + 24);
    tCtx.lineTo(256, y);
    tCtx.stroke();
  }
  const tireTreadMap = register(new THREE.CanvasTexture(tCanvas), true, 1, 6);

  // 4. Metallic Silver W-Beam Steel Highway Guardrail Texture (256x128)
  const [gCanvas, gCtx] = makeCanvas(256, 128);
  const gGrad = gCtx.createLinearGradient(0, 0, 0, 128);
  gGrad.addColorStop(0.0, '#c8d0da');
  gGrad.addColorStop(0.18, '#eef2f6');
  gGrad.addColorStop(0.38, '#87919e');
  gGrad.addColorStop(0.5, '#b6bec8');
  gGrad.addColorStop(0.65, '#808a97');
  gGrad.addColorStop(0.84, '#dde3ea');
  gGrad.addColorStop(1.0, '#78818e');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 256, 128);
  // Subtle galvanized steel seam bolts & panel joints
  gCtx.strokeStyle = 'rgba(40, 48, 58, 0.45)';
  gCtx.lineWidth = 3;
  gCtx.beginPath();
  gCtx.moveTo(128, 0);
  gCtx.lineTo(128, 128);
  gCtx.stroke();
  gCtx.fillStyle = '#586270';
  for (const bx of [120, 136]) {
    gCtx.fillRect(bx, 28, 5, 8);
    gCtx.fillRect(bx, 90, 5, 8);
  }
  const guardrailSteelMap = register(new THREE.CanvasTexture(gCanvas), true, 4, 1);

  // 5. Yellow Chevron Corner Sign (256x128)
  const [chCanvas, chCtx] = makeCanvas(256, 128);
  chCtx.fillStyle = '#facc15';
  chCtx.fillRect(0, 0, 256, 128);
  chCtx.strokeStyle = '#18181b';
  chCtx.lineWidth = 8;
  chCtx.strokeRect(4, 4, 248, 120);
  chCtx.fillStyle = '#18181b';
  for (let ox = 28; ox <= 156; ox += 64) {
    chCtx.beginPath();
    chCtx.moveTo(ox, 22);
    chCtx.lineTo(ox + 36, 22);
    chCtx.lineTo(ox + 64, 64);
    chCtx.lineTo(ox + 36, 106);
    chCtx.lineTo(ox, 106);
    chCtx.lineTo(ox + 28, 64);
    chCtx.closePath();
    chCtx.fill();
  }
  const chevronSignMap = register(new THREE.CanvasTexture(chCanvas), true);
  chevronSignMap.wrapS = THREE.ClampToEdgeWrapping;
  chevronSignMap.wrapT = THREE.ClampToEdgeWrapping;

  // 6. Overhead Highway Gantries
  const [gsCanvas, gsCtx] = makeCanvas(1024, 192);
  gsCtx.fillStyle = '#162844';
  gsCtx.fillRect(0, 0, 1024, 192);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      gsCtx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#162844';
      gsCtx.fillRect(c * 32, r * 32, 32, 32);
      gsCtx.fillRect(1024 - 128 + c * 32, r * 32, 32, 32);
    }
  }
  gsCtx.strokeStyle = '#fbbf24';
  gsCtx.lineWidth = 6;
  gsCtx.strokeRect(136, 12, 752, 168);
  gsCtx.fillStyle = '#ffffff';
  gsCtx.font = '800 68px Oxanium, sans-serif';
  gsCtx.textAlign = 'center';
  gsCtx.textBaseline = 'middle';
  gsCtx.fillText('APEX HORIZON', 512, 80);
  gsCtx.fillStyle = '#fbbf24';
  gsCtx.font = '700 26px Oxanium, sans-serif';
  gsCtx.fillText('ALPINE SUMMIT EXPRESSWAY  ·  START / FINISH', 512, 144);
  const gantryStartMap = register(new THREE.CanvasTexture(gsCanvas), true);
  gantryStartMap.wrapS = THREE.ClampToEdgeWrapping;
  gantryStartMap.wrapT = THREE.ClampToEdgeWrapping;

  const [secCanvas, secCtx] = makeCanvas(1024, 192);
  secCtx.fillStyle = '#14422c';
  secCtx.fillRect(0, 0, 1024, 192);
  secCtx.strokeStyle = '#ffffff';
  secCtx.lineWidth = 6;
  secCtx.strokeRect(12, 12, 1000, 168);
  secCtx.fillStyle = '#ffffff';
  secCtx.font = '800 54px Oxanium, sans-serif';
  secCtx.textAlign = 'center';
  secCtx.textBaseline = 'middle';
  secCtx.fillText('ALPINE PASS  >>>  SECTOR', 512, 96);
  const gantrySectorMap = register(new THREE.CanvasTexture(secCanvas), true);
  gantrySectorMap.wrapS = THREE.ClampToEdgeWrapping;
  gantrySectorMap.wrapT = THREE.ClampToEdgeWrapping;

  // 7. Stunt Ramp Chevron Deck
  const [rcCanvas, rcCtx] = makeCanvas(256, 512);
  rcCtx.fillStyle = '#2d333d';
  rcCtx.fillRect(0, 0, 256, 512);
  rcCtx.fillStyle = '#f97316';
  rcCtx.fillRect(0, 0, 16, 512);
  rcCtx.fillRect(240, 0, 16, 512);
  for (let y = 40; y < 480; y += 84) {
    rcCtx.strokeStyle = y > 320 ? '#fb923c' : '#38bdf8';
    rcCtx.lineWidth = 18;
    rcCtx.beginPath();
    rcCtx.moveTo(46, y + 36);
    rcCtx.lineTo(128, y);
    rcCtx.lineTo(210, y + 36);
    rcCtx.stroke();
  }
  const rampChevronMap = register(new THREE.CanvasTexture(rcCanvas), true);
  rampChevronMap.wrapS = THREE.ClampToEdgeWrapping;
  rampChevronMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Richly Shaded Alpine Pine & Fir Needle Foliage (256x256)
  const [pineCanvas, pineCtx] = makeCanvas(256, 256);
  pineCtx.fillStyle = '#1b361a';
  pineCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 820; i++) {
    const px = hash2d(i, 1.2) * 256;
    const py = hash2d(i, 4.8) * 256;
    const shade = hash2d(i, 9.1);
    pineCtx.strokeStyle = shade > 0.65 ? '#2e5c2b' : shade > 0.3 ? '#1f4220' : '#122913';
    pineCtx.lineWidth = 2.6;
    pineCtx.beginPath();
    pineCtx.moveTo(px, py);
    pineCtx.lineTo(px + (shade - 0.5) * 20, py + 15);
    pineCtx.stroke();
  }
  const pineBranchMap = register(new THREE.CanvasTexture(pineCanvas), true, 2, 2);

  // 9. Alpine Meadow & Mossy Granite Terrain Texture (512x512)
  const [grCanvas, grCtx] = makeCanvas(512, 512);
  const grImg = grCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const n = fbm((x / 512) * 10, (y / 512) * 10);
      const grain = hash2d(x * 1.3, y * 1.3);
      const p = (y * 512 + x) * 4;
      grImg.data[p] = 56 + n * 42 + grain * 10;
      grImg.data[p + 1] = 82 + n * 44 + grain * 10;
      grImg.data[p + 2] = 44 + n * 24 + grain * 8;
      grImg.data[p + 3] = 255;
    }
  }
  grCtx.putImageData(grImg, 0, 0);
  const grassTerrainMap = register(new THREE.CanvasTexture(grCanvas), true, 48, 48);

  // 10. License Plate (GVT 20 RH) & GT Racing Fender Livery
  const [lpCanvas, lpCtx] = makeCanvas(256, 64);
  lpCtx.fillStyle = '#eab308';
  lpCtx.fillRect(0, 0, 256, 64);
  lpCtx.strokeStyle = '#18181b';
  lpCtx.lineWidth = 4;
  lpCtx.strokeRect(4, 4, 248, 56);
  lpCtx.fillStyle = '#111827';
  lpCtx.font = '800 32px Oxanium, sans-serif';
  lpCtx.textAlign = 'center';
  lpCtx.textBaseline = 'middle';
  lpCtx.fillText('GVT 20 RH', 128, 34);
  const licensePlateMap = register(new THREE.CanvasTexture(lpCanvas), true);
  licensePlateMap.wrapS = THREE.ClampToEdgeWrapping;
  licensePlateMap.wrapT = THREE.ClampToEdgeWrapping;

  const [dcCanvas, dcCtx] = makeCanvas(512, 128);
  dcCtx.clearRect(0, 0, 512, 128);
  // Crisp GT racing fender stripe + team wordmark
  dcCtx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  dcCtx.beginPath();
  dcCtx.moveTo(40, 96);
  dcCtx.lineTo(350, 44);
  dcCtx.lineTo(372, 58);
  dcCtx.lineTo(62, 112);
  dcCtx.closePath();
  dcCtx.fill();

  dcCtx.fillStyle = '#22c55e';
  dcCtx.beginPath();
  dcCtx.moveTo(140, 108);
  dcCtx.lineTo(395, 58);
  dcCtx.lineTo(410, 68);
  dcCtx.lineTo(155, 118);
  dcCtx.closePath();
  dcCtx.fill();

  dcCtx.fillStyle = '#facc15';
  dcCtx.fillRect(386, 72, 106, 28);
  dcCtx.fillStyle = '#0f172a';
  dcCtx.font = '800 19px Oxanium, sans-serif';
  dcCtx.textAlign = 'center';
  dcCtx.textBaseline = 'middle';
  dcCtx.fillText('APEX GT', 439, 87);
  const decalSideMap = register(new THREE.CanvasTexture(dcCanvas), true);
  decalSideMap.wrapS = THREE.ClampToEdgeWrapping;
  decalSideMap.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Soft Under-Car Grounded Contact Shadow
  const [csCanvas, csCtx] = makeCanvas(256, 256);
  const csGrad = csCtx.createRadialGradient(128, 128, 16, 128, 128, 124);
  csGrad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  csGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.52)');
  csGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = register(new THREE.CanvasTexture(csCanvas), true);
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;

  // 12. Particle Glow (Exhaust Flames & Sparks)
  const [pgCanvas, pgCtx] = makeCanvas(128, 128);
  const pgGrad = pgCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  pgGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  pgGrad.addColorStop(0.32, 'rgba(255, 225, 175, 0.88)');
  pgGrad.addColorStop(0.7, 'rgba(255, 115, 35, 0.35)');
  pgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  pgCtx.fillStyle = pgGrad;
  pgCtx.fillRect(0, 0, 128, 128);
  const particleGlowMap = register(new THREE.CanvasTexture(pgCanvas), true);
  particleGlowMap.wrapS = THREE.ClampToEdgeWrapping;
  particleGlowMap.wrapT = THREE.ClampToEdgeWrapping;

  // 13. Layered Volumetric White Tire Smoke Puff
  const [smCanvas, smCtx] = makeCanvas(256, 256);
  smCtx.clearRect(0, 0, 256, 256);
  const lobes = [
    [128, 128, 86, 0.52],
    [98, 114, 64, 0.42],
    [158, 118, 62, 0.42],
    [116, 154, 60, 0.38],
    [146, 150, 58, 0.38],
  ];
  for (const [lx, ly, lr, alpha] of lobes) {
    const g = smCtx.createRadialGradient(lx, ly, 4, lx, ly, lr);
    g.addColorStop(0, `rgba(250, 252, 255, ${alpha})`);
    g.addColorStop(0.55, `rgba(228, 234, 242, ${alpha * 0.52})`);
    g.addColorStop(1, 'rgba(218, 224, 232, 0)');
    smCtx.fillStyle = g;
    smCtx.beginPath();
    smCtx.arc(lx, ly, lr, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokePuffMap = register(new THREE.CanvasTexture(smCanvas), true);
  smokePuffMap.wrapS = THREE.ClampToEdgeWrapping;
  smokePuffMap.wrapT = THREE.ClampToEdgeWrapping;

  // 14. Persistent Tire Skid Mark Ribbon
  const [skCanvas, skCtx] = makeCanvas(64, 64);
  const skGrad = skCtx.createLinearGradient(0, 0, 64, 0);
  skGrad.addColorStop(0, 'rgba(10, 10, 12, 0)');
  skGrad.addColorStop(0.18, 'rgba(12, 12, 16, 0.85)');
  skGrad.addColorStop(0.45, 'rgba(16, 16, 20, 0.65)');
  skGrad.addColorStop(0.55, 'rgba(16, 16, 20, 0.65)');
  skGrad.addColorStop(0.82, 'rgba(12, 12, 16, 0.85)');
  skGrad.addColorStop(1, 'rgba(10, 10, 12, 0)');
  skCtx.fillStyle = skGrad;
  skCtx.fillRect(0, 0, 64, 64);
  const skidMarkMap = register(new THREE.CanvasTexture(skCanvas), true);
  skidMarkMap.wrapS = THREE.ClampToEdgeWrapping;
  skidMarkMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    asphaltMap,
    asphaltNormalMap,
    asphaltRoughnessMap,
    carbonMap,
    carbonNormalMap,
    tireTreadMap,
    guardrailSteelMap,
    chevronSignMap,
    gantryStartMap,
    gantrySectorMap,
    rampChevronMap,
    pineBranchMap,
    grassTerrainMap,
    licensePlateMap,
    decalSideMap,
    contactShadowMap,
    particleGlowMap,
    smokePuffMap,
    skidMarkMap,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}

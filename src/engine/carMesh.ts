import * as THREE from 'three';
import type { ProceduralTextureSet } from './proceduralTextures';
import type { CarPaintPreset } from '../types/game';

export interface SupercarRig {
  root: THREE.Group;
  chassisVisual: THREE.Group;
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  exhaustGlowMat: THREE.MeshStandardMaterial;
  caliperMat: THREE.MeshStandardMaterial;
  wheelHubs: THREE.Group[];
  wheelSpins: THREE.Group[];
  exhaustPortsWorld: [THREE.Object3D, THREE.Object3D];
  setPaint: (preset: CarPaintPreset) => void;
  setBraking: (isBraking: boolean) => void;
  setNitroVisual: (active: boolean) => void;
  setBodyAttitude: (pitchRad: number, rollRad: number) => void;
  dispose: () => void;
}

/**
 * Generates a low-slung wide-body Mercedes-AMG GT / Porsche GT3 coupe shell
 * with smooth curved haunches, sculpted fastback rear deck, and tapered nose.
 * Local space: +Z forward, +Y up, +X left / -X right.
 */
function buildLoftedBodyGeometry(): THREE.BufferGeometry {
  const stations: [number, number, number, number, number][] = [
    [-2.26, 0.84, 0.24, -0.15, 0.0],   // Rear fascia tip
    [-2.04, 0.96, 0.30, -0.17, 0.02],  // Rear bumper corner
    [-1.62, 1.04, 0.36, -0.18, 0.03],  // Rear widebody haunch peak
    [-1.10, 1.02, 0.35, -0.18, 0.02],  // Front of rear arch
    [-0.50, 0.96, 0.31, -0.20, 0.01],  // Sculpted door waist
    [0.20,  0.96, 0.29, -0.20, 0.02],  // Front fender waist
    [0.88,  1.00, 0.29, -0.19, 0.04],  // Front fender arch peak
    [1.44,  1.01, 0.26, -0.18, 0.04],  // Front wheel arch crest
    [1.88,  0.94, 0.18, -0.18, 0.02],  // Long GT hood slope
    [2.20,  0.80, 0.07, -0.18, 0.0],   // Aerodynamic nose lip
    [2.30,  0.64, -0.03, -0.18, 0.0],  // Front splitter nose tip
  ];

  const uSamples = [-1.0, -0.96, -0.82, -0.5, 0.0, 0.5, 0.82, 0.96, 1.0];
  const cols = uSamples.length;
  const rows = stations.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const [z, hw, beltY, botY, crown] = stations[r];
    const v = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const u = uSamples[c];
      const absU = Math.abs(u);
      const sign = Math.sign(u);

      let x = u * hw;
      let y = beltY;

      if (absU > 0.97) {
        x = sign * hw * 0.93;
        y = botY;
      } else if (absU > 0.88) {
        x = sign * hw;
        y = beltY * 0.45 + botY * 0.55;
      } else {
        const arch = Math.cos(absU * Math.PI * 0.5);
        y = beltY + arch * (0.055 + crown);
        if (z > 0.65 && absU < 0.42) {
          y += (0.42 - absU) * 0.065;
        }
      }

      positions.push(x, y, z);
      uvs.push(u * 0.5 + 0.5, v);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedCabinGeometry(): THREE.BufferGeometry {
  const stations: [number, number, number, number][] = [
    [-1.52, 0.70, 0.37, 0.30],
    [-0.96, 0.74, 0.56, 0.33],
    [-0.45, 0.75, 0.66, 0.32],
    [0.10,  0.74, 0.67, 0.30],
    [0.65,  0.73, 0.52, 0.28],
    [1.14,  0.76, 0.28, 0.25],
  ];

  const uSamples = [-1.0, -0.78, -0.4, 0.0, 0.4, 0.78, 1.0];
  const cols = uSamples.length;
  const rows = stations.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const [z, hw, topY, baseY] = stations[r];
    for (let c = 0; c < cols; c++) {
      const u = uSamples[c];
      const absU = Math.abs(u);
      const x = u * hw * (absU > 0.9 ? 1.04 : 0.92);
      const arch = Math.cos(absU * Math.PI * 0.5);
      const y = baseY + (topY - baseY) * Math.pow(arch, 0.55);
      positions.push(x, y, z);
      uvs.push(u * 0.5 + 0.5, r / (rows - 1));
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildSculptedSupercar(
  textures: ProceduralTextureSet,
  paint: CarPaintPreset,
  _isPlayer: boolean,
  isSoftwareGl: boolean
): SupercarRig {
  const disposables: { dispose: () => void }[] = [];
  const root = new THREE.Group();
  const chassisVisual = new THREE.Group();
  root.add(chassisVisual);

  // Calibrated Glossy Automotive Paint (Zero white mirror glare!)
  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paint.color),
    metalness: paint.metalness,               // 0.65
    roughness: paint.roughness,               // 0.24
    clearcoat: paint.clearcoat,               // 0.55
    clearcoatRoughness: paint.clearcoatRoughness, // 0.18
    envMapIntensity: 0.72,
    side: THREE.DoubleSide,
  });

  // Sleek Carbon Fiber GT Aero
  const carbonMat = new THREE.MeshStandardMaterial({
    map: textures.carbonMap,
    normalMap: textures.carbonNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.48,
    metalness: 0.22,
    envMapIntensity: 0.6,
  });

  // Tinted Glass Cabin
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1524,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 0.55,
    clearcoatRoughness: 0.14,
    transparent: true,
    opacity: isSoftwareGl ? 0.56 : 0.64,
    depthWrite: false,
    envMapIntensity: 0.85,
  });

  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.84 });
  const rollCageMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36, metalness: 0.55 });
  const darkRecessMat = new THREE.MeshStandardMaterial({ color: 0x11141a, roughness: 0.85, metalness: 0.15 });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xc2c9d4,
    metalness: 0.82,
    roughness: 0.24,
    envMapIntensity: 0.75,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x191b20,
    map: textures.tireTreadMap,
    roughness: 0.86,
    metalness: 0.04,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(paint.caliperColor),
    metalness: 0.4,
    roughness: 0.34,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });

  // Thin, sharp, sleek red LED light bars (emissive: #ff1a1a, emissiveIntensity: 1.8)
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff1a1a,
    emissive: 0xff1a1a,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  const exhaustGlowMat = new THREE.MeshStandardMaterial({
    color: 0x20252e,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.15,
    roughness: 0.34,
  });

  disposables.push(
    bodyPaintMat,
    carbonMat,
    glassMat,
    interiorMat,
    rollCageMat,
    darkRecessMat,
    alloyMat,
    tireMat,
    caliperMat,
    headlightMat,
    taillightMat,
    exhaustGlowMat
  );

  // 1. Sculpted Low-Slung GT Body Shell
  const bodyGeo = buildLoftedBodyGeometry();
  const mainBody = new THREE.Mesh(bodyGeo, bodyPaintMat);
  mainBody.castShadow = !isSoftwareGl;
  mainBody.receiveShadow = true;
  chassisVisual.add(mainBody);
  disposables.push(bodyGeo);

  // 2. Sculpted Fastback Cabin Canopy + Painted Roof Cap
  const cabinGeo = buildSculptedCabinGeometry();
  const cabinGlass = new THREE.Mesh(cabinGeo, glassMat);
  cabinGlass.renderOrder = 2;
  chassisVisual.add(cabinGlass);
  disposables.push(cabinGeo);

  const roofCapGeo = new THREE.CylinderGeometry(0.66, 0.72, 0.92, 12, 1, false, -0.5, 1.0);
  roofCapGeo.rotateZ(Math.PI / 2);
  roofCapGeo.rotateY(Math.PI / 2);
  const roofCap = new THREE.Mesh(roofCapGeo, bodyPaintMat);
  roofCap.position.set(0, 0.15, -0.12);
  roofCap.scale.set(1.1, 0.85, 1.15);
  chassisVisual.add(roofCap);
  disposables.push(roofCapGeo);

  // 3. Visible Interior Cockpit
  const seatBackGeo = new THREE.BoxGeometry(0.42, 0.44, 0.12);
  for (const sx of [-0.36, 0.36]) {
    const seat = new THREE.Mesh(seatBackGeo, interiorMat);
    seat.position.set(sx, 0.34, -0.22);
    seat.rotation.x = -0.26;
    chassisVisual.add(seat);
  }
  const dashGeo = new THREE.BoxGeometry(1.22, 0.16, 0.35);
  const dash = new THREE.Mesh(dashGeo, interiorMat);
  dash.position.set(0, 0.30, 0.56);
  chassisVisual.add(dash);

  const cageBarGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.06, 8);
  const cageHoop = new THREE.Mesh(cageBarGeo, rollCageMat);
  cageHoop.rotation.z = Math.PI / 2;
  cageHoop.position.set(0, 0.53, -0.45);
  chassisVisual.add(cageHoop);
  disposables.push(seatBackGeo, dashGeo, cageBarGeo);

  // 4. Deep Wheel Wells
  const wellGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.38, 16, 1, true, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [0.86, 1.38],
    [-0.86, 1.38],
    [0.88, -1.36],
    [-0.88, -1.36],
  ]) {
    const well = new THREE.Mesh(wellGeo, darkRecessMat);
    well.position.set(wx, -0.02, wz);
    well.rotation.x = -Math.PI / 2;
    chassisVisual.add(well);
  }
  disposables.push(wellGeo);

  // 5. Recessed Rear Fascia, Rear Emblem, License Plate & Thin Sleek Red LED Taillight Bars
  const fasciaGeo = new THREE.BoxGeometry(1.66, 0.32, 0.12);
  const fascia = new THREE.Mesh(fasciaGeo, darkRecessMat);
  fascia.position.set(0, 0.05, -2.23);
  chassisVisual.add(fascia);

  // Yellow License Plate (GVT 20 RH)
  const plateGeo = new THREE.PlaneGeometry(0.46, 0.12);
  const plateMat = new THREE.MeshStandardMaterial({
    map: textures.licensePlateMap,
    roughness: 0.46,
    metalness: 0.1,
  });
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.set(0, -0.05, -2.295);
  plate.rotation.y = Math.PI;
  chassisVisual.add(plate);

  // Subtle rear trunk emblem ring
  const emblemGeo = new THREE.RingGeometry(0.032, 0.048, 16);
  const emblemMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide });
  const emblem = new THREE.Mesh(emblemGeo, emblemMat);
  emblem.position.set(0, 0.17, -2.292);
  emblem.rotation.y = Math.PI;
  chassisVisual.add(emblem);

  // Thin, sharp, sleek red LED light bars (AMG GT / Porsche GT3 style — NO giant glowing blobs!)
  const tailBladeGeo = new THREE.BoxGeometry(0.46, 0.026, 0.045);
  const tailWingTipGeo = new THREE.BoxGeometry(0.14, 0.022, 0.045);
  for (const side of [-1, 1]) {
    const tBar = new THREE.Mesh(tailBladeGeo, taillightMat);
    tBar.position.set(side * 0.56, 0.14, -2.268);
    tBar.rotation.y = side * -0.15;
    tBar.rotation.z = side * 0.04;

    const tAccent = new THREE.Mesh(tailWingTipGeo, taillightMat);
    tAccent.position.set(side * 0.72, 0.11, -2.24);
    tAccent.rotation.y = side * -0.22;
    tAccent.rotation.z = side * -0.22;
    chassisVisual.add(tBar, tAccent);
  }
  disposables.push(fasciaGeo, plateGeo, plateMat, emblemGeo, emblemMat, tailBladeGeo, tailWingTipGeo);

  // 6. Subtle Racing Livery Accents on Rear Fenders
  const decalGeo = new THREE.PlaneGeometry(1.52, 0.36);
  const decalMat = new THREE.MeshStandardMaterial({
    map: textures.decalSideMap,
    transparent: true,
    roughness: 0.36,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  for (const side of [-1, 1]) {
    const dec = new THREE.Mesh(decalGeo, decalMat);
    dec.position.set(side * 0.995, 0.05, -0.35);
    dec.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    chassisVisual.add(dec);
  }
  disposables.push(decalGeo, decalMat);

  // 7. Carbon-Fiber Front Splitter, Side Skirts & Rear Diffuser
  const splitterGeo = new THREE.BoxGeometry(1.96, 0.045, 0.48);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, -0.18, 2.14);
  chassisVisual.add(splitter);

  const skirtGeo = new THREE.BoxGeometry(0.14, 0.07, 2.04);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(side * 0.96, -0.18, 0);
    chassisVisual.add(skirt);

    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.08), carbonMat);
    mirrorStem.position.set(side * 0.88, 0.32, 0.56);
    const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), bodyPaintMat);
    mirrorPod.position.set(side * 0.96, 0.35, 0.52);
    chassisVisual.add(mirrorStem, mirrorPod);
    disposables.push(mirrorStem.geometry, mirrorPod.geometry);
  }

  const finGeo = new THREE.BoxGeometry(0.03, 0.16, 0.38);
  for (const fx of [-0.54, -0.27, 0, 0.27, 0.54]) {
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, -0.17, -2.18);
    chassisVisual.add(fin);
  }
  disposables.push(splitterGeo, skirtGeo, finGeo);

  // 8. Sleek Black Carbon-Fiber GT Rear Wing with Swan-Neck Pylons & Endplates
  const wingGeo = new THREE.BoxGeometry(1.98, 0.042, 0.32);
  const wing = new THREE.Mesh(wingGeo, carbonMat);
  wing.position.set(0, 0.65, -2.08);
  wing.rotation.x = 0.14;
  wing.castShadow = !isSoftwareGl;
  chassisVisual.add(wing);

  const endplateShape = new THREE.Shape();
  endplateShape.moveTo(-0.22, -0.14);
  endplateShape.lineTo(0.22, -0.06);
  endplateShape.lineTo(0.22, 0.14);
  endplateShape.lineTo(-0.18, 0.14);
  endplateShape.closePath();
  const endplateGeo = new THREE.ExtrudeGeometry(endplateShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
  });
  endplateGeo.rotateY(Math.PI / 2);

  const pylonGeo = new THREE.BoxGeometry(0.045, 0.38, 0.14);
  for (const side of [-1, 1]) {
    const ep = new THREE.Mesh(endplateGeo, carbonMat);
    ep.position.set(side * 0.98, 0.62, -2.08);
    chassisVisual.add(ep);

    const pylon = new THREE.Mesh(pylonGeo, darkRecessMat);
    pylon.position.set(side * 0.44, 0.45, -2.0);
    pylon.rotation.x = -0.24;
    chassisVisual.add(pylon);
  }
  disposables.push(wingGeo, endplateGeo, pylonGeo);

  // 9. Slim LED Headlights & Dual Exhausts
  const drlGeo = new THREE.BoxGeometry(0.34, 0.04, 0.18);
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(drlGeo, headlightMat);
    head.position.set(side * 0.66, 0.04, 2.16);
    head.rotation.y = side * -0.32;
    head.rotation.z = side * 0.12;
    chassisVisual.add(head);
  }
  disposables.push(drlGeo);

  const exhaustGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.24, 16);
  exhaustGeo.rotateX(Math.PI / 2);
  const coreGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12);
  coreGeo.rotateX(Math.PI / 2);

  const portL = new THREE.Object3D();
  const portR = new THREE.Object3D();
  portL.position.set(0.46, -0.12, -2.32);
  portR.position.set(-0.46, -0.12, -2.32);
  chassisVisual.add(portL, portR);

  for (const px of [0.46, -0.46]) {
    const pipe = new THREE.Mesh(exhaustGeo, alloyMat);
    pipe.position.set(px, -0.12, -2.23);
    const core = new THREE.Mesh(coreGeo, exhaustGlowMat);
    core.position.set(px, -0.12, -2.29);
    chassisVisual.add(pipe, core);
  }
  disposables.push(exhaustGeo, coreGeo);

  // 10. Grounded Ambient-Occlusion Contact Shadow Plane directly beneath chassis
  const shadowPlaneGeo = new THREE.PlaneGeometry(2.7, 5.0);
  shadowPlaneGeo.rotateX(-Math.PI / 2);
  const shadowPlaneMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowPlane.position.set(0, -0.33, 0);
  root.add(shadowPlane);
  disposables.push(shadowPlaneGeo, shadowPlaneMat);

  // 11. Four Multi-Spoke Alloy Wheels + Cross-Drilled Rotors + Calipers
  const wheelRadius = 0.38;
  const wheelWidth = 0.3;

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const barrelGeo = new THREE.CylinderGeometry(0.265, 0.265, wheelWidth * 0.85, 22, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.04, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.032, 0.45, 0.034);
  const hubCapGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.08, 12);
  hubCapGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.09, 0.16, 0.12);
  disposables.push(tireGeo, barrelGeo, rotorGeo, spokeGeo, hubCapGeo, caliperGeo);

  const wheelHubs: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const isLeft = i === 0 || i === 2;
    const sideSign = isLeft ? 1 : -1;

    const hubGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    hubGroup.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = !isSoftwareGl;
    spinGroup.add(tire);

    const barrel = new THREE.Mesh(barrelGeo, darkRecessMat);
    spinGroup.add(barrel);

    const rotor = new THREE.Mesh(rotorGeo, alloyMat);
    rotor.position.x = sideSign * -0.02;
    spinGroup.add(rotor);

    const hubCap = new THREE.Mesh(hubCapGeo, caliperMat);
    hubCap.position.x = sideSign * 0.12;
    spinGroup.add(hubCap);

    for (let s = 0; s < 6; s++) {
      const angle = (s / 6) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.position.x = sideSign * 0.11;
      spoke.rotation.x = angle;
      spinGroup.add(spoke);
    }

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(sideSign * -0.02, 0.09, -0.15);
    hubGroup.add(caliper);

    wheelHubs.push(hubGroup);
    wheelSpins.push(spinGroup);
  }

  return {
    root,
    chassisVisual,
    bodyPaintMat,
    taillightMat,
    headlightMat,
    exhaustGlowMat,
    caliperMat,
    wheelHubs,
    wheelSpins,
    exhaustPortsWorld: [portL, portR],
    setPaint: (preset: CarPaintPreset) => {
      bodyPaintMat.color.set(preset.color);
      bodyPaintMat.metalness = preset.metalness;
      bodyPaintMat.roughness = preset.roughness;
      bodyPaintMat.clearcoat = preset.clearcoat;
      bodyPaintMat.clearcoatRoughness = preset.clearcoatRoughness;
      caliperMat.color.set(preset.caliperColor);
    },
    setBraking: (isBraking: boolean) => {
      taillightMat.emissiveIntensity = isBraking ? 2.85 : 1.8;
    },
    setNitroVisual: (active: boolean) => {
      exhaustGlowMat.emissiveIntensity = active ? 3.8 : 0.15;
    },
    setBodyAttitude: (pitchRad: number, rollRad: number) => {
      chassisVisual.rotation.x = pitchRad;
      chassisVisual.rotation.z = rollRad;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

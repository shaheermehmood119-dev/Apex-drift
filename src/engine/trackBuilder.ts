import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { ProceduralTextureSet } from './proceduralTextures';
import type { MinimapPoint } from '../types/game';

export interface TrackSample {
  t: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  curvature: number;
}

export interface RampInfo {
  t: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forward: THREE.Vector3;
  width: number;
  length: number;
  height: number;
}

export interface TrackData {
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadWidth: number;
  railHalfWidth: number;
  ramps: RampInfo[];
  minimapPath: MinimapPoint[];
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  worldToMinimap: (x: number, z: number) => MinimapPoint;
  sampleAt: (t: number) => TrackSample;
  getNearestSample: (pos: THREE.Vector3, hintT?: number) => { sample: TrackSample; lateralOffset: number; distSq: number };
  updateEnvironment: (elapsedSec: number) => void;
  dispose: () => void;
}

const SAMPLE_COUNT = 520;
const ROAD_WIDTH = 22;

function buildFighterJetMesh(disposables: { dispose: () => void }[]): THREE.Group {
  const jet = new THREE.Group();

  // Red-orange tactical fuselage matching Asphalt 8 jet flyby
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9381e,
    metalness: 0.55,
    roughness: 0.28,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    metalness: 0.72,
    roughness: 0.34,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x102038,
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 0.7,
  });
  const burnerMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 3.4,
    roughness: 0.2,
  });
  disposables.push(bodyMat, trimMat, canopyMat, burnerMat);

  // Sleek fuselage (+Z nose forward)
  const noseGeo = new THREE.ConeGeometry(0.76, 5.6, 14);
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.translate(0, 0, 5.1);
  const fuseGeo = new THREE.CylinderGeometry(0.76, 0.94, 7.6, 14);
  fuseGeo.rotateX(Math.PI / 2);
  fuseGeo.translate(0, 0, -1.5);
  jet.add(new THREE.Mesh(noseGeo, bodyMat), new THREE.Mesh(fuseGeo, bodyMat));

  // Cockpit canopy
  const canGeo = new THREE.CapsuleGeometry(0.46, 2.1, 6, 12);
  canGeo.rotateX(Math.PI / 2);
  canGeo.scale(1, 0.75, 1);
  const canopy = new THREE.Mesh(canGeo, canopyMat);
  canopy.position.set(0, 0.65, 2.2);
  jet.add(canopy);

  // Swept Delta Wings + Canards
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.7, 2.2);
  wingShape.lineTo(6.6, -2.5);
  wingShape.lineTo(6.6, -3.6);
  wingShape.lineTo(0.7, -3.3);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);
  const rightWing = new THREE.Mesh(wingGeo, bodyMat);
  const leftWing = new THREE.Mesh(wingGeo, bodyMat);
  leftWing.scale.x = -1;
  jet.add(rightWing, leftWing);

  // Twin V-Tail Stabilizers
  const tailGeo = new THREE.BoxGeometry(0.12, 2.25, 2.05);
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(tailGeo, bodyMat);
    fin.position.set(s * 0.96, 1.05, -4.1);
    fin.rotation.z = s * -0.36;
    fin.rotation.x = -0.35;
    jet.add(fin);
  }

  // Twin Afterburner Nozzles & Glowing Blue Afterburner Plumes
  const nozGeo = new THREE.CylinderGeometry(0.36, 0.42, 0.95, 12);
  nozGeo.rotateX(Math.PI / 2);
  const plumeGeo = new THREE.ConeGeometry(0.36, 4.4, 12);
  plumeGeo.rotateX(-Math.PI / 2);
  for (const x of [-0.46, 0.46]) {
    const noz = new THREE.Mesh(nozGeo, trimMat);
    noz.position.set(x, 0, -5.5);
    const plume = new THREE.Mesh(plumeGeo, burnerMat);
    plume.position.set(x, 0, -7.8);
    jet.add(noz, plume);
  }

  disposables.push(noseGeo, fuseGeo, canGeo, wingGeo, tailGeo, nozGeo, plumeGeo);
  return jet;
}

export function buildTrackAndEnvironment(
  scene: THREE.Scene,
  physicsWorld: CANNON.World,
  textures: ProceduralTextureSet,
  roadMaterialPhys: CANNON.Material,
  wallMaterialPhys: CANNON.Material,
  isSoftwareGl: boolean
): TrackData {
  const disposables: { dispose: () => void }[] = [];

  // Long straight asphalt launch zone across t=0.95..0.11 so every grid car spawns squarely on paved highway
  const controlPoints = [
    new THREE.Vector3(0, 0.5, -110),       // Straightaway grid entry
    new THREE.Vector3(0, 0.5, 0),          // Start/Finish line (+Z)
    new THREE.Vector3(0, 0.5, 175),        // High-speed jet flyby straight
    new THREE.Vector3(44, 1.8, 330),       // Sweeping alpine right-hander
    new THREE.Vector3(175, 4.0, 405),      // Ridge overlook
    new THREE.Vector3(335, 5.5, 365),      // Elevated mountain sweep
    new THREE.Vector3(420, 6.8, 225),      // Summit pass climb
    new THREE.Vector3(405, 7.0, 55),       // Straightaway alpine corridor
    new THREE.Vector3(330, 4.2, -95),      // Chicane entry
    new THREE.Vector3(215, 2.4, -175),     // S-bend apex
    new THREE.Vector3(238, 2.0, -315),     // Valley drift loop
    new THREE.Vector3(115, 1.6, -410),     // Hairpin sweep
    new THREE.Vector3(-45, 2.0, -360),     // Back straightaway ramp zone
    new THREE.Vector3(-92, 1.2, -225),     // Final chicane
    new THREE.Vector3(-12, 0.5, -165),     // Aligning cleanly onto main straight
  ];

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.42);
  const totalLength = curve.getLength();

  const samples: TrackSample[] = [];
  const worldUp = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const tPrev = ((i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT) / SAMPLE_COUNT;
    const tNext = ((i + 1) % SAMPLE_COUNT) / SAMPLE_COUNT;

    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const tanPrev = curve.getTangentAt(tPrev).normalize();
    const tanNext = curve.getTangentAt(tNext).normalize();

    const crossY = tanPrev.x * tanNext.z - tanPrev.z * tanNext.x;
    const curvature = THREE.MathUtils.clamp(crossY * 14, -1, 1);

    const flatRight = new THREE.Vector3().crossVectors(worldUp, tangent).normalize();
    const bankAngle = THREE.MathUtils.clamp(curvature * 0.075, -0.08, 0.08);

    const right = flatRight.clone().applyAxisAngle(tangent, bankAngle).normalize();
    const up = new THREE.Vector3().crossVectors(tangent, right).normalize();

    samples.push({ t, position, tangent, right, up, curvature });
  }

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of samples) {
    if (s.position.x < minX) minX = s.position.x;
    if (s.position.x > maxX) maxX = s.position.x;
    if (s.position.z < minZ) minZ = s.position.z;
    if (s.position.z > maxZ) maxZ = s.position.z;
  }
  const pad = 35;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const worldToMinimap = (x: number, z: number): MinimapPoint => ({
    x: 0.5 + (x - cx) / span,
    y: 0.5 + (z - cz) / span,
  });

  const minimapPath: MinimapPoint[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    minimapPath.push(worldToMinimap(samples[i].position.x, samples[i].position.z));
  }

  // =========================================================
  // 1. Crisp Bright Blue Alpine Daytime Sky Dome with Soft Clouds
  // =========================================================
  const skyUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.52, 0.72).normalize() },
  };
  const skyGeo = new THREE.SphereGeometry(2100, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.25, 1.0);

        // Crisp Alpine daytime blue sky -> hazy horizon blue (#b8cce4)
        vec3 zenith = vec3(0.14, 0.42, 0.76);
        vec3 midSky = vec3(0.38, 0.65, 0.90);
        vec3 horizon = vec3(0.72, 0.80, 0.89);
        vec3 lower = vec3(0.62, 0.70, 0.78);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.25, max(h, 0.0)));
        col = mix(col, zenith, smoothstep(0.20, 0.82, max(h, 0.0)));
        if (h < 0.0) {
          col = mix(horizon, lower, smoothstep(0.0, -0.2, h));
        }

        // Crisp subtle daytime solar glow (no overblown white glare)
        float sunDot = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.95, 0.86) * pow(sunDot, 22.0) * 0.22;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.9986, 0.9995, sunDot) * 0.85;

        // Soft wispy alpine clouds
        float w1 = sin(dir.x * 6.5 + dir.z * 4.5 + uTime * 0.012) * cos(dir.z * 7.2 - dir.x * 3.8);
        float w2 = sin(dir.x * 13.0 - dir.z * 9.0 - uTime * 0.008) * 0.5;
        float cloud = smoothstep(0.12, 0.68, (w1 + w2) * 0.45 + 0.52);
        float cloudBand = smoothstep(0.05, 0.22, h) * (1.0 - smoothstep(0.32, 0.75, h));
        col = mix(col, vec3(0.96, 0.98, 1.0), cloud * cloudBand * 0.42);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // =========================================================
  // 2. Alpine Valley Floor & Hazy Blue-Grey Mountain Peaks
  // =========================================================
  const terrainGeo = new THREE.PlaneGeometry(3800, 3800, 1, 1);
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grassTerrainMap,
    color: 0x739266,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.position.y = -3.8;
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // Two-tier Alpine Mountain Ridges (Mid-ground forested hills + Distant hazy blue-grey jagged peaks)
  const makeRidgeRing = (
    innerR: number,
    outerR: number,
    height: number,
    yBase: number,
    colorHex: number,
    freqA: number,
    freqB: number
  ) => {
    const geo = new THREE.CylinderGeometry(innerR, outerR, height, 96, 8, true);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (vy > -height * 0.25) {
        const ang = Math.atan2(vz, vx);
        const crag =
          Math.abs(Math.sin(ang * freqA)) * (height * 0.36) +
          Math.cos(ang * freqB + 1.1) * (height * 0.20) +
          Math.sin(ang * (freqA * 2.5)) * (height * 0.09);
        const hFactor = THREE.MathUtils.clamp((vy + height * 0.5) / height, 0, 1);
        pos.setY(i, vy + crag * hFactor);
      }
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(140, yBase, 0);
    scene.add(mesh);
    disposables.push(geo, mat);
  };

  makeRidgeRing(640, 880, 155, 22, 0x3b5442, 8, 15);
  makeRidgeRing(980, 1460, 310, 68, 0x7388a0, 9, 17);

  // =========================================================
  // 3. Dark Grey Textured Multi-Lane Asphalt + Continuous W-Beam Steel Guardrails
  // =========================================================
  const halfW = ROAD_WIDTH * 0.5;
  const curbW = 1.15;
  const railOffset = halfW + curbW + 0.12;

  const roadPositions: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbPositions: number[] = [];
  const curbNormals: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];

  // Metallic W-beam guardrail ribbon (extruded steel rail profile on both sides)
  const railPositions: number[] = [];
  const railNormals: number[] = [];
  const railUvs: number[] = [];
  const railIndices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    if (i > 0) {
      const prev = samples[(i - 1) % SAMPLE_COUNT];
      accumDist += s.position.distanceTo(prev.position);
    }
    const vCoord = accumDist / 22;

    const pL = s.position.clone().addScaledVector(s.right, -halfW);
    const pR = s.position.clone().addScaledVector(s.right, halfW);
    roadPositions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    roadNormals.push(s.up.x, s.up.y, s.up.z, s.up.x, s.up.y, s.up.z);
    roadUvs.push(0, vCoord, 1, vCoord);

    const cLOut = s.position.clone().addScaledVector(s.right, -(halfW + curbW)).addScaledVector(s.up, 0.04);
    const cLIn = pL.clone().addScaledVector(s.up, 0.02);
    const cRIn = pR.clone().addScaledVector(s.up, 0.02);
    const cROut = s.position.clone().addScaledVector(s.right, halfW + curbW).addScaledVector(s.up, 0.04);

    curbPositions.push(
      cLOut.x, cLOut.y, cLOut.z,
      cLIn.x, cLIn.y, cLIn.z,
      cRIn.x, cRIn.y, cRIn.z,
      cROut.x, cROut.y, cROut.z
    );
    for (let k = 0; k < 4; k++) curbNormals.push(s.up.x, s.up.y, s.up.z);
    curbUvs.push(0, vCoord, 1, vCoord, 0, vCoord, 1, vCoord);

    // Continuous metallic silver W-beam steel guardrail band (from y=0.38m to y=0.92m above shoulder)
    const rLBot = s.position.clone().addScaledVector(s.right, -railOffset).addScaledVector(s.up, 0.36);
    const rLTop = s.position.clone().addScaledVector(s.right, -railOffset).addScaledVector(s.up, 0.94);
    const rRBot = s.position.clone().addScaledVector(s.right, railOffset).addScaledVector(s.up, 0.36);
    const rRTop = s.position.clone().addScaledVector(s.right, railOffset).addScaledVector(s.up, 0.94);

    railPositions.push(
      rLBot.x, rLBot.y, rLBot.z,
      rLTop.x, rLTop.y, rLTop.z,
      rRBot.x, rRBot.y, rRBot.z,
      rRTop.x, rRTop.y, rRTop.z
    );
    railNormals.push(
      s.right.x, s.right.y, s.right.z,
      s.right.x, s.right.y, s.right.z,
      -s.right.x, -s.right.y, -s.right.z,
      -s.right.x, -s.right.y, -s.right.z
    );
    railUvs.push(vCoord * 1.4, 0, vCoord * 1.4, 1, vCoord * 1.4, 0, vCoord * 1.4, 1);

    if (i < SAMPLE_COUNT) {
      const rb = i * 2;
      roadIndices.push(rb, rb + 1, rb + 2, rb + 1, rb + 3, rb + 2);

      const cb = i * 4;
      curbIndices.push(cb, cb + 1, cb + 4, cb + 1, cb + 5, cb + 4);
      curbIndices.push(cb + 2, cb + 3, cb + 6, cb + 3, cb + 7, cb + 6);

      railIndices.push(cb, cb + 4, cb + 1, cb + 1, cb + 4, cb + 5);
      railIndices.push(cb + 2, cb + 3, cb + 6, cb + 3, cb + 7, cb + 6);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.asphaltRoughnessMap,
    roughness: 0.94,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
  curbGeo.setAttribute('normal', new THREE.Float32BufferAttribute(curbNormals, 3));
  curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
  curbGeo.setIndex(curbIndices);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x5c636e,
    roughness: 0.9,
    metalness: 0.04,
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  scene.add(curbMesh);
  disposables.push(curbGeo, curbMat);

  // Continuous Metallic W-Beam Steel Guardrail Ribbon + Steel I-Posts
  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPositions, 3));
  railGeo.setAttribute('normal', new THREE.Float32BufferAttribute(railNormals, 3));
  railGeo.setAttribute('uv', new THREE.Float32BufferAttribute(railUvs, 2));
  railGeo.setIndex(railIndices);
  const railMat = new THREE.MeshStandardMaterial({
    map: textures.guardrailSteelMap,
    roughness: 0.42,
    metalness: 0.65,
    envMapIntensity: 0.65,
    side: THREE.DoubleSide,
  });
  const railMesh = new THREE.Mesh(railGeo, railMat);
  railMesh.castShadow = !isSoftwareGl;
  railMesh.receiveShadow = true;
  scene.add(railMesh);
  disposables.push(railGeo, railMat);

  const dummy = new THREE.Object3D();
  const mat4 = new THREE.Matrix4();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x76818f,
    metalness: 0.62,
    roughness: 0.48,
  });
  const guardPostGeo = new THREE.BoxGeometry(0.14, 1.08, 0.14);
  const postCount = 360;
  const guardPosts = new THREE.InstancedMesh(guardPostGeo, postMat, postCount);
  for (let i = 0; i < postCount; i++) {
    const idx = Math.floor((i / postCount) * SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = samples[idx];
    const side = i % 2 === 0 ? -1 : 1;
    dummy.position
      .copy(s.position)
      .addScaledVector(s.right, side * (railOffset + 0.12))
      .addScaledVector(s.up, 0.45);
    mat4.makeBasis(s.right, s.up, s.tangent);
    dummy.quaternion.setFromRotationMatrix(mat4);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    guardPosts.setMatrixAt(i, dummy.matrix);
  }
  guardPosts.computeBoundingSphere();
  scene.add(guardPosts);
  disposables.push(postMat, guardPostGeo);

  // =========================================================
  // 4. Overlapping Cannon-es Road Deck & Tall Continuous Guardrail Colliders
  // =========================================================
  const deckBody = new CANNON.Body({ mass: 0, material: roadMaterialPhys });
  const wallBody = new CANNON.Body({ mass: 0, material: wallMaterialPhys });

  const physStep = 2;
  const quat = new THREE.Quaternion();
  const dummyPos = new THREE.Vector3();

  for (let i = 0; i < SAMPLE_COUNT; i += physStep) {
    const s0 = samples[i];
    const s1 = samples[(i + physStep) % SAMPLE_COUNT];
    const mid = s0.position.clone().lerp(s1.position, 0.5);
    const segLen = s0.position.distanceTo(s1.position);

    const fwd = s1.position.clone().sub(s0.position).normalize();
    const right = s0.right.clone().lerp(s1.right, 0.5).normalize();
    const up = new THREE.Vector3().crossVectors(fwd, right).normalize();

    mat4.makeBasis(right, up, fwd);
    quat.setFromRotationMatrix(mat4);

    const deckThick = 3.2;
    const deckPos = mid.clone().addScaledVector(up, -deckThick * 0.5);
    deckBody.addShape(
      new CANNON.Box(new CANNON.Vec3((ROAD_WIDTH + curbW * 2 + 2.0) * 0.5, deckThick * 0.5, segLen * 0.75)),
      new CANNON.Vec3(deckPos.x, deckPos.y, deckPos.z),
      new CANNON.Quaternion(quat.x, quat.y, quat.z, quat.w)
    );

    const wallH = 4.4;
    const wallThick = 1.6;
    for (const side of [-1, 1]) {
      dummyPos
        .copy(mid)
        .addScaledVector(right, side * (railOffset + wallThick * 0.45))
        .addScaledVector(up, wallH * 0.4);
      wallBody.addShape(
        new CANNON.Box(new CANNON.Vec3(wallThick * 0.5, wallH * 0.5, segLen * 0.78)),
        new CANNON.Vec3(dummyPos.x, dummyPos.y, dummyPos.z),
        new CANNON.Quaternion(quat.x, quat.y, quat.z, quat.w)
      );
    }
  }
  physicsWorld.addBody(deckBody);
  physicsWorld.addBody(wallBody);

  // =========================================================
  // 5. Stunt Ramps (Visual + Physics Wedges)
  // =========================================================
  const rampSpecs = [
    { t: 0.165, lateral: -3.2 },
    { t: 0.465, lateral: 3.0 },
    { t: 0.785, lateral: 0.0 },
  ];
  const ramps: RampInfo[] = [];

  const rampW = 5.6;
  const rampLen = 14.5;
  const rampAngle = THREE.MathUtils.degToRad(13.5);
  const rampHeight = Math.sin(rampAngle) * rampLen;

  const rampDeckGeo = new THREE.BoxGeometry(rampW, 0.35, rampLen);
  const rampDeckMat = new THREE.MeshStandardMaterial({
    map: textures.rampChevronMap,
    emissiveMap: textures.rampChevronMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.25,
    roughness: 0.45,
    metalness: 0.35,
  });
  const rampFrameMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    roughness: 0.5,
    metalness: 0.65,
  });
  const rampSideGeo = new THREE.BoxGeometry(0.32, 0.65, rampLen);
  disposables.push(rampDeckGeo, rampDeckMat, rampFrameMat, rampSideGeo);

  for (const spec of rampSpecs) {
    const idx = Math.floor(spec.t * SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = samples[idx];
    const basePos = s.position.clone().addScaledVector(s.right, spec.lateral);

    mat4.makeBasis(s.right, s.up, s.tangent);
    const trackQuat = new THREE.Quaternion().setFromRotationMatrix(mat4);
    const pitchQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -rampAngle);
    const rampQuat = trackQuat.clone().multiply(pitchQuat);

    const upTilted = new THREE.Vector3(0, 1, 0).applyQuaternion(rampQuat);
    const fwdTilted = new THREE.Vector3(0, 0, 1).applyQuaternion(rampQuat);

    const centerPos = basePos
      .clone()
      .addScaledVector(fwdTilted, rampLen * 0.48)
      .addScaledVector(upTilted, -0.15);

    const rampGroup = new THREE.Group();
    rampGroup.position.copy(centerPos);
    rampGroup.quaternion.copy(rampQuat);

    const deck = new THREE.Mesh(rampDeckGeo, rampDeckMat);
    deck.castShadow = !isSoftwareGl;
    deck.receiveShadow = true;
    rampGroup.add(deck);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(rampSideGeo, rampFrameMat);
      rail.position.set(side * (rampW * 0.5 + 0.14), 0.18, 0);
      rampGroup.add(rail);
    }

    const strutGeo = new THREE.BoxGeometry(rampW - 0.5, rampHeight * 0.88, 0.55);
    const strut = new THREE.Mesh(strutGeo, rampFrameMat);
    strut.position.set(0, -rampHeight * 0.46, rampLen * 0.44);
    strut.rotation.x = rampAngle;
    rampGroup.add(strut);
    disposables.push(strutGeo);

    scene.add(rampGroup);

    const physThick = 1.2;
    const physPos = centerPos.clone().addScaledVector(upTilted, -(physThick * 0.5 - 0.175));
    const rampBody = new CANNON.Body({ mass: 0, material: roadMaterialPhys });
    rampBody.addShape(new CANNON.Box(new CANNON.Vec3(rampW * 0.5, physThick * 0.5, rampLen * 0.5)));
    rampBody.position.set(physPos.x, physPos.y, physPos.z);
    rampBody.quaternion.set(rampQuat.x, rampQuat.y, rampQuat.z, rampQuat.w);
    physicsWorld.addBody(rampBody);

    ramps.push({
      t: spec.t,
      position: basePos,
      quaternion: rampQuat,
      forward: s.tangent.clone(),
      width: rampW,
      length: rampLen,
      height: rampHeight,
    });
  }

  // =========================================================
  // 6. Overhead Highway Gantries & Yellow >>> Chevron Corner Signs
  // =========================================================
  const gantrySpecs = [
    { t: 0.042, isStart: true },
    { t: 0.43, isStart: false },
    { t: 0.74, isStart: false },
  ];
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c6675, roughness: 0.42, metalness: 0.68 });
  disposables.push(steelMat);

  for (const g of gantrySpecs) {
    const idx = Math.floor(g.t * SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = samples[idx];
    const gantry = new THREE.Group();
    gantry.position.copy(s.position);
    mat4.makeBasis(s.right, s.up, s.tangent);
    gantry.quaternion.setFromRotationMatrix(mat4);

    const spanW = ROAD_WIDTH + 4.4;
    const pillarH = 9.2;

    const pillarGeo = new THREE.BoxGeometry(0.82, pillarH, 0.82);
    const beamGeo = new THREE.BoxGeometry(spanW + 1.4, 0.88, 1.05);
    const signGeo = new THREE.PlaneGeometry(spanW - 3.6, 2.75);
    disposables.push(pillarGeo, beamGeo, signGeo);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, steelMat);
      pillar.position.set(side * (spanW * 0.5), pillarH * 0.5, 0);
      pillar.castShadow = !isSoftwareGl;
      gantry.add(pillar);
    }

    const beam = new THREE.Mesh(beamGeo, steelMat);
    beam.position.set(0, pillarH, 0);
    gantry.add(beam);

    const signMat = new THREE.MeshStandardMaterial({
      map: g.isStart ? textures.gantryStartMap : textures.gantrySectorMap,
      roughness: 0.44,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    disposables.push(signMat);

    const signFront = new THREE.Mesh(signGeo, signMat);
    signFront.position.set(0, pillarH - 1.35, -0.58);
    signFront.rotation.y = Math.PI;
    gantry.add(signFront);

    const signBack = new THREE.Mesh(signGeo, signMat);
    signBack.position.set(0, pillarH - 1.35, 0.58);
    gantry.add(signBack);

    scene.add(gantry);
  }

  // Yellow >>> Chevron Turn Warning Signs along Curves
  const chevronSamples = samples.filter((s, idx) => idx % 5 === 0 && Math.abs(s.curvature) > 0.14);
  if (chevronSamples.length > 0) {
    const chevSignGeo = new THREE.BoxGeometry(2.3, 1.15, 0.12);
    const chevSignMat = new THREE.MeshStandardMaterial({
      map: textures.chevronSignMap,
      roughness: 0.44,
      metalness: 0.1,
    });
    const chevPostGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6);
    const chevInst = new THREE.InstancedMesh(chevSignGeo, chevSignMat, chevronSamples.length);
    const chevPostInst = new THREE.InstancedMesh(chevPostGeo, steelMat, chevronSamples.length);

    chevronSamples.forEach((s, i) => {
      const outerSide = s.curvature > 0 ? -1 : 1;
      dummy.position.copy(s.position).addScaledVector(s.right, outerSide * (railOffset + 1.15));
      mat4.makeBasis(s.right, s.up, s.tangent);
      dummy.quaternion.setFromRotationMatrix(mat4);
      dummy.position.y += 1.0;
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevPostInst.setMatrixAt(i, dummy.matrix);

      dummy.position.y += 1.25;
      if (outerSide > 0) dummy.rotateY(0.25);
      else dummy.rotateY(-0.25);
      dummy.updateMatrix();
      chevInst.setMatrixAt(i, dummy.matrix);
    });
    chevInst.computeBoundingSphere();
    chevPostInst.computeBoundingSphere();
    scene.add(chevInst, chevPostInst);
    disposables.push(chevSignGeo, chevSignMat, chevPostGeo);
  }

  // =========================================================
  // 7. Dense Lush Alpine Pine & Fir Forest + Granite Slope Boulders
  // =========================================================
  const pineCount = 360;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.4, 5.2, 7);
  trunkGeo.translate(0, 2.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453123, roughness: 0.94 });
  const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount);

  const tier1Geo = new THREE.ConeGeometry(3.4, 6.4, 9);
  tier1Geo.translate(0, 5.6, 0);
  const tier2Geo = new THREE.ConeGeometry(2.7, 5.4, 9);
  tier2Geo.translate(0, 8.8, 0);
  const tier3Geo = new THREE.ConeGeometry(1.9, 4.4, 9);
  tier3Geo.translate(0, 11.6, 0);
  const tier4Geo = new THREE.ConeGeometry(1.1, 3.2, 8);
  tier4Geo.translate(0, 13.8, 0);

  const pineFoliageMat = new THREE.MeshStandardMaterial({
    map: textures.pineBranchMap,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pineTier1 = new THREE.InstancedMesh(tier1Geo, pineFoliageMat, pineCount);
  const pineTier2 = new THREE.InstancedMesh(tier2Geo, pineFoliageMat, pineCount);
  const pineTier3 = new THREE.InstancedMesh(tier3Geo, pineFoliageMat, pineCount);
  const pineTier4 = new THREE.InstancedMesh(tier4Geo, pineFoliageMat, pineCount);
  disposables.push(trunkGeo, trunkMat, tier1Geo, tier2Geo, tier3Geo, tier4Geo, pineFoliageMat);

  const pineShade = new THREE.Color();
  for (let i = 0; i < pineCount; i++) {
    const t = (i / pineCount) % 1;
    const s = samples[Math.floor(t * SAMPLE_COUNT) % SAMPLE_COUNT];
    const side = i % 2 === 0 ? -1 : 1;
    const distOut = railOffset + 4.2 + ((i * 37) % 34);
    const p = s.position.clone().addScaledVector(s.right, side * distOut);
    const scale = 0.85 + ((i * 19) % 50) / 100;

    dummy.position.set(p.x, Math.max(-3.8, p.y - 1.5), p.z);
    dummy.rotation.set(0, i * 1.37, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();

    pineTrunks.setMatrixAt(i, dummy.matrix);
    pineTier1.setMatrixAt(i, dummy.matrix);
    pineTier2.setMatrixAt(i, dummy.matrix);
    pineTier3.setMatrixAt(i, dummy.matrix);
    pineTier4.setMatrixAt(i, dummy.matrix);

    const gShift = 0.78 + ((i * 13) % 36) / 100;
    pineShade.setRGB(0.75 * gShift, gShift, 0.72 * gShift);
    pineTier1.setColorAt(i, pineShade);
    pineTier2.setColorAt(i, pineShade);
    pineTier3.setColorAt(i, pineShade);
    pineTier4.setColorAt(i, pineShade);
  }
  [pineTier1, pineTier2, pineTier3, pineTier4].forEach((m) => {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = true;
    m.computeBoundingSphere();
  });
  pineTrunks.computeBoundingSphere();
  scene.add(pineTrunks, pineTier1, pineTier2, pineTier3, pineTier4);

  // Alpine Granite Boulders along roadside shoulders
  const rockCount = 90;
  const rockGeo = new THREE.DodecahedronGeometry(2.4, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6f747a, roughness: 0.92, metalness: 0.04 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const t = ((i / rockCount) + 0.03) % 1;
    const s = samples[Math.floor(t * SAMPLE_COUNT) % SAMPLE_COUNT];
    const side = i % 2 === 0 ? 1 : -1;
    const distOut = railOffset + 5.5 + ((i * 23) % 24);
    const p = s.position.clone().addScaledVector(s.right, side * distOut);
    dummy.position.set(p.x, Math.max(-3.6, p.y - 1.2), p.z);
    dummy.rotation.set(i * 0.7, i * 1.1, i * 0.4);
    dummy.scale.set(1.2 + (i % 3) * 0.5, 0.75 + (i % 2) * 0.4, 1.1 + (i % 4) * 0.35);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.computeBoundingSphere();
  scene.add(rockInst);
  disposables.push(rockGeo, rockMat);

  // =========================================================
  // 8. Animated Red-Orange Fighter Jet Flyby
  // =========================================================
  const fighterJet = buildFighterJetMesh(disposables);
  scene.add(fighterJet);

  const sampleAt = (t: number): TrackSample => {
    const wrapped = ((t % 1) + 1) % 1;
    const f = wrapped * SAMPLE_COUNT;
    const i0 = Math.floor(f) % SAMPLE_COUNT;
    const i1 = (i0 + 1) % SAMPLE_COUNT;
    const alpha = f - Math.floor(f);
    const a = samples[i0];
    const b = samples[i1];
    return {
      t: wrapped,
      position: a.position.clone().lerp(b.position, alpha),
      tangent: a.tangent.clone().lerp(b.tangent, alpha).normalize(),
      right: a.right.clone().lerp(b.right, alpha).normalize(),
      up: a.up.clone().lerp(b.up, alpha).normalize(),
      curvature: THREE.MathUtils.lerp(a.curvature, b.curvature, alpha),
    };
  };

  const _diff = new THREE.Vector3();
  const getNearestSample = (pos: THREE.Vector3, hintT?: number) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintT !== undefined) {
      const center = Math.floor((((hintT % 1) + 1) % 1) * SAMPLE_COUNT);
      const windowRadius = 34;
      for (let k = -windowRadius; k <= windowRadius; k++) {
        const idx = (center + k + SAMPLE_COUNT) % SAMPLE_COUNT;
        const dSq = pos.distanceToSquared(samples[idx].position);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      if (bestDistSq > 45 * 45) {
        for (let i = 0; i < SAMPLE_COUNT; i++) {
          const dSq = pos.distanceToSquared(samples[i].position);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const dSq = pos.distanceToSquared(samples[i].position);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const sample = samples[bestIdx];
    _diff.subVectors(pos, sample.position);
    const lateralOffset = _diff.dot(sample.right);
    return { sample, lateralOffset, distSq: bestDistSq };
  };

  return {
    curve,
    samples,
    totalLength,
    roadWidth: ROAD_WIDTH,
    railHalfWidth: railOffset - 0.85,
    ramps,
    minimapPath,
    minimapBounds: { minX, maxX, minZ, maxZ },
    worldToMinimap,
    sampleAt,
    getNearestSample,
    updateEnvironment: (elapsedSec: number) => {
      skyUniforms.uTime.value = elapsedSec;

      // Fighter jet swoops low diagonally across the sky over the highway straightaways
      const jetCycle = (elapsedSec * 0.085) % 1;
      const flyT = (0.94 + jetCycle * 0.34) % 1;
      const js = sampleAt(flyT);
      const alt = 19 + Math.sin(jetCycle * Math.PI * 2) * 7;
      fighterJet.position
        .copy(js.position)
        .addScaledVector(js.right, Math.sin(elapsedSec * 0.55) * 14 - 4)
        .add(new THREE.Vector3(0, alt, 0));
      mat4.makeBasis(js.right, js.up, js.tangent);
      fighterJet.quaternion.setFromRotationMatrix(mat4);
      fighterJet.rotateY(-0.22); // Diagonal sweep across highway
      fighterJet.rotateZ(Math.sin(elapsedSec * 0.9) * 0.42);
      fighterJet.rotateX(-0.06);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

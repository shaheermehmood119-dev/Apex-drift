import * as THREE from 'three';
import type { ProceduralTextureSet } from './proceduralTextures';

interface ParticleItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

export interface VfxSystem {
  emitExhaustFlame: (worldPos: THREE.Vector3, carVel: THREE.Vector3, carBackDir: THREE.Vector3) => void;
  emitTireSmoke: (worldPos: THREE.Vector3, intensity: number) => void;
  emitSparks: (worldPos: THREE.Vector3, normal: THREE.Vector3, count: number) => void;
  recordSkidMark: (worldPos: THREE.Vector3, forwardDir: THREE.Vector3, rightDir: THREE.Vector3, opacity: number) => void;
  update: (dt: number) => void;
  clearSkidMarks: () => void;
  dispose: () => void;
}

const MAX_GLOW_PARTICLES = 280;
const MAX_SMOKE_PARTICLES = 320;
const MAX_SKID_QUADS = 440;

export function createVfxSystem(scene: THREE.Scene, textures: ProceduralTextureSet): VfxSystem {
  const disposables: { dispose: () => void }[] = [];

  const createPool = (
    maxCount: number,
    map: THREE.Texture,
    blending: THREE.Blending,
    baseSize: number,
    opacity: number
  ) => {
    const items: ParticleItem[] = [];
    for (let i = 0; i < maxCount; i++) {
      items.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        color: new THREE.Color(1, 1, 1),
      });
    }

    const posArr = new Float32Array(maxCount * 3);
    const colArr = new Float32Array(maxCount * 3);
    for (let i = 0; i < maxCount; i++) {
      posArr[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colArr, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);

    const mat = new THREE.PointsMaterial({
      size: baseSize,
      map,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    disposables.push(geo, mat);

    let cursor = 0;

    return {
      spawn: (
        pos: THREE.Vector3,
        vel: THREE.Vector3,
        maxLife: number,
        r: number,
        g: number,
        b: number
      ) => {
        const p = items[cursor];
        cursor = (cursor + 1) % maxCount;
        p.active = true;
        p.pos.copy(pos);
        p.vel.copy(vel);
        p.life = 0;
        p.maxLife = maxLife;
        p.color.setRGB(r, g, b);
      },
      update: (dt: number, gravity: number, drag: number) => {
        for (let i = 0; i < maxCount; i++) {
          const p = items[i];
          if (!p.active) {
            posArr[i * 3 + 1] = -999;
            continue;
          }
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            posArr[i * 3 + 1] = -999;
            continue;
          }
          p.vel.y += gravity * dt;
          p.vel.multiplyScalar(Math.max(0, 1 - drag * dt));
          p.pos.addScaledVector(p.vel, dt);

          const fade = 1 - p.life / p.maxLife;
          posArr[i * 3] = p.pos.x;
          posArr[i * 3 + 1] = p.pos.y;
          posArr[i * 3 + 2] = p.pos.z;

          colArr[i * 3] = p.color.r * fade;
          colArr[i * 3 + 1] = p.color.g * fade;
          colArr[i * 3 + 2] = p.color.b * fade;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      },
    };
  };

  const glowPool = createPool(MAX_GLOW_PARTICLES, textures.particleGlowMap, THREE.AdditiveBlending, 0.74, 0.92);
  // Larger, lush volumetric white tire smoke clouds
  const smokePool = createPool(MAX_SMOKE_PARTICLES, textures.smokePuffMap, THREE.NormalBlending, 2.55, 0.72);

  const skidGeo = new THREE.PlaneGeometry(0.42, 1.45);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshBasicMaterial({
    map: textures.skidMarkMap,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const skidInst = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKID_QUADS);
  skidInst.frustumCulled = false;
  const _dummy = new THREE.Object3D();
  _dummy.position.set(0, -999, 0);
  _dummy.updateMatrix();
  for (let i = 0; i < MAX_SKID_QUADS; i++) {
    skidInst.setMatrixAt(i, _dummy.matrix);
  }
  skidInst.instanceMatrix.needsUpdate = true;
  scene.add(skidInst);
  disposables.push(skidGeo, skidMat);

  let skidCursor = 0;
  const _mat4 = new THREE.Matrix4();
  const _up = new THREE.Vector3(0, 1, 0);
  const _velTmp = new THREE.Vector3();
  const _posTmp = new THREE.Vector3();

  return {
    emitExhaustFlame: (worldPos, carVel, carBackDir) => {
      const isBlueCore = Math.random() > 0.35;
      _velTmp
        .copy(carBackDir)
        .multiplyScalar(14 + Math.random() * 10)
        .add(carVel)
        .addScaledVector(_up, (Math.random() - 0.3) * 1.4);
      _velTmp.x += (Math.random() - 0.5) * 1.8;
      _velTmp.z += (Math.random() - 0.5) * 1.8;

      if (isBlueCore) {
        glowPool.spawn(worldPos, _velTmp, 0.14 + Math.random() * 0.08, 0.25, 0.85, 1.0);
      } else {
        glowPool.spawn(worldPos, _velTmp, 0.18 + Math.random() * 0.1, 1.0, 0.48, 0.12);
      }
    },

    emitTireSmoke: (worldPos, intensity) => {
      const bursts = intensity > 0.65 ? 2 : 1;
      for (let b = 0; b < bursts; b++) {
        if (Math.random() > intensity * 1.15) continue;
        _posTmp.copy(worldPos);
        _posTmp.y += 0.22 + Math.random() * 0.15;
        _posTmp.x += (Math.random() - 0.5) * 0.25;
        _posTmp.z += (Math.random() - 0.5) * 0.25;
        _velTmp.set(
          (Math.random() - 0.5) * 2.8,
          1.4 + Math.random() * 2.0,
          (Math.random() - 0.5) * 2.8
        );
        const shade = 0.92 + Math.random() * 0.08;
        smokePool.spawn(_posTmp, _velTmp, 0.72 + Math.random() * 0.45, shade, shade, shade);
      }
    },

    emitSparks: (worldPos, normal, count) => {
      for (let i = 0; i < count; i++) {
        _velTmp
          .copy(normal)
          .multiplyScalar(4 + Math.random() * 10)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 12,
              2 + Math.random() * 7,
              (Math.random() - 0.5) * 12
            )
          );
        glowPool.spawn(worldPos, _velTmp, 0.28 + Math.random() * 0.25, 1.0, 0.68 + Math.random() * 0.25, 0.18);
      }
    },

    recordSkidMark: (worldPos, forwardDir, rightDir, opacity) => {
      if (opacity < 0.14) return;
      _dummy.position.copy(worldPos);
      _dummy.position.y += 0.038;
      _up.crossVectors(forwardDir, rightDir).normalize();
      _mat4.makeBasis(rightDir, _up, forwardDir);
      _dummy.quaternion.setFromRotationMatrix(_mat4);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      skidInst.setMatrixAt(skidCursor, _dummy.matrix);
      skidInst.instanceMatrix.needsUpdate = true;
      skidCursor = (skidCursor + 1) % MAX_SKID_QUADS;
    },

    update: (dt: number) => {
      glowPool.update(dt, -9.5, 2.5);
      smokePool.update(dt, 1.8, 2.6);
    },

    clearSkidMarks: () => {
      _dummy.position.set(0, -999, 0);
      _dummy.updateMatrix();
      for (let i = 0; i < MAX_SKID_QUADS; i++) {
        skidInst.setMatrixAt(i, _dummy.matrix);
      }
      skidInst.instanceMatrix.needsUpdate = true;
    },

    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

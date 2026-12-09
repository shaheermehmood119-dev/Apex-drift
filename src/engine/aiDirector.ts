import * as THREE from 'three';
import type { TrackData } from './trackBuilder';
import type { VehiclePhysicsInstance } from './vehiclePhysics';
import type { CarPaintPreset } from '../types/game';

export interface RacerState {
  id: string;
  name: string;
  isPlayer: boolean;
  color: string;
  vehicle: VehiclePhysicsInstance;
  trackT: number;
  lap: number;
  totalProgress: number;
  lapStartTimeMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finishTimeMs: number | null;
  finished: boolean;
  // AI-specific parameters
  aiTargetLane: number;
  aiBaseSkill: number;
  aiAggression: number;
  aiNitroCooldown: number;
  aiStuckTimer: number;
}

export const AI_RIVAL_CONFIGS: { name: string; paint: CarPaintPreset; lane: number; skill: number }[] = [
  {
    name: 'K. Vance',
    paint: {
      id: 'electric-cyan',
      name: 'Royal Blue GT',
      color: '#0a2e8a',
      metalness: 0.65,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      caliperColor: '#facc15',
      accentColor: '#38bdf8',
    },
    lane: -3.8,
    skill: 0.99,
  },
  {
    name: 'M. Sato',
    paint: {
      id: 'crimson-metallic',
      name: 'Crimson Apex',
      color: '#b8142c',
      metalness: 0.65,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      caliperColor: '#ffffff',
      accentColor: '#fb7185',
    },
    lane: 3.8,
    skill: 0.96,
  },
  {
    name: 'E. Lindqvist',
    paint: {
      id: 'liquid-silver',
      name: 'Emerald Viper',
      color: '#0f766e',
      metalness: 0.65,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      caliperColor: '#f97316',
      accentColor: '#34d399',
    },
    lane: -4.2,
    skill: 0.93,
  },
  {
    name: 'R. Moreau',
    paint: {
      id: 'electric-cyan',
      name: 'Violet Phantom',
      color: '#5b21b6',
      metalness: 0.65,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      caliperColor: '#22d3ee',
      accentColor: '#a78bfa',
    },
    lane: 4.2,
    skill: 0.9,
  },
  {
    name: 'D. Alvarez',
    paint: {
      id: 'sunset-orange',
      name: 'Solar Gold',
      color: '#ca8a04',
      metalness: 0.65,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      caliperColor: '#ef4444',
      accentColor: '#fde047',
    },
    lane: 0.0,
    skill: 0.87,
  },
];

// Reusable math objects (zero GC)
const _pos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();
const _q = new THREE.Quaternion();

export function updateAiRivalControl(
  ai: RacerState,
  allRacers: RacerState[],
  track: TrackData,
  playerProgress: number,
  dt: number
): void {
  const v = ai.vehicle;
  _pos.set(v.body.position.x, v.body.position.y, v.body.position.z);
  _q.set(v.body.quaternion.x, v.body.quaternion.y, v.body.quaternion.z, v.body.quaternion.w);
  _fwd.set(0, 0, 1).applyQuaternion(_q);
  _right.set(-1, 0, 0).applyQuaternion(_q);

  // Dynamic overtaking: check if any car is directly ahead within 16m
  let desiredLane = ai.aiTargetLane;
  let blockedAhead = false;
  for (const other of allRacers) {
    if (other.id === ai.id) continue;
    const op = other.vehicle.body.position;
    const dx = op.x - _pos.x;
    const dz = op.z - _pos.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < 18 * 18) {
      const fwdDist = dx * _fwd.x + dz * _fwd.z;
      const latDist = dx * _right.x + dz * _right.z;
      if (fwdDist > 1.5 && fwdDist < 17 && Math.abs(latDist) < 3.4) {
        blockedAhead = true;
        desiredLane = latDist > 0 ? -5.0 : 5.0;
        break;
      }
    }
  }

  // Look-ahead along spline (scales with speed)
  const lookAheadDist = THREE.MathUtils.clamp(16 + v.speedKmh * 0.14, 16, 42);
  const lookAheadT = (ai.trackT + lookAheadDist / track.totalLength) % 1;
  const aheadSample = track.sampleAt(lookAheadT);

  // Farther look-ahead for cornering speed modulation
  const cornerSample = track.sampleAt((ai.trackT + 55 / track.totalLength) % 1);
  const absCurv = Math.max(Math.abs(aheadSample.curvature), Math.abs(cornerSample.curvature));

  _targetWorld
    .copy(aheadSample.position)
    .addScaledVector(aheadSample.right, THREE.MathUtils.clamp(desiredLane, -6.5, 6.5));

  _toTarget.subVectors(_targetWorld, _pos).normalize();
  const steerDot = _toTarget.dot(_right);
  // Note: _right is (-1, 0, 0) in car local space; steering > 0 turns LEFT (+X)
  // Wait: dot(_toTarget, leftVector) gives positive when target is on left!
  const leftDot = -steerDot;
  const steer = THREE.MathUtils.clamp(leftDot * 2.15, -1, 1);

  // Cornering speed target + subtle competitive rubber-banding so packs stay exciting
  const progressDelta = playerProgress - ai.totalProgress;
  const rubberBand = THREE.MathUtils.clamp(1 + progressDelta * 0.25, 0.9, 1.09);
  const cornerMaxKmh = absCurv > 0.35 ? 152 : absCurv > 0.18 ? 198 : 252;
  const targetKmh = cornerMaxKmh * ai.aiBaseSkill * rubberBand;

  let throttle = 1.0;
  let brake = 0.0;
  if (v.speedKmh > targetKmh + 14) {
    throttle = 0;
    brake = 0.55;
  } else if (v.speedKmh > targetKmh) {
    throttle = 0.35;
  }

  // Use Nitro on straightaways when charged!
  ai.aiNitroCooldown = Math.max(0, ai.aiNitroCooldown - dt);
  const useNitro =
    !blockedAhead &&
    absCurv < 0.14 &&
    v.speedKmh > 110 &&
    v.nitro > 38 &&
    ai.aiNitroCooldown <= 0;
  if (useNitro && v.nitro < 8) {
    ai.aiNitroCooldown = 4.5;
  }

  // Drift lightly through sharp corners at high speed
  const drift = absCurv > 0.44 && v.speedKmh > 135 && Math.abs(steer) > 0.45;

  // Stuck recovery if AI pinned against wall
  if (v.speedKmh < 8) {
    ai.aiStuckTimer += dt;
    if (ai.aiStuckTimer > 2.4) {
      const nearest = track.getNearestSample(_pos, ai.trackT);
      v.resetToSample(nearest.sample, ai.aiTargetLane * 0.5);
      ai.aiStuckTimer = 0;
    }
  } else {
    ai.aiStuckTimer = 0;
  }

  v.stepControl(
    {
      throttle,
      brake,
      steer,
      drift,
      nitro: useNitro,
    },
    dt,
    ai.aiBaseSkill * rubberBand
  );
}

export function updateRacerProgress(
  racer: RacerState,
  track: TrackData,
  raceElapsedMs: number,
  totalLaps: number
): void {
  _pos.set(
    racer.vehicle.body.position.x,
    racer.vehicle.body.position.y,
    racer.vehicle.body.position.z
  );
  const nearest = track.getNearestSample(_pos, racer.trackT);
  const newT = nearest.sample.t;
  const prevT = racer.trackT;

  // Detect crossing finish line (t wraps from > 0.85 to < 0.15)
  if (prevT > 0.82 && newT < 0.18) {
    if (racer.lap >= 1) {
      const lapDuration = raceElapsedMs - racer.lapStartTimeMs;
      if (lapDuration > 8000) {
        racer.lastLapMs = lapDuration;
        if (racer.bestLapMs === null || lapDuration < racer.bestLapMs) {
          racer.bestLapMs = lapDuration;
        }
      }
      racer.lapStartTimeMs = raceElapsedMs;
    }
    racer.lap += 1;
    if (racer.lap > totalLaps && !racer.finished) {
      racer.finished = true;
      racer.finishTimeMs = raceElapsedMs;
    }
  } else if (prevT < 0.18 && newT > 0.82 && racer.lap > 1) {
    // Reversed across finish line
    racer.lap -= 1;
  }

  racer.trackT = newT;
  racer.totalProgress = (racer.lap - 1) + newT;
}

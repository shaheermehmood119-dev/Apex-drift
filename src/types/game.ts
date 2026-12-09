export type GamePhase = 'title' | 'countdown' | 'racing' | 'paused' | 'finished';

export type CameraMode = 'chase' | 'hood' | 'action';

export type CarPaintId = 'sunset-orange' | 'electric-cyan' | 'crimson-metallic' | 'liquid-silver';

export interface CarPaintPreset {
  id: CarPaintId;
  name: string;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  caliperColor: string;
  accentColor: string;
}

export const CAR_PAINT_PRESETS: CarPaintPreset[] = [
  {
    id: 'sunset-orange',
    name: 'Pearl Sunset Orange',
    color: '#ff5a14',
    metalness: 0.65,
    roughness: 0.24,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    caliperColor: '#ff2a1a',
    accentColor: '#ff944d',
  },
  {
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
  {
    id: 'crimson-metallic',
    name: 'Crimson Metallic',
    color: '#b8142c',
    metalness: 0.65,
    roughness: 0.24,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    caliperColor: '#fbbf24',
    accentColor: '#fb7185',
  },
  {
    id: 'liquid-silver',
    name: 'Liquid Titanium',
    color: '#94a3b8',
    metalness: 0.65,
    roughness: 0.24,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    caliperColor: '#ef4444',
    accentColor: '#e2e8f0',
  },
];

export interface MinimapPoint {
  x: number;
  y: number;
}

export interface RacerDot {
  id: string;
  x: number;
  y: number;
  isPlayer: boolean;
  color: string;
}

export interface RacerResult {
  id: string;
  name: string;
  isPlayer: boolean;
  color: string;
  position: number;
  totalTimeMs: number;
  bestLapMs: number | null;
  finished: boolean;
}

export interface TelemetrySnapshot {
  phase: GamePhase;
  speedKmh: number;
  gear: number;
  rpmNormalized: number;
  nitro: number;
  isNitroActive: boolean;
  isDrifting: boolean;
  isAirborne: boolean;
  driftScore: number;
  driftCombo: number;
  driftProgress: number;
  totalScore: number;
  airTimeMs: number;
  positionRank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  currentLapMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  personalRecordMs: number | null;
  countdownValue: number; // 3, 2, 1, 0 (GO!)
  cameraMode: CameraMode;
  racerDots: RacerDot[];
  minimapPath: MinimapPoint[];
  results: RacerResult[];
  speedLinesIntensity: number;
  collisionFlash: number;
  gamepadConnected: boolean;
  wrongWay: boolean;
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  drift: boolean;
  nitro: boolean;
  justPressedCamera: boolean;
  justPressedReset: boolean;
  justPressedPause: boolean;
  gamepadConnected: boolean;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  drift: boolean;
  nitro: boolean;
}

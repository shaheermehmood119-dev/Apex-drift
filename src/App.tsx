import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';
import { RaceEngine } from './engine/raceEngine';
import {
  CAR_PAINT_PRESETS,
  type CarPaintPreset,
  type TelemetrySnapshot,
  type TouchInputState,
} from './types/game';
import { TitleScreen } from './components/TitleScreen';
import { RaceHud } from './components/RaceHud';
import { TouchControls } from './components/TouchControls';
import { PauseModal } from './components/PauseModal';
import { ResultsModal } from './components/ResultsModal';

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  phase: 'title',
  speedKmh: 0,
  gear: 1,
  rpmNormalized: 0.2,
  nitro: 65,
  isNitroActive: false,
  isDrifting: false,
  isAirborne: false,
  driftScore: 0,
  driftCombo: 1.0,
  driftProgress: 0,
  totalScore: 0,
  airTimeMs: 0,
  positionRank: 6,
  totalRacers: 6,
  lap: 1,
  totalLaps: 3,
  currentLapMs: 0,
  bestLapMs: null,
  lastLapMs: null,
  personalRecordMs: null,
  countdownValue: 3,
  cameraMode: 'chase',
  racerDots: [],
  minimapPath: [],
  results: [],
  speedLinesIntensity: 0,
  collisionFlash: 0,
  gamepadConnected: false,
  wrongWay: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [selectedPaint, setSelectedPaint] = useState<CarPaintPreset>(CAR_PAINT_PRESETS[0]);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const [touchEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    return (
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      window.innerWidth <= 1024
    );
  });

  useEffect(() => {
    const checkLayout = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    checkLayout();
    window.addEventListener('resize', checkLayout);
    window.addEventListener('orientationchange', checkLayout);
    document.addEventListener('fullscreenchange', checkLayout);
    return () => {
      window.removeEventListener('resize', checkLayout);
      window.removeEventListener('orientationchange', checkLayout);
      document.removeEventListener('fullscreenchange', checkLayout);
    };
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new RaceEngine(mount, (snap) => {
      setTelemetry(snap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        const orient = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        await orient?.lock?.('landscape').catch(() => {});
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen or orientation lock is blocked by browser/iframe
    }
  }, []);

  const handleSelectPaint = useCallback((preset: CarPaintPreset) => {
    setSelectedPaint(preset);
    engineRef.current?.setPlayerPaint(preset);
  }, []);

  const handleStartRace = useCallback(() => {
    engineRef.current?.startRace();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleResetCar = useCallback(() => {
    engineRef.current?.resetPlayerToTrack();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleTouchPointer = useCallback(
    (pointerId: number, action: keyof TouchInputState | null) => {
      engineRef.current?.setTouchPointer(pointerId, action);
    },
    []
  );

  const showHud = telemetry.phase === 'countdown' || telemetry.phase === 'racing' || telemetry.phase === 'paused';

  return (
    <div className="relative w-[100vw] h-[100vh] box-border overflow-hidden bg-[#7ca8d6] select-none">
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {telemetry.phase === 'title' && (
        <TitleScreen
          selectedPaint={selectedPaint}
          bestLapRecordMs={telemetry.personalRecordMs}
          muted={muted}
          isFullscreen={isFullscreen}
          gamepadConnected={telemetry.gamepadConnected}
          onSelectPaint={handleSelectPaint}
          onStartRace={handleStartRace}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={handleToggleFullscreen}
        />
      )}

      {showHud && (
        <RaceHud
          telemetry={telemetry}
          onTogglePause={handleTogglePause}
          onCycleCamera={handleCycleCamera}
          onResetCar={handleResetCar}
        />
      )}

      {telemetry.phase === 'racing' && touchEnabled && (
        <TouchControls
          isNitroActive={telemetry.isNitroActive}
          onPointerAction={handleTouchPointer}
        />
      )}

      {telemetry.phase === 'paused' && (
        <PauseModal
          isFullscreen={isFullscreen}
          onResume={handleTogglePause}
          onRestart={handleStartRace}
          onQuitToTitle={handleReturnToTitle}
          onToggleFullscreen={handleToggleFullscreen}
        />
      )}

      {telemetry.phase === 'finished' && (
        <ResultsModal
          telemetry={telemetry}
          onRaceAgain={handleStartRace}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Automatic Landscape Orientation Prompt when window.innerHeight > window.innerWidth */}
      {isPortrait && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center"
          style={{ backgroundColor: 'rgba(10, 16, 28, 0.94)' }}
        >
          <div className="w-16 h-16 rounded-2xl border border-white/25 flex items-center justify-center text-amber-300 mb-4 rotate-90">
            <Smartphone className="w-8 h-8" />
          </div>
          <h2 className="font-display font-extrabold text-2xl text-white">
            Rotate your phone to Landscape
          </h2>
          <p className="text-sm text-slate-300 max-w-xs mt-2">
            Apex Horizon is tuned for full-screen horizontal racing controls.
          </p>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="mt-5 flex items-center gap-2 px-5 py-3 rounded-xl font-display font-bold text-sm text-white border border-white/25 cursor-pointer active:scale-95 transition-transform"
            style={{ background: 'linear-gradient(135deg, #ff5a14 0%, #f97316 100%)' }}
          >
            <Maximize2 className="w-4 h-4" />
            <span>Enter Fullscreen Landscape</span>
          </button>
        </div>
      )}
    </div>
  );
}

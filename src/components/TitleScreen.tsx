import { useEffect } from 'react';
import { Volume2, VolumeX, Play, Gamepad2, Maximize2, Minimize2 } from 'lucide-react';
import { CAR_PAINT_PRESETS, type CarPaintPreset } from '../types/game';
import { formatLapTime } from '../utils/formatTime';

interface TitleScreenProps {
  selectedPaint: CarPaintPreset;
  bestLapRecordMs: number | null;
  muted: boolean;
  isFullscreen: boolean;
  gamepadConnected: boolean;
  onSelectPaint: (preset: CarPaintPreset) => void;
  onStartRace: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
}

export function TitleScreen({
  selectedPaint,
  bestLapRecordMs,
  muted,
  isFullscreen,
  gamepadConnected,
  onSelectPaint,
  onStartRace,
  onToggleMute,
  onToggleFullscreen,
}: TitleScreenProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStartRace();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onStartRace]);

  return (
    <div className="absolute inset-0 z-20 w-full max-w-full box-border flex flex-col justify-between pointer-events-none p-4 sm:p-8 md:p-10">
      {/* Gentle daylight readability scrim */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(115deg, rgba(10, 14, 24, 0.56) 0%, rgba(10, 14, 24, 0.18) 48%, rgba(10, 14, 24, 0.04) 100%)',
        }}
      />

      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto max-w-xl min-w-0">
          <svg
            viewBox="0 0 520 92"
            className="w-[240px] sm:w-[360px] md:w-[440px] h-auto drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)]"
            aria-label="Apex Horizon"
          >
            <defs>
              <linearGradient id="apexAccentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ff5a14" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
            </defs>
            <path d="M4 18 L28 18 L18 36 L0 36 Z" fill="url(#apexAccentGrad)" />
            <path d="M34 18 L44 18 L34 36 L24 36 Z" fill="#38bdf8" />
            <text
              x="54"
              y="35"
              fill="#e2e8f0"
              fontFamily="Oxanium, sans-serif"
              fontWeight="700"
              fontSize="13"
              letterSpacing="5.5"
            >
              ALPINE SUMMIT EXPRESSWAY
            </text>
            <text
              x="2"
              y="80"
              fill="#ffffff"
              fontFamily="Oxanium, sans-serif"
              fontWeight="800"
              fontSize="52"
              letterSpacing="2.5"
            >
              APEX <tspan fill="url(#apexAccentGrad)">HORIZON</tspan>
            </text>
          </svg>

          <p className="mt-2 text-xs sm:text-sm text-slate-100/95 max-w-md leading-relaxed drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
            3-lap alpine highway sprint against 5 GT supercars. Power-slide corners to charge Nitro and hit 320+ KM/H on mountain straightaways.
          </p>

          {bestLapRecordMs !== null && (
            <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-100">
              <span className="text-slate-300">Track Record</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-telemetry font-bold text-amber-300">
                {formatLapTime(bestLapRecordMs)}
              </span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5 shrink-0">
          {gamepadConnected && (
            <div
              className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-cyan-200 border border-cyan-300/35"
              style={{ backgroundColor: 'rgba(12, 16, 28, 0.6)' }}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Controller Ready</span>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen Landscape'}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen Landscape'}
            className="flex items-center justify-center w-10 h-10 rounded-lg border border-white/25 text-white hover:border-white/50 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(12, 16, 28, 0.6)' }}
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex items-center justify-center w-10 h-10 rounded-lg border border-white/25 text-white hover:border-white/50 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(12, 16, 28, 0.6)' }}
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div
          className="pointer-events-auto inline-flex flex-col gap-2 p-3.5 rounded-xl border border-white/20 w-fit max-w-full"
          style={{ backgroundColor: 'rgba(12, 16, 28, 0.68)' }}
        >
          <div className="flex items-center justify-between gap-4 text-xs text-slate-200">
            <span className="text-slate-300">Paint Finish</span>
            <span className="font-semibold text-white">{selectedPaint.name}</span>
          </div>
          <div className="flex items-center gap-2">
            {CAR_PAINT_PRESETS.map((preset) => {
              const active = preset.id === selectedPaint.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPaint(preset)}
                  aria-label={`Select ${preset.name}`}
                  title={preset.name}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border-2 transition-transform cursor-pointer ${
                    active ? 'border-white scale-105' : 'border-white/25 hover:border-white/60'
                  }`}
                  style={{ backgroundColor: preset.color }}
                />
              );
            })}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-start sm:items-end gap-2">
          <button
            type="button"
            onClick={onStartRace}
            className="flex items-center gap-3 px-6 py-3.5 sm:px-7 sm:py-4 rounded-xl font-display font-bold text-base sm:text-lg tracking-wider text-white shadow-lg transition-transform active:scale-95 hover:scale-[1.02] cursor-pointer whitespace-nowrap"
            style={{
              background: 'linear-gradient(135deg, #ff5a14 0%, #f97316 100%)',
              boxShadow: '0 10px 26px rgba(255, 90, 20, 0.35)',
            }}
          >
            <Play className="w-5 h-5 fill-current" />
            <span>Start Race</span>
          </button>

          <p className="text-[11px] sm:text-xs text-slate-100/90 font-medium tracking-wide drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
            WASD / Arrows Drive · Space Drift · Shift Nitro · C Camera · R Reset
          </p>
        </div>
      </div>
    </div>
  );
}

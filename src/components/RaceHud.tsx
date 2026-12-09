import { Camera, Pause } from 'lucide-react';
import type { TelemetrySnapshot } from '../types/game';
import { formatOrdinal } from '../utils/formatTime';

interface RaceHudProps {
  telemetry: TelemetrySnapshot;
  onTogglePause: () => void;
  onCycleCamera: () => void;
  onResetCar: () => void;
}

export function RaceHud({
  telemetry,
  onTogglePause,
  onCycleCamera,
  onResetCar,
}: RaceHudProps) {
  const {
    phase,
    speedKmh,
    gear,
    rpmNormalized,
    nitro,
    isNitroActive,
    isDrifting,
    isAirborne,
    driftScore,
    driftCombo,
    airTimeMs,
    positionRank,
    totalRacers,
    lap,
    totalLaps,
    countdownValue,
    speedLinesIntensity,
    collisionFlash,
    wrongWay,
  } = telemetry;

  // Circular SVG RPM arc math (240° sweep from 150° to 390°)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const arcLength = circumference * arcFraction;
  const rpmClamped = Math.max(0.04, Math.min(1, rpmNormalized));
  const dashOffset = arcLength * (1 - rpmClamped);

  return (
    <div className="absolute inset-0 z-10 w-full h-full box-border pointer-events-none overflow-hidden">
      {/* Radial High-Speed & Nitro Edge Lines */}
      {speedLinesIntensity > 0.04 && (
        <svg
          viewBox="0 0 1000 600"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none speed-lines-active"
          style={{ opacity: speedLinesIntensity * 0.45 }}
        >
          <g stroke={isNitroActive ? '#7dd3fc' : '#ffffff'} strokeLinecap="round" opacity="0.55">
            {Array.from({ length: 24 }).map((_, idx) => {
              const angle = (idx / 24) * Math.PI * 2;
              const x1 = 500 + Math.cos(angle) * 410;
              const y1 = 300 + Math.sin(angle) * 245;
              const x2 = 500 + Math.cos(angle) * 570;
              const y2 = 300 + Math.sin(angle) * 345;
              return (
                <line
                  key={idx}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  strokeWidth={idx % 3 === 0 ? 2.4 : 1.2}
                />
              );
            })}
          </g>
        </svg>
      )}

      {/* Subtle Collision Vignette */}
      {collisionFlash > 0.02 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 70px rgba(255, 68, 30, ${collisionFlash * 0.45})`,
          }}
        />
      )}

      {/* TOP-LEFT: Translucent Circular Speedometer + White-to-Red RPM Arc + Gear Badge (1-7) */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-5 pointer-events-none">
        <div
          className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center"
          style={{ backgroundColor: 'rgba(10, 16, 28, 0.26)' }}
        >
          <svg viewBox="0 0 108 108" className="w-full h-full -rotate-[210deg] overflow-visible">
            <defs>
              <linearGradient id="rpmArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="68%" stopColor="#fca5a5" />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
            </defs>
            {/* Background track arc */}
            <circle
              cx="54"
              cy="54"
              r={radius}
              fill="none"
              stroke="rgba(255, 255, 255, 0.2)"
              strokeWidth="4.5"
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeLinecap="round"
            />
            {/* Active white-to-red RPM arc */}
            <circle
              cx="54"
              cy="54"
              r={radius}
              fill="none"
              stroke="url(#rpmArcGrad)"
              strokeWidth="5"
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>

          {/* Crisp White Digital Speed Readout */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pb-0.5">
            <span className="font-display font-extrabold text-3xl sm:text-4xl leading-none tracking-tight text-white tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]">
              {speedKmh}
            </span>
            {/* Thin subtle Nitro reserve underline */}
            <div className="w-10 h-1 rounded-full bg-white/20 overflow-hidden mt-1.5">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, Math.max(0, nitro))}%`,
                  backgroundColor: isNitroActive ? '#38bdf8' : '#facc15',
                }}
              />
            </div>
          </div>

          {/* Circular Gear Badge (1-7 / R) at bottom-right edge */}
          <div
            className="absolute -bottom-1 -right-1 w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-white/70 flex items-center justify-center font-display font-extrabold text-sm sm:text-base text-white shadow-md"
            style={{ backgroundColor: 'rgba(12, 18, 30, 0.72)' }}
          >
            {gear === 0 ? 'R' : gear}
          </div>
        </div>
      </div>

      {/* MID-LEFT: Two Unobtrusive Translucent Circular Utility Icons (Camera above Pause) */}
      <div className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 flex flex-col gap-3 pointer-events-auto">
        <button
          type="button"
          onClick={onCycleCamera}
          aria-label="Switch Camera"
          title="Switch Camera (C)"
          className="w-10 h-10 rounded-full border border-white/55 flex items-center justify-center text-white active:scale-95 transition-transform cursor-pointer"
          style={{ backgroundColor: 'rgba(12, 18, 30, 0.34)' }}
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePause}
          aria-label="Pause Race"
          title="Pause (Esc)"
          className="w-10 h-10 rounded-full border border-white/55 flex items-center justify-center text-white active:scale-95 transition-transform cursor-pointer"
          style={{ backgroundColor: 'rgba(12, 18, 30, 0.34)' }}
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* TOP-RIGHT: Slim Dark Translucent Horizontal Gradient Race Banner */}
      <div
        className="absolute top-3 right-0 sm:top-4 pr-4 sm:pr-6 pl-10 py-2 flex flex-col items-end pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8, 12, 22, 0) 0%, rgba(8, 12, 22, 0.65) 40%, rgba(8, 12, 22, 0.82) 100%)',
        }}
      >
        <div className="font-display font-extrabold italic text-base sm:text-xl tracking-wide leading-none text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
          TOP SPEED <span className="text-amber-400">RACE</span>
        </div>
        <div className="mt-1 flex items-center gap-2 font-display font-bold text-xs sm:text-sm text-white/90 tabular-nums">
          <span className="text-amber-300">{formatOrdinal(positionRank)}</span>
          <span className="text-white/55">/{totalRacers}</span>
          <span aria-hidden="true" className="text-white/40">·</span>
          <span>LAP {lap}/{totalLaps}</span>
        </div>
      </div>

      {/* CENTER-TOP: Countdown, Drift Score, Airborne, or Wrong Way */}
      <div className="absolute inset-x-0 top-6 flex flex-col items-center justify-center pointer-events-none px-4">
        {phase === 'countdown' && (
          <div className="mt-12 flex flex-col items-center">
            <div
              className="font-display font-extrabold text-7xl sm:text-8xl tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.55)]"
              style={{ color: countdownValue === 0 ? '#38bdf8' : '#f97316' }}
            >
              {countdownValue === 0 ? 'GO!' : countdownValue}
            </div>
          </div>
        )}

        {phase === 'racing' && isDrifting && driftScore > 15 && (
          <div className="flex items-center gap-2 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
            <span className="font-display font-extrabold italic text-xl sm:text-2xl text-amber-300 tabular-nums">
              DRIFT +{driftScore.toLocaleString()}
            </span>
            <span className="font-display font-bold text-xs sm:text-sm text-white/90 tabular-nums">
              x{driftCombo.toFixed(1)}
            </span>
          </div>
        )}

        {phase === 'racing' && wrongWay && (
          <button
            type="button"
            onClick={onResetCar}
            className="pointer-events-auto mt-2 px-4 py-1.5 rounded-full border border-red-400/70 font-display font-bold text-xs sm:text-sm text-red-200 cursor-pointer"
            style={{ backgroundColor: 'rgba(24, 8, 12, 0.72)' }}
          >
            WRONG WAY · TAP OR PRESS R
          </button>
        )}

        {phase === 'racing' && !wrongWay && isAirborne && airTimeMs > 240 && (
          <div className="mt-2 font-display font-bold text-xs sm:text-sm text-cyan-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
            AIRBORNE · {(airTimeMs / 1000).toFixed(2)}s
          </div>
        )}
      </div>
    </div>
  );
}

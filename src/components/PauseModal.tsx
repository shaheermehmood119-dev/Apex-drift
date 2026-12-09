import { Play, RotateCcw, Home, Maximize2, Minimize2 } from 'lucide-react';

interface PauseModalProps {
  isFullscreen: boolean;
  onResume: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
  onToggleFullscreen: () => void;
}

export function PauseModal({
  isFullscreen,
  onResume,
  onRestart,
  onQuitToTitle,
  onToggleFullscreen,
}: PauseModalProps) {
  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(6, 8, 16, 0.68)' }}
    >
      <div
        className="w-full max-w-sm p-6 rounded-2xl border border-white/15 flex flex-col gap-5"
        style={{ backgroundColor: 'rgba(13, 17, 30, 0.92)' }}
      >
        <div>
          <h2 className="font-display font-extrabold text-2xl text-white">Race Paused</h2>
          <p className="text-xs text-slate-400 mt-1">
            WASD / Arrows Drive · Space Drift · Shift Nitro · C Camera · R Reset
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl font-display font-bold text-white cursor-pointer transition-transform active:scale-95"
            style={{ background: 'linear-gradient(135deg, #ff5a14 0%, #f97316 100%)' }}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Race</span>
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl font-medium text-slate-200 border border-white/15 hover:border-white/35 hover:text-white cursor-pointer transition-colors"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl font-medium text-slate-200 border border-white/15 hover:border-white/35 hover:text-white cursor-pointer transition-colors"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart Race</span>
          </button>

          <button
            type="button"
            onClick={onQuitToTitle}
            className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl font-medium text-slate-300 border border-white/12 hover:border-white/30 hover:text-white cursor-pointer transition-colors"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.03)' }}
          >
            <Home className="w-4 h-4" />
            <span>Return to Title</span>
          </button>
        </div>
      </div>
    </div>
  );
}

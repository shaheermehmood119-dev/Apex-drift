import { RotateCcw, Trophy, Home } from 'lucide-react';
import type { TelemetrySnapshot } from '../types/game';
import { formatLapTime, formatOrdinal } from '../utils/formatTime';

interface ResultsModalProps {
  telemetry: TelemetrySnapshot;
  onRaceAgain: () => void;
  onReturnToTitle: () => void;
}

export function ResultsModal({
  telemetry,
  onRaceAgain,
  onReturnToTitle,
}: ResultsModalProps) {
  const { positionRank, results, bestLapMs, personalRecordMs } = telemetry;

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(6, 8, 16, 0.65)' }}
    >
      <div
        className="w-full max-w-xl p-6 sm:p-7 rounded-2xl border border-white/15 flex flex-col gap-5"
        style={{ backgroundColor: 'rgba(12, 16, 28, 0.92)' }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-amber-400">Finish Line Reached</div>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-white mt-0.5">
              Finished {formatOrdinal(positionRank)}
            </h2>
          </div>
          <div className="w-12 h-12 rounded-xl border border-amber-400/35 flex items-center justify-center text-amber-400">
            <Trophy className="w-6 h-6" />
          </div>
        </div>

        {/* Lap Summary Strip */}
        <div className="grid grid-cols-2 gap-3">
          <div
            className="p-3.5 rounded-xl border border-white/10"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.04)' }}
          >
            <div className="text-xs text-slate-400">Your Best Lap</div>
            <div className="font-mono-telemetry font-bold text-lg text-cyan-300 mt-0.5">
              {formatLapTime(bestLapMs)}
            </div>
          </div>
          <div
            className="p-3.5 rounded-xl border border-white/10"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.04)' }}
          >
            <div className="text-xs text-slate-400">Circuit Record</div>
            <div className="font-mono-telemetry font-bold text-lg text-amber-400 mt-0.5">
              {formatLapTime(personalRecordMs)}
            </div>
          </div>
        </div>

        {/* Final Rankings Table */}
        <div className="rounded-xl border border-white/10 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400">
                <th className="py-2.5 px-3 font-medium">Pos</th>
                <th className="py-2.5 px-3 font-medium">Driver</th>
                <th className="py-2.5 px-3 font-medium text-right">Best Lap</th>
                <th className="py-2.5 px-3 font-medium text-right">Race Time</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr
                  key={r.id}
                  className={`border-b border-white/6 last:border-b-0 ${
                    r.isPlayer ? 'bg-orange-500/15 text-white font-semibold' : 'text-slate-300'
                  }`}
                >
                  <td className="py-2.5 px-3 font-display font-bold tabular-nums">
                    {formatOrdinal(r.position)}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: r.color }}
                      />
                      <span>{r.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-telemetry text-xs">
                    {formatLapTime(r.bestLapMs)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-telemetry text-xs">
                    {r.finished ? formatLapTime(r.totalTimeMs) : 'Racing'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <button
            type="button"
            onClick={onRaceAgain}
            className="flex-1 flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-xl font-display font-bold text-white cursor-pointer transition-transform active:scale-95"
            style={{ background: 'linear-gradient(135deg, #ff5a14 0%, #f97316 100%)' }}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Race Again</span>
          </button>

          <button
            type="button"
            onClick={onReturnToTitle}
            className="flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl font-medium text-slate-200 border border-white/15 hover:border-white/35 hover:text-white cursor-pointer transition-colors"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.04)' }}
          >
            <Home className="w-4 h-4" />
            <span>Title</span>
          </button>
        </div>
      </div>
    </div>
  );
}

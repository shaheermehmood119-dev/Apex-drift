import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import type { TouchInputState } from '../types/game';

interface TouchControlsProps {
  isNitroActive: boolean;
  onPointerAction: (pointerId: number, action: keyof TouchInputState | null) => void;
}

export function TouchControls({
  isNitroActive,
  onPointerAction,
}: TouchControlsProps) {
  const bindPointer = (action: keyof TouchInputState) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
      onPointerAction(e.pointerId, action);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onPointerAction(e.pointerId, null);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      onPointerAction(e.pointerId, null);
    },
    onLostPointerCapture: (e: React.PointerEvent) => {
      onPointerAction(e.pointerId, null);
    },
  });

  return (
    <div className="absolute inset-x-0 bottom-0 z-20 w-full box-border px-4 pb-4 sm:px-6 sm:pb-5 flex items-end justify-between pointer-events-none">
      {/* BOTTOM-LEFT: Clean Translucent Glass Circular Steering Buttons (< and >) */}
      <div className="pointer-events-auto flex items-center gap-3.5 shrink-0">
        <button
          type="button"
          aria-label="Steer Left"
          className="w-15 h-15 sm:w-17 sm:h-17 rounded-full border-[1.5px] border-white/65 flex items-center justify-center text-white active:scale-95 active:bg-white/20 transition-transform"
          style={{ backgroundColor: 'rgba(12, 18, 30, 0.24)' }}
          {...bindPointer('left')}
        >
          <ChevronLeft className="w-8 h-8" />
        </button>

        <button
          type="button"
          aria-label="Steer Right"
          className="w-15 h-15 sm:w-17 sm:h-17 rounded-full border-[1.5px] border-white/65 flex items-center justify-center text-white active:scale-95 active:bg-white/20 transition-transform"
          style={{ backgroundColor: 'rgba(12, 18, 30, 0.24)' }}
          {...bindPointer('right')}
        >
          <ChevronRight className="w-8 h-8" />
        </button>
      </div>

      {/* BOTTOM-RIGHT: Exact Pedal & Boost Cluster */}
      {/* Lower-left of Gas: Circular (=) Brake / Drift button */}
      {/* Far right: Tall vertical pill Gas pedal with horizontal grip lines (|||||) + Circular Nitro flame directly above */}
      <div className="pointer-events-auto flex items-end gap-3.5 shrink-0">
        {/* Brake / Drift (=) button positioned immediately to the lower-left of the Gas pedal */}
        <button
          type="button"
          aria-label="Brake or Drift"
          className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-[1.5px] border-white/65 flex flex-col items-center justify-center gap-1.5 text-white active:scale-95 active:bg-white/20 transition-transform"
          style={{ backgroundColor: 'rgba(12, 18, 30, 0.24)' }}
          {...bindPointer('brake')}
        >
          <span className="w-5 h-[2.5px] rounded-full bg-white/95" />
          <span className="w-5 h-[2.5px] rounded-full bg-white/95" />
        </button>

        {/* Right stack: Circular Nitro button directly above Tall Vertical Pill Gas Pedal */}
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            aria-label="Nitro Boost"
            className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full border-[1.5px] flex items-center justify-center active:scale-95 transition-transform ${
              isNitroActive ? 'border-cyan-300 text-cyan-200' : 'border-white/65 text-white'
            }`}
            style={{
              backgroundColor: isNitroActive ? 'rgba(6, 182, 212, 0.34)' : 'rgba(12, 18, 30, 0.24)',
            }}
            {...bindPointer('nitro')}
          >
            <Flame className="w-6 h-6" />
          </button>

          {/* Tall Vertical Pill-Shaped Accelerator / Gas Pedal with Horizontal Grip Lines */}
          <button
            type="button"
            aria-label="Accelerate"
            className="w-15 h-32 sm:w-16 sm:h-36 rounded-full border-[1.5px] border-white/75 flex flex-col items-center justify-center gap-2 text-white active:scale-95 active:bg-white/25 transition-transform"
            style={{ backgroundColor: 'rgba(12, 18, 30, 0.26)' }}
            {...bindPointer('throttle')}
          >
            <span className="w-7 h-[3px] rounded-full bg-white/90" />
            <span className="w-7 h-[3px] rounded-full bg-white/90" />
            <span className="w-7 h-[3px] rounded-full bg-white/90" />
            <span className="w-7 h-[3px] rounded-full bg-white/90" />
            <span className="w-7 h-[3px] rounded-full bg-white/90" />
          </button>
        </div>
      </div>
    </div>
  );
}

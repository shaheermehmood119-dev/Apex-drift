import type { InputState, TouchInputState } from '../types/game';

export class MultiInputManager {
  private keys = new Set<string>();
  private activePointers = new Map<number, keyof TouchInputState>();
  private touchFallback: TouchInputState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    drift: false,
    nitro: false,
  };

  private queuedCamera = false;
  private queuedReset = false;
  private queuedPause = false;

  private prevGpCam = false;
  private prevGpReset = false;
  private prevGpPause = false;
  private lastRumbleMs = 0;

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (!this.keys.has(code)) {
      if (code === 'KeyC') this.queuedCamera = true;
      if (code === 'KeyR') this.queuedReset = true;
      if (code === 'Escape') this.queuedPause = true;
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.clearAllTouch();
  };

  public attach(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  public setPointerAction(pointerId: number, action: keyof TouchInputState | null): void {
    if (action === null) {
      this.activePointers.delete(pointerId);
    } else {
      this.activePointers.set(pointerId, action);
    }
  }

  public setTouchButton(key: keyof TouchInputState, pressed: boolean): void {
    this.touchFallback[key] = pressed;
  }

  public clearAllTouch(): void {
    this.activePointers.clear();
    this.touchFallback = {
      left: false,
      right: false,
      throttle: false,
      brake: false,
      drift: false,
      nitro: false,
    };
  }

  public triggerCameraSwitch(): void {
    this.queuedCamera = true;
  }

  public triggerReset(): void {
    this.queuedReset = true;
  }

  public poll(): InputState {
    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let drift = false;
    let nitro = false;
    let gamepadConnected = false;

    // 1. Keyboard
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) brake = 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;
    if (this.keys.has('Space')) drift = true;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) nitro = true;

    // 2. Simultaneous Multi-Touch Pointer Tracking
    let touchLeft = this.touchFallback.left;
    let touchRight = this.touchFallback.right;
    let touchThrottle = this.touchFallback.throttle;
    let touchBrake = this.touchFallback.brake;
    let touchDrift = this.touchFallback.drift;
    let touchNitro = this.touchFallback.nitro;

    for (const action of this.activePointers.values()) {
      if (action === 'left') touchLeft = true;
      else if (action === 'right') touchRight = true;
      else if (action === 'throttle') touchThrottle = true;
      else if (action === 'brake') touchBrake = true;
      else if (action === 'drift') touchDrift = true;
      else if (action === 'nitro') touchNitro = true;
    }

    if (touchThrottle) throttle = 1;
    if (touchBrake) brake = 1;
    if (touchLeft) steer += 1;
    if (touchRight) steer -= 1;
    if (touchDrift) drift = true;
    if (touchNitro) nitro = true;

    // 3. Native Gamepad API (analog triggers + stick)
    let gpCam = false;
    let gpReset = false;
    let gpPause = false;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      gamepadConnected = true;

      const axisX = gp.axes[0] ?? 0;
      if (Math.abs(axisX) > 0.14) {
        const normalized = (Math.abs(axisX) - 0.14) / 0.86;
        steer += -Math.sign(axisX) * normalized;
      }

      const rt = gp.buttons[7]?.value ?? 0;
      const lt = gp.buttons[6]?.value ?? 0;
      if (rt > 0.08) throttle = Math.max(throttle, rt);
      if (lt > 0.08) brake = Math.max(brake, lt);

      if (gp.buttons[0]?.pressed || gp.buttons[2]?.pressed) drift = true;
      if (gp.buttons[1]?.pressed || gp.buttons[5]?.pressed) nitro = true;

      gpCam = Boolean(gp.buttons[3]?.pressed);
      gpReset = Boolean(gp.buttons[8]?.pressed);
      gpPause = Boolean(gp.buttons[9]?.pressed);
      break;
    }

    const justPressedCamera = this.queuedCamera || (gpCam && !this.prevGpCam);
    const justPressedReset = this.queuedReset || (gpReset && !this.prevGpReset);
    const justPressedPause = this.queuedPause || (gpPause && !this.prevGpPause);

    this.queuedCamera = false;
    this.queuedReset = false;
    this.queuedPause = false;
    this.prevGpCam = gpCam;
    this.prevGpReset = gpReset;
    this.prevGpPause = gpPause;

    return {
      throttle: Math.min(1, Math.max(0, throttle)),
      brake: Math.min(1, Math.max(0, brake)),
      steer: Math.min(1, Math.max(-1, steer)),
      drift,
      nitro,
      justPressedCamera,
      justPressedReset,
      justPressedPause,
      gamepadConnected,
    };
  }

  public triggerRumble(strongMagnitude: number, weakMagnitude: number, durationMs: number): void {
    const now = performance.now();
    if (now - this.lastRumbleMs < 90) return;
    this.lastRumbleMs = now;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const actuator = (gp as Gamepad & {
        vibrationActuator?: { playEffect?: (type: string, params: Record<string, number>) => Promise<void> };
      }).vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        void actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, Math.max(0, weakMagnitude)),
          strongMagnitude: Math.min(1, Math.max(0, strongMagnitude)),
        }).catch(() => {});
      }
      break;
    }
  }
}

import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  CAR_PAINT_PRESETS,
  type CameraMode,
  type CarPaintPreset,
  type GamePhase,
  type RacerResult,
  type TelemetrySnapshot,
  type TouchInputState,
} from '../types/game';
import { createProceduralTextures } from './proceduralTextures';
import { buildTrackAndEnvironment } from './trackBuilder';
import { buildSculptedSupercar } from './carMesh';
import { createVehiclePhysics } from './vehiclePhysics';
import { AI_RIVAL_CONFIGS, updateAiRivalControl, updateRacerProgress, type RacerState } from './aiDirector';
import { createVfxSystem } from './vfxManager';
import { ProceduralAudioEngine } from './audioEngine';
import { MultiInputManager } from './inputManager';

const TOTAL_LAPS = 3;
const FIXED_DT = 1 / 60;
const RECORD_STORAGE_KEY = 'apex_horizon_best_lap_ms';

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RaceEngine {
  private container: HTMLElement;
  private onTelemetry: (snap: TelemetrySnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private physicsWorld: CANNON.World;
  private physicsAccumulator = 0;
  private audio = new ProceduralAudioEngine();
  private input = new MultiInputManager();

  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private playerPaint: CarPaintPreset = CAR_PAINT_PRESETS[0];

  private racers: RacerState[] = [];
  private playerRacer!: RacerState;

  private countdownTimer = 3.4;
  private lastCountdownBeep = 4;
  private raceElapsedMs = 0;
  private personalRecordMs: number | null = null;

  private camPosSmooth = new THREE.Vector3();
  private camLookSmooth = new THREE.Vector3();
  private camShake = 0;
  private collisionFlash = 0;
  private lastScrapeSparkMs = 0;
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private lastHudEmitMs = 0;
  private elapsedSec = 0;

  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _v4 = new THREE.Vector3();
  private _q1 = new THREE.Quaternion();
  private _wheelPos = new THREE.Vector3();

  private trackData: ReturnType<typeof buildTrackAndEnvironment>;
  private vfx: ReturnType<typeof createVfxSystem>;
  private sunLight: THREE.DirectionalLight;
  private textures: ReturnType<typeof createProceduralTextures>;
  private envRT: THREE.WebGLRenderTarget;

  constructor(container: HTMLElement, onTelemetry: (snap: TelemetrySnapshot) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareWebGL();

    const storedRecord = localStorage.getItem(RECORD_STORAGE_KEY);
    if (storedRecord && !Number.isNaN(Number(storedRecord))) {
      this.personalRecordMs = Number(storedRecord);
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. Renderer Configuration (ACESFilmicToneMapping + 0.95 Exposure — Zero Nuclear White Glare)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // 2. Alpine Daylight Scene & Hazy Aerial Perspective Fog (#b8cce4)
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xb8cce4, 0.00072);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.25, 2500);

    // 3. Calibrated Studio Environment & Alpine Daylight Lighting Rig
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.48;
    pmrem.dispose();

    // HemisphereLight 0.65 (Sky blue / alpine turf bounce)
    const hemi = new THREE.HemisphereLight(0xa3ceff, 0x556450, 0.65);
    this.scene.add(hemi);

    // Warm Crisp Daylight Sun Light (1.8 intensity, #fff8eb)
    const sunLight = new THREE.DirectionalLight(0xfff8eb, 1.8);
    sunLight.position.set(95, 110, 145);
    sunLight.castShadow = !this.isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 280;
    const d = 40;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.00035;
    sunLight.shadow.normalBias = 0.02;
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);
    this.sunLight = sunLight;

    // 4. Calibrated Bloom Pipeline (threshold = 0.88, strength = 0.28, radius = 0.4)
    // Only high-intensity emissives (thin LED taillights, nitro flames, jet afterburners) subtly glow!
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.4, 0.88);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloomPass;
    }

    // 5. Physics World (Cannon-es)
    this.physicsWorld = new CANNON.World();
    this.physicsWorld.gravity.set(0, -14.2, 0);
    this.physicsWorld.broadphase = new CANNON.SAPBroadphase(this.physicsWorld);
    this.physicsWorld.defaultContactMaterial.friction = 0.08;
    this.physicsWorld.defaultContactMaterial.restitution = 0.25;

    const roadMat = new CANNON.Material('road');
    const wallMat = new CANNON.Material('wall');
    const carMat = new CANNON.Material('car');

    this.physicsWorld.addContactMaterial(
      new CANNON.ContactMaterial(carMat, roadMat, { friction: 0.05, restitution: 0.08 })
    );
    this.physicsWorld.addContactMaterial(
      new CANNON.ContactMaterial(carMat, wallMat, { friction: 0.02, restitution: 0.32 })
    );
    this.physicsWorld.addContactMaterial(
      new CANNON.ContactMaterial(carMat, carMat, { friction: 0.12, restitution: 0.45 })
    );

    // 6. Procedural Textures, Alpine Track, VFX & Racers
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.trackData = buildTrackAndEnvironment(
      this.scene,
      this.physicsWorld,
      this.textures,
      roadMat,
      wallMat,
      this.isSoftwareGl
    );
    this.vfx = createVfxSystem(this.scene, this.textures);

    this.spawnAllRacers(carMat);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.input.attach();
    window.addEventListener('resize', this.handleResize);

    this.placeShowcaseCamera(0);
    this.emitTelemetry(true);

    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private getGridSlots(): { tOffset: number; lat: number }[] {
    // All 6 cars spawn squarely inside the straight paved asphalt lanes behind start gantry
    return [
      { tOffset: -0.022, lat: -3.5 },
      { tOffset: -0.017, lat: 3.5 },
      { tOffset: -0.013, lat: -3.5 },
      { tOffset: -0.009, lat: 3.5 },
      { tOffset: -0.005, lat: -3.5 },
      { tOffset: -0.001, lat: 3.5 },
    ];
  }

  private spawnAllRacers(carMat: CANNON.Material): void {
    const gridSlots = this.getGridSlots();

    AI_RIVAL_CONFIGS.forEach((cfg, idx) => {
      const slot = gridSlots[5 - idx];
      const spawnSample = this.trackData.sampleAt((1 + slot.tOffset) % 1);
      const rig = buildSculptedSupercar(this.textures, cfg.paint, false, this.isSoftwareGl);
      this.scene.add(rig.root);
      rig.wheelHubs.forEach((h) => this.scene.add(h));

      const phys = createVehiclePhysics(
        `ai-${idx}`,
        this.physicsWorld,
        rig,
        carMat,
        spawnSample,
        slot.lat,
        false
      );

      this.racers.push({
        id: `ai-${idx}`,
        name: cfg.name,
        isPlayer: false,
        color: cfg.paint.color,
        vehicle: phys,
        trackT: spawnSample.t,
        lap: 0,
        totalProgress: slot.tOffset,
        lapStartTimeMs: 0,
        bestLapMs: null,
        lastLapMs: null,
        finishTimeMs: null,
        finished: false,
        aiTargetLane: cfg.lane,
        aiBaseSkill: cfg.skill,
        aiAggression: 0.5 + idx * 0.1,
        aiNitroCooldown: 1 + idx * 0.6,
        aiStuckTimer: 0,
      });
    });

    const pSlot = gridSlots[0];
    const pSample = this.trackData.sampleAt((1 + pSlot.tOffset) % 1);
    const playerRig = buildSculptedSupercar(this.textures, this.playerPaint, true, this.isSoftwareGl);
    this.scene.add(playerRig.root);
    playerRig.wheelHubs.forEach((h) => this.scene.add(h));

    const playerPhys = createVehiclePhysics(
      'player',
      this.physicsWorld,
      playerRig,
      carMat,
      pSample,
      pSlot.lat,
      true
    );

    playerPhys.body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation; body: CANNON.Body }) => {
      if (this.phase !== 'racing') return;
      const impactVel = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (impactVel > 4.2) {
        const intensity = THREE.MathUtils.clamp((impactVel - 4) / 22, 0.15, 1.0);
        this.camShake = Math.max(this.camShake, intensity * 0.55);
        this.collisionFlash = Math.max(this.collisionFlash, intensity * 0.65);
        this.audio.playImpact(intensity);
        this.input.triggerRumble(intensity, intensity * 0.7, 150);

        const cp = ev.contact.bi === playerPhys.body ? ev.contact.ri : ev.contact.rj;
        const contactPos = new THREE.Vector3(
          playerPhys.body.position.x + cp.x,
          playerPhys.body.position.y + cp.y + 0.15,
          playerPhys.body.position.z + cp.z
        );
        const normal = new THREE.Vector3(ev.contact.ni.x, ev.contact.ni.y, ev.contact.ni.z);
        this.vfx.emitSparks(contactPos, normal, Math.round(8 + intensity * 12));
      }
    });

    this.playerRacer = {
      id: 'player',
      name: 'You',
      isPlayer: true,
      color: this.playerPaint.color,
      vehicle: playerPhys,
      trackT: pSample.t,
      lap: 0,
      totalProgress: pSlot.tOffset,
      lapStartTimeMs: 0,
      bestLapMs: null,
      lastLapMs: null,
      finishTimeMs: null,
      finished: false,
      aiTargetLane: 0,
      aiBaseSkill: 1,
      aiAggression: 1,
      aiNitroCooldown: 0,
      aiStuckTimer: 0,
    };
    this.racers.push(this.playerRacer);
  }

  public setPlayerPaint(preset: CarPaintPreset): void {
    this.playerPaint = preset;
    this.playerRacer.color = preset.color;
    this.playerRacer.vehicle.rig.setPaint(preset);
    this.emitTelemetry(true);
  }

  public startRace(): void {
    this.audio.init();
    this.input.clearAllTouch();
    this.resetGridPositions();
    this.phase = 'countdown';
    this.countdownTimer = 3.4;
    this.lastCountdownBeep = 4;
    this.raceElapsedMs = 0;
    this.physicsAccumulator = 0;
    this.vfx.clearSkidMarks();
    this.emitTelemetry(true);
  }

  public togglePause(): void {
    if (this.phase === 'racing') {
      this.phase = 'paused';
      this.input.clearAllTouch();
      this.audio.setPaused(true);
      this.emitTelemetry(true);
    } else if (this.phase === 'paused') {
      this.phase = 'racing';
      this.audio.setPaused(false);
      this.lastTimeMs = performance.now();
      this.emitTelemetry(true);
    }
  }

  public returnToTitle(): void {
    this.input.clearAllTouch();
    this.resetGridPositions();
    this.phase = 'title';
    this.audio.setPaused(true);
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'hood', 'action'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.emitTelemetry(true);
  }

  public setTouchPointer(pointerId: number, action: keyof TouchInputState | null): void {
    this.input.setPointerAction(pointerId, action);
  }

  public setTouchButton(key: keyof TouchInputState, pressed: boolean): void {
    this.input.setTouchButton(key, pressed);
  }

  public resetPlayerToTrack(): void {
    if (this.phase !== 'racing') return;
    const p = this.playerRacer.vehicle.body.position;
    this._v1.set(p.x, p.y, p.z);
    const nearest = this.trackData.getNearestSample(this._v1, this.playerRacer.trackT);
    this.playerRacer.vehicle.resetToSample(nearest.sample, 0);
  }

  private resetGridPositions(): void {
    const gridSlots = this.getGridSlots();

    this.racers.forEach((r) => {
      const slot = r.isPlayer
        ? gridSlots[0]
        : gridSlots[5 - Number(r.id.split('-')[1])];
      const sample = this.trackData.sampleAt((1 + slot.tOffset) % 1);
      r.vehicle.resetToSample(sample, slot.lat);
      r.vehicle.nitro = r.isPlayer ? 65 : 50;
      r.vehicle.driftScore = 0;
      r.vehicle.driftCombo = 1.0;
      r.vehicle.driftProgress = 0;
      r.vehicle.totalScore = 0;
      r.trackT = sample.t;
      r.lap = 0;
      r.totalProgress = slot.tOffset;
      r.lapStartTimeMs = 0;
      r.bestLapMs = null;
      r.lastLapMs = null;
      r.finishTimeMs = null;
      r.finished = false;
    });

    this.camShake = 0;
    this.collisionFlash = 0;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
  }

  private enforceGuardrailBounds(racer: RacerState): void {
    const body = racer.vehicle.body;
    this._v1.set(body.position.x, body.position.y, body.position.z);
    const { sample, lateralOffset } = this.trackData.getNearestSample(this._v1, racer.trackT);
    const limit = this.trackData.railHalfWidth;

    if (Math.abs(lateralOffset) > limit) {
      const sign = Math.sign(lateralOffset);
      // Clamp smoothly back inside steel guardrail
      this._v2
        .copy(sample.position)
        .addScaledVector(sample.right, sign * limit)
        .addScaledVector(sample.up, Math.max(0.45, body.position.y - sample.position.y));
      body.position.set(this._v2.x, this._v2.y, this._v2.z);

      // Deflect outward lateral velocity along track tangent (scraping rail)
      this._v3.set(body.velocity.x, body.velocity.y, body.velocity.z);
      const latVel = this._v3.dot(sample.right);
      if (latVel * sign > 0) {
        this._v3.addScaledVector(sample.right, -latVel * 1.28);
        this._v3.multiplyScalar(0.95);
        body.velocity.set(this._v3.x, this._v3.y, this._v3.z);

        const now = performance.now();
        if (racer.vehicle.speedKmh > 35 && now - this.lastScrapeSparkMs > 45) {
          this.lastScrapeSparkMs = now;
          this._v4.copy(this._v2).addScaledVector(sample.right, sign * 0.85);
          this._wheelPos.copy(sample.right).multiplyScalar(-sign);
          this.vfx.emitSparks(this._v4, this._wheelPos, 6);
          if (racer.isPlayer) {
            this.camShake = Math.max(this.camShake, 0.22);
            this.audio.playImpact(0.25);
          }
        }
      }
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.bloomPass?.resolution.set(width, height);
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        this.frameId = requestAnimationFrame(this.tick);
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;

    const rawDt = Math.max(0.001, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedSec += dt;

    const inputState = this.input.poll();
    if (inputState.justPressedPause) {
      this.togglePause();
    }
    if (inputState.justPressedCamera && (this.phase === 'racing' || this.phase === 'countdown')) {
      this.cycleCamera();
    }
    if (inputState.justPressedReset) {
      this.resetPlayerToTrack();
    }

    this.trackData.updateEnvironment(this.elapsedSec);

    if (this.phase === 'title') {
      this.placeShowcaseCamera(this.elapsedSec);
      this.audio.update({
        active: false,
        rpmNormalized: 0.2,
        gear: 1,
        throttle: 0,
        slipAngleRad: 0,
        isDrifting: false,
        speedKmh: 0,
        isNitroActive: false,
        dt,
      });
    } else if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const ceilVal = Math.max(0, Math.ceil(this.countdownTimer));
      if (ceilVal < this.lastCountdownBeep && ceilVal >= 0) {
        this.lastCountdownBeep = ceilVal;
        this.audio.playCountdownTone(ceilVal === 0);
      }

      this.playerRacer.vehicle.rpmNormalized = 0.22 + inputState.throttle * 0.68;
      this.audio.update({
        active: true,
        rpmNormalized: this.playerRacer.vehicle.rpmNormalized,
        gear: 1,
        throttle: inputState.throttle,
        slipAngleRad: 0,
        isDrifting: false,
        speedKmh: 0,
        isNitroActive: false,
        dt,
      });

      this.placeCountdownCamera(THREE.MathUtils.clamp(1 - this.countdownTimer / 3.4, 0, 1));

      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.emitTelemetry(true);
      }
    } else if (this.phase === 'racing' || this.phase === 'finished') {
      const timeScale = this.phase === 'finished' ? 0.34 : 1.0;
      const simDt = dt * timeScale;
      this.raceElapsedMs += simDt * 1000;

      // Clamped Fixed-Timestep 1/60s Physics Accumulator
      this.physicsAccumulator += simDt;
      let substeps = 0;
      while (this.physicsAccumulator >= FIXED_DT && substeps < 4) {
        if (this.phase === 'racing') {
          this.playerRacer.vehicle.stepControl(inputState, FIXED_DT, 1.0);
          if (this.playerRacer.vehicle.isNitroActive) {
            this.input.triggerRumble(0.28, 0.45, 90);
          }
        } else {
          updateAiRivalControl(this.playerRacer, this.racers, this.trackData, this.playerRacer.totalProgress, FIXED_DT);
        }

        for (const r of this.racers) {
          if (!r.isPlayer) {
            updateAiRivalControl(r, this.racers, this.trackData, this.playerRacer.totalProgress, FIXED_DT);
          }
        }

        this.physicsWorld.step(FIXED_DT);

        for (const r of this.racers) {
          this.enforceGuardrailBounds(r);
        }

        this.physicsAccumulator -= FIXED_DT;
        substeps++;
      }

      for (const r of this.racers) {
        r.vehicle.syncVisuals(simDt);
        updateRacerProgress(r, this.trackData, this.raceElapsedMs, TOTAL_LAPS);
        this.emitVehicleVfx(r);
      }

      if (this.phase === 'racing' && this.playerRacer.finished) {
        this.phase = 'finished';
        if (
          this.playerRacer.bestLapMs !== null &&
          (this.personalRecordMs === null || this.playerRacer.bestLapMs < this.personalRecordMs)
        ) {
          this.personalRecordMs = this.playerRacer.bestLapMs;
          localStorage.setItem(RECORD_STORAGE_KEY, String(Math.round(this.personalRecordMs)));
        }
        this.emitTelemetry(true);
      }

      this.vfx.update(simDt);

      const pv = this.playerRacer.vehicle;
      this.audio.update({
        active: this.phase === 'racing',
        rpmNormalized: pv.rpmNormalized,
        gear: pv.gear,
        throttle: inputState.throttle,
        slipAngleRad: pv.slipAngleRad,
        isDrifting: pv.isDrifting,
        speedKmh: pv.speedKmh,
        isNitroActive: pv.isNitroActive,
        dt: simDt,
      });

      if (this.phase === 'finished') {
        this.placeFinishCamera(dt);
      } else {
        this.updateRacingCamera(dt);
      }
    }

    const pPos = this.playerRacer.vehicle.body.position;
    this.sunLight.position.set(pPos.x + 75, pPos.y + 88, pPos.z + 90);
    this.sunLight.target.position.set(pPos.x, pPos.y, pPos.z);

    this.camShake = Math.max(0, this.camShake - dt * 2.4);
    this.collisionFlash = Math.max(0, this.collisionFlash - dt * 3.0);

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (nowMs - this.lastHudEmitMs > 34) {
      this.lastHudEmitMs = nowMs;
      this.emitTelemetry(false, inputState.gamepadConnected);
    }

    this.scheduleNextFrame();
  };

  private emitVehicleVfx(racer: RacerState): void {
    const v = racer.vehicle;
    const body = v.body;
    this._q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);

    if (v.isNitroActive) {
      const backDir = this._v1.set(0, 0, -1).applyQuaternion(this._q1);
      const carVel = this._v2.set(body.velocity.x, body.velocity.y, body.velocity.z);
      for (const port of v.rig.exhaustPortsWorld) {
        port.getWorldPosition(this._v3);
        this.vfx.emitExhaustFlame(this._v3, carVel, backDir);
      }
    }

    if (v.isDrifting && v.speedKmh > 28) {
      const fwd = this._v1.set(0, 0, 1).applyQuaternion(this._q1);
      const right = this._v2.set(-1, 0, 0).applyQuaternion(this._q1);
      const slipIntensity = THREE.MathUtils.clamp(v.slipAngleRad * 2.5, 0.4, 1.0);

      for (const wheelIdx of [2, 3]) {
        const w = v.vehicle.wheelInfos[wheelIdx];
        if (!w.isInContact) continue;
        this._wheelPos.set(
          w.raycastResult.hitPointWorld.x,
          w.raycastResult.hitPointWorld.y,
          w.raycastResult.hitPointWorld.z
        );
        this.vfx.emitTireSmoke(this._wheelPos, slipIntensity);
        this.vfx.recordSkidMark(this._wheelPos, fwd, right, slipIntensity);
      }
    }
  }

  private placeShowcaseCamera(timeSec: number): void {
    const pos = this.playerRacer.vehicle.body.position;
    const angle = timeSec * 0.24 + 0.65;
    const dist = 6.2;
    this.camera.position.set(
      pos.x + Math.sin(angle) * dist,
      pos.y + 1.45 + Math.sin(timeSec * 0.4) * 0.15,
      pos.z + Math.cos(angle) * dist
    );
    this.camera.lookAt(pos.x, pos.y + 0.35, pos.z);
    if (this.camera.fov !== 54) {
      this.camera.fov = 54;
      this.camera.updateProjectionMatrix();
    }
  }

  private placeCountdownCamera(progress01: number): void {
    const pos = this.playerRacer.vehicle.body.position;
    const bodyQ = this.playerRacer.vehicle.body.quaternion;
    this._q1.set(bodyQ.x, bodyQ.y, bodyQ.z, bodyQ.w);
    const fwd = this._v1.set(0, 0, 1).applyQuaternion(this._q1);
    const right = this._v2.set(-1, 0, 0).applyQuaternion(this._q1);

    const eased = THREE.MathUtils.smoothstep(progress01, 0, 1);
    const angle = THREE.MathUtils.lerp(Math.PI * 0.62, Math.PI, eased);
    const dist = THREE.MathUtils.lerp(5.8, 6.8, eased);
    const height = THREE.MathUtils.lerp(1.45, 2.35, eased);

    this.camera.position
      .set(pos.x, pos.y, pos.z)
      .addScaledVector(fwd, Math.cos(angle) * dist)
      .addScaledVector(right, Math.sin(angle) * dist);
    this.camera.position.y += height;

    this.camPosSmooth.copy(this.camera.position);
    this.camLookSmooth.set(pos.x, pos.y + 0.65, pos.z);
    this.camera.lookAt(this.camLookSmooth);

    this.camera.fov = THREE.MathUtils.lerp(55, 62, eased);
    this.camera.updateProjectionMatrix();
  }

  private updateRacingCamera(dt: number): void {
    const v = this.playerRacer.vehicle;
    const body = v.body;
    this._q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    const fwd = this._v1.set(0, 0, 1).applyQuaternion(this._q1);
    const right = this._v2.set(-1, 0, 0).applyQuaternion(this._q1);
    const carPos = this._v3.set(body.position.x, body.position.y, body.position.z);

    // Dynamic FOV widening from 62° to 82° as speed increases / Nitro active
    const speedFrac = THREE.MathUtils.clamp(v.speedKmh / 310, 0, 1);
    let targetFov = 62 + speedFrac * 15 + (v.isNitroActive ? 5 : 0);
    targetFov = Math.min(82, targetFov);

    if (this.cameraMode === 'hood') {
      this.camera.position
        .copy(carPos)
        .addScaledVector(fwd, 0.72)
        .add(new THREE.Vector3(0, 0.92, 0));
      this._v4.copy(carPos).addScaledVector(fwd, 28).add(new THREE.Vector3(0, 0.35, 0));
      this.camera.lookAt(this._v4);
    } else if (this.cameraMode === 'action') {
      const driftSwing = v.isDrifting ? v.signedSlip * 3.1 : 0;
      this._v4
        .copy(carPos)
        .addScaledVector(fwd, -5.6)
        .addScaledVector(right, driftSwing)
        .add(new THREE.Vector3(0, 1.9, 0));
      this.camPosSmooth.lerp(this._v4, 1 - Math.exp(-10 * dt));
      this.camera.position.copy(this.camPosSmooth);

      this._v4.copy(carPos).addScaledVector(fwd, 9.0).add(new THREE.Vector3(0, 0.65, 0));
      this.camLookSmooth.lerp(this._v4, 1 - Math.exp(-12 * dt));
      this.camera.lookAt(this.camLookSmooth);
    } else {
      const driftSwingOutward = v.isDrifting ? v.signedSlip * 2.45 : v.steerSmoothed * -1.1;
      const dist = v.isNitroActive ? 6.4 : 6.85;
      this._v4
        .copy(carPos)
        .addScaledVector(fwd, -dist)
        .addScaledVector(right, driftSwingOutward)
        .add(new THREE.Vector3(0, 2.32, 0));

      this.camPosSmooth.lerp(this._v4, 1 - Math.exp(-9.5 * dt));
      this.camera.position.copy(this.camPosSmooth);

      this._v4
        .copy(carPos)
        .addScaledVector(fwd, 10.5)
        .addScaledVector(right, v.isDrifting ? v.signedSlip * -0.75 : 0)
        .add(new THREE.Vector3(0, 0.78, 0));
      this.camLookSmooth.lerp(this._v4, 1 - Math.exp(-13 * dt));
      this.camera.lookAt(this.camLookSmooth);
    }

    const nitroShake = v.isNitroActive ? 0.05 : 0;
    const totalShake = nitroShake + this.camShake * 0.22;
    if (totalShake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * totalShake;
      this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.7;
    }

    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7.0, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private placeFinishCamera(dt: number): void {
    const pos = this.playerRacer.vehicle.body.position;
    const angle = this.elapsedSec * 0.65;
    this._v4.set(pos.x + Math.sin(angle) * 6.8, pos.y + 2.1, pos.z + Math.cos(angle) * 6.8);
    this.camPosSmooth.lerp(this._v4, 1 - Math.exp(-5 * dt));
    this.camera.position.copy(this.camPosSmooth);
    this.camera.lookAt(pos.x, pos.y + 0.5, pos.z);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 58, 5, dt);
    this.camera.updateProjectionMatrix();
  }

  private emitTelemetry(force: boolean, gamepadConnected = false): void {
    void force;
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });

    const playerRank = sorted.findIndex((r) => r.isPlayer) + 1;
    const pv = this.playerRacer.vehicle;

    let wrongWay = false;
    if (this.phase === 'racing' && pv.speedKmh > 18) {
      const nearest = this.trackData.sampleAt(this.playerRacer.trackT);
      this._q1.set(pv.body.quaternion.x, pv.body.quaternion.y, pv.body.quaternion.z, pv.body.quaternion.w);
      this._v1.set(0, 0, 1).applyQuaternion(this._q1);
      if (this._v1.dot(nearest.tangent) < -0.45 && pv.signedSpeedMs > 2) {
        wrongWay = true;
      }
    }

    const racerDots = this.racers.map((r) => {
      const p = r.vehicle.body.position;
      const pt = this.trackData.worldToMinimap(p.x, p.z);
      return {
        id: r.id,
        x: pt.x,
        y: pt.y,
        isPlayer: r.isPlayer,
        color: r.color,
      };
    });

    const results: RacerResult[] = sorted.map((r, idx) => ({
      id: r.id,
      name: r.name,
      isPlayer: r.isPlayer,
      color: r.color,
      position: idx + 1,
      totalTimeMs: r.finishTimeMs ?? this.raceElapsedMs,
      bestLapMs: r.bestLapMs,
      finished: r.finished,
    }));

    const speedLinesIntensity =
      this.phase === 'racing'
        ? THREE.MathUtils.clamp(
            (pv.isNitroActive ? 0.58 : 0) + Math.max(0, (pv.speedKmh - 200) / 120) * 0.48,
            0,
            1
          )
        : 0;

    this.onTelemetry({
      phase: this.phase,
      speedKmh: Math.round(pv.speedKmh),
      gear: pv.gear,
      rpmNormalized: pv.rpmNormalized,
      nitro: pv.nitro,
      isNitroActive: pv.isNitroActive,
      isDrifting: pv.isDrifting,
      isAirborne: pv.isAirborne,
      driftScore: pv.driftScore,
      driftCombo: pv.driftCombo,
      driftProgress: pv.driftProgress,
      totalScore: pv.totalScore,
      airTimeMs: Math.round(pv.airTimeMs),
      positionRank: playerRank,
      totalRacers: this.racers.length,
      lap: Math.min(TOTAL_LAPS, Math.max(1, this.playerRacer.lap)),
      totalLaps: TOTAL_LAPS,
      currentLapMs:
        this.playerRacer.lap >= 1 ? Math.max(0, this.raceElapsedMs - this.playerRacer.lapStartTimeMs) : 0,
      bestLapMs: this.playerRacer.bestLapMs,
      lastLapMs: this.playerRacer.lastLapMs,
      personalRecordMs: this.personalRecordMs,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      cameraMode: this.cameraMode,
      racerDots,
      minimapPath: this.trackData.minimapPath,
      results,
      speedLinesIntensity,
      collisionFlash: this.collisionFlash,
      gamepadConnected,
      wrongWay,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.input.detach();
    this.audio.dispose();
    this.racers.forEach((r) => r.vehicle.dispose(this.physicsWorld));
    this.trackData.dispose();
    this.vfx.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

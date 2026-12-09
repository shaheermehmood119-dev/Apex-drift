import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { SupercarRig } from './carMesh';
import type { TrackSample } from './trackBuilder';

export interface VehicleControlInput {
  throttle: number; // 0..1
  brake: number;    // 0..1
  steer: number;    // -1 (right) .. +1 (left)
  drift: boolean;
  nitro: boolean;
}

export interface VehiclePhysicsInstance {
  id: string;
  body: CANNON.Body;
  vehicle: CANNON.RaycastVehicle;
  rig: SupercarRig;
  speedKmh: number;
  signedSpeedMs: number;
  gear: number;
  rpmNormalized: number;
  nitro: number;
  isNitroActive: boolean;
  isDrifting: boolean;
  slipAngleRad: number;
  signedSlip: number;
  isAirborne: boolean;
  airTimeMs: number;
  driftScore: number;
  driftCombo: number;
  driftProgress: number;
  totalScore: number;
  steerSmoothed: number;
  stepControl: (input: VehicleControlInput, dt: number, topSpeedMult?: number) => void;
  syncVisuals: (dt?: number) => void;
  resetToSample: (sample: TrackSample, lateralOffset?: number) => void;
  dispose: (world: CANNON.World) => void;
}

const _qChassis = new THREE.Quaternion();
const _qSteer = new THREE.Quaternion();
const _qHub = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _fwdWorld = new THREE.Vector3();
const _velWorld = new THREE.Vector3();
const _rightWorld = new THREE.Vector3();
const _chassisUp = new THREE.Vector3();
const _forceLocal = new CANNON.Vec3();
const _localVel = new CANNON.Vec3();

export function createVehiclePhysics(
  id: string,
  world: CANNON.World,
  rig: SupercarRig,
  chassisPhysMat: CANNON.Material,
  spawnSample: TrackSample,
  lateralOffset: number,
  isPlayer: boolean
): VehiclePhysicsInstance {
  const chassisBody = new CANNON.Body({
    mass: 1420,
    material: chassisPhysMat,
    linearDamping: 0.028,
    angularDamping: 0.38,
  });

  chassisBody.addShape(
    new CANNON.Box(new CANNON.Vec3(0.96, 0.32, 2.22)),
    new CANNON.Vec3(0, 0.14, 0)
  );
  chassisBody.addShape(
    new CANNON.Box(new CANNON.Vec3(0.74, 0.22, 1.02)),
    new CANNON.Vec3(0, 0.44, -0.15)
  );

  const vehicle = new CANNON.RaycastVehicle({
    chassisBody,
    indexRightAxis: 0,
    indexUpAxis: 1,
    indexForwardAxis: 2,
  });

  const wheelOptions = {
    radius: 0.38,
    directionLocal: new CANNON.Vec3(0, -1, 0),
    suspensionStiffness: 44,
    suspensionRestLength: 0.36,
    frictionSlip: 3.7,
    dampingRelaxation: 4.9,
    dampingCompression: 4.6,
    maxSuspensionForce: 145000,
    rollInfluence: 0.10,
    axleLocal: new CANNON.Vec3(-1, 0, 0),
    chassisConnectionPointLocal: new CANNON.Vec3(),
    maxSuspensionTravel: 0.28,
    customSlidingRotationalSpeed: -30,
    useCustomSlidingRotationalSpeed: true,
  };

  const wheelCoords: [number, number, number, boolean][] = [
    [0.90, -0.02, 1.38, true],
    [-0.90, -0.02, 1.38, true],
    [0.92, -0.02, -1.36, false],
    [-0.92, -0.02, -1.36, false],
  ];

  for (const [wx, wy, wz, isFront] of wheelCoords) {
    vehicle.addWheel({
      ...wheelOptions,
      isFrontWheel: isFront,
      chassisConnectionPointLocal: new CANNON.Vec3(wx, wy, wz),
    });
  }

  vehicle.addToWorld(world);

  let prevSignedSpeed = 0;
  let pitchSmoothed = 0;
  let rollSmoothed = 0;
  let driftComboTimer = 0;
  let airborneLatch = false;

  const instance: VehiclePhysicsInstance = {
    id,
    body: chassisBody,
    vehicle,
    rig,
    speedKmh: 0,
    signedSpeedMs: 0,
    gear: 1,
    rpmNormalized: 0.2,
    nitro: isPlayer ? 65 : 50,
    isNitroActive: false,
    isDrifting: false,
    slipAngleRad: 0,
    signedSlip: 0,
    isAirborne: false,
    airTimeMs: 0,
    driftScore: 0,
    driftCombo: 1.0,
    driftProgress: 0,
    totalScore: 0,
    steerSmoothed: 0,

    resetToSample: (sample: TrackSample, lat = lateralOffset) => {
      const spawnPos = sample.position
        .clone()
        .addScaledVector(sample.right, lat)
        .addScaledVector(sample.up, 0.56);
      const m = new THREE.Matrix4().makeBasis(sample.right, sample.up, sample.tangent);
      const q = new THREE.Quaternion().setFromRotationMatrix(m);

      chassisBody.position.set(spawnPos.x, spawnPos.y, spawnPos.z);
      chassisBody.quaternion.set(q.x, q.y, q.z, q.w);
      chassisBody.velocity.set(0, 0, 0);
      chassisBody.angularVelocity.set(0, 0, 0);
      airborneLatch = false;
      instance.isAirborne = false;
      instance.airTimeMs = 0;
      for (let i = 0; i < 4; i++) {
        vehicle.applyEngineForce(0, i);
        vehicle.setBrake(0, i);
        vehicle.setSteeringValue(0, i);
      }
      instance.syncVisuals(0.016);
    },

    stepControl: (input: VehicleControlInput, dt: number, topSpeedMult = 1.0) => {
      _qChassis.set(
        chassisBody.quaternion.x,
        chassisBody.quaternion.y,
        chassisBody.quaternion.z,
        chassisBody.quaternion.w
      );
      _fwdWorld.set(0, 0, 1).applyQuaternion(_qChassis);
      _rightWorld.set(-1, 0, 0).applyQuaternion(_qChassis);
      _chassisUp.set(0, 1, 0).applyQuaternion(_qChassis);
      _velWorld.set(chassisBody.velocity.x, chassisBody.velocity.y, chassisBody.velocity.z);

      const speedMs = _velWorld.length();
      const signedSpeedMs = _velWorld.dot(_fwdWorld);
      const speedKmh = speedMs * 3.6;

      instance.speedKmh = speedKmh;
      instance.signedSpeedMs = signedSpeedMs;

      // Ground contact check (Airborne only when all 4 wheels off road AND speed > 40 KM/H AND upward velocity)
      let groundWheels = 0;
      for (let i = 0; i < 4; i++) {
        if (vehicle.wheelInfos[i].isInContact) groundWheels++;
      }
      const grounded = groundWheels > 0;

      if (grounded || speedKmh <= 40) {
        airborneLatch = false;
        instance.isAirborne = false;
        instance.airTimeMs = 0;
      } else {
        if (!airborneLatch && chassisBody.velocity.y > 1.25) {
          airborneLatch = true;
        }
        if (airborneLatch) {
          instance.isAirborne = true;
          instance.airTimeMs += dt * 1000;
        } else {
          instance.isAirborne = false;
          instance.airTimeMs = 0;
        }
      }

      if (!grounded) {
        chassisBody.angularVelocity.x += _fwdWorld.y * 0.45 * dt;
        chassisBody.angularVelocity.z -= _rightWorld.y * 1.15 * dt;
        chassisBody.angularVelocity.scale(0.97, chassisBody.angularVelocity);
      }

      const lateralSpeed = _velWorld.dot(_rightWorld);
      const slipAngle = speedMs > 4 ? Math.atan2(Math.abs(lateralSpeed), Math.max(Math.abs(signedSpeedMs), 2)) : 0;
      instance.slipAngleRad = slipAngle;
      instance.signedSlip = speedMs > 5 ? THREE.MathUtils.clamp(lateralSpeed / Math.max(speedMs, 1), -1, 1) : 0;

      // Confirmed Phase 1 Rule: Holding Brake/Drift (=) or Drift (Space) while moving at speed ALWAYS initiates power-slide drift!
      const driftButtonHeld = input.drift || (input.brake > 0.1 && speedKmh > 28);
      const wantDrift = driftButtonHeld && speedKmh > 26 && grounded;
      instance.isDrifting = wantDrift || (grounded && slipAngle > 0.20 && speedKmh > 40);

      // Nitro activation & Drift Charge
      const canNitro = input.nitro && instance.nitro > 1.5;
      instance.isNitroActive = canNitro;
      if (canNitro) {
        instance.nitro = Math.max(0, instance.nitro - dt * 19);
      }

      if (instance.isDrifting) {
        const chargeRate = 22 + Math.min(24, slipAngle * 42);
        if (!canNitro) {
          instance.nitro = Math.min(100, instance.nitro + chargeRate * dt);
        }
        driftComboTimer = 1.65;
        const pointsDelta = speedKmh * (0.35 + slipAngle * 1.8) * dt * 12;
        instance.driftScore += Math.round(pointsDelta);
        instance.driftCombo = Math.min(5.0, Math.round((1.0 + Math.floor(instance.driftScore / 700) * 0.5) * 10) / 10);
        instance.driftProgress = 1.0;
      } else {
        if (!canNitro) {
          instance.nitro = Math.min(100, instance.nitro + (speedKmh > 120 ? 1.8 : 0.6) * dt);
        }
        if (driftComboTimer > 0) {
          driftComboTimer = Math.max(0, driftComboTimer - dt);
          instance.driftProgress = driftComboTimer / 1.65;
          if (driftComboTimer === 0 && instance.driftScore > 0) {
            instance.totalScore += Math.round(instance.driftScore * instance.driftCombo);
            instance.driftScore = 0;
            instance.driftCombo = 1.0;
          }
        } else {
          instance.driftProgress = 0;
        }
      }

      // Progressive speed-sensitive steering interpolation + crisp auto-center
      const speedFactor = THREE.MathUtils.clamp(speedKmh / 290, 0, 1);
      const maxSteer = THREE.MathUtils.lerp(0.46, 0.16, speedFactor) * (wantDrift ? 1.18 : 1.0);
      let targetSteer = input.steer * maxSteer;

      // Subtle counter-steer stabilization when sliding without active thumb input
      if (instance.isDrifting && Math.abs(instance.signedSlip) > 0.14 && Math.abs(input.steer) < 0.18) {
        targetSteer = THREE.MathUtils.clamp(instance.signedSlip * -0.4, -0.34, 0.34);
      }

      const steerRate = Math.abs(input.steer) > 0.05 ? 10.5 : 16.5;
      instance.steerSmoothed = THREE.MathUtils.damp(instance.steerSmoothed, targetSteer, steerRate, dt);
      vehicle.setSteeringValue(instance.steerSmoothed, 0);
      vehicle.setSteeringValue(instance.steerSmoothed, 1);

      // Dynamic Tire Grip (Controlled power-slide when drifting)
      const frontFriction = wantDrift ? 4.55 : 4.0;
      const rearFriction = wantDrift ? 1.28 : 3.8;
      vehicle.wheelInfos[0].frictionSlip = frontFriction;
      vehicle.wheelInfos[1].frictionSlip = frontFriction;
      vehicle.wheelInfos[2].frictionSlip = rearFriction;
      vehicle.wheelInfos[3].frictionSlip = rearFriction;

      if (wantDrift && grounded) {
        const steerDrive = Math.abs(input.steer) > 0.05 ? input.steer : Math.sign(instance.signedSlip || 1) * 0.35;
        const yawTorque = steerDrive * 3400 * THREE.MathUtils.clamp(speedKmh / 90, 0.32, 1.15);
        chassisBody.torque.y += yawTorque;
      }

      // Engine Force, Braking & Top Speed Cap (up to 326 KM/H with Nitro!)
      const baseTopKmh = (canNitro ? 326 : 272) * topSpeedMult;
      const overSpeed = speedKmh > baseTopKmh;
      const enginePower = canNitro ? 6500 : 5150;
      let engineForce = 0;
      let brakeForce = 0;

      if (input.throttle > 0.05) {
        if (signedSpeedMs < -2.5) {
          brakeForce = 98;
        } else if (!overSpeed) {
          const torqueCurve = 1.0 - 0.32 * THREE.MathUtils.clamp(speedKmh / baseTopKmh, 0, 1);
          engineForce = input.throttle * enginePower * torqueCurve;
        }
      }

      // Braking: at high speed when drifting keep momentum controllable; at low/zero speed brake & reverse cleanly
      if (input.brake > 0.05) {
        if (wantDrift) {
          brakeForce = input.throttle > 0.1 ? 18 : 36;
        } else if (signedSpeedMs > 2.2) {
          brakeForce = input.brake * 120;
          engineForce = 0;
        } else if (speedKmh < 75) {
          engineForce = -input.brake * 2900;
        }
      }

      vehicle.applyEngineForce(engineForce * 0.35, 0);
      vehicle.applyEngineForce(engineForce * 0.35, 1);
      vehicle.applyEngineForce(engineForce * 0.72, 2);
      vehicle.applyEngineForce(engineForce * 0.72, 3);

      for (let i = 0; i < 4; i++) {
        vehicle.setBrake(brakeForce, i);
      }

      if (canNitro && speedKmh < baseTopKmh) {
        const thrust = grounded ? 11200 : 4500;
        _forceLocal.set(0, 0, thrust);
        chassisBody.applyLocalForce(_forceLocal, new CANNON.Vec3(0, 0, 0));
      }

      if (grounded && speedMs > 18) {
        const downforce = -Math.min(5200, speedMs * speedMs * 1.18);
        _forceLocal.set(0, downforce, 0);
        chassisBody.applyLocalForce(_forceLocal, new CANNON.Vec3(0, 0, 0));
      }

      if (grounded && !wantDrift && speedMs > 12) {
        chassisBody.quaternion.inverse().vmult(chassisBody.velocity, _localVel);
        const dampLat = -_localVel.x * 1850;
        _forceLocal.set(dampLat, 0, 0);
        chassisBody.applyLocalForce(_forceLocal, new CANNON.Vec3(0, 0, 0));
      }

      if (_chassisUp.y < 0.25 && speedMs < 3.5) {
        chassisBody.angularVelocity.z += 3.5 * dt;
      }

      // Weight Transfer Pitch & Body Roll
      const longAccel = (signedSpeedMs - prevSignedSpeed) / Math.max(dt, 0.008);
      prevSignedSpeed = signedSpeedMs;
      const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0022 - (canNitro ? 0.02 : 0), -0.052, 0.052);
      const targetRoll = THREE.MathUtils.clamp(
        (-instance.steerSmoothed * (speedKmh / 160) * 0.07) + instance.signedSlip * 0.042,
        -0.06,
        0.06
      );
      pitchSmoothed = THREE.MathUtils.damp(pitchSmoothed, targetPitch, 9, dt);
      rollSmoothed = THREE.MathUtils.damp(rollSmoothed, targetRoll, 9, dt);
      rig.setBodyAttitude(pitchSmoothed, rollSmoothed);

      // 7-Speed Dual-Clutch Gearbox (Gears 1 to 7 + Reverse 0)
      const gearThresholds = [0, 44, 88, 134, 180, 226, 272, 330];
      let gear = 1;
      for (let g = 1; g <= 7; g++) {
        if (speedKmh >= gearThresholds[g - 1]) gear = g;
      }
      if (signedSpeedMs < -1.0) gear = 0;
      instance.gear = gear;

      if (gear === 0) {
        instance.rpmNormalized = THREE.MathUtils.clamp(0.25 + (speedKmh / 70) * 0.65, 0.2, 0.95);
      } else {
        const low = gearThresholds[gear - 1];
        const high = gearThresholds[gear];
        const frac = THREE.MathUtils.clamp((speedKmh - low) / (high - low), 0, 1);
        instance.rpmNormalized = THREE.MathUtils.clamp(0.28 + frac * 0.68 + input.throttle * 0.08, 0.18, 0.99);
      }

      rig.setBraking(input.brake > 0.08 && signedSpeedMs > 0.5);
      rig.setNitroVisual(canNitro);
    },

    syncVisuals: () => {
      rig.root.position.set(
        chassisBody.position.x,
        chassisBody.position.y,
        chassisBody.position.z
      );
      rig.root.quaternion.set(
        chassisBody.quaternion.x,
        chassisBody.quaternion.y,
        chassisBody.quaternion.z,
        chassisBody.quaternion.w
      );

      _qChassis.copy(rig.root.quaternion);

      for (let i = 0; i < 4; i++) {
        vehicle.updateWheelTransform(i);
        const wInfo = vehicle.wheelInfos[i];
        const hub = rig.wheelHubs[i];
        const spin = rig.wheelSpins[i];

        hub.position.set(
          wInfo.worldTransform.position.x,
          wInfo.worldTransform.position.y,
          wInfo.worldTransform.position.z
        );

        _qSteer.setFromAxisAngle(_upAxis, wInfo.steering);
        _qHub.copy(_qChassis).multiply(_qSteer);
        hub.quaternion.copy(_qHub);

        spin.rotation.x = -wInfo.rotation;
      }
    },

    dispose: (w: CANNON.World) => {
      vehicle.removeFromWorld(w);
      rig.dispose();
    },
  };

  instance.resetToSample(spawnSample, lateralOffset);
  return instance;
}

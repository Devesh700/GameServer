import * as CANNON from 'cannon-es';
import { VEHICLE_PHYSICS, type VehiclePhysicsConfig } from '@gamehub/shared';
import type { GameSettings } from '../settings';
import type { UnifiedInput } from '../input/InputManager';

export const FIXED_PHYSICS_DT = 1 / 60;

export interface CarSpec {
  id: 'sports' | 'sedan' | 'suv' | 'police';
  name: string;
  massKg: number;
  powerScale: number;
  gripScale: number;
  maxSpeedScale: number;
  suspensionStiffness: number;
  suspensionRestLength: number;
  cgOffsetY: number;
}

export const CAR_SPECS: Record<CarSpec['id'], CarSpec> = {
  sports: {
    id: 'sports',
    name: 'Apex GT Coupe',
    massKg: 1320,
    powerScale: 1.05,
    gripScale: 1.05,
    maxSpeedScale: 1.04,
    suspensionStiffness: 42,
    suspensionRestLength: 0.36,
    cgOffsetY: -0.22
  },
  sedan: {
    id: 'sedan',
    name: 'Strada RS Sedan',
    massKg: 1480,
    powerScale: 0.96,
    gripScale: 1.0,
    maxSpeedScale: 0.97,
    suspensionStiffness: 36,
    suspensionRestLength: 0.4,
    cgOffsetY: -0.18
  },
  suv: {
    id: 'suv',
    name: 'Terra V8 SUV',
    massKg: 2150,
    powerScale: 1.08,
    gripScale: 0.92,
    maxSpeedScale: 0.92,
    suspensionStiffness: 30,
    suspensionRestLength: 0.48,
    cgOffsetY: -0.1
  },
  police: {
    id: 'police',
    name: 'Interceptor Cruiser',
    massKg: 1680,
    powerScale: 1.12,
    gripScale: 1.03,
    maxSpeedScale: 1.06,
    suspensionStiffness: 40,
    suspensionRestLength: 0.4,
    cgOffsetY: -0.18
  }
};

export interface PhysicsStepOutput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  steerAngle: number;
  wheelSpinAngle: number;
  suspensionCompressions: [number, number, number, number];
  pitchRad: number;
  rollRad: number;
  slipAngleRad: number;
  slipRatio: number;
  isDrifting: boolean;
  driftCharge: number;
  boostFuel: number;
  isBoosting: boolean;
  absActive: boolean;
  tcsActive: boolean;
  escActive: boolean;
}

export class VehiclePhysicsEngine {
  readonly world: CANNON.World;
  readonly chassisBody: CANNON.Body;
  readonly vehicle: CANNON.RaycastVehicle;
  private groundBody: CANNON.Body;

  private spec: CarSpec;
  private cfg: VehiclePhysicsConfig;
  private settings: GameSettings;

  private accumulator = 0;
  private wetness = 0; // 0 = dry, 1 = heavy rain
  private onTrack = true;

  // Kinematic & assist state synchronized with Cannon body
  private posX = 0;
  private posY = 0;
  private vx = 0;
  private vy = 0;
  private angle = 0;
  private steerSmoothed = 0;
  private currentWheelSteerRad = 0;
  private wheelSpinAngle = 0;
  private boostFuel = 100;
  private isDrifting = false;
  private driftCharge = 0;
  private miniTurboRemaining = 0;
  private pitchRad = 0;
  private rollRad = 0;
  private slipAngleRad = 0;
  private slipRatio = 0;
  private absActive = false;
  private tcsActive = false;
  private escActive = false;
  private suspensionCompressions: [number, number, number, number] = [0, 0, 0, 0];

  constructor(
    specId: CarSpec['id'] = 'sports',
    settings: GameSettings,
    cfg: VehiclePhysicsConfig = VEHICLE_PHYSICS['car-race']
  ) {
    this.spec = CAR_SPECS[specId];
    this.settings = settings;
    this.cfg = cfg;

    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.81, 0)
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);

    // Flat ground plane for RaycastVehicle suspension rays
    this.groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane()
    });
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);

    // Chassis rigid body with real mass & lowered center of gravity
    const chassisShape = new CANNON.Box(new CANNON.Vec3(1.05, 0.42, 2.25));
    this.chassisBody = new CANNON.Body({
      mass: this.spec.massKg,
      linearDamping: 0.05,
      angularDamping: 0.35
    });
    this.chassisBody.addShape(
      chassisShape,
      new CANNON.Vec3(0, -this.spec.cgOffsetY, 0)
    );
    this.chassisBody.position.set(0, 0.8, 0);
    this.world.addBody(this.chassisBody);

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2
    });

    const wheelOptions = {
      radius: 0.42,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: this.spec.suspensionStiffness,
      suspensionRestLength: this.spec.suspensionRestLength,
      frictionSlip: 2.6 * this.spec.gripScale,
      dampingRelaxation: 2.6,
      dampingCompression: 4.2,
      maxSuspensionForce: 100000,
      rollInfluence: 0.08,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(0, 0, 0),
      maxSuspensionTravel: 0.25,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true
    };

    const halfW = 0.95;
    const frontZ = 1.45;
    const rearZ = -1.45;
    const connY = 0.1;

    // 0: FL, 1: FR, 2: RL, 3: RR
    const points = [
      new CANNON.Vec3(-halfW, connY, frontZ),
      new CANNON.Vec3(halfW, connY, frontZ),
      new CANNON.Vec3(-halfW, connY, rearZ),
      new CANNON.Vec3(halfW, connY, rearZ)
    ];

    for (const p of points) {
      this.vehicle.addWheel({
        ...wheelOptions,
        chassisConnectionPointLocal: p
      });
    }
    this.vehicle.addToWorld(this.world);
  }

  setSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  setSurfaceState(onTrack: boolean, wetness = 0): void {
    this.onTrack = onTrack;
    this.wetness = Math.max(0, Math.min(1, wetness));
  }

  resetPose(x: number, y: number, angle: number, speed = 0): void {
    this.posX = x;
    this.posY = y;
    this.angle = angle;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.steerSmoothed = 0;
    this.isDrifting = false;
    this.driftCharge = 0;
    this.miniTurboRemaining = 0;
    this.chassisBody.position.set(0, 0.8, 0);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
  }

  setPositionVelocity(x: number, y: number, vx: number, vy: number, angle: number): void {
    this.posX = x;
    this.posY = y;
    this.vx = vx;
    this.vy = vy;
    this.angle = angle;
  }

  addBoostFuel(amount: number): void {
    this.boostFuel = Math.min(100, this.boostFuel + amount);
  }

  getBoostFuel(): number {
    return this.boostFuel;
  }

  step(frameDt: number, input: UnifiedInput): PhysicsStepOutput {
    const clampedDt = Math.min(Math.max(frameDt, 0), 0.05);
    this.accumulator += clampedDt;

    while (this.accumulator >= FIXED_PHYSICS_DT) {
      this.fixedStep(FIXED_PHYSICS_DT, input);
      this.accumulator -= FIXED_PHYSICS_DT;
    }

    const forwardSpeed =
      this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);

    return {
      x: this.posX,
      y: this.posY,
      vx: this.vx,
      vy: this.vy,
      angle: this.angle,
      speed: forwardSpeed,
      steerAngle: this.currentWheelSteerRad,
      wheelSpinAngle: this.wheelSpinAngle,
      suspensionCompressions: [...this.suspensionCompressions] as [
        number,
        number,
        number,
        number
      ],
      pitchRad: this.pitchRad,
      rollRad: this.rollRad,
      slipAngleRad: this.slipAngleRad,
      slipRatio: this.slipRatio,
      isDrifting: this.isDrifting,
      driftCharge: this.driftCharge,
      boostFuel: this.boostFuel,
      isBoosting: input.boost && input.throttle && this.boostFuel > 0,
      absActive: this.absActive,
      tcsActive: this.tcsActive,
      escActive: this.escActive
    };
  }

  private fixedStep(dt: number, input: UnifiedInput): void {
    const cfg = this.cfg;
    const maxSpeed = cfg.maxSpeed * this.spec.maxSpeedScale;

    // 1. Progressive steering buildup & speed-sensitive damping
    // At low speed: quick response; at high speed: higher damping for stability
    const speedNorm = Math.min(1, Math.hypot(this.vx, this.vy) / maxSpeed);
    const dampFactor = 1 - speedNorm * 0.32;
    const rampRate =
      (Math.abs(input.steer) < 0.05 ? cfg.steerRampRate * 1.5 : cfg.steerRampRate) *
      dampFactor;
    const steerDelta = input.steer - this.steerSmoothed;
    const maxStep = Math.max(2.5, rampRate) * dt;
    if (Math.abs(steerDelta) <= maxStep) {
      this.steerSmoothed = input.steer;
    } else {
      this.steerSmoothed += Math.sign(steerDelta) * maxStep;
    }

    // 2. Decompose world velocity into vehicle forward & lateral vectors
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const rx = -fy;
    const ry = fx;

    let forwardSpeed = this.vx * fx + this.vy * fy;
    let lateralSpeed = this.vx * rx + this.vy * ry;
    const prevForwardSpeed = forwardSpeed;

    // Slip angle & slip ratio
    const speedMag = Math.hypot(forwardSpeed, lateralSpeed);
    this.slipAngleRad =
      speedMag > 6 ? Math.atan2(lateralSpeed, Math.abs(forwardSpeed)) : 0;

    // 3. Surface & tire grip (wet surface + off-track drop)
    const wetGripMult = 1 - this.wetness * 0.34;
    const surfaceMult = (this.onTrack ? 1 : cfg.offTrackMultiplier) * wetGripMult;
    const slipGripDrop = 1 / (1 + Math.pow(Math.abs(this.slipAngleRad) * 2.1, 2) * 0.45);
    const effectiveGrip = this.spec.gripScale * surfaceMult * slipGripDrop;

    // 4. Drift & Mini-Turbo (only charges under throttle; never spikes speed while braking)
    const wantsDrift =
      Boolean(input.drift) || (input.brake && Math.abs(this.steerSmoothed) > 0.16);
    const canDrift =
      wantsDrift &&
      input.throttle &&
      !input.brake &&
      forwardSpeed >= maxSpeed * 0.34 &&
      (Math.abs(this.steerSmoothed) > 0.14 || this.isDrifting);

    if (canDrift) {
      this.isDrifting = true;
      this.driftCharge = Math.min(100, this.driftCharge + 55 * dt);
      this.boostFuel = Math.min(100, this.boostFuel + cfg.driftNitroGainPerSec * dt);
    } else if (this.isDrifting) {
      if (input.throttle && !input.brake && this.driftCharge >= cfg.miniTurboThreshold) {
        this.miniTurboRemaining = 0.75;
      }
      this.isDrifting = false;
      this.driftCharge = 0;
    }

    if (this.miniTurboRemaining > 0) {
      this.miniTurboRemaining = Math.max(0, this.miniTurboRemaining - dt);
    }

    // 5. Boost fuel
    const isBoosting = input.boost && input.throttle && this.boostFuel > 0;
    if (isBoosting) {
      this.boostFuel = Math.max(0, this.boostFuel - cfg.boostDrainPerSec * dt);
    } else if (!this.isDrifting) {
      this.boostFuel = Math.min(100, this.boostFuel + cfg.boostRegenPerSec * dt);
    }

    const boostMult = Math.max(
      isBoosting ? cfg.boostMultiplier : 1,
      this.miniTurboRemaining > 0 && input.throttle ? cfg.miniTurboBoostMultiplier : 1
    );
    const driftSpeedMult =
      this.isDrifting && boostMult === 1 ? cfg.driftSpeedRetention : 1;
    // Off-road slows max speed to offTrackMultiplier (never stops the vehicle)
    const offRoadSpeedFactor = this.onTrack ? 1 : Math.max(0.55, cfg.offTrackMultiplier);
    const effectiveMaxSpeed =
      maxSpeed * offRoadSpeedFactor * boostMult * driftSpeedMult;

    // 6. Longitudinal forces: engine torque, TCS, ABS braking, aero drag, rolling resistance
    this.tcsActive = false;
    this.absActive = false;
    this.escActive = false;

    const speedRatio = Math.min(1.3, Math.abs(forwardSpeed) / maxSpeed);
    const torqueCurve = 1.28 - 0.52 * Math.min(1, speedRatio);
    let driveForce = 0;

    if (input.throttle) {
      let rawDrive = cfg.acceleration * this.spec.powerScale * torqueCurve * boostMult;
      // TCS: modulate excess wheelspin on wet/off-track or hard launch
      const tractionLimit = cfg.acceleration * 1.18 * effectiveGrip;
      if (this.settings.tcs && rawDrive > tractionLimit && !this.isDrifting) {
        rawDrive = tractionLimit;
        this.tcsActive = true;
      }
      driveForce += rawDrive;
      this.slipRatio = Math.max(0, (rawDrive - tractionLimit) / Math.max(1, tractionLimit));
    } else {
      this.slipRatio = 0;
    }

    if (input.brake) {
      if (forwardSpeed > 6) {
        // ABS pulses brake pressure at peak grip instead of locking wheels
        const brakePower = this.settings.abs
          ? cfg.brakeDeceleration * Math.min(1.05, effectiveGrip)
          : cfg.brakeDeceleration * 0.85 * effectiveGrip;
        if (this.settings.abs && Math.abs(this.steerSmoothed) > 0.25) {
          this.absActive = true;
        }
        driveForce -= brakePower;
      } else {
        driveForce -= cfg.acceleration * 0.65;
      }
    }

    // Quadratic aero drag + rolling resistance
    const aeroDrag =
      cfg.aeroDragCoeff * forwardSpeed * Math.abs(forwardSpeed);
    const rolling =
      Math.abs(forwardSpeed) > 1
        ? Math.sign(forwardSpeed) * cfg.rollingResistance
        : 0;

    forwardSpeed += (driveForce - aeroDrag - rolling) * dt;
    // Smoothly cap to effectiveMaxSpeed (gradual drag off-road instead of abrupt stop)
    if (forwardSpeed > effectiveMaxSpeed) {
      forwardSpeed = Math.max(
        effectiveMaxSpeed,
        forwardSpeed - cfg.friction * 1.4 * dt
      );
    }
    forwardSpeed = Math.max(-cfg.reverseMaxSpeed, forwardSpeed);

    if (!input.throttle && !input.brake && Math.abs(forwardSpeed) < 3) {
      forwardSpeed = 0;
    }

    // 7. Weight transfer (longitudinal accel/brake -> pitch & front/rear grip balance)
    const longAccel = (forwardSpeed - prevForwardSpeed) / dt;
    const targetPitch = Math.max(
      -0.065,
      Math.min(0.065, -longAccel * 0.00018 * cfg.weightTransferCoeff * 2.4)
    );
    this.pitchRad += (targetPitch - this.pitchRad) * Math.min(1, 10 * dt);

    // Braking shifts weight forward (more front grip -> oversteer tendency); accel shifts rear (understeer)
    const frontWeightBias = Math.max(
      -0.25,
      Math.min(0.25, -longAccel * 0.00055 * cfg.weightTransferCoeff)
    );

    // 8. Bicycle / Ackermann steering with realistic low-speed lock & high-speed stability
    // Max front wheel lock: 0.56 rad (~32 deg) at low speed, tapering to 0.22 rad (~12.6 deg) at top speed
    const maxLockRad = 0.56 - speedRatio * 0.34;
    const wheelSteerRad =
      this.steerSmoothed *
      Math.max(0.2, maxLockRad) *
      (this.isDrifting ? cfg.driftTurnMultiplier : 1);
    this.currentWheelSteerRad = wheelSteerRad;

    if (Math.abs(forwardSpeed) > 2.5) {
      const lowSpeedBoost = Math.min(1, Math.abs(forwardSpeed) / 38);
      const ackermannYaw =
        (forwardSpeed / cfg.wheelbase) * Math.tan(wheelSteerRad);
      const weightBalance = 1 + frontWeightBias * 0.55;
      const brakeSteerAuthority =
        input.brake && !this.settings.abs && !this.isDrifting ? 0.65 : 1.0;

      this.angle +=
        ackermannYaw *
        lowSpeedBoost *
        weightBalance *
        brakeSteerAuthority *
        dt;
    }

    // 9. Lateral grip + ESC stability control
    let latGrip = this.isDrifting ? cfg.driftLateralGrip : cfg.lateralGrip;
    latGrip *= effectiveGrip;
    if (
      this.settings.esc &&
      !this.isDrifting &&
      Math.abs(this.slipAngleRad) > 0.14
    ) {
      latGrip *= 1.38;
      this.escActive = true;
    }

    lateralSpeed *= Math.exp(-latGrip * dt);

    // Reconstruct world velocity
    const nfx = Math.cos(this.angle);
    const nfy = Math.sin(this.angle);
    const nrx = -nfy;
    const nry = nfx;

    this.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    this.vy = nfy * forwardSpeed + nry * lateralSpeed;
    this.posX += this.vx * dt;
    this.posY += this.vy * dt;

    // Roll & per-wheel suspension compression driven by weight transfer + Cannon step
    const latAccelApprox = lateralSpeed * 3.5 + this.steerSmoothed * forwardSpeed * 0.35;
    const targetRoll = Math.max(
      -0.09,
      Math.min(0.09, latAccelApprox * 0.00055)
    );
    this.rollRad += (targetRoll - this.rollRad) * Math.min(1, 10 * dt);

    const pitchComp = this.pitchRad * 1.4;
    const rollComp = this.rollRad * 1.4;
    this.suspensionCompressions = [
      Math.max(0, Math.min(1, 0.35 - pitchComp - rollComp)),
      Math.max(0, Math.min(1, 0.35 - pitchComp + rollComp)),
      Math.max(0, Math.min(1, 0.35 + pitchComp - rollComp)),
      Math.max(0, Math.min(1, 0.35 + pitchComp + rollComp))
    ];

    this.wheelSpinAngle += (forwardSpeed / 14) * dt;

    // Keep Cannon world & RaycastVehicle synchronized with wheel steering angle
    this.vehicle.setSteeringValue(this.currentWheelSteerRad, 0);
    this.vehicle.setSteeringValue(this.currentWheelSteerRad, 1);
    this.world.step(dt);
  }
}

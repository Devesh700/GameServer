import * as CANNON from 'cannon-es';
import * as THREE from 'three';

export interface DebrisSlot {
  active: boolean;
  ttl: number;
  body: CANNON.Body;
  mesh: THREE.Mesh;
}

const MAX_DEBRIS_POOL = 20;
const DEBRIS_TTL_SEC = 5.0;

export class DebrisPool {
  private readonly scene: THREE.Scene;
  private readonly world: CANNON.World;
  private readonly slots: DebrisSlot[] = [];
  private oldestIdx = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -140, 0)
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);

    const groundBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Plane(),
      material: new CANNON.Material('asphalt')
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);

    const fallbackGeo = new THREE.BoxGeometry(6, 2, 8);
    const fallbackMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.6,
      roughness: 0.4
    });

    for (let i = 0; i < MAX_DEBRIS_POOL; i++) {
      const body = new CANNON.Body({
        mass: 18,
        shape: new CANNON.Box(new CANNON.Vec3(3, 1.2, 4)),
        linearDamping: 0.18,
        angularDamping: 0.22
      });
      body.sleep();
      this.world.addBody(body);

      const mesh = new THREE.Mesh(fallbackGeo, fallbackMat);
      mesh.castShadow = true;
      mesh.visible = false;
      this.scene.add(mesh);

      this.slots.push({
        active: false,
        ttl: 0,
        body,
        mesh
      });
    }
  }

  spawn(
    sourceMesh: THREE.Mesh,
    worldPos: THREE.Vector3,
    worldQuat: THREE.Quaternion,
    vx: number,
    vz: number,
    impactForce: number
  ): void {
    let slot = this.slots.find((s) => !s.active);
    if (!slot) {
      slot = this.slots[this.oldestIdx];
      this.oldestIdx = (this.oldestIdx + 1) % MAX_DEBRIS_POOL;
    }

    slot.active = true;
    slot.ttl = DEBRIS_TTL_SEC;

    slot.mesh.geometry = sourceMesh.geometry;
    slot.mesh.material = sourceMesh.material;
    slot.mesh.scale.copy(sourceMesh.scale);
    slot.mesh.visible = true;

    slot.body.wakeUp();
    slot.body.position.set(worldPos.x, Math.max(2.5, worldPos.y), worldPos.z);
    slot.body.quaternion.set(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w);

    const launch = Math.min(180, Math.max(45, impactForce * 0.45));
    slot.body.velocity.set(
      vx * 0.45 + (Math.random() - 0.5) * launch,
      26 + Math.random() * (launch * 0.35),
      vz * 0.45 + (Math.random() - 0.5) * launch
    );
    slot.body.angularVelocity.set(
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 10
    );
  }

  update(dt: number): void {
    let anyActive = false;
    for (const slot of this.slots) {
      if (slot.active) {
        anyActive = true;
        break;
      }
    }
    if (!anyActive) return;

    this.world.step(1 / 60, dt, 2);

    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.ttl -= dt;
      if (slot.ttl <= 0) {
        slot.active = false;
        slot.mesh.visible = false;
        slot.body.sleep();
        continue;
      }
      slot.mesh.position.set(
        slot.body.position.x,
        slot.body.position.y,
        slot.body.position.z
      );
      slot.mesh.quaternion.set(
        slot.body.quaternion.x,
        slot.body.quaternion.y,
        slot.body.quaternion.z,
        slot.body.quaternion.w
      );
    }
  }

  dispose(): void {
    for (const slot of this.slots) {
      this.scene.remove(slot.mesh);
      this.world.removeBody(slot.body);
    }
    this.slots.length = 0;
  }
}

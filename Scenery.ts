
import * as THREE from 'three';
import { GAME_CONSTANTS } from './constants';
import { RoadPath } from './RoadPath';
import { MountainRoad } from './MountainRoad';

interface ScenicChunk {
  index: number;
  group: THREE.Group;
}

/**
 * Optimized mountain scenery.
 * Uses InstancedMesh to reduce draw calls while preserving the scenery layout.
 */
export class SceneryManager {
  public readonly scene: THREE.Scene;
  public readonly roadPath: RoadPath;
  public readonly mountainRoad: MountainRoad;

  private chunks = new Map<number, ScenicChunk>();

  private readonly chunkLength = GAME_CONSTANTS.SEGMENT_LENGTH;
  private readonly chunksAhead = GAME_CONSTANTS.ACTIVE_SEGMENTS + 2;
  private readonly chunksBehind = 2;

  private readonly sharedMaterials: THREE.Material[] = [];
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];

  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, maxAnisotropy = 8) {
    this.scene = scene;

    this.roadPath = new RoadPath({
      controlSpacing: 20,
      curveAmplitude: 28,
      curveWavelength: 720,
      elevationAmplitude: 8,
    });

    this.mountainRoad = new MountainRoad(this.roadPath, {
      roadWidth: GAME_CONSTANTS.HIGHWAY_WIDTH,
      shoulderWidth: 2.4,
      segmentLength: this.chunkLength,
      segmentsAhead: this.chunksAhead,
      segmentsBehind: this.chunksBehind,
      samplesPerSegment: 24,
      anisotropy: maxAnisotropy,
    });

    this.mountainRoad.addTo(scene);
    this.createSharedAssets();
    this.reset(0);
  }

  private createSharedAssets(): void {
    this.sharedMaterials.push(
      new THREE.MeshStandardMaterial({
        color: 0x66645d,
        roughness: 0.96,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x454a49,
        roughness: 1,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x173d2a,
        roughness: 0.95,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x28583a,
        roughness: 0.96,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x493322,
        roughness: 1,
      }),
      new THREE.MeshStandardMaterial({
        color: 0x38563a,
        roughness: 1,
      }),
    );

    this.sharedGeometries.push(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.ConeGeometry(1, 1, 7),
      new THREE.CylinderGeometry(0.12, 0.2, 2.4, 7),
      new THREE.BoxGeometry(1, 1, 1),
    );
  }

  private createInstancedMesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    matrices: THREE.Matrix4[],
    group: THREE.Group,
    castShadow = true,
    receiveShadow = false,
  ): void {
    if (matrices.length === 0) return;

    const mesh = new THREE.InstancedMesh(
      geometry,
      material,
      matrices.length,
    );

    mesh.count = matrices.length;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = true;

    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]!);
    }

    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }

  private makeMatrix(
    position: THREE.Vector3,
    rotation: THREE.Euler,
    scale: THREE.Vector3,
  ): THREE.Matrix4 {
    this.dummy.position.copy(position);
    this.dummy.rotation.copy(rotation);
    this.dummy.scale.copy(scale);
    this.dummy.updateMatrix();

    return this.dummy.matrix.clone();
  }

  private buildChunk(index: number): ScenicChunk {
    const group = new THREE.Group();

    const startS = index * this.chunkLength;

    const [
      rockMat,
      darkRockMat,
      pineMat,
      pineLightMat,
      trunkMat,
      grassMat,
    ] = this.sharedMaterials;

    const [
      rockGeo,
      pineGeo,
      trunkGeo,
      boxGeo,
    ] = this.sharedGeometries;

    const shelfMatrices: THREE.Matrix4[] = [];

    const rockMatrices: THREE.Matrix4[] = [];
    const darkRockMatrices: THREE.Matrix4[] = [];

    const pineMatrices: THREE.Matrix4[] = [];
    const pineLightMatrices: THREE.Matrix4[] = [];

    const trunkMatrices: THREE.Matrix4[] = [];
    const boulderMatrices: THREE.Matrix4[] = [];

    // Build scenery on both sides of the road.
    for (const side of [-1, 1]) {
      // Ground shelf.
      const shelfS = startS + this.chunkLength * 0.5;
      const shelfPosition = this.roadPath.toWorld(
        shelfS,
        side * 63,
        -1.4,
      );

      shelfMatrices.push(
        this.makeMatrix(
          shelfPosition,
          new THREE.Euler(0, this.roadPath.getYaw(shelfS), 0),
          new THREE.Vector3(95, 1.2, this.chunkLength + 8),
        ),
      );

      // Large rocks.
      for (let i = 0; i < 4; i++) {
        const s = startS + 10 + i * 19 + Math.random() * 7;
        const lateral = side * (31 + Math.random() * 34);
        const height = 15 + Math.random() * 35;

        const position = this.roadPath.toWorld(
          s,
          lateral,
          height * 0.34 - 1,
        );

        const rotation = new THREE.Euler(
          (Math.random() - 0.5) * 0.22,
          Math.random() * Math.PI,
          (Math.random() - 0.5) * 0.16,
        );

        const scale = new THREE.Vector3(
          18 + Math.random() * 25,
          height,
          13 + Math.random() * 20,
        );

        const matrix = this.makeMatrix(position, rotation, scale);

        if (Math.random() > 0.45) {
          rockMatrices.push(matrix);
        } else {
          darkRockMatrices.push(matrix);
        }
      }

      // Pine trees.
      for (let i = 0; i < 11; i++) {
        const s = startS + 4 + i * 7 + Math.random() * 4;
        const lateral = side * (13 + Math.random() * 30);

        const treePosition = this.roadPath.toWorld(
          s,
          lateral,
          0,
        );

        const treeScale = 0.75 + Math.random() * 1.35;
        const treeRotation = Math.random() * Math.PI * 2;

        const root = new THREE.Object3D();
        root.position.copy(treePosition);
        root.rotation.y = treeRotation;
        root.scale.setScalar(treeScale);
        root.updateMatrixWorld(true);

        const trunk = new THREE.Object3D();
        trunk.position.y = 1.1;
        trunk.updateMatrix();

        const crown = new THREE.Object3D();
        crown.position.y = 3.1;
        crown.scale.set(1.35, 3.3, 1.35);
        crown.updateMatrix();

        const trunkMatrix = new THREE.Matrix4()
          .multiplyMatrices(root.matrixWorld, trunk.matrix);

        const crownMatrix = new THREE.Matrix4()
          .multiplyMatrices(root.matrixWorld, crown.matrix);

        trunkMatrices.push(trunkMatrix);

        if (Math.random() > 0.5) {
          pineMatrices.push(crownMatrix);
        } else {
          pineLightMatrices.push(crownMatrix);
        }
      }

      // Small roadside boulders.
      for (let i = 0; i < 8; i++) {
        const s = startS + Math.random() * this.chunkLength;

        const position = this.roadPath.toWorld(
          s,
          side * (12 + Math.random() * 7),
          -0.15,
        );

        const size = 0.5 + Math.random() * 2.2;

        const rotation = new THREE.Euler(
          Math.random(),
          Math.random() * Math.PI,
          Math.random(),
        );

        const scale = new THREE.Vector3(
          size * 1.4,
          size,
          size,
        );

        boulderMatrices.push(
          this.makeMatrix(position, rotation, scale),
        );
      }
    }

    // Each group now uses only a small number of draw calls.
    this.createInstancedMesh(
      boxGeo!,
      grassMat!,
      shelfMatrices,
      group,
      false,
      true,
    );

    this.createInstancedMesh(
      rockGeo!,
      rockMat!,
      rockMatrices,
      group,
      true,
      true,
    );

    this.createInstancedMesh(
      rockGeo!,
      darkRockMat!,
      darkRockMatrices,
      group,
      true,
      true,
    );

    this.createInstancedMesh(
      trunkGeo!,
      trunkMat!,
      trunkMatrices,
      group,
      true,
      false,
    );

    this.createInstancedMesh(
      pineGeo!,
      pineMat!,
      pineMatrices,
      group,
      true,
      false,
    );

    this.createInstancedMesh(
      pineGeo!,
      pineLightMat!,
      pineLightMatrices,
      group,
      true,
      false,
    );

    this.createInstancedMesh(
      rockGeo!,
      darkRockMat!,
      boulderMatrices,
      group,
      false,
      false,
    );

    return { index, group };
  }

  public reset(playerZ = 0): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
      this.disposeChunk(chunk.group);
    }

    this.chunks.clear();
    this.update(playerZ);
  }

  public update(playerZ: number): void {
    const distance = -playerZ;

    this.mountainRoad.update(distance);

    const current = Math.floor(distance / this.chunkLength);

    const first = current - this.chunksBehind;
    const last = current + this.chunksAhead;

    for (let index = first; index <= last; index++) {
      if (!this.chunks.has(index)) {
        const chunk = this.buildChunk(index);

        this.chunks.set(index, chunk);
        this.scene.add(chunk.group);
      }
    }

    for (const [index, chunk] of this.chunks) {
      if (index < first || index > last) {
        this.scene.remove(chunk.group);
        this.disposeChunk(chunk.group);
        this.chunks.delete(index);
      }
    }
  }

  private disposeChunk(group: THREE.Group): void {
    group.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) {
        object.dispose();
      }
    });
  }

  public dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
      this.disposeChunk(chunk.group);
    }

    this.chunks.clear();

    this.mountainRoad.dispose();

    this.sharedGeometries.forEach((geometry) => geometry.dispose());
    this.sharedMaterials.forEach((material) => material.dispose());
  }
}


import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SceneryManager } from './Scenery';

export class OpenWorld {
  private scenery: SceneryManager;
  private scene: THREE.Scene;
  private disposed = false;

  private roadGroup: THREE.Group | null = null;
  private use3DMap: boolean;
  private loading = false;

  constructor(
    scenery: SceneryManager,
    enable3DMap: boolean = false,
    scene: THREE.Scene
  ) {
    this.scenery = scenery;
    this.scene = scene;
    this.use3DMap = enable3DMap;

    this.scenery.reset(0);

    // 3D mode: hide old scenery immediately.
    this.scenery.setVisible(!enable3DMap);

    if (this.use3DMap) {
      void this.load3DMap();
    }
  }

  public get uses3DMap(): boolean {
    return this.use3DMap && this.roadGroup !== null;
  }

  public get is3DLoading(): boolean {
    return this.loading;
  }

  private async load3DMap(): Promise<void> {
    if (this.loading || this.disposed) return;

    this.loading = true;

    try {
      const baseUrl =
        (import.meta as any).env?.BASE_URL || '/';

      const loader = new GLTFLoader();

      const gltf = await loader.loadAsync(
        `${baseUrl}models/road.glb`
      );

      if (this.disposed) {
        this.disposeObject(gltf.scene);
        return;
      }

      const root = gltf.scene;

      const basis = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 1, 0)
      );

      root.quaternion.setFromRotationMatrix(basis);
      root.updateMatrixWorld(true);

      const bounds = new THREE.Box3().setFromObject(root);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());

      if (
        !Number.isFinite(size.x) ||
        !Number.isFinite(size.z) ||
        size.x <= 0 ||
        size.z <= 0
      ) {
        throw new Error('Invalid road.glb dimensions');
      }

      const scale = 18 / size.x;

      root.scale.setScalar(scale);

      root.position.set(
        -center.x * scale,
        -bounds.min.y * scale,
        -center.z * scale
      );

      root.updateMatrixWorld(true);

      const group = new THREE.Group();
      group.name = 'OpenWorld3DMap';
      group.add(root);

      this.scene.add(group);
      this.roadGroup = group;

      // Keep old scenery hidden.
      this.scenery.setVisible(false);

      console.log('3D Open World map loaded.');
    } catch (error) {
      console.error('3D road.glb loading failed:', error);

      this.use3DMap = false;
      this.scenery.setVisible(false);

      // Do not show old road as a fallback.
    } finally {
      this.loading = false;
    }
  }

  public update(playerX: number, playerZ: number): void {
    if (
      this.disposed ||
      !Number.isFinite(playerX) ||
      !Number.isFinite(playerZ)
    ) {
      return;
    }

    if (!this.use3DMap) {
      this.scenery.update(playerZ);
    }
  }

  public getHeightAt(
    playerX: number,
    playerZ: number
  ): number {
    if (this.disposed || this.use3DMap) return 0;

    return this.scenery.roadPath
      .toWorld(-playerZ, playerX, 0).y;
  }

  public getWorldPosition(
    playerX: number,
    playerZ: number
  ): THREE.Vector3 {
    if (this.use3DMap) {
      return new THREE.Vector3(playerX, 0, playerZ);
    }

    return this.scenery.roadPath.toWorld(
      -playerZ,
      playerX,
      0
    );
  }

  public getRoadYaw(playerZ: number): number {
    if (this.use3DMap) return 0;

    return this.scenery.roadPath.getYaw(-playerZ);
  }

  private disposeObject(object: THREE.Object3D): void {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;

      if (!mesh.isMesh) return;

      mesh.geometry?.dispose();

      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];

      for (const material of materials) {
        if (!material) continue;

        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }

        material.dispose();
      }
    });
  }

  public dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    if (this.roadGroup) {
      this.scene.remove(this.roadGroup);
      this.disposeObject(this.roadGroup);
      this.roadGroup = null;
    }

    // Restore original map when leaving Open World.
    this.scenery.setVisible(true);
  }
}


import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SceneryManager } from './Scenery';

export class OpenWorld {
  private scenery: SceneryManager;
  private disposed = false;

  private roadGroup: THREE.Group | null = null;
  private use3DMap: boolean;
  private loading = false;

  constructor(
    scenery: SceneryManager,
    enable3DMap: boolean = false
  ) {
    this.scenery = scenery;
    this.use3DMap = enable3DMap;

    this.scenery.setVisible(true);
    this.scenery.reset(0);

    if (this.use3DMap) {
      this.load3DMap();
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

      const root = gltf.scene;

      if (this.disposed) {
        this.disposeObject(root);
        return;
      }

      // Convert the model's Z-up coordinates
      // into Three.js Y-up coordinates.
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

      // Fit the road to approximately 18 world units wide.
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

      this.scenery.scene.add(group);
      this.roadGroup = group;

      // Hide the old map only after GLB loads successfully.
      this.scenery.setVisible(false);

      console.log('Open World 3D road loaded successfully.');
    } catch (error) {
      console.error('Could not load Open World road.glb:', error);

      // Keep the original map as a fallback.
      this.roadGroup = null;
      this.use3DMap = false;
      this.scenery.setVisible(true);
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

    if (!this.uses3DMap) {
      this.scenery.update(playerZ);
    }
  }

  public getHeightAt(
    playerX: number,
    playerZ: number
  ): number {
    if (this.disposed) return 0;

    if (this.uses3DMap) {
      return 0;
    }

    return this.scenery.roadPath
      .toWorld(-playerZ, playerX, 0).y;
  }

  public getWorldPosition(
    playerX: number,
    playerZ: number
  ): THREE.Vector3 {
    if (this.uses3DMap) {
      return new THREE.Vector3(playerX, 0, playerZ);
    }

    return this.scenery.roadPath.toWorld(
      -playerZ,
      playerX,
      0
    );
  }

  public getRoadYaw(playerZ: number): number {
    if (this.uses3DMap) {
      return 0;
    }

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
      this.scenery.scene.remove(this.roadGroup);
      this.disposeObject(this.roadGroup);
      this.roadGroup = null;
    }

    // Restore the original map for Race Mode.
    this.scenery.setVisible(true);
  }
}

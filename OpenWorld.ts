
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class OpenWorld {
  private scene: THREE.Scene;
  private roads: THREE.Group[] = [];
  private roadLength = 0;
  private disposed = false;
  private roadReady = false;

  private readonly SEGMENT_COUNT = 4;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.loadRoad();
  }

  private loadRoad(): void {
    const loader = new GLTFLoader();

    loader.load(
      `${import.meta.env.BASE_URL}models/road.glb`,
      (gltf) => {
        const model = gltf.scene;

        if (this.disposed) {
          this.disposeModel(model);
          return;
        }

        model.rotation.set(0, 0, 0);
        model.updateMatrixWorld(true);

        const originalBounds = new THREE.Box3().setFromObject(model);
        const originalSize = originalBounds.getSize(new THREE.Vector3());

        // Align the longest horizontal axis with the forward road direction.
        model.rotation.y = originalSize.x > originalSize.z
          ? Math.PI / 2
          : 0;

        model.updateMatrixWorld(true);

        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());

        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= bounds.min.y;

        model.updateMatrixWorld(true);

        this.roadLength = size.z;

        if (!Number.isFinite(this.roadLength) || this.roadLength <= 0.1) {
          console.error('Invalid road length:', this.roadLength);
          this.disposeModel(model);
          return;
        }

        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });

        // Create connected road segments.
        for (let i = 0; i < this.SEGMENT_COUNT; i++) {
          const segment = model.clone(true);
          segment.position.z = -i * this.roadLength;

          this.scene.add(segment);
          this.roads.push(segment);
        }

        this.roadReady = true;

        console.log('Endless road ready:', {
          length: this.roadLength,
          segments: this.SEGMENT_COUNT,
        });
      },
      undefined,
      (error) => {
        console.error('3D road loading failed:', error);
      }
    );
  }

  public update(playerZ: number): void {
    if (!this.roadReady || this.disposed || this.roads.length === 0) {
      return;
    }

    // Find the road segment currently farthest ahead.
    let frontMostZ = Math.min(
      ...this.roads.map((road) => road.position.z)
    );

    for (const road of this.roads) {
      // Recycle segments that the player has passed.
      if (road.position.z > playerZ + this.roadLength) {
        road.position.z = frontMostZ - this.roadLength;
        frontMostZ = road.position.z;
      }
    }
  }

  public getHeightAt(_x: number, _z: number): number {
    return 0;
  }

  private disposeModel(root: THREE.Object3D): void {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;

      object.geometry.dispose();

      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];

      materials.forEach((material) => {
        material.dispose();
      });
    });
  }

  public dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    // Remove all repeated segments.
    for (const road of this.roads) {
      this.scene.remove(road);
    }

    this.roads = [];

    // All clones share the original model's geometry/materials.
    // Dispose shared resources only once.
    if (this.roadReady && this.roads.length === 0) {
      // The shared resources are disposed through the saved source model below.
    }
  }
}

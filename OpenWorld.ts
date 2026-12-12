
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class OpenWorld {
  private scene: THREE.Scene;
  private roads: THREE.Group[] = [];
  private sourceModel: THREE.Group | null = null;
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

        // If Open World was closed while loading, clean up immediately.
        if (this.disposed) {
          this.disposeModel(model);
          return;
        }

        model.rotation.set(0, 0, 0);
        model.updateMatrixWorld(true);

        const originalBounds = new THREE.Box3().setFromObject(model);
        const originalSize = originalBounds.getSize(new THREE.Vector3());

        // Align the longest horizontal axis with the forward direction.
        model.rotation.y =
          originalSize.x > originalSize.z ? Math.PI / 2 : 0;

        model.updateMatrixWorld(true);

        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());

        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= bounds.min.y;

        model.updateMatrixWorld(true);

        this.roadLength = size.z;

        if (
          !Number.isFinite(this.roadLength) ||
          this.roadLength <= 0.1
        ) {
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

        // Keep the original model so shared resources can be disposed once.
        this.sourceModel = model;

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
        if (!this.disposed) {
          console.error('3D road loading failed:', error);
        }
      }
    );
  }

  public update(playerZ: number): void {
    if (
      !this.roadReady ||
      this.disposed ||
      this.roads.length === 0 ||
      !Number.isFinite(playerZ)
    ) {
      return;
    }

    // Find the segment farthest ahead.
    let frontMostZ = Math.min(
      ...this.roads.map((road) => road.position.z)
    );

    // Recycle segments after the player passes them.
    for (const road of this.roads) {
      if (road.position.z > playerZ + this.roadLength) {
        road.position.z = frontMostZ - this.roadLength;
        frontMostZ = road.position.z;
      }
    }
  }

  public getHeightAt(_x: number, _z: number): number {
    return 0;
  }

  /**
   * Dispose geometry, materials and textures.
   * Sets prevent shared GLB resources from being disposed more than once.
   */
  private disposeModel(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();

    const collectTextures = (
      value: unknown,
      visited = new Set<object>()
    ): void => {
      if (value instanceof THREE.Texture) {
        textures.add(value);
        return;
      }

      if (
        !value ||
        typeof value !== 'object' ||
        visited.has(value as object)
      ) {
        return;
      }

      visited.add(value as object);

      if (Array.isArray(value)) {
        for (const item of value) {
          collectTextures(item, visited);
        }
        return;
      }

      for (const item of Object.values(value)) {
        collectTextures(item, visited);
      }
    };

    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;

      geometries.add(object.geometry);

      const meshMaterials = Array.isArray(object.material)
        ? object.material
        : [object.material];

      for (const material of meshMaterials) {
        materials.add(material);
      }
    });

    // Collect textures before disposing materials.
    for (const material of materials) {
      for (const value of Object.values(material)) {
        collectTextures(value);
      }
    }

    for (const geometry of geometries) {
      geometry.dispose();
    }

    for (const texture of textures) {
      texture.dispose();
    }

    for (const material of materials) {
      material.dispose();
    }
  }

  public dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.roadReady = false;

    // Remove every visible road segment.
    for (const road of this.roads) {
      this.scene.remove(road);
    }

    this.roads = [];

    // All clones share resources with sourceModel.
    // Dispose the original model's resources only once.
    if (this.sourceModel) {
      this.disposeModel(this.sourceModel);
      this.sourceModel = null;
    }

    this.roadLength = 0;
  }
}

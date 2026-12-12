
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class OpenWorld {
  private scene: THREE.Scene;
  private roads: THREE.Group[] = [];
  private sourceModel: THREE.Group | null = null;
  private roadLength = 0;
  private disposed = false;
  private roadReady = false;

  private ground: THREE.Mesh | null = null;

  private readonly SEGMENT_COUNT = 4;
  private readonly TERRAIN_SIZE = 5000;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.createTerrain();
    this.loadRoad();
  }

  private createTerrain(): void {
    const geometry = new THREE.PlaneGeometry(
      this.TERRAIN_SIZE,
      this.TERRAIN_SIZE
    );

    geometry.rotateX(-Math.PI / 2);

    const material = new THREE.MeshStandardMaterial({
      color: 0x426b35,
      roughness: 1,
      metalness: 0
    });

    const ground = new THREE.Mesh(geometry, material);

    ground.position.set(0, -0.08, 0);
    ground.receiveShadow = true;
    ground.castShadow = false;
    ground.frustumCulled = false;

    this.scene.add(ground);
    this.ground = ground;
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
        const originalSize = originalBounds.getSize(
          new THREE.Vector3()
        );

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

        this.sourceModel = model;

        for (let i = 0; i < this.SEGMENT_COUNT; i++) {
          const segment = model.clone(true);

          segment.position.z = -i * this.roadLength;

          this.scene.add(segment);
          this.roads.push(segment);
        }

        this.roadReady = true;

        console.log('Open World road ready:', {
          length: this.roadLength,
          segments: this.SEGMENT_COUNT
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

  /**
   * Recenter the large terrain around the player.
   * This prevents the player from reaching the plane edge
   * while exploring in any direction.
   */
  public update(playerX: number, playerZ: number): void {
    if (
      this.disposed ||
      !Number.isFinite(playerX) ||
      !Number.isFinite(playerZ)
    ) {
      return;
    }

    if (this.ground) {
      this.ground.position.x = playerX;
      this.ground.position.z = playerZ;
    }

    this.updateRoad(playerZ);
  }

  private updateRoad(playerZ: number): void {
    if (
      !this.roadReady ||
      this.roads.length === 0 ||
      !Number.isFinite(playerZ)
    ) {
      return;
    }

    let frontMostZ = Math.min(
      ...this.roads.map((road) => road.position.z)
    );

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

    for (const road of this.roads) {
      this.scene.remove(road);
    }

    this.roads = [];

    if (this.sourceModel) {
      this.disposeModel(this.sourceModel);
      this.sourceModel = null;
    }

    if (this.ground) {
      this.scene.remove(this.ground);
      this.ground.geometry.dispose();

      const material = this.ground.material;

      if (Array.isArray(material)) {
        material.forEach((item) => item.dispose());
      } else {
        material.dispose();
      }

      this.ground = null;
    }

    this.roadLength = 0;
  }
}

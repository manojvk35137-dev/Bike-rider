
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class OpenWorld {
  private scene: THREE.Scene;
  private road: THREE.Group | null = null;
  private disposed = false;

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

        // Turn the road so its length faces forward.
        model.rotation.y = Math.PI / 2;

        model.updateMatrixWorld(true);

        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());

        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= bounds.min.y;

        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });

        this.scene.add(model);
        this.road = model;

        console.log('3D road rotated and loaded successfully');
      },
      undefined,
      (error) => {
        console.error('3D road loading failed:', error);
      }
    );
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
    this.disposed = true;

    if (this.road) {
      this.scene.remove(this.road);
      this.disposeModel(this.road);
      this.road = null;
    }
  }
}

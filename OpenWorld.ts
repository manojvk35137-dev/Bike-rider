
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class OpenWorld {
  private scene: THREE.Scene;
  private terrain?: THREE.Mesh;
  private trees?: THREE.Group;
  private mountains?: THREE.Group;
  private road?: THREE.Group;
  private disposed = false;

  private readonly worldSize = 1200;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.createTerrain();
    this.createTrees();
    this.createMountains();
    this.loadRoad();
  }

  private terrainHeight(x: number, z: number): number {
    const hills =
      Math.sin(x * 0.009) * 5 +
      Math.cos(z * 0.008) * 4 +
      Math.sin((x + z) * 0.015) * 2;

    const smallHills =
      Math.sin(x * 0.035) *
      Math.cos(z * 0.03) * 1.2;

    return hills + smallHills;
  }

  private createTerrain(): void {
    const geometry = new THREE.PlaneGeometry(
      this.worldSize,
      this.worldSize,
      120,
      120
    );

    const positions = geometry.attributes.position;

    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = -positions.getY(i);
      positions.setZ(i, this.terrainHeight(x, z));
    }

    positions.needsUpdate = true;
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: 0x477b38,
      roughness: 1,
      metalness: 0
    });

    this.terrain = new THREE.Mesh(geometry, material);
    this.terrain.rotation.x = -Math.PI / 2;
    this.terrain.position.y = 0;
    this.terrain.receiveShadow = true;

    this.scene.add(this.terrain);
  }

  private createTrees(): void {
    const group = new THREE.Group();
    const count = 260;

    const trunkGeometry = new THREE.CylinderGeometry(
      0.18, 0.25, 2.8, 5
    );

    const leafGeometry = new THREE.ConeGeometry(1.5, 4.5, 6);

    const trunkMaterial = new THREE.MeshStandardMaterial({
      color: 0x634027,
      roughness: 1
    });

    const leafMaterial = new THREE.MeshStandardMaterial({
      color: 0x245c2d,
      roughness: 1
    });

    const trunks = new THREE.InstancedMesh(
      trunkGeometry,
      trunkMaterial,
      count
    );

    const leaves = new THREE.InstancedMesh(
      leafGeometry,
      leafMaterial,
      count
    );

    const dummy = new THREE.Object3D();
    let seed = 92831;

    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    let placed = 0;

    while (placed < count) {
      const x = (random() - 0.5) * 1050;
      const z = (random() - 0.5) * 1050;

      if (Math.abs(x) < 28 && Math.abs(z) < 35) {
        continue;
      }

      const groundY = this.terrainHeight(x, z);
      const scale = 0.75 + random() * 0.65;

      dummy.position.set(x, groundY + 1.4 * scale, z);
      dummy.scale.setScalar(scale);
      dummy.rotation.y = random() * Math.PI * 2;
      dummy.updateMatrix();

      trunks.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, groundY + 4.1 * scale, z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();

      leaves.setMatrixAt(placed, dummy.matrix);
      placed++;
    }

    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;

    group.add(trunks, leaves);
    this.scene.add(group);
    this.trees = group;
  }

  private createMountains(): void {
    const group = new THREE.Group();

    const mountainMaterial = new THREE.MeshStandardMaterial({
      color: 0x52634e,
      roughness: 1,
      flatShading: true
    });

    const snowMaterial = new THREE.MeshStandardMaterial({
      color: 0xc5d0cc,
      roughness: 1,
      flatShading: true
    });

    const locations = [
      [-420, -450, 110],
      [-180, -520, 145],
      [120, -480, 125],
      [420, -430, 160],
      [-500, 80, 130],
      [500, 130, 150],
      [-430, 470, 140],
      [0, 520, 170],
      [430, 470, 135]
    ];

    for (const [x, z, size] of locations) {
      const mountain = new THREE.Mesh(
        new THREE.ConeGeometry(size, size * 2.1, 7),
        mountainMaterial
      );

      mountain.position.set(x, size * 0.85, z);
      mountain.rotation.y = x * 0.01;
      mountain.castShadow = false;
      group.add(mountain);

      const snow = new THREE.Mesh(
        new THREE.ConeGeometry(size * 0.38, size * 0.75, 7),
        snowMaterial
      );

      snow.position.set(x, size * 1.72, z);
      group.add(snow);
    }

    this.scene.add(group);
    this.mountains = group;
  }

  private loadRoad(): void {
    const loader = new GLTFLoader();

    loader.load(
      `${import.meta.env.BASE_URL}models/road.glb`,

      (gltf) => {
        if (this.disposed) {
          this.disposeModel(gltf.scene);
          return;
        }

        const roadModel = gltf.scene;

        roadModel.updateMatrixWorld(true);

        const bounds = new THREE.Box3().setFromObject(roadModel);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();

        bounds.getCenter(center);
        bounds.getSize(size);

        // Center the model in the Open World.
        roadModel.position.x -= center.x;
        roadModel.position.z -= center.z;
        roadModel.position.y +=
          this.terrainHeight(0, 0) - bounds.min.y + 0.08;

        roadModel.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });

        this.scene.add(roadModel);
        this.road = roadModel;

        console.log('Open World road loaded:', {
          width: size.x,
          height: size.y,
          depth: size.z
        });
      },

      undefined,

      (error) => {
        if (!this.disposed) {
          console.error('Failed to load Open World road.glb:', error);
        }
      }
    );
  }

  private disposeModel(root: THREE.Object3D): void {
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();

        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];

        materials.forEach((material) => {
          for (const value of Object.values(material)) {
            if (value instanceof THREE.Texture) {
              value.dispose();
            }
          }
          material.dispose();
        });
      }
    });
  }

  public getHeightAt(x: number, z: number): number {
    return this.terrainHeight(x, z);
  }

  public dispose(): void {
    this.disposed = true;

    if (this.road) {
      this.scene.remove(this.road);
      this.disposeModel(this.road);
      this.road = undefined;
    }

    if (this.terrain) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();

      if (Array.isArray(this.terrain.material)) {
        this.terrain.material.forEach(m => m.dispose());
      } else {
        this.terrain.material.dispose();
      }

      this.terrain = undefined;
    }

    if (this.trees) {
      this.scene.remove(this.trees);

      this.trees.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) {
          object.geometry.dispose();

          const material = object.material;

          if (Array.isArray(material)) {
            material.forEach(m => m.dispose());
          } else {
            material.dispose();
          }
        }
      });

      this.trees = undefined;
    }

    if (this.mountains) {
      this.scene.remove(this.mountains);

      this.mountains.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();

          if (Array.isArray(object.material)) {
            object.material.forEach(m => m.dispose());
          } else {
            object.material.dispose();
          }
        }
      });

      this.mountains = undefined;
    }
  }
}

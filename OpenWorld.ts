
import * as THREE from 'three';

export class OpenWorld {
  private scene: THREE.Scene;
  private roads: THREE.Group[] = [];
  private ground: THREE.Mesh | null = null;
  private disposed = false;

  private readonly SEGMENT_COUNT = 6;
  private readonly ROAD_LENGTH = 120;
  private readonly ROAD_WIDTH = 14;
  private readonly TERRAIN_SIZE = 5000;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.createTerrain();
    this.createRoad();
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

    ground.position.set(0, -0.09, 0);
    ground.receiveShadow = true;
    ground.frustumCulled = false;

    this.scene.add(ground);
    this.ground = ground;
  }

  private createRoad(): void {
    for (let i = 0; i < this.SEGMENT_COUNT; i++) {
      const segment = this.createRoadSegment();

      segment.position.z = -i * this.ROAD_LENGTH;

      this.scene.add(segment);
      this.roads.push(segment);
    }
  }

  private createRoadSegment(): THREE.Group {
    const group = new THREE.Group();

    const asphaltMaterial = new THREE.MeshStandardMaterial({
      color: 0x292d32,
      roughness: 0.96,
      metalness: 0
    });

    const edgeMaterial = new THREE.MeshStandardMaterial({
      color: 0xc9c9c9,
      roughness: 0.8
    });

    const centerMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd34d,
      roughness: 0.8
    });

    const asphalt = new THREE.Mesh(
      new THREE.BoxGeometry(
        this.ROAD_WIDTH,
        0.16,
        this.ROAD_LENGTH
      ),
      asphaltMaterial
    );

    asphalt.position.y = 0;
    asphalt.receiveShadow = true;
    asphalt.castShadow = false;
    group.add(asphalt);

    const edgeWidth = 0.16;
    const edgeHeight = 0.025;

    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(
          edgeWidth,
          edgeHeight,
          this.ROAD_LENGTH
        ),
        edgeMaterial
      );

      edge.position.set(
        side * (this.ROAD_WIDTH / 2 - edgeWidth / 2),
        0.095,
        0
      );

      group.add(edge);
    }

    const dashLength = 5;
    const dashGap = 7;
    const dashCount = Math.floor(
      this.ROAD_LENGTH / (dashLength + dashGap)
    );

    for (let i = 0; i < dashCount; i++) {
      const dash = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.025, dashLength),
        centerMaterial
      );

      dash.position.set(
        0,
        0.096,
        -this.ROAD_LENGTH / 2 +
          i * (dashLength + dashGap) +
          dashLength / 2
      );

      group.add(dash);
    }

    return group;
  }

  public update(playerX: number, playerZ: number): void {
    if (
      this.disposed ||
      !Number.isFinite(playerX) ||
      !Number.isFinite(playerZ)
    ) {
      return;
    }

    if (this.ground) {
      this.ground.position.set(playerX, -0.09, playerZ);
    }

    this.updateRoad(playerZ);
  }

  private updateRoad(playerZ: number): void {
    if (this.disposed || this.roads.length === 0) {
      return;
    }

    let frontMostZ = Math.min(
      ...this.roads.map((road) => road.position.z)
    );

    for (const road of this.roads) {
      if (road.position.z > playerZ + this.ROAD_LENGTH) {
        road.position.z = frontMostZ - this.ROAD_LENGTH;
        frontMostZ = road.position.z;
      }
    }
  }

  public getHeightAt(_x: number, _z: number): number {
    return 0;
  }

  public dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    for (const road of this.roads) {
      this.scene.remove(road);

      road.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;

        object.geometry.dispose();

        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];

        for (const material of materials) {
          material.dispose();
        }
      });
    }

    this.roads = [];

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
  }
}

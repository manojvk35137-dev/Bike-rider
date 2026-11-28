
  /** Load Bullet 350 GLB model. */
  private ensurePlayerBikeLoaded() {
    if (this.currentBike.id !== 'bullet-350') {
      this.playerBikeGroup.visible = false;
      this.cockpit.group.visible = true;
      return;
    }

    if (this.playerBikeModel) {
      this.playerBikeGroup.visible = true;
      this.cockpit.group.visible = false;
      return;
    }

    if (this.playerBikeLoadStarted) return;
    this.playerBikeLoadStarted = true;

    const loader = new GLTFLoader();

    loader.load(
      `${import.meta.env.BASE_URL}models/bullet-350.glb`,
      (gltf) => {
        const loadedBike = gltf.scene;

        loadedBike.rotation.y = Math.PI / 2;
        loadedBike.updateMatrixWorld(true);

        const bounds = new THREE.Box3().setFromObject(loadedBike);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());

        const scale = 2.05 / Math.max(size.x, size.z, 0.001);
        loadedBike.scale.setScalar(scale);

        loadedBike.position.set(
          -center.x * scale,
          -bounds.min.y * scale,
          -center.z * scale
        );

        loadedBike.updateMatrixWorld(true);

        loadedBike.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });

        this.playerBikeModel = loadedBike;
        this.playerBikeGroup.add(loadedBike);

        const selected = this.currentBike.id === 'bullet-350';
        this.playerBikeGroup.visible = selected;
        this.cockpit.group.visible = !selected;

        this.updatePlayerBikeTransform();
      },
      undefined,
      (error) => {
        this.playerBikeLoadStarted = false;
        console.error('Bullet 350 GLB load failed:', error);
      }
    );
  }

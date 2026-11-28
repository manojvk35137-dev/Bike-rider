
/** Load the same Bullet 350 model used by the showroom. */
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

      const report: string[] = [
        'BULLET 350 MESH DETAILS',
        '-----------------------'
      ];

      loadedBike.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;

        const box = new THREE.Box3().setFromObject(object);
        const s = box.getSize(new THREE.Vector3());
        const c = box.getCenter(new THREE.Vector3());

        report.push(
          `NAME: ${object.name || '(unnamed)'}`,
          `PARENT: ${object.parent?.name || '(none)'}`,
          `CENTER: x=${c.x.toFixed(3)}, y=${c.y.toFixed(3)}, z=${c.z.toFixed(3)}`,
          `SIZE: x=${s.x.toFixed(3)}, y=${s.y.toFixed(3)}, z=${s.z.toFixed(3)}`,
          '-----------------------'
        );

        object.castShadow = true;
        object.receiveShadow = true;
      });

      const panel = document.createElement('div');
      panel.style.cssText =
        'position:fixed;left:8px;bottom:8px;z-index:99999;' +
        'width:90vw;max-width:500px;max-height:45vh;' +
        'background:#111;color:#00ff80;padding:10px;' +
        'font:11px monospace;overflow:auto;';

      const copyButton = document.createElement('button');
      copyButton.textContent = 'COPY NAMES';
      copyButton.style.cssText =
        'padding:9px;margin-bottom:8px;background:#00ff80;' +
        'color:#000;border:0;border-radius:5px;font-weight:bold;';

      const output = document.createElement('textarea');
      output.value = report.join('\n');
      output.readOnly = true;
      output.style.cssText =
        'width:100%;height:180px;background:#000;color:#00ff80;' +
        'font:11px monospace;';

      copyButton.onclick = async () => {
        output.focus();
        output.select();

        try {
          await navigator.clipboard.writeText(output.value);
          copyButton.textContent = 'COPIED! PASTE HERE';
        } catch {
          copyButton.textContent = 'SELECTED - LONG PRESS AND COPY';
        }
      };

      panel.appendChild(copyButton);
      panel.appendChild(output);
      this.container.appendChild(panel);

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

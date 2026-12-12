import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sounds } from './src/audio/SoundEffects';
import { GAME_CONSTANTS, GameMode, GameStats } from './constants';
import { CockpitModel } from './CockpitModel';
import { SceneryManager } from './Scenery';
import { MOTORCYCLE_REGISTRY, MotorcycleConfig } from './motorcycles';
import { TrafficManager } from './TrafficManager';
import { createSkyDomeTexture } from './textures';
import { OpenWorld } from './OpenWorld';

const SMOOTH_MODE_KEY = 'moto_rider_smooth_mode';
const GRAPHICS_EVENT = 'moto-rider-graphics-change';

export interface InputState {
  steerLeft: boolean;
  steerRight: boolean;
  throttle: boolean;
  brake: boolean;
  horn: boolean;
  boost: boolean;
}

export interface RemotePlayerState {
  playerId: string;
  x: number;
  z: number;
  rotation?: number;
  speed?: number;
  bikeId?: string;
}

interface RemoteBike {
  group: THREE.Group;
  targetX: number;
  targetZ: number;
  targetRotation: number;
  speed: number;
  bikeId: string;
}

export class GameEngine {
  public container: HTMLElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  private skyDome!: THREE.Mesh;

  public currentBike: MotorcycleConfig = MOTORCYCLE_REGISTRY[0];
  public cockpit: CockpitModel;
  public scenery: SceneryManager;
  public traffic: TrafficManager;

  private openWorld: OpenWorld | null = null;
  public isOpenWorld = false;
  private openWorldHeading = 0;

  private playerBikeGroup = new THREE.Group();
  private playerBikeModel: THREE.Group | null = null;
  private playerBikeLoadStarted = false;

  private readonly RIDER_CAMERA_BACK_OFFSET = 0.32;

  private isSoftwareGl = false;
  private isMobile = false;
  private smoothMode = false;

  private lastRenderTime = 0;
  private readonly TARGET_FRAME_MS = 1000 / 60;

  public playerX = 0;
  public playerZ = 0;
  public speedKmh = 0;
  public targetSpeedKmh = 0;
  public currentLean = 0;
  public targetLean = 0;
  public gear = 1;
  public rpmNorm = 0.2;
  public distanceMeters = 0;
  public score = 0;
  public closeCallsCount = 0;
  public comboStreak = 0;
  public maxSpeedReached = 0;
  public timeLeft = 75;
  public isCrashing = false;

  private crashTimer = 0;
  private crashAngularVel = new THREE.Vector3();

  public inputs: InputState = {
    steerLeft: false,
    steerRight: false,
    throttle: false,
    brake: false,
    horn: false,
    boost: false,
  };

  public isRunning = false;
  public isPaused = false;
  public isGameOver = false;
  public mode: GameMode = 'one-way';

  public throttleIntensity = 0;
  public brakeIntensity = 0;

  private clock: THREE.Clock;
  private animFrameId = 0;
  private remoteBikes = new Map<string, RemoteBike>();

  public onStatsUpdate?: (stats: GameStats) => void;
  public onGameOver?: (finalStats: GameStats) => void;

  constructor(
    container: HTMLElement,
    initialBike: MotorcycleConfig = MOTORCYCLE_REGISTRY[0]
  ) {
    this.container = container;
    this.currentBike = initialBike;

    this.isMobile = /Android|iPhone|iPad|Mobile/i.test(
      navigator.userAgent
    );

    this.smoothMode = this.readSmoothMode();

    this.isSoftwareGl = (() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');

      if (!gl) return true;

      const ext = gl.getExtension('WEBGL_debug_renderer_info');

      const gpu = String(
        gl.getParameter(
          ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER
        )
      );

      gl.getExtension('WEBGL_lose_context')?.loseContext();

      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
        gpu
      );
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias:
        !this.isSoftwareGl &&
        !this.smoothMode &&
        !this.isMobile,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      depth: true,
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && !this.smoothMode;

    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.applyRenderResolution();

    this.renderer.setSize(
      container.clientWidth,
      container.clientHeight
    );

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const fogColor = new THREE.Color(0x91aabd);

    this.scene.background = fogColor;

    this.scene.fog = new THREE.Fog(
      fogColor,
      GAME_CONSTANTS.FOG_NEAR,
      GAME_CONSTANTS.FOG_FAR
    );

    const skyGeo = new THREE.SphereGeometry(720, 32, 20);

    const skyMat = new THREE.MeshBasicMaterial({
      map: createSkyDomeTexture(),
      side: THREE.BackSide,
      fog: false,
      toneMapped: false,
      depthWrite: false,
      depthTest: true,
    });

    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;

    this.scene.add(this.skyDome);

    const aspect = Math.max(
      0.1,
      container.clientWidth /
        Math.max(1, container.clientHeight)
    );

    this.camera = new THREE.PerspectiveCamera(
      62,
      aspect,
      0.05,
      900
    );

    this.camera.position.set(
      0,
      GAME_CONSTANTS.CAMERA_HEIGHT,
      GAME_CONSTANTS.CAMERA_Z
    );

    this.camera.rotation.set(
      GAME_CONSTANTS.CAMERA_BASE_PITCH,
      0,
      0
    );

    this.skyDome.position.copy(this.camera.position);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const environment = pmrem.fromScene(
      new RoomEnvironment(),
      0.04
    );

    this.scene.environment = environment.texture;
    pmrem.dispose();

    const sun = new THREE.DirectionalLight(0xfff1dc, 2.1);

    sun.position.set(35, 75, -50);
    sun.castShadow = !this.isSoftwareGl && !this.smoothMode;

    if (sun.castShadow) {
      const shadowSize = this.isMobile ? 768 : 1536;

      sun.shadow.mapSize.set(shadowSize, shadowSize);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 180;
      sun.shadow.camera.left = -30;
      sun.shadow.camera.right = 30;
      sun.shadow.camera.top = 30;
      sun.shadow.camera.bottom = -30;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }

    this.scene.add(sun);

    this.scene.add(
      new THREE.HemisphereLight(
        0x9bbbd8,
        0x263a2a,
        1.0
      )
    );

    const maxAnisotropy = Math.min(
      this.smoothMode ? 2 : this.isMobile ? 4 : 8,
      this.renderer.capabilities.getMaxAnisotropy()
    );

    this.cockpit = new CockpitModel(this.currentBike);

    this.camera.add(this.cockpit.group);
    this.scene.add(this.camera);

    this.playerBikeGroup.visible = false;
    this.scene.add(this.playerBikeGroup);

    this.scenery = new SceneryManager(
      this.scene,
      maxAnisotropy
    );

    this.traffic = new TrafficManager(
      this.scene,
      this.mode,
      this.scenery.roadPath
    );

    this.traffic.onCollision = () => this.handleCrash();

    this.traffic.onCloseCall = (info) =>
      this.handleCloseCall(info);

    this.clock = new THREE.Clock();

    sounds.setProfile(this.currentBike.sound);

    window.addEventListener('resize', this.onResize);

    window.addEventListener(
      GRAPHICS_EVENT,
      this.onGraphicsModeChange
    );

    this.updateCameraPerspective();
    this.ensurePlayerBikeLoaded();
}
    private readSmoothMode(): boolean {
    try {
      return localStorage.getItem(SMOOTH_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private applyRenderResolution() {
    const deviceRatio = window.devicePixelRatio || 1;

    let pixelRatio: number;

    if (this.isSoftwareGl) {
      pixelRatio = 0.75;
    } else if (this.smoothMode) {
      pixelRatio = Math.min(
        deviceRatio,
        this.isMobile ? 0.85 : 1
      );
    } else {
      pixelRatio = Math.min(
        deviceRatio,
        this.isMobile ? 1.25 : 2
      );
    }

    this.renderer.setPixelRatio(pixelRatio);
  }

  private onGraphicsModeChange = (event: Event) => {
    const customEvent =
      event as CustomEvent<{ smoothMode?: boolean }>;

    const nextMode =
      typeof customEvent.detail?.smoothMode === 'boolean'
        ? customEvent.detail.smoothMode
        : this.readSmoothMode();

    this.setSmoothMode(nextMode);
  };

  private setSmoothMode(enabled: boolean) {
    if (this.smoothMode === enabled) {
      this.updateBikeVisibility();
      return;
    }

    this.smoothMode = enabled;
    this.applyRenderResolution();

    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && !this.smoothMode;

    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) {
        object.castShadow =
          !this.isSoftwareGl && !this.smoothMode;
      }
    });

    this.renderer.setSize(
      this.container.clientWidth,
      this.container.clientHeight
    );

    this.updateBikeVisibility();
    this.renderer.render(this.scene, this.camera);
  }

  private updateBikeVisibility() {
    const isBullet = this.currentBike.id === 'bullet-350';

    if (
      isBullet &&
      this.playerBikeModel &&
      !this.smoothMode
    ) {
      this.playerBikeGroup.visible = true;
      this.cockpit.group.visible = false;
    } else {
      this.playerBikeGroup.visible = false;
      this.cockpit.group.visible = true;
    }
  }

  private ensurePlayerBikeLoaded() {
    if (this.currentBike.id !== 'bullet-350') {
      this.playerBikeGroup.visible = false;
      this.cockpit.group.visible = true;
      return;
    }

    if (this.playerBikeModel) {
      this.updateBikeVisibility();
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

        const bounds = new THREE.Box3().setFromObject(
          loadedBike
        );

        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());

        const scale =
          2.05 / Math.max(size.x, size.z, 0.001);

        loadedBike.scale.setScalar(scale);

        loadedBike.position.set(
          -center.x * scale,
          -bounds.min.y * scale,
          -center.z * scale
        );

        loadedBike.updateMatrixWorld(true);

        loadedBike.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = !this.smoothMode;
            object.receiveShadow = !this.smoothMode;
          }
        });

        this.playerBikeModel = loadedBike;
        this.playerBikeGroup.add(loadedBike);

        this.updateBikeVisibility();
        this.updatePlayerBikeTransform();
      },
      undefined,
      (error) => {
        this.playerBikeLoadStarted = false;
        console.error(
          'Bullet 350 GLB load failed:',
          error
        );
      }
    );
  }

  private updatePlayerBikeTransform() {
    const roadYaw =
      this.isOpenWorld && this.openWorld
        ? this.openWorld.getRoadYaw(this.playerZ)
        : this.scenery.roadPath.getYaw(-this.playerZ);

    const position =
      this.isOpenWorld && this.openWorld
        ? this.openWorld.getWorldPosition(
            this.playerX + this.currentLean * 0.12,
            this.playerZ
          )
        : this.scenery.roadPath.toWorld(
            -this.playerZ,
            this.playerX + this.currentLean * 0.12,
            0
          );

    this.playerBikeGroup.position.copy(position);
    this.playerBikeGroup.rotation.order = 'YXZ';

    this.playerBikeGroup.rotation.set(
      0,
      roadYaw,
      this.currentLean,
      'YXZ'
    );

    this.updateBikeVisibility();
  }

  public setMotorcycle(bike: MotorcycleConfig) {
    this.currentBike = bike;
    this.cockpit.setMotorcycle(bike);

    sounds.setProfile(bike.sound);

    this.ensurePlayerBikeLoaded();
    this.updateCameraPerspective();
  }

  private createRemoteBike(
    color = 0x2563eb
  ): THREE.Group {
    const group = new THREE.Group();

    const metal = new THREE.MeshStandardMaterial({
      color,
      metalness: 0.45,
      roughness: 0.42,
    });

    const dark = new THREE.MeshStandardMaterial({
      color: 0x17191c,
      roughness: 0.88,
    });

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.32, 1.25),
      metal
    );

    body.position.y = 0.65;
    group.add(body);

    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.12, 0.48),
      dark
    );

    seat.position.set(0, 0.88, 0.05);
    group.add(seat);

    const wheelGeo = new THREE.CylinderGeometry(
      0.29,
      0.29,
      0.13,
      16
    );

    for (const z of [-0.43, 0.48]) {
      const wheel = new THREE.Mesh(wheelGeo, dark);

      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0, 0.3, z);

      group.add(wheel);
    }

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.07, 0.07),
      new THREE.MeshStandardMaterial({
        color: 0x888888,
        metalness: 0.75,
        roughness: 0.3,
      })
    );

    bar.position.set(0, 0.95, -0.18);
    group.add(bar);

    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = !this.smoothMode;
        object.receiveShadow = !this.smoothMode;
      }
    });

    return group;
  }

  public updateRemotePlayer(
    state: RemotePlayerState
  ) {
    if (
      !state ||
      typeof state.playerId !== 'string' ||
      !state.playerId ||
      state.playerId.length > 100 ||
      !Number.isFinite(state.x) ||
      !Number.isFinite(state.z)
    ) {
      return;
    }

    let remote = this.remoteBikes.get(state.playerId);

    if (!remote) {
      const group = this.createRemoteBike();

      this.scene.add(group);

      remote = {
        group,
        targetX: state.x,
        targetZ: state.z,
        targetRotation: 0,
        speed: 0,
        bikeId: '',
      };

      this.remoteBikes.set(state.playerId, remote);
    }

    remote.targetX = THREE.MathUtils.clamp(
      state.x,
      -20,
      20
    );

    remote.targetZ = state.z;

    remote.targetRotation = Number.isFinite(
      state.rotation
    )
      ? state.rotation!
      : 0;

    remote.speed = Number.isFinite(state.speed)
      ? THREE.MathUtils.clamp(state.speed!, 0, 300)
      : 0;

    remote.bikeId = String(
      state.bikeId || ''
    ).slice(0, 40);
  }

  public removeRemotePlayer(playerId: string) {
    const remote = this.remoteBikes.get(playerId);

    if (!remote) return;

    this.scene.remove(remote.group);

    remote.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;

      object.geometry.dispose();

      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];

      materials.forEach((material) =>
        material.dispose()
      );
    });

    this.remoteBikes.delete(playerId);
  }

  public clearRemotePlayers() {
    for (const id of [...this.remoteBikes.keys()]) {
      this.removeRemotePlayer(id);
    }
  }

  private updateRemoteBikes(delta: number) {
    for (const remote of this.remoteBikes.values()) {
      remote.group.position.x = THREE.MathUtils.damp(
        remote.group.position.x,
        remote.targetX,
        8,
        delta
      );

      remote.group.position.z = THREE.MathUtils.damp(
        remote.group.position.z,
        remote.targetZ,
        8,
        delta
      );

      remote.group.rotation.y = THREE.MathUtils.damp(
        remote.group.rotation.y,
        remote.targetRotation,
        8,
        delta
      );
    }
      }
    public startGame(mode: GameMode = 'one-way') {
    this.openWorld?.dispose();
    this.openWorld = null;
    this.isOpenWorld = false;
    this.openWorldHeading = 0;

    this.scenery.setVisible(true);
    this.traffic.setVisible(true);

    this.mode = mode;
    this.isGameOver = false;
    this.isCrashing = false;
    this.isPaused = false;
    this.crashTimer = 0;
    this.crashAngularVel.set(0, 0, 0);

    this.playerX = 0;
    this.playerZ = 0;
    this.speedKmh = 0;
    this.targetSpeedKmh = 0;
    this.distanceMeters = 0;
    this.score = 0;
    this.closeCallsCount = 0;
    this.comboStreak = 0;
    this.maxSpeedReached = 0;
    this.timeLeft = mode === 'time-rush' ? 75 : 9999;
    this.gear = 1;
    this.rpmNorm = 0.2;
    this.currentLean = 0;
    this.targetLean = 0;
    this.throttleIntensity = 0;
    this.brakeIntensity = 0;
    this.inputs.boost = false;

    this.camera.position.copy(
      this.scenery.roadPath.toWorld(
        -this.playerZ - this.RIDER_CAMERA_BACK_OFFSET,
        this.playerX,
        GAME_CONSTANTS.CAMERA_HEIGHT - 0.02
      )
    );

    this.camera.rotation.set(
      GAME_CONSTANTS.CAMERA_BASE_PITCH,
      this.scenery.roadPath.getYaw(-this.playerZ),
      0
    );

    this.scenery.reset(this.playerZ);
    this.traffic.reset(this.playerZ, mode);

    this.updatePlayerBikeTransform();
    this.updateCameraPerspective();

    this.skyDome.position.copy(this.camera.position);
    this.clearRemotePlayers();

    this.isRunning = true;
    this.clock.start();

    if (!this.animFrameId) this.tick();
  }

  public startOpenWorld() {
    this.openWorld?.dispose();

    let enable3DMap = false;

    try {
      enable3DMap =
        localStorage.getItem(
          'moto_rider_3d_mod_visible'
        ) === 'true';
    } catch {
      enable3DMap = false;
    }

    this.openWorld = new OpenWorld(
      this.scenery,
      enable3DMap,
      this.scene
    );

    this.isOpenWorld = true;
    this.openWorldHeading = 0;

    this.scenery.reset(0);
    this.traffic.setVisible(false);

    this.isGameOver = false;
    this.isCrashing = false;
    this.isPaused = false;
    this.crashTimer = 0;
    this.crashAngularVel.set(0, 0, 0);

    this.playerX = 0;
    this.playerZ = 0;
    this.speedKmh = 0;
    this.targetSpeedKmh = 0;
    this.distanceMeters = 0;
    this.score = 0;
    this.closeCallsCount = 0;
    this.comboStreak = 0;
    this.maxSpeedReached = 0;
    this.timeLeft = 9999;
    this.gear = 1;
    this.rpmNorm = 0.2;
    this.currentLean = 0;
    this.targetLean = 0;
    this.throttleIntensity = 0;
    this.brakeIntensity = 0;
    this.inputs.boost = false;

    const roadYaw = this.openWorld.getRoadYaw(
      this.playerZ
    );

    const cameraPosition = this.openWorld.getWorldPosition(
      this.playerX,
      this.playerZ + 5.5
    );

    cameraPosition.y += 3.2;
    this.camera.position.copy(cameraPosition);

    this.camera.rotation.order = 'YXZ';

    this.camera.rotation.set(
      GAME_CONSTANTS.CAMERA_BASE_PITCH,
      roadYaw,
      0,
      'YXZ'
    );

    this.updatePlayerBikeTransform();
    this.updateCameraPerspective();

    this.skyDome.position.copy(this.camera.position);
    this.clearRemotePlayers();

    this.isRunning = true;
    this.clock.start();

    if (!this.animFrameId) this.tick();
  }

  public pauseGame() {
    this.isPaused = true;
    sounds.stopAll();
  }

  public resumeGame() {
    this.isPaused = false;
    sounds.resume();
    this.clock.getDelta();
  }

  private handleCrash() {
    if (
      this.isOpenWorld ||
      this.isCrashing ||
      this.isGameOver
    ) {
      return;
    }

    this.isCrashing = true;
    this.crashTimer = 0;
    this.inputs.boost = false;

    this.crashAngularVel.set(
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 8,
      (Math.random() - 0.5) * 15
    );

    sounds.playCrash();
    sounds.stopAll();
  }

  private handleCloseCall(info: {
    points: number;
    speedKmh: number;
  }) {
    this.closeCallsCount++;
    this.comboStreak++;

    const bonus =
      info.points * Math.min(this.comboStreak, 5);

    this.score += bonus;

    if (this.mode === 'time-rush') {
      this.timeLeft += 2.5;
    }

    sounds.playCloseCall();

    this.onStatsUpdate?.(this.getStatsSnapshot());
  }

  private tick = () => {
    if (!this.isRunning && !this.isPaused) {
      this.animFrameId = 0;
      return;
    }

    this.animFrameId = requestAnimationFrame(this.tick);

    const delta = Math.min(
      this.clock.getDelta(),
      0.05
    );

    if (this.isRunning && !this.isPaused) {
      if (this.isCrashing) {
        this.updateCrash(delta);
      } else if (this.isOpenWorld) {
        this.updateOpenWorldGameplay(delta);
      } else {
        this.updateGameplay(delta);
      }

      this.updateRemoteBikes(delta);
    }

    const now = performance.now();

    if (
      now - this.lastRenderTime >=
      this.TARGET_FRAME_MS
    ) {
      this.renderer.render(this.scene, this.camera);
      this.lastRenderTime = now;
    }
  };

  private updateOpenWorldGameplay(delta: number) {
    if (!this.openWorld) return;

    const bike = this.currentBike;
    let steerDir = 0;

    if (this.inputs.steerLeft) steerDir--;
    if (this.inputs.steerRight) steerDir++;

    const currentSpeed = Math.max(
      0,
      Number.isFinite(this.speedKmh)
        ? this.speedKmh
        : 0
    );

    const topSpeed = Math.max(1, bike.topSpeedKmh);

    this.throttleIntensity = THREE.MathUtils.damp(
      this.throttleIntensity,
      this.inputs.throttle ? 1 : 0,
      4.2,
      delta
    );

    this.brakeIntensity = THREE.MathUtils.damp(
      this.brakeIntensity,
      this.inputs.brake ? 1 : 0,
      7,
      delta
    );

    if (this.brakeIntensity > 0.05) {
      this.speedKmh = Math.max(
        0,
        currentSpeed -
          bike.brakeRate *
            this.brakeIntensity *
            delta
      );
    } else if (this.throttleIntensity > 0.02) {
      if (this.inputs.boost) {
        this.speedKmh =
          currentSpeed +
          bike.accelRate *
            1.3 *
            this.throttleIntensity *
            delta;
      } else {
        const normalized = Math.min(
          1,
          currentSpeed / topSpeed
        );

        const power = Math.max(
          0.24,
          1 - Math.pow(normalized, 1.35)
        );

        this.speedKmh = Math.min(
          topSpeed,
          currentSpeed +
            bike.accelRate *
              1.3 *
              this.throttleIntensity *
              power *
              delta
        );
      }
    } else {
      this.speedKmh = Math.max(
        0,
        currentSpeed -
          (0.25 + (currentSpeed / 100) * 0.35) *
            delta
      );
    }

    if (
      !Number.isFinite(this.speedKmh) ||
      this.speedKmh < 0
    ) {
      this.speedKmh = 0;
    }

    const speedRatio = THREE.MathUtils.clamp(
      this.speedKmh / topSpeed,
      0.2,
      1
    );

    const steerSpeed = bike.steerRate * speedRatio;

    this.playerX += steerDir * steerSpeed * delta;

    const maxRoadOffset = Math.max(
      2,
      GAME_CONSTANTS.GUARDRAIL_OFFSET - 0.75
    );

    this.playerX = THREE.MathUtils.clamp(
      this.playerX,
      -maxRoadOffset,
      maxRoadOffset
    );

    this.targetLean =
      -steerDir * GAME_CONSTANTS.MAX_LEAN_ANGLE;

    this.currentLean = THREE.MathUtils.damp(
      this.currentLean,
      this.targetLean,
      7,
      delta
    );

    const speedMs = this.speedKmh / 3.6;

    this.playerZ -= speedMs * delta;

    this.openWorld.update(
      this.playerX,
      this.playerZ
    );

    this.distanceMeters += speedMs * delta;

    this.maxSpeedReached = Math.max(
      this.maxSpeedReached,
      Math.round(this.speedKmh)
    );

    this.updateGears();

    const roadYaw = this.openWorld.getRoadYaw(
      this.playerZ
    );

    const cameraPosition = this.openWorld.getWorldPosition(
      this.playerX,
      this.playerZ + 5.5
    );

    cameraPosition.y += 3.2;
    this.camera.position.copy(cameraPosition);

    const pitch =
      GAME_CONSTANTS.CAMERA_BASE_PITCH +
      (this.inputs.throttle ? -0.012 : 0) +
      (this.inputs.brake ? 0.018 : 0);

    this.camera.rotation.order = 'YXZ';

    this.camera.rotation.set(
      pitch,
      roadYaw,
      this.currentLean * 0.45,
      'YXZ'
    );

    this.updatePlayerBikeTransform();

    this.skyDome.position.copy(this.camera.position);

    const time = this.clock.getElapsedTime();

    this.cockpit.updatePhysics(
      steerDir,
      this.inputs.brake,
      this.throttleIntensity,
      this.speedKmh,
      time
    );

    this.cockpit.updateDash(
      this.speedKmh,
      this.rpmNorm,
      this.gear,
      this.distanceMeters
    );

    sounds.updateEngine(
      this.speedKmh,
      this.rpmNorm,
      this.inputs.throttle,
      this.inputs.brake
    );

    sounds.setHorn(this.inputs.horn);

    if (
      this.onStatsUpdate &&
      Math.floor(time * 30) % 2 === 0
    ) {
      this.onStatsUpdate(this.getStatsSnapshot());
    }
  }
    private updateGameplay(delta: number) {
    const bike = this.currentBike;

    let steerDir = 0;

    if (this.inputs.steerLeft) steerDir--;
    if (this.inputs.steerRight) steerDir++;

    this.throttleIntensity = THREE.MathUtils.damp(
      this.throttleIntensity,
      this.inputs.throttle ? 1 : 0,
      4.2,
      delta
    );

    this.brakeIntensity = THREE.MathUtils.damp(
      this.brakeIntensity,
      this.inputs.brake ? 1 : 0,
      7,
      delta
    );

    const currentSpeed = Math.max(0, this.speedKmh);
    const topSpeed = Math.max(1, bike.topSpeedKmh);

    if (this.brakeIntensity > 0.05) {
      this.speedKmh = Math.max(
        0,
        currentSpeed -
          bike.brakeRate * this.brakeIntensity * delta
      );
    } else if (this.throttleIntensity > 0.02) {
      if (this.inputs.boost) {
        this.speedKmh =
          currentSpeed +
          bike.accelRate * 1.3 * this.throttleIntensity * delta;
      } else {
        const normalized = Math.min(1, currentSpeed / topSpeed);
        const power = Math.max(
          0.24,
          1 - Math.pow(normalized, 1.35)
        );

        this.speedKmh = Math.min(
          topSpeed,
          currentSpeed +
            bike.accelRate *
              this.throttleIntensity *
              power *
              delta
        );
      }
    } else {
      this.speedKmh = Math.max(
        0,
        currentSpeed -
          (0.25 + (currentSpeed / 100) * 0.35) * delta
      );
    }

    const speedRatio = THREE.MathUtils.clamp(
      this.speedKmh / topSpeed,
      0.2,
      1
    );

    const steerSpeed = bike.steerRate * speedRatio;

    this.playerX += steerDir * steerSpeed * delta;

    const maxRoadOffset = Math.max(
      2,
      GAME_CONSTANTS.GUARDRAIL_OFFSET - 0.75
    );

    this.playerX = THREE.MathUtils.clamp(
      this.playerX,
      -maxRoadOffset,
      maxRoadOffset
    );

    this.targetLean =
      -steerDir * GAME_CONSTANTS.MAX_LEAN_ANGLE;

    this.currentLean = THREE.MathUtils.damp(
      this.currentLean,
      this.targetLean,
      7,
      delta
    );

    const speedMs = this.speedKmh / 3.6;
    const previousPlayerZ = this.playerZ;

    this.playerZ -= speedMs * delta;
    this.distanceMeters += speedMs * delta;

    this.scenery.update(this.playerZ);

    this.traffic.update(
      delta,
      this.playerX,
      this.playerZ,
      this.speedKmh,
      previousPlayerZ
    );

    this.maxSpeedReached = Math.max(
      this.maxSpeedReached,
      Math.round(this.speedKmh)
    );

    this.updateGears();
    this.updatePlayerBikeTransform();
    this.updateCameraPerspective();

    this.skyDome.position.copy(this.camera.position);

    const time = this.clock.getElapsedTime();

    this.cockpit.updatePhysics(
      steerDir,
      this.inputs.brake,
      this.throttleIntensity,
      this.speedKmh,
      time
    );

    this.cockpit.updateDash(
      this.speedKmh,
      this.rpmNorm,
      this.gear,
      this.distanceMeters
    );

    sounds.updateEngine(
      this.speedKmh,
      this.rpmNorm,
      this.inputs.throttle,
      this.inputs.brake
    );

    sounds.setHorn(this.inputs.horn);

    if (this.mode === 'time-rush') {
      this.timeLeft -= delta;

      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endGame();
      }
    }

    if (
      this.onStatsUpdate &&
      Math.floor(time * 30) % 2 === 0
    ) {
      this.onStatsUpdate(this.getStatsSnapshot());
    }
  }

  private updateGears() {
    const gearCount = this.currentBike.id.includes('450')
      ? 6
      : 5;

    const speed = Math.max(0, this.speedKmh);
    const topSpeed = Math.max(
      1,
      this.currentBike.topSpeedKmh
    );

    const normalized = THREE.MathUtils.clamp(
      speed / topSpeed,
      0,
      1
    );

    if (normalized < 0.08) {
      this.gear = 1;
    } else {
      this.gear = THREE.MathUtils.clamp(
        Math.floor(normalized * gearCount) + 1,
        1,
        gearCount
      );
    }

    const gearProgress = (normalized * gearCount) % 1;

    this.rpmNorm = THREE.MathUtils.clamp(
      0.18 + gearProgress * 0.72,
      0.12,
      1
    );
  }

  private updateCrash(delta: number) {
    this.crashTimer += delta;

    this.playerBikeGroup.rotation.x +=
      this.crashAngularVel.x * delta;

    this.playerBikeGroup.rotation.y +=
      this.crashAngularVel.y * delta;

    this.playerBikeGroup.rotation.z +=
      this.crashAngularVel.z * delta;

    this.speedKmh = Math.max(
      0,
      this.speedKmh - 180 * delta
    );

    this.camera.position.y +=
      Math.sin(this.crashTimer * 12) * 0.012;

    if (this.crashTimer >= 2.2) {
      this.endGame();
    }
  }

  private updateCameraPerspective() {
    if (this.isOpenWorld && this.openWorld) {
      const roadYaw = this.openWorld.getRoadYaw(
        this.playerZ
      );

      const cameraPosition = this.openWorld.getWorldPosition(
        this.playerX,
        this.playerZ + 5.5
      );

      cameraPosition.y += 3.2;

      this.camera.position.copy(cameraPosition);
      this.camera.rotation.order = 'YXZ';

      this.camera.rotation.set(
        GAME_CONSTANTS.CAMERA_BASE_PITCH,
        roadYaw,
        this.currentLean * 0.45,
        'YXZ'
      );

      return;
    }

    const roadYaw = this.scenery.roadPath.getYaw(
      -this.playerZ
    );

    const cameraPosition = this.scenery.roadPath.toWorld(
      -this.playerZ - this.RIDER_CAMERA_BACK_OFFSET,
      this.playerX,
      GAME_CONSTANTS.CAMERA_HEIGHT
    );

    this.camera.position.copy(cameraPosition);
    this.camera.rotation.order = 'YXZ';

    this.camera.rotation.set(
      GAME_CONSTANTS.CAMERA_BASE_PITCH,
      roadYaw,
      this.currentLean * 0.45,
      'YXZ'
    );
  }

  public endGame() {
    if (this.isGameOver) return;

    this.isGameOver = true;
    this.isRunning = false;
    this.isPaused = false;
    this.inputs.boost = false;

    sounds.stopAll();

    const finalStats = this.getStatsSnapshot();

    this.onGameOver?.(finalStats);
  }

  public getStatsSnapshot(): GameStats {
    return {
      speedKmh: Math.round(this.speedKmh),
      rpmNorm: this.rpmNorm,
      gear: this.gear,
      distanceMeters: Math.floor(this.distanceMeters),
      score: Math.floor(this.score),
      closeCalls: this.closeCallsCount,
      combo: this.comboStreak,
      timeLeft: Math.ceil(this.timeLeft),
      gameOver: this.isGameOver,
      gameStarted: this.isRunning,
      isPaused: this.isPaused,
      lastCloseCallText: null,
      lastCloseCallPoints: 0,
    } as GameStats;
  }

  public setInput(
    input: keyof InputState,
    pressed: boolean
  ) {
    this.inputs[input] = pressed;

    if (input === 'horn') {
      sounds.setHorn(pressed);
    }
  }

  public setBoost(enabled: boolean) {
    this.inputs.boost = enabled;
  }

  public setPaused(paused: boolean) {
    if (paused) {
      this.pauseGame();
    } else {
      this.resumeGame();
    }
  }

  public setBike(bike: MotorcycleConfig) {
    this.setMotorcycle(bike);
  }

  public setMode(mode: GameMode) {
    this.mode = mode;
    this.traffic.setMode(mode);
  }

  public setOpenWorld3DMode(enabled: boolean) {
    try {
      localStorage.setItem(
        'moto_rider_3d_mod_visible',
        String(enabled)
      );
    } catch {
      // Storage may be unavailable.
    }
  }

  public setSize(width: number, height: number) {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);

    this.camera.aspect = safeWidth / safeHeight;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(safeWidth, safeHeight);
  }

  private onResize = () => {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.setSize(width, height);
  };

  public stopGame() {
    this.isRunning = false;
    this.isPaused = false;
    this.inputs.boost = false;
    this.inputs.horn = false;

    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = 0;
    }

    sounds.stopAll();
  }

  public destroy() {
    this.stopGame();

    window.removeEventListener(
      'resize',
      this.onResize
    );

    window.removeEventListener(
      GRAPHICS_EVENT,
      this.onGraphicsModeChange
    );

    this.openWorld?.dispose();
    this.openWorld = null;

    this.clearRemotePlayers();

    this.traffic.dispose();
    this.scenery.dispose();
    this.cockpit.dispose();

    this.playerBikeGroup.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;

      object.geometry.dispose();

      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];

      materials.forEach((material) => {
        material.dispose();
      });
    });

    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;

      if (object === this.skyDome) {
        object.geometry.dispose();

        const material = object.material as THREE.Material & {
          map?: THREE.Texture | null;
        };

        material.map?.dispose();
        material.dispose();
      }
    });

    this.scene.environment = null;

    this.renderer.renderLists.dispose();
    this.renderer.dispose();

    if (
      this.renderer.domElement.parentElement ===
      this.container
    ) {
      this.container.removeChild(
        this.renderer.domElement
      );
    }
  }
}

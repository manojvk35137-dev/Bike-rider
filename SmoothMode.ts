
import * as THREE from 'three';

export const SMOOTH_MODE_STORAGE_KEY = 'moto_rider_smooth_mode';
export const GRAPHICS_MODE_EVENT = 'moto-rider-graphics-change';

export interface SmoothModeOptions {
  width?: number;
  height?: number;
  devicePixelRatio?: number;
  isMobile?: boolean;
  isSoftwareGl?: boolean;
  hideObjects?: THREE.Object3D[];
}

export interface SmoothModeProfile {
  pixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  maxAnisotropy: number;
}

const BACKUP_LOW_FPS = 25;
const BACKUP_HIGH_FPS = 35;
const LOW_FPS_DELAY = 2000;
const HIGH_FPS_DELAY = 8000;

export class SmoothModeController {
  private enabled = false;
  private backupActive = false;

  private frameCount = 0;
  private lastSampleTime = 0;
  private lowFpsSince = 0;
  private highFpsSince = 0;
  private fps = 60;

  private previousLightShadow =
    new WeakMap<THREE.Light, boolean>();

  private previousObjectVisibility =
    new WeakMap<THREE.Object3D, boolean>();

  isEnabled(): boolean {
    return this.enabled;
  }

  isBackupActive(): boolean {
    return this.backupActive;
  }

  getFPS(): number {
    return this.fps;
  }

  static readSetting(): boolean {
    try {
      return typeof localStorage !== 'undefined' &&
        localStorage.getItem(SMOOTH_MODE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  static getProfile(
    enabled: boolean,
    options: SmoothModeOptions = {},
  ): SmoothModeProfile {
    const mobile = options.isMobile ?? false;
    const softwareGl = options.isSoftwareGl ?? false;
    const ratio = options.devicePixelRatio ??
      (typeof window !== 'undefined'
        ? window.devicePixelRatio || 1
        : 1);

    if (softwareGl) {
      return {
        pixelRatio: 0.65,
        antialias: false,
        shadows: false,
        maxAnisotropy: 1,
      };
    }

    if (enabled) {
      return {
        pixelRatio: Math.min(ratio, mobile ? 0.7 : 0.85),
        antialias: false,
        shadows: false,
        maxAnisotropy: 2,
      };
    }

    return {
      pixelRatio: Math.min(ratio, mobile ? 1.25 : 2),
      antialias: !mobile,
      shadows: true,
      maxAnisotropy: mobile ? 4 : 8,
    };
  }

  /**
   * Call once per animation frame.
   * Backup is allowed only while Smooth Mode is ON.
   */
  monitorFrame(now: number = performance.now()): boolean {
    if (!this.enabled) {
      this.resetBackup();
      return false;
    }

    this.frameCount++;

    if (!this.lastSampleTime) {
      this.lastSampleTime = now;
      return this.backupActive;
    }

    const elapsed = now - this.lastSampleTime;

    if (elapsed < 1000) {
      return this.backupActive;
    }

    this.fps = (this.frameCount * 1000) / elapsed;
    this.frameCount = 0;
    this.lastSampleTime = now;

    if (this.fps < BACKUP_LOW_FPS) {
      this.highFpsSince = 0;

      if (!this.lowFpsSince) {
        this.lowFpsSince = now;
      }

      if (now - this.lowFpsSince >= LOW_FPS_DELAY) {
        this.backupActive = true;
      }
    } else if (this.fps > BACKUP_HIGH_FPS) {
      this.lowFpsSince = 0;

      if (!this.highFpsSince) {
        this.highFpsSince = now;
      }

      if (now - this.highFpsSince >= HIGH_FPS_DELAY) {
        this.backupActive = false;
      }
    } else {
      this.lowFpsSince = 0;
      this.highFpsSince = 0;
    }

    return this.backupActive;
  }

  private resetBackup(): void {
    this.backupActive = false;
    this.frameCount = 0;
    this.lastSampleTime = 0;
    this.lowFpsSince = 0;
    this.highFpsSince = 0;
    this.fps = 60;
  }

  apply(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    smoothEnabled: boolean,
    options: SmoothModeOptions = {},
  ): void {
    this.enabled = smoothEnabled;

    if (!smoothEnabled) {
      this.resetBackup();
    }

    const effectiveEnabled =
      smoothEnabled && this.backupActive;

    const profile = SmoothModeController.getProfile(
      effectiveEnabled,
      options,
    );

    const width = Math.max(
      1,
      options.width ??
        (typeof window !== 'undefined' ? window.innerWidth : 1),
    );

    const height = Math.max(
      1,
      options.height ??
        (typeof window !== 'undefined' ? window.innerHeight : 1),
    );

    renderer.setPixelRatio(profile.pixelRatio);
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = profile.shadows;

    scene.traverse((object) => {
      if (object instanceof THREE.Light) {
        if (effectiveEnabled) {
          if (!this.previousLightShadow.has(object)) {
            this.previousLightShadow.set(
              object,
              object.castShadow,
            );
          }
          object.castShadow = false;
        } else {
          const previous =
            this.previousLightShadow.get(object);

          if (previous !== undefined) {
            object.castShadow = previous;
          }
        }
      }
    });

    for (const object of options.hideObjects ?? []) {
      if (effectiveEnabled) {
        if (!this.previousObjectVisibility.has(object)) {
          this.previousObjectVisibility.set(
            object,
            object.visible,
          );
        }
        object.visible = false;
      } else {
        const previous =
          this.previousObjectVisibility.get(object);

        if (previous !== undefined) {
          object.visible = previous;
        }
      }
    }
  }

  resize(
    renderer: THREE.WebGLRenderer,
    width: number,
    height: number,
  ): void {
    renderer.setSize(
      Math.max(1, width),
      Math.max(1, height),
      false,
    );
  }

  static saveSetting(enabled: boolean): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          SMOOTH_MODE_STORAGE_KEY,
          String(enabled),
        );
      }
    } catch {
      // Storage may be unavailable.
    }
  }

  static notifyGame(enabled: boolean): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(GRAPHICS_MODE_EVENT, {
          detail: { smoothMode: enabled },
        }),
      );
    }
  }
}

export default SmoothModeController;

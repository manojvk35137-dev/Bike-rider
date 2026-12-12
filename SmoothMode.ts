import * as THREE from 'three';

/**

- Central graphics controller for Moto Rider.
- 
- Use the existing Smooth button in StartScreen to update the
- "moto_rider_smooth_mode" setting and dispatch the existing
- "moto-rider-graphics-change" event.
- 
- GameEngine can create one controller and call:
- smoothController.apply(renderer, scene, smoothEnabled, {
- width: window.innerWidth,
- height: window.innerHeight,
- isMobile,
- isSoftwareGl,
- });
  */

export const SMOOTH_MODE_STORAGE_KEY = 'moto_rider_smooth_mode';
export const GRAPHICS_MODE_EVENT = 'moto-rider-graphics-change';

export interface SmoothModeOptions {
width?: number;
height?: number;
devicePixelRatio?: number;
isMobile?: boolean;
isSoftwareGl?: boolean;
/** Optional extra objects that should be hidden in Smooth Mode. */
hideObjects?: THREE.Object3D[];
}

export interface SmoothModeProfile {
pixelRatio: number;
antialias: boolean;
shadows: boolean;
maxAnisotropy: number;
}

export class SmoothModeController {
private enabled = false;
private previousLightShadow = new WeakMap<THREE.Light, boolean>();
private previousObjectVisibility = new WeakMap<THREE.Object3D, boolean>();

isEnabled(): boolean {
return this.enabled;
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
const deviceRatio = options.devicePixelRatio ??
(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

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
    pixelRatio: Math.min(deviceRatio, mobile ? 0.7 : 0.85),  
    antialias: false,  
    shadows: false,  
    maxAnisotropy: 2,  
  };  
}  

return {  
  pixelRatio: Math.min(deviceRatio, mobile ? 1.25 : 2),  
  antialias: !mobile,  
  shadows: true,  
  maxAnisotropy: mobile ? 4 : 8,  
};

}

apply(
renderer: THREE.WebGLRenderer,
scene: THREE.Scene,
enabled: boolean,
options: SmoothModeOptions = {},
): void {
this.enabled = enabled;

const profile = SmoothModeController.getProfile(enabled, options);  
const width = Math.max(1, options.width ??  
  (typeof window !== 'undefined' ? window.innerWidth : 1));  
const height = Math.max(1, options.height ??  
  (typeof window !== 'undefined' ? window.innerHeight : 1));  

renderer.setPixelRatio(profile.pixelRatio);  
renderer.setSize(width, height, false);  
renderer.shadowMap.enabled = profile.shadows;  

scene.traverse((object) => {  
  if (object instanceof THREE.Light) {  
    if (enabled) {  
      if (!this.previousLightShadow.has(object)) {  
        this.previousLightShadow.set(object, object.castShadow);  
      }  
      object.castShadow = false;  
    } else {  
      const previous = this.previousLightShadow.get(object);  
      if (previous !== undefined) object.castShadow = previous;  
    }  
  }  
});  

for (const object of options.hideObjects ?? []) {  
  if (enabled) {  
    if (!this.previousObjectVisibility.has(object)) {  
      this.previousObjectVisibility.set(object, object.visible);  
    }  
    object.visible = false;  
  } else {  
    const previous = this.previousObjectVisibility.get(object);  
    if (previous !== undefined) object.visible = previous;  
  }  
}

}

/** Call after the renderer has been resized, if needed. */
resize(renderer: THREE.WebGLRenderer, width: number, height: number): void {
renderer.setSize(Math.max(1, width), Math.max(1, height), false);
}

/** Save the current setting. The existing Smooth button can call this. */
static saveSetting(enabled: boolean): void {
try {
if (typeof localStorage !== 'undefined') {
localStorage.setItem(SMOOTH_MODE_STORAGE_KEY, String(enabled));
}
} catch {
// Storage may be unavailable; the game can still run in this session.
}
}

/** Dispatch the same event already used by the game's Smooth button. */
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

Edhano?

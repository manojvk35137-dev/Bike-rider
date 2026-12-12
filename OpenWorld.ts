
import { SceneryManager } from './Scenery';

export class OpenWorld {
  private scenery: SceneryManager;
  private disposed = false;

  constructor(scenery: SceneryManager) {
    this.scenery = scenery;

    // Reuse the existing 3D mountain map.
    this.scenery.setVisible(true);
    this.scenery.reset(0);
  }

  public update(playerX: number, playerZ: number): void {
    if (
      this.disposed ||
      !Number.isFinite(playerX) ||
      !Number.isFinite(playerZ)
    ) {
      return;
    }

    // The existing 3D scenery follows the player's road distance.
    this.scenery.update(playerZ);
  }

  public getHeightAt(playerX: number, playerZ: number): number {
    if (this.disposed) return 0;

    return this.scenery.roadPath
      .toWorld(-playerZ, playerX, 0).y;
  }

  public getWorldPosition(
    playerX: number,
    playerZ: number
  ) {
    return this.scenery.roadPath.toWorld(
      -playerZ,
      playerX,
      0
    );
  }

  public getRoadYaw(playerZ: number): number {
    return this.scenery.roadPath.getYaw(-playerZ);
  }

  public dispose(): void {
    // Do not dispose SceneryManager.
    // It is shared with Race Mode.
    this.disposed = true;
  }
}

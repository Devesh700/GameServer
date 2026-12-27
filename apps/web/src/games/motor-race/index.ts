import { MotorRaceEngine } from './MotorRaceEngine';
import type {
  MotorRaceCallbacks,
  MotorRaceCameraMode,
  MotorRaceController,
  MotorRaceHudState,
  MountMotorRaceOptions
} from './types';

export {
  MotorRaceEngine,
  type MotorRaceCallbacks,
  type MotorRaceCameraMode,
  type MotorRaceController,
  type MotorRaceHudState,
  type MountMotorRaceOptions
};

/**
 * Mounts the 3D Three.js Motor Race client into the given <GameCanvas /> container
 * and returns a cleanup function to dispose the renderer and listeners on unmount.
 */
export function mountMotorRaceGame(
  options: MountMotorRaceOptions
): () => void {
  const engine = new MotorRaceEngine(options);
  options.onReady?.({
    cycleCamera: () => engine.cycleCamera(),
    setCameraMode: (mode) => engine.setCameraMode(mode),
    resetCameraOrbit: () => engine.resetCameraOrbit()
  });
  return () => {
    engine.dispose();
  };
}

import { CarRaceGame } from './CarRaceGame';
import type { CarRaceMountOptions } from './types';

export { CarRaceGame } from './CarRaceGame';
export type {
  CameraMode,
  CarRaceCallbacks,
  CarRaceControls,
  CarRaceHudState,
  CarRaceMountOptions,
  TouchInputState
} from './types';

/**
 * Mounts the 3D Three.js Car Race client inside `options.container` and returns
 * a cleanup function suitable for `<GameCanvas onMount={...} />`.
 */
export function mountCarRace(options: CarRaceMountOptions): () => void {
  const game = new CarRaceGame(options);
  return () => {
    game.destroy();
  };
}

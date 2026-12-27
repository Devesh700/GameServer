import * as Phaser from 'phaser';
import { CarRaceScene } from './CarRaceScene';
import type { CarRaceMountOptions } from './types';

export { CarRaceScene } from './CarRaceScene';
export type {
  CarRaceCallbacks,
  CarRaceHudState,
  CarRaceMountOptions,
  TouchInputState
} from './types';

/**
 * Mounts the Phaser Car Race client inside `options.container` and returns a
 * cleanup function suitable for `<GameCanvas onMount={...} />`.
 */
export function mountCarRace(options: CarRaceMountOptions): () => void {
  const { container, room, touchInputRef, callbacks } = options;

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: container.clientWidth || 1280,
    height: container.clientHeight || 720,
    backgroundColor: '#132d19',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    scene: [CarRaceScene]
  });

  game.registry.set('carRaceInit', {
    room,
    touchInputRef,
    callbacks
  });

  return () => {
    game.destroy(true);
  };
}

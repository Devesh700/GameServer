import * as Phaser from 'phaser';
import type { Room } from 'colyseus.js';
import type { TouchInputState } from '@/components/TouchControls';
import {
  MotorRaceScene,
  type MotorRaceCallbacks,
  type MotorRaceHudState,
  type MotorRaceSceneConfig
} from './MotorRaceScene';

export {
  MotorRaceScene,
  type MotorRaceCallbacks,
  type MotorRaceHudState,
  type MotorRaceSceneConfig
};

export interface MountMotorRaceOptions {
  container: HTMLDivElement;
  room: Room;
  touchInputRef?: { current: TouchInputState };
  callbacks?: MotorRaceCallbacks;
}

/**
 * Mounts the Phaser Motor Race client into the given <GameCanvas /> container
 * and returns a cleanup function to destroy the game instance on unmount.
 */
export function mountMotorRaceGame({
  container,
  room,
  touchInputRef,
  callbacks
}: MountMotorRaceOptions): () => void {
  const scene = new MotorRaceScene({
    room,
    touchInputRef,
    callbacks
  });

  const width = Math.max(320, container.clientWidth || 960);
  const height = Math.max(240, container.clientHeight || 600);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width,
    height,
    backgroundColor: '#090d16',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    render: {
      antialias: true,
      pixelArt: false
    },
    scene: [scene]
  });

  return () => {
    game.destroy(true);
  };
}

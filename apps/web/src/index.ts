import { GAME_CATALOG } from '@gamehub/shared';

export function getAvailableGames() {
  return GAME_CATALOG.filter((game) => game.isAvailable);
}

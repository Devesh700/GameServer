export type SteeringAssistLevel = 'low' | 'medium' | 'high';
export type TouchSteeringMode = 'wheel' | 'gyro';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type OrientationMode = 'auto' | 'portrait' | 'landscape';

export interface GameSettings {
  abs: boolean;
  tcs: boolean;
  esc: boolean;
  steeringAssist: SteeringAssistLevel;
  steeringSensitivity: number; // 0.5 .. 1.5
  touchSteeringMode: TouchSteeringMode;
  graphicsQuality: GraphicsQuality;
  orientationMode: OrientationMode;
}

const STORAGE_KEY = 'gamehub_car_settings_v1';

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  abs: true,
  tcs: true,
  esc: true,
  steeringAssist: 'medium',
  steeringSensitivity: 1.0,
  touchSteeringMode: 'wheel',
  graphicsQuality: 'high',
  orientationMode: 'auto'
};

export function loadGameSettings(): GameSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_GAME_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GAME_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      abs: typeof parsed.abs === 'boolean' ? parsed.abs : DEFAULT_GAME_SETTINGS.abs,
      tcs: typeof parsed.tcs === 'boolean' ? parsed.tcs : DEFAULT_GAME_SETTINGS.tcs,
      esc: typeof parsed.esc === 'boolean' ? parsed.esc : DEFAULT_GAME_SETTINGS.esc,
      steeringAssist:
        parsed.steeringAssist === 'low' ||
        parsed.steeringAssist === 'medium' ||
        parsed.steeringAssist === 'high'
          ? parsed.steeringAssist
          : DEFAULT_GAME_SETTINGS.steeringAssist,
      steeringSensitivity:
        typeof parsed.steeringSensitivity === 'number' &&
        Number.isFinite(parsed.steeringSensitivity)
          ? Math.max(0.5, Math.min(1.5, parsed.steeringSensitivity))
          : DEFAULT_GAME_SETTINGS.steeringSensitivity,
      touchSteeringMode:
        parsed.touchSteeringMode === 'gyro' || parsed.touchSteeringMode === 'wheel'
          ? parsed.touchSteeringMode
          : DEFAULT_GAME_SETTINGS.touchSteeringMode,
      graphicsQuality:
        parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : DEFAULT_GAME_SETTINGS.graphicsQuality,
      orientationMode:
        parsed.orientationMode === 'auto' ||
        parsed.orientationMode === 'portrait' ||
        parsed.orientationMode === 'landscape'
          ? parsed.orientationMode
          : DEFAULT_GAME_SETTINGS.orientationMode
    };
  } catch {
    return { ...DEFAULT_GAME_SETTINGS };
  }
}

export function saveGameSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

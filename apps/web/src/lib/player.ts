const NICKNAME_STORAGE_KEY = 'gamehub_guest_nickname';
const COLOR_STORAGE_KEY = 'gamehub_vehicle_color';

export const VEHICLE_COLORS = [
  { label: 'Cobalt', hex: '#3b82f6' },
  { label: 'Blaze', hex: '#f97316' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Crimson', hex: '#ef4444' },
  { label: 'Violet', hex: '#8b5cf6' },
  { label: 'Amber', hex: '#f59e0b' }
];

export function generateDefaultNickname(): string {
  const num = Math.floor(100 + Math.random() * 900);
  return `Racer${num}`;
}

export function getSavedNickname(): string {
  if (typeof window === 'undefined') return 'Racer';
  const stored = window.localStorage.getItem(NICKNAME_STORAGE_KEY)?.trim();
  if (stored) return stored;
  const generated = generateDefaultNickname();
  window.localStorage.setItem(NICKNAME_STORAGE_KEY, generated);
  return generated;
}

export function saveNickname(name: string): string {
  const sanitized = name.trim().slice(0, 18) || generateDefaultNickname();
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, sanitized);
  }
  return sanitized;
}

export function getSavedVehicleColor(): string {
  if (typeof window === 'undefined') return VEHICLE_COLORS[0].hex;
  const stored = window.localStorage.getItem(COLOR_STORAGE_KEY)?.trim();
  if (stored) return stored;
  return VEHICLE_COLORS[0].hex;
}

export function saveVehicleColor(hex: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(COLOR_STORAGE_KEY, hex);
  }
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

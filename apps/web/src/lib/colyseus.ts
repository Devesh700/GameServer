import { Client, type Room } from 'colyseus.js';
import type { JoinRoomOptions } from '@gamehub/shared';

const DEFAULT_SERVER_URL = 'ws://localhost:2567';

export function getGameServerWsUrl(): string {
  const raw = process.env.NEXT_PUBLIC_GAME_SERVER_URL?.trim() || DEFAULT_SERVER_URL;
  if (raw.startsWith('https://')) {
    return raw.replace(/^https:\/\//, 'wss://');
  }
  if (raw.startsWith('http://')) {
    return raw.replace(/^http:\/\//, 'ws://');
  }
  return raw;
}

export function getGameServerHttpUrl(): string {
  const wsUrl = getGameServerWsUrl();
  if (wsUrl.startsWith('wss://')) {
    return wsUrl.replace(/^wss:\/\//, 'https://');
  }
  if (wsUrl.startsWith('ws://')) {
    return wsUrl.replace(/^ws:\/\//, 'http://');
  }
  return wsUrl;
}

export interface ConnectRoomCallbacks {
  onStatus?: (statusMessage: string) => void;
  signal?: AbortSignal;
  maxAttempts?: number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

export async function wakeGameServer(
  onStatus?: (statusMessage: string) => void,
  signal?: AbortSignal
): Promise<boolean> {
  const healthUrl = `${getGameServerHttpUrl().replace(/\/$/, '')}/health`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const onOuterAbort = () => controller.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });

    const res = await fetch(healthUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onOuterAbort);
    return res.ok;
  } catch {
    onStatus?.('Waking up game server...');
    return false;
  }
}

export async function connectToGameRoom(
  options: JoinRoomOptions,
  callbacks: ConnectRoomCallbacks = {}
): Promise<Room> {
  const { onStatus, signal, maxAttempts = 6 } = callbacks;
  const wsUrl = getGameServerWsUrl();
  const client = new Client(wsUrl);

  const backoffMs = [1500, 2500, 4000, 6000, 8000, 10000];
  let lastError: unknown = null;

  onStatus?.('Connecting to game server...');

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    try {
      if (attempt > 1) {
        onStatus?.(`Waking up game server... (attempt ${attempt}/${maxAttempts})`);
        await wakeGameServer(onStatus, signal);
      }

      const room = await client.joinOrCreate(options.gameSlug, {
        ...options,
        mapId: options.mapId ?? 'coastal-highway',
        mode: options.mode ?? 'circuit'
      });
      return room;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastError = err;
      if (attempt < maxAttempts) {
        onStatus?.('Waking up game server...');
        const waitMs = backoffMs[Math.min(attempt - 1, backoffMs.length - 1)];
        await sleep(waitMs, signal);
      }
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : 'Unable to reach game server';
  throw new Error(message);
}

import http from 'node:http';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import cors from 'cors';
import express from 'express';
import { CarRaceRoom } from './rooms/CarRaceRoom.js';
import { MotorRaceRoom } from './rooms/MotorRaceRoom.js';

const PORT = Number(process.env.PORT ?? 2567);

const allowedOriginsRaw = process.env.ALLOWED_ORIGINS;
const allowedOrigins = allowedOriginsRaw
  ? allowedOriginsRaw
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  : [];

const app = express();
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : '*',
    credentials: true
  })
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer
  })
});

gameServer.define('car-race', CarRaceRoom).filterBy(['roomCode', 'mapId', 'mode']);
gameServer.define('motor-race', MotorRaceRoom).filterBy(['roomCode', 'mapId', 'mode']);

httpServer.listen(PORT, () => {
  console.log(`[game-server] Listening on port ${PORT}`);
});

function shutdown(signal: string): void {
  console.log(`[game-server] Received ${signal}, shutting down...`);
  void gameServer.gracefullyShutdown(false).then(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

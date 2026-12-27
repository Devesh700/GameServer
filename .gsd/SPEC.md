# SPEC.md — Project Specification

> **Status**: `FINALIZED`

## Vision
**GameHub** is a browser-based multiplayer mini-games platform featuring smooth 60 FPS real-time graphics games—starting with **Car Race** and **Motor Race**—hosted on a $0/month free-tier stack (Vercel/Cloudflare Pages, Render, Supabase) with a Dockerized Colyseus game server for zero-rewrite migration to Hostinger VPS, AWS, or GCP.

## Goals
1. **Zero-Friction Instant Play**: Players join a multiplayer race in under 15 seconds via Guest mode or Supabase Auth, using Quick Match or 6-character Private Room codes.
2. **Smooth Real-Time Multiplayer**: Deliver 60 FPS WebGL rendering (Phaser 3 isolated from React state) synced with a 20 Hz authoritative Colyseus WebSocket server using client-side prediction and entity interpolation.
3. **Free-to-Paid Portability**: Run Phase 1 on free tiers (`apps/web` on Vercel/Cloudflare Pages, `apps/game-server` on Render, DB/Auth on Supabase) and migrate `apps/game-server` via Docker to Hostinger VPS, AWS, or GCP by updating a single environment variable.
4. **Modular Multi-Game Architecture**: Share physics constants, track data, room contracts (`packages/shared`), auth, lobby, and leaderboards across Car Race, Motor Race, and future mini-games.

## Non-Goals (Out of Scope for v1.0)
- Real-money wagering, payment processing, or in-app purchases.
- Native iOS/Android app store builds (browser-first responsive desktop + mobile touch).
- Complex 3D open-world environments (v1.0 uses fast-loading Phaser 3 2D/2.5D WebGL).
- Voice/video chat in rooms.

## Users
- **Casual Browser Gamers**: Looking for quick 1–3 minute multiplayer races on desktop or mobile.
- **Social Friend Groups**: Creating private rooms with shareable codes.
- **Competitive Players**: Chasing fastest lap times and global leaderboard ranks.

## Constraints
- **Tech Stack**: `pnpm` workspaces + Turborepo, Next.js (App Router) + TypeScript + Tailwind CSS, Phaser 3, Node.js + Colyseus, Supabase (PostgreSQL + Auth), Docker.
- **Performance**: Game loop must stay outside React state (`<GameCanvas />` via `useRef`); < 5 MB initial asset bundle per game.
- **Free Tier**: Must handle Render free-tier cold starts gracefully on the frontend.
- **Portability**: No vendor-locked runtime APIs inside `apps/game-server` core room logic.

## Success Criteria
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass across `web`, `game-server`, and `shared`.
- [ ] 2+ browser clients can race together in real time in both **Car Race** and **Motor Race** with synchronized laps, checkpoints, and podium results.
- [ ] Match results and best laps persist to Supabase and render on `/leaderboards`.
- [ ] `apps/game-server/Dockerfile` builds and runs cleanly for Hostinger/AWS/GCP deployment.

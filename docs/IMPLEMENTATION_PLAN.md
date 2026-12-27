# Implementation Plan & Swarm Execution Roadmap — GameHub

This plan breaks the build into sequential milestones and parallelizable **Swarm Agent** tracks, designed to work with **GSD** and Antigravity swarm agents.

---

## Milestone 0: Monorepo & Shared Foundation
**Goal**: Working `pnpm` + Turborepo workspace, TypeScript configs, and shared contracts.
- Initialize root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.gitignore`, `.env.example`.
- Scaffold `packages/shared` with game types, vehicle physics constants, track/checkpoint definitions, and input/state interfaces.
- Verify `pnpm typecheck` passes across empty apps.

## Milestone 1: Web Portal, Auth & Lobby Shell (`apps/web`)
**Goal**: Playable-looking portal with game catalog, guest/Supabase auth, and room join UI.
- Scaffold Next.js (App Router) + TypeScript + Tailwind CSS in `apps/web`.
- Build home page with game cards (`Car Race`, `Motor Race`), quick-match & private room code modal.
- Integrate Supabase Auth (optional login) + Guest nickname persistence in `localStorage`.
- Build reusable `<GameCanvas />` wrapper and `<TouchControls />` overlay.

## Milestone 2: Real-Time Game Server & Car Race MVP (`apps/game-server` + `apps/web/src/games/car-race`)
**Goal**: End-to-end multiplayer Car Race running locally at 60 FPS client / 20 Hz server.
- Scaffold Node.js + TypeScript + Colyseus in `apps/game-server` with `/health` endpoint.
- Implement `RaceState` schema and `BaseRaceRoom` (lobby, 3-2-1 countdown, 3-lap checkpoint tracking, AI bot fallback, finish podium).
- Implement `CarRaceRoom` with car physics, boost pads, and off-track drag.
- Build Phaser 3 `CarRaceScene` with procedural/lightweight track & car graphics, HUD, client prediction, and remote interpolation.

## Milestone 3: Motor Race, Leaderboards & Polish
**Goal**: Second playable multiplayer game + persistent leaderboards.
- Implement `MotorRaceRoom` (higher top speed, lean/drift handling, nitro pickups, obstacle cones).
- Build Phaser 3 `MotorRaceScene` with bike sprites/effects and HUD.
- Add Supabase SQL migrations for `profiles`, `matches`, `match_results` + `/leaderboards` page.
- Add cold-start connection handler ("Waking up server...") for Render free tier.

## Milestone 4: Containerization & Deployment
**Goal**: Live free-tier deployment + production Docker setup for Hostinger/AWS/GCP.
- Create multi-stage `apps/game-server/Dockerfile` and `docker-compose.yml` (with Caddy/Nginx example for Hostinger VPS).
- Add `render.yaml` for 1-click Render free tier deploy.
- Deploy `apps/web` to Vercel / Cloudflare Pages and `apps/game-server` to Render.
- Run end-to-end multiplayer smoke test across 2+ browser clients.

---

## Swarm Agent Task Allocation (When Launching `/swarm`)

| Swarm Worker | Workspace Mode | Owned Paths | Primary Deliverable |
| :--- | :--- | :--- | :--- |
| `shared-architect` | `inherit` (runs first) | `packages/shared/`, root configs | Monorepo setup + shared types/tracks/physics |
| `portal-ui` | `share` | `apps/web/src/app/`, `components/`, `lib/` | Next.js portal, auth, lobby, leaderboards, `<GameCanvas />` |
| `server-engineer` | `share` | `apps/game-server/src/` | Colyseus server, `BaseRaceRoom`, `CarRaceRoom`, `MotorRaceRoom`, Supabase sync |
| `car-race-dev` | `share` | `apps/web/src/games/car-race/` | Phaser 3 Car Race scene, HUD, interpolation |
| `motor-race-dev` | `share` | `apps/web/src/games/motor-race/` | Phaser 3 Motor Race scene, HUD, nitro/obstacles |
| `devops-infra` | `share` | `Dockerfile`, `docker-compose.yml`, `render.yaml`, `.env.example` | Dockerization, Render & Hostinger/AWS/GCP deploy configs |
| `qa-verifier` | `inherit` (runs last) | Read-only + test runner | `pnpm typecheck`, `pnpm lint`, `pnpm build`, live local E2E check |

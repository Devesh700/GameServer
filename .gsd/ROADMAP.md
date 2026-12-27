# ROADMAP.md

> **Current Phase**: All Phases Complete (v1.0 Ready for Deployment)
> **Milestone**: v1.0

## Must-Haves (from SPEC)
- [x] Monorepo (`pnpm` + Turborepo) with `packages/shared`, `apps/web`, `apps/game-server`
- [x] Authoritative 20 Hz Colyseus server + 60 FPS Phaser 3 client (isolated from React state)
- [x] Playable multiplayer **Car Race** and **Motor Race** with desktop & mobile controls
- [x] Guest play + Supabase Auth + persistent `/leaderboards`
- [x] Dockerized `game-server` + Render free-tier config + Hostinger/AWS/GCP readiness

## Phases

### Phase 1: Monorepo & Shared Contracts Foundation
**Status**: ✅ Complete (`01-01-SUMMARY.md`)
**Objective**: Scaffold `pnpm` + Turborepo monorepo, TypeScript/ESLint configs, and `packages/shared` (room types, input packets, track/checkpoint definitions, vehicle physics constants).
**Requirements**: REQ-01, REQ-02

### Phase 2: Web Portal, Auth & Lobby Shell (`apps/web`)
**Status**: ✅ Complete (`66b0a4d`)
**Objective**: Scaffold Next.js App Router + Tailwind CSS portal with game catalog, Guest mode + Supabase Auth, Quick Match / Private Room modal, `<GameCanvas />` wrapper, and `<TouchControls />`.
**Requirements**: REQ-03, REQ-04, REQ-05

### Phase 3: Real-Time Game Server & Car Race MVP
**Status**: ✅ Complete (`a20b049`, `a91cbea`, `c4ce176`)
**Objective**: Implement Colyseus server (`/health`, `RaceState`, `BaseRaceRoom`, `CarRaceRoom`) and Phaser 3 `CarRaceScene` with client prediction, remote interpolation, HUD, and podium results.
**Requirements**: REQ-06, REQ-07

### Phase 4: Motor Race, Supabase Leaderboards & Deployment Infra
**Status**: ✅ Complete (`f9dac9f`, `39dd7bd`, `c4ce176`)
**Objective**: Implement `MotorRaceRoom` + `MotorRaceScene`, Supabase SQL schema & `/leaderboards` page, plus `Dockerfile`, `docker-compose.yml`, and `render.yaml`.
**Requirements**: REQ-08, REQ-09, REQ-10

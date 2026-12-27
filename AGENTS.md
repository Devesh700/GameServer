# AGENTS.md — GameHub Swarm & GSD Engineering Guide

This repository is a **multiplayer mini-games platform** (`gamehub`) built as a TypeScript monorepo. All AI agents, subagents, and swarm workers operating in this workspace must follow these rules and boundaries.

---

## 1. Repository Layout & Ownership Boundaries

```text
gamehub/
├── apps/
│   ├── web/                 # Next.js (App Router) portal + Phaser 3 / Three.js game clients
│   └── game-server/         # Node.js + Colyseus authoritative WebSocket server + Dockerfile
├── packages/
│   └── shared/              # Shared TypeScript types, room contracts, track data, physics constants
└── docs/                    # BRD, PRD, Architecture, and Implementation Plan
```

### Swarm Worker Ownership Rules
To avoid merge conflicts when running parallel swarm agents:
- **Shared Contracts Agent**: Owns `packages/shared/`. Must stabilize types/schemas before client and server agents diverge.
- **Portal / Frontend Agent**: Owns `apps/web/src/app/`, `apps/web/src/components/`, and `apps/web/src/lib/`.
- **Game Client Agent(s)**: Own `apps/web/src/games/<game-slug>/` (e.g., `car-race`, `motor-race`). Each game lives in its own isolated folder and mounts via a shared `<GameCanvas />` wrapper.
- **Game Server Agent**: Owns `apps/game-server/src/rooms/`, `apps/game-server/src/schemas/`, and `apps/game-server/src/services/`.
- **Infra / DevOps Agent**: Owns `Dockerfile`, `docker-compose.yml`, `.github/workflows/`, `render.yaml`, and deployment configs.

---

## 2. Locked Tech Stack

- **Package Manager / Monorepo**: `pnpm` workspaces + `turborepo`
- **Web Portal**: Next.js (App Router), React, TypeScript, Tailwind CSS
- **2D / 2.5D Games**: Phaser 3 (WebGL + Arcade/Matter physics)
- **3D Games (optional/future)**: Three.js + Rapier
- **Multiplayer Server**: Node.js + TypeScript + Colyseus (`@colyseus/core`, `@colyseus/ws-transport`, `@colyseus/schema`)
- **Database & Auth**: Supabase (PostgreSQL + Auth)
- **Containerization**: Docker (multi-stage build for `apps/game-server`)

---

## 3. Critical Engineering & Performance Rules

1. **Isolate the Game Loop from React**:
   - Never store 60 FPS position/velocity/frame state in React `useState` or Context.
   - Run Phaser/Three.js inside a `useRef`-backed container (`<GameCanvas />`) and emit only low-frequency UI events (countdown, lap completed, match end, score) to React.
2. **Authoritative Server + Client Interpolation**:
   - The Colyseus server runs the authoritative simulation tick (20 Hz) and validates lap/finish/collision outcomes.
   - Clients send compact input packets (`steer`, `throttle`, `brake`, `seq`) and interpolate remote players smoothly between server snapshots.
3. **Shared Contracts**:
   - All room names, message types, track metadata, and vehicle physics constants live in `packages/shared`. Never duplicate constants across `web` and `game-server`.
4. **Free-to-Paid Portability**:
   - Do not use vendor-locked runtime APIs inside `apps/game-server` (e.g., no Cloudflare Durable Object-only APIs in core room logic). Keep `game-server` a standard Node.js process so it runs identically on Render (free), Hostinger VPS (Docker), AWS ECS/EC2, or GCP Cloud Run.
   - Handle cold-start wakeups gracefully on the frontend (show a "Waking up game server..." state with retry/backoff when connecting to Render free tier).
5. **Security & Secrets**:
   - Never commit `.env` files, Supabase service keys, or API tokens. Use `.env.example` files with placeholder values.
   - Validate all client inputs on the server (rate-limit input messages, clamp speed/steering values).

---

## 4. Verification Checklist (Before Marking Any Task Done)

Run from the repo root (once scaffolded):
- `pnpm typecheck` — zero TypeScript errors across `web`, `game-server`, and `shared`
- `pnpm lint` — clean lint across all packages
- `pnpm build` — Next.js production build and `game-server` TypeScript build succeed
- `pnpm test` — unit tests for shared physics/helpers and server room logic pass
- `docker build -f apps/game-server/Dockerfile .` — container builds cleanly (for infra tasks)

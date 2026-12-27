# DECISIONS.md — Architecture Decision Records

## ADR-001: Split Web Portal and Real-Time Game Server
- **Date**: 2026-12-27
- **Status**: Accepted
- **Context**: Vercel/Netlify serverless functions do not support persistent 20 Hz WebSocket game loops.
- **Decision**: Host `apps/web` (Next.js) on Vercel/Cloudflare Pages and `apps/game-server` (Node.js + Colyseus) as a Dockerized WebSocket service (Render free tier initially, Hostinger VPS / AWS / GCP later).

## ADR-002: Isolate Phaser 3 Loop from React State
- **Date**: 2026-12-27
- **Status**: Accepted
- **Context**: Storing 60 FPS frame/position state in React causes severe re-render jank.
- **Decision**: Mount Phaser 3 inside a `useRef`-backed `<GameCanvas />` component and emit only low-frequency UI events (countdown, lap, finish) to React.

## ADR-003: Supabase for Auth & PostgreSQL
- **Date**: 2026-12-27
- **Status**: Accepted
- **Context**: Need free-tier Auth + Postgres with zero lock-in for future paid migration.
- **Decision**: Use Supabase Auth and PostgreSQL, with Guest mode fallback so players can race in < 15s without signing up.

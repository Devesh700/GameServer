# REQUIREMENTS.md

| ID | Requirement | Source | Status |
|----|-------------|--------|--------|
| REQ-01 | Initialize `pnpm` + Turborepo monorepo with `packages/shared`, `apps/web`, `apps/game-server` | SPEC goal 4 | Pending |
| REQ-02 | Define shared room contracts, input packets, track/checkpoint data, and physics constants in `packages/shared` | SPEC goal 2, 4 | Pending |
| REQ-03 | Build Next.js portal with game catalog (`Car Race`, `Motor Race`), Guest nickname mode, and Supabase Auth | SPEC goal 1 | Pending |
| REQ-04 | Build Quick Match & 6-char Private Room lobby UI with Render cold-start retry/loading state | SPEC goal 1, 3 | Pending |
| REQ-05 | Build reusable `<GameCanvas />` (isolated from React state) and responsive desktop + mobile `<TouchControls />` | SPEC goal 2 | Pending |
| REQ-06 | Implement Colyseus `BaseRaceRoom` (20 Hz tick, countdown, 3-lap checkpoint validation, AI bot fill, reconnection) | SPEC goal 2 | Pending |
| REQ-07 | Implement `CarRaceRoom` + Phaser 3 `CarRaceScene` (boost pads, off-track drag, prediction & interpolation, HUD) | SPEC goal 2 | Pending |
| REQ-08 | Implement `MotorRaceRoom` + Phaser 3 `MotorRaceScene` (lean/drift handling, nitro pickups, obstacles, HUD) | SPEC goal 2 | Pending |
| REQ-09 | Persist match results & fastest laps to Supabase PostgreSQL and display global `/leaderboards` | SPEC goal 1, 4 | Pending |
| REQ-10 | Provide multi-stage `Dockerfile`, `docker-compose.yml`, and `render.yaml` for free-to-paid deployment | SPEC goal 3 | Pending |

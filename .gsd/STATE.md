# STATE.md — Project Memory

## Current Position
- **Milestone**: v1.0 — **COMPLETE**
- **Current Phase**: All 4 Phases Complete
- **Last Action**: Verified full-repo build & typecheck across `packages/shared`, `apps/game-server`, and `apps/web`

## Active Context
- Phase 1: `packages/shared` contracts & physics constants (`2f920f2`)
- Phase 2: `apps/web` Next.js 16 + Tailwind portal, Guest/Supabase auth, lobby, `<GameCanvas />`, `<TouchControls />` (`66b0a4d`)
- Phase 3 Server: `apps/game-server` Colyseus 20 Hz rooms (`BaseRaceRoom`, `CarRaceRoom`, `MotorRaceRoom`) & `/health` (`a20b049`)
- Phase 3 Clients: Phaser 3 `CarRaceScene` (`a91cbea`) & `MotorRaceScene` (`f9dac9f`), wired into `/games/[slug]` (`c4ce176`)
- Phase 4: `Dockerfile`, `docker-compose.yml`, `Caddyfile.example`, `render.yaml`, `supabase/migrations/001_init.sql` (`39dd7bd`) + `/leaderboards` (`c4ce176`)

## Remaining (Deployment / Runtime)
- Set `.env` / hosting secrets (`NEXT_PUBLIC_GAME_SERVER_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
- Apply `supabase/migrations/001_init.sql` to your Supabase project.
- Deploy `apps/web` to Vercel/Cloudflare Pages and `apps/game-server` to Render (or Hostinger VPS / AWS / GCP via Docker).

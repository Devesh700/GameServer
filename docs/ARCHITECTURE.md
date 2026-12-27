# System Architecture — GameHub

## 1. High-Level Architecture

GameHub separates **stateless web delivery** from **stateful real-time game rooms** so the web portal can run on edge CDNs (Vercel/Cloudflare Pages) while the multiplayer server runs on a persistent WebSocket host (Render free tier initially, Docker on Hostinger/AWS/GCP later).

```mermaid
flowchart LR
    subgraph Client["Browser Client (Desktop & Mobile)"]
        Web["Next.js Portal (Lobby, Auth, Leaderboards)"]
        Engine["Phaser 3 / Three.js Game Canvas (60 FPS)"]
    end

    subgraph Edge["Static / Serverless Hosting (Free)"]
        Vercel["Vercel / Netlify / Cloudflare Pages"]
    end

    subgraph GameBackend["Real-Time Game Server (Dockerized)"]
        Colyseus["Node.js + Colyseus (20 Hz Authoritative Rooms)"]
    end

    subgraph Data["Managed Data Layer (Free -> Paid)"]
        SupaAuth["Supabase Auth"]
        SupaDB["Supabase PostgreSQL"]
    end

    Client -->|HTTPS| Vercel
    Client -->|WSS WebSockets| Colyseus
    Web -->|Auth & Queries| SupaAuth
    Web -->|Read Leaderboards| SupaDB
    Colyseus -->|Persist Match Results| SupaDB
```

---

## 2. Monorepo Package Design

- **`packages/shared`**:
  - `types/game.ts`: Game slugs (`car-race`, `motor-race`), room options, player metadata, match result payloads.
  - `types/network.ts`: Input packet types (`PlayerInput`), room state interfaces.
  - `constants/tracks.ts`: Track dimensions, checkpoints, spawn positions, physics tuning (speed, acceleration, turn rate, friction).
- **`apps/web`**:
  - `src/app/`: Next.js App Router pages (`/`, `/games/[slug]`, `/leaderboards`, `/profile`).
  - `src/components/`: UI components (`GameCard`, `LobbyModal`, `GameCanvas`, `TouchControls`, `LeaderboardTable`).
  - `src/games/car-race/` & `src/games/motor-race/`: Self-contained Phaser 3 scenes, asset loaders, and Colyseus client bridges.
  - `src/lib/`: Supabase client, Colyseus connection manager (with cold-start retry logic).
- **`apps/game-server`**:
  - `src/rooms/BaseRaceRoom.ts`: Shared race lifecycle (waiting -> countdown -> racing -> finished), reconnection, bot fill, checkpoint validation.
  - `src/rooms/CarRaceRoom.ts` & `src/rooms/MotorRaceRoom.ts`: Game-specific physics/obstacles.
  - `src/schemas/RaceState.ts`: Colyseus `@type` schema for minimal binary delta updates.
  - `src/services/supabase.ts`: Service-role client to record completed matches and update leaderboards.

---

## 3. Multiplayer Netcode Model

1. **Server Tick Rate**: `20 Hz` (every 50 ms).
2. **Client Loop**: `60 FPS` (`requestAnimationFrame`).
3. **Input Flow**:
   - Client samples keyboard/touch inputs and sends `{ seq, throttle, brake, steer, boost }` to Colyseus.
   - Client applies **local prediction** so steering feels instant.
   - Server processes inputs authoritatively, checks track boundaries/checkpoints, and broadcasts state deltas.
   - Client reconciles local player smoothly and **interpolates** remote players between the last two server snapshots.

---

## 4. Database Schema (Supabase PostgreSQL)

- `profiles`: `id (uuid, PK)`, `username`, `avatar_url`, `total_wins`, `total_races`, `created_at`
- `games`: `id (slug)`, `name`, `description`, `min_players`, `max_players`, `is_active`
- `matches`: `id (uuid, PK)`, `game_id`, `room_code`, `started_at`, `ended_at`
- `match_results`: `id (uuid, PK)`, `match_id (FK)`, `user_id (FK nullable for guests)`, `guest_name`, `placement`, `finish_time_ms`, `best_lap_ms`

---

## 5. Deployment & Migration Path

### Phase 1: Free Tier
- **Web (`apps/web`)**: Vercel or Cloudflare Pages (automatic Git deploys).
- **Game Server (`apps/game-server`)**: Render Free Web Service (Node/Docker, supports `wss://`, `/health` check).
- **Database**: Supabase Free Tier.

### Phase 2: Paid Migration (Hostinger VPS / AWS / GCP)
- Build `apps/game-server/Dockerfile`.
- **Hostinger KVM VPS**: `docker compose up -d` with Caddy/Nginx reverse proxy for automatic Let's Encrypt SSL (`wss://ws.yourdomain.com`).
- **AWS**: Push image to ECR -> ECS Fargate or EC2 + ALB (WebSocket sticky sessions enabled).
- **GCP**: Push image to Artifact Registry -> Cloud Run (with session affinity & min-instances=1) or GKE.
- Update `NEXT_PUBLIC_GAME_SERVER_URL` in Vercel/Cloudflare. Zero application code changes required.

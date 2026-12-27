# Product Requirements Document (PRD) — GameHub

## 1. Product Overview
GameHub is a multiplayer browser gaming portal hosting multiple real-time mini-games under one roof. Players browse the game catalog, pick a game, join a public quick-match or private room code, race in real time, and climb global leaderboards.

---

## 2. Core User Flows

### 2.1 Landing & Game Catalog
- Users land on the GameHub home page showing featured mini-games (**Car Race**, **Motor Race**, plus "Coming Soon" slots).
- Each game card displays: title, thumbnail, player count, mode (e.g., 2–6 players), and a **Play Now** CTA.

### 2.2 Authentication & Guest Mode
- **Guest Mode (Default)**: Players can immediately enter a nickname and race without creating an account.
- **Registered Users (Supabase Auth)**: Email/OAuth sign-in persists stats, win counts, best lap times, and leaderboard rankings.

### 2.3 Lobby & Matchmaking
- **Quick Match**: Automatically places the player into an open waiting room for the selected game, or creates a new room.
- **Private Room**: Player generates a 6-character room code to share with friends.
- **Pre-Race Lobby**: Shows connected players, ready status, vehicle/color selection, and a 3-2-1 countdown once minimum players (e.g., 2, or 1 + AI bots for solo practice) are ready.

### 2.4 Mini-Game #1: Car Race (MVP)
- **Style**: Top-down / 2.5D WebGL arcade racer (Phaser 3).
- **Gameplay**:
  - 3-lap circuit race for 2–6 players (with optional AI bot fill if room doesn't fill in 15s).
  - Drift/boost pads, track boundaries (off-track slowdown), and checkpoint validation to prevent shortcut cheating.
  - Live HUD: Position (`1st / 4`), Lap (`2 / 3`), Speedometer, Minimap/Progress bar.
- **Controls**:
  - Desktop: `WASD` or Arrow keys + `Space` (Boost/Drift).
  - Mobile: On-screen touch steering + throttle/boost buttons.

### 2.5 Mini-Game #2: Motor Race (MVP)
- **Style**: High-speed arcade motorcycle racer (Phaser 3) with distinct handling physics (faster acceleration, tighter cornering, lean animations, slipstream/nitro boost).
- **Gameplay**:
  - Point-to-point highway/circuit sprint or 3-lap race with traffic/cone obstacles and nitro pickups.
  - Live HUD: Position, Lap/Distance %, Nitro gauge.
- **Controls**: Same responsive Desktop + Mobile control scheme.

### 2.6 Post-Match & Leaderboards
- Podium / results modal showing finish order, total race time, best lap, and XP/points earned.
- **Rematch** button (keeps players in the same room) or **Back to Hub**.
- Global & per-game leaderboards (Top Wins, Fastest Lap).

---

## 3. Non-Functional Requirements
- **Performance**: 60 FPS target in browser; asset preloading with progress bar (< 5 MB initial bundle per game).
- **Networking**: 20 Hz server tick rate; binary state sync via Colyseus; automatic reconnection grace period (10s) on brief network drops.
- **Compatibility**: Latest Chrome, Edge, Firefox, Safari (desktop & mobile).
- **Observability**: Health check endpoint (`/health`) on `game-server` for Render/Docker/Cloud load balancers.

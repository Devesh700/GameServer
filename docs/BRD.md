# Business Requirements Document (BRD) — GameHub

## 1. Executive Summary
**GameHub** is a web-based multiplayer mini-games platform featuring fast, real-time graphics games—starting with **Car Race** and **Motor Race**—playable directly in desktop and mobile browsers without downloads.

The platform is designed to launch with **$0/month infrastructure** using free tiers (Vercel/Cloudflare Pages, Render, Supabase) and scale seamlessly to dedicated paid infrastructure (**Hostinger KVM VPS, AWS, or GCP**) as concurrent players grow.

---

## 2. Business Objectives
1. **Zero-Friction Instant Play**: Players can join a multiplayer race in under 10 seconds (Guest play or 1-click sign-in).
2. **Smooth Real-Time Gameplay**: Deliver 60 FPS client rendering and low-latency multiplayer synchronization.
3. **Zero-Lock-In Cost Scaling**:
   - **Phase 1 (Launch / Validation)**: $0/month on free tiers.
   - **Phase 2 (Growth)**: ~$5–$20/month on Hostinger VPS (Docker) with predictable flat pricing.
   - **Phase 3 (Scale)**: Multi-region AWS (ECS/EC2) or GCP (Cloud Run/GKE) with managed Postgres.
4. **Modular Game Architecture**: Adding a new mini-game (e.g., kart battle, boat race, arcade arena) should reuse the same auth, lobby, matchmaking, and leaderboard systems.

---

## 3. Target Audience
- **Casual Browser Gamers**: Looking for quick 1–3 minute multiplayer races during breaks.
- **Mobile & Desktop Social Players**: Friends sharing a room code to race together.
- **Competitive Mini-Game Players**: Chasing daily/all-time lap records and leaderboard ranks.

---

## 4. Success Metrics (KPIs)
- **Time to First Race**: < 15 seconds from landing on homepage to entering a race room.
- **Client Frame Rate**: ≥ 55–60 FPS on mid-range laptops and modern mobile browsers.
- **Server Tick Stability**: Consistent 20 Hz room tick rate with < 150 ms perceived latency on regional servers.
- **D1 / D7 Retention**: Tracked via match completions and returning registered accounts.

---

## 5. Monetization Readiness (Future Phases)
While MVP is free-to-play without paywalls, the architecture will support:
- Rewarded video / non-intrusive banner ads on lobby & post-match screens.
- Cosmetic unlocks (car/bike skins, trails) tied to player profiles in Supabase.
- Sponsored weekend tournaments & custom private rooms.

---

## 6. Risks & Mitigations
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Render free tier cold starts** (15-min sleep) | 30–50s delay on first connection | Display friendly "Starting game server..." loader + automatic WebSocket retry; upgrade to $7/mo or Hostinger VPS when traffic grows. |
| **WebSocket jitter / packet loss** | Laggy car movement | Use Colyseus binary delta compression + client-side prediction & entity interpolation. |
| **Cheating (speed hacks)** | Unfair leaderboards | Server-authoritative physics/checkpoint validation in Colyseus rooms. |
| **Vendor lock-in** | Expensive migration later | Dockerize `game-server` and use standard Postgres (Supabase) from day one. |

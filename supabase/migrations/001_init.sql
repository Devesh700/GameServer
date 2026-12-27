-- GameHub Initial Schema Migration
-- Matches docs/ARCHITECTURE.md & apps/game-server/src/services/supabase.ts

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  avatar_url text,
  total_wins integer NOT NULL DEFAULT 0 CHECK (total_wins >= 0),
  total_races integer NOT NULL DEFAULT 0 CHECK (total_races >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Games catalog
CREATE TABLE IF NOT EXISTS public.games (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  min_players integer NOT NULL DEFAULT 2 CHECK (min_players >= 1),
  max_players integer NOT NULL DEFAULT 8 CHECK (max_players >= min_players),
  is_active boolean NOT NULL DEFAULT true
);

-- Seed initial games
INSERT INTO public.games (id, name, description, min_players, max_players, is_active)
VALUES
  ('car-race', 'Turbo Circuit', 'Top-down 2D arcade car racing with drift boosts and 3-lap circuits.', 1, 6, true),
  ('motor-race', 'Moto Blitz', 'High-speed motorcycle highway dodge & sprint race with slipstream boosts.', 1, 6, true)
ON CONFLICT (id) DO NOTHING;

-- 3. Matches
CREATE TABLE IF NOT EXISTS public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id text NOT NULL REFERENCES public.games(id) ON DELETE RESTRICT,
  room_code text NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_matches_game_ended
  ON public.matches (game_id, ended_at DESC);

-- 4. Match Results
CREATE TABLE IF NOT EXISTS public.match_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_name text,
  placement integer NOT NULL CHECK (placement >= 1),
  finish_time_ms integer NOT NULL CHECK (finish_time_ms >= 0),
  best_lap_ms integer CHECK (best_lap_ms IS NULL OR best_lap_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_match_results_match_id
  ON public.match_results (match_id);

CREATE INDEX IF NOT EXISTS idx_match_results_user_id
  ON public.match_results (user_id);

CREATE INDEX IF NOT EXISTS idx_profiles_wins
  ON public.profiles (total_wins DESC, total_races ASC);

-- 5. Triggers: auto-create profile on signup & update career stats on match result
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_username text;
BEGIN
  base_username := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'username'), ''),
    'Player_' || substr(NEW.id::text, 1, 8)
  );

  INSERT INTO public.profiles (id, username, avatar_url)
  VALUES (
    NEW.id,
    base_username,
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.update_profile_stats_on_result()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    UPDATE public.profiles
    SET
      total_races = total_races + 1,
      total_wins = total_wins + CASE WHEN NEW.placement = 1 THEN 1 ELSE 0 END
    WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_match_result_inserted ON public.match_results;
CREATE TRIGGER on_match_result_inserted
  AFTER INSERT ON public.match_results
  FOR EACH ROW
  EXECUTE FUNCTION public.update_profile_stats_on_result();

-- 6. Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_results ENABLE ROW LEVEL SECURITY;

-- Profiles: public read, owner insert/update
DROP POLICY IF EXISTS "Profiles are publicly readable" ON public.profiles;
CREATE POLICY "Profiles are publicly readable"
  ON public.profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Games: public read
DROP POLICY IF EXISTS "Games are publicly readable" ON public.games;
CREATE POLICY "Games are publicly readable"
  ON public.games FOR SELECT
  USING (true);

-- Matches & Match Results: public read (server writes via service_role which bypasses RLS)
DROP POLICY IF EXISTS "Matches are publicly readable" ON public.matches;
CREATE POLICY "Matches are publicly readable"
  ON public.matches FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Match results are publicly readable" ON public.match_results;
CREATE POLICY "Match results are publicly readable"
  ON public.match_results FOR SELECT
  USING (true);

-- 7. Leaderboard View & RPC
CREATE OR REPLACE VIEW public.leaderboard_entries AS
SELECT
  mr.user_id,
  COALESCE(p.username, mr.guest_name, 'Guest') AS display_name,
  p.avatar_url,
  m.game_id,
  COUNT(*)::integer AS races_played,
  COUNT(*) FILTER (WHERE mr.placement = 1)::integer AS wins,
  MIN(mr.finish_time_ms)::integer AS best_finish_ms,
  MIN(mr.best_lap_ms)::integer AS best_lap_ms,
  ROUND(
    (COUNT(*) FILTER (WHERE mr.placement = 1)::numeric / NULLIF(COUNT(*), 0)::numeric) * 100,
    1
  ) AS win_rate
FROM public.match_results mr
JOIN public.matches m ON m.id = mr.match_id
LEFT JOIN public.profiles p ON p.id = mr.user_id
GROUP BY mr.user_id, COALESCE(p.username, mr.guest_name, 'Guest'), p.avatar_url, m.game_id;

CREATE OR REPLACE FUNCTION public.get_leaderboard(
  p_game_id text DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  user_id uuid,
  display_name text,
  avatar_url text,
  game_id text,
  races_played integer,
  wins integer,
  best_finish_ms integer,
  best_lap_ms integer,
  win_rate numeric
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    le.user_id,
    le.display_name,
    le.avatar_url,
    le.game_id,
    le.races_played,
    le.wins,
    le.best_finish_ms,
    le.best_lap_ms,
    le.win_rate
  FROM public.leaderboard_entries le
  WHERE p_game_id IS NULL OR le.game_id = p_game_id
  ORDER BY le.wins DESC, le.best_finish_ms ASC NULLS LAST, le.races_played DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100));
$$;

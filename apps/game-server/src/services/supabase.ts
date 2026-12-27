import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameSlug, MatchResultPayload } from '@gamehub/shared';

let supabaseClient: SupabaseClient | null = null;
let warnedMissingEnv = false;

function getSupabaseClient(): SupabaseClient | null {
  if (supabaseClient) {
    return supabaseClient;
  }

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    if (!warnedMissingEnv) {
      warnedMissingEnv = true;
      console.warn(
        '[supabase] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set; match persistence disabled.'
      );
    }
    return null;
  }

  supabaseClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return supabaseClient;
}

export interface RecordMatchParams {
  gameSlug: GameSlug;
  roomCode: string;
  startedAt: Date;
  endedAt: Date;
  results: MatchResultPayload[];
}

export async function recordMatchResults(params: RecordMatchParams): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    return;
  }

  const humanResults = params.results.filter((result) => !result.isBot);
  if (humanResults.length === 0) {
    return;
  }

  try {
    const { data: matchRow, error: matchError } = await client
      .from('matches')
      .insert({
        game_id: params.gameSlug,
        room_code: params.roomCode,
        started_at: params.startedAt.toISOString(),
        ended_at: params.endedAt.toISOString()
      })
      .select('id')
      .single();

    if (matchError || !matchRow) {
      console.error('[supabase] Failed to insert match:', matchError?.message);
      return;
    }

    const rows = humanResults.map((result) => ({
      match_id: matchRow.id,
      user_id: result.userId ?? null,
      guest_name: result.userId ? null : result.displayName,
      placement: result.placement,
      finish_time_ms: Math.round(result.finishTimeMs),
      best_lap_ms: result.bestLapMs !== null ? Math.round(result.bestLapMs) : null
    }));

    const { error: resultsError } = await client.from('match_results').insert(rows);
    if (resultsError) {
      console.error('[supabase] Failed to insert match_results:', resultsError.message);
    }
  } catch (err) {
    console.error('[supabase] Unexpected error recording match:', err);
  }
}

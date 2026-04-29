import { sql } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { userPreferenceSignals } from '@voyago/db'
import type { RecordSignalInput, SignalType } from './types.js'

const WEIGHT_MAP: Record<SignalType, number> = {
  view: 0.1,
  save: 0.5,
  remove: -0.5,
  click: 0.3,
  book_started: 0.8,
  book_completed: 1.0,
}

export async function recordSignal(
  db: Db,
  userId: string,
  input: RecordSignalInput,
): Promise<void> {
  const weight = WEIGHT_MAP[input.signalType] ?? 0.1

  await db.insert(userPreferenceSignals).values({
    userId,
    placeId: input.placeId ?? null,
    category: input.category ?? null,
    vibes: input.vibes ?? [],
    signalType: input.signalType,
    weight: String(weight),
    tripId: input.tripId ?? null,
  })

  // Ensure profile row exists; increment global signal count
  await db.execute(sql`
    INSERT INTO personalization_profiles (user_id)
    VALUES (${userId})
    ON CONFLICT (user_id)
    DO UPDATE SET
      global_signal_count = personalization_profiles.global_signal_count + 1,
      updated_at = now()
  `)
}

/**
 * Infer the user's top vibes from their recent positive signals (last 90 days).
 */
export async function inferVibes(db: Db, userId: string): Promise<string[]> {
  const rows = await db.execute<{ vibe: string; score: string }>(sql`
    SELECT unnest(vibes) AS vibe, SUM(weight::numeric) AS score
    FROM user_preference_signals
    WHERE user_id = ${userId}
      AND signal_type != 'remove'
      AND created_at > now() - INTERVAL '90 days'
      AND array_length(vibes, 1) > 0
    GROUP BY vibe
    ORDER BY score DESC
    LIMIT 5
  `)

  return Array.from(rows).map((r) => (r as { vibe: string }).vibe)
}

import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { createClient } from '@voyago/db'
import type { Db } from '@voyago/db'
import { userPreferenceSignals, personalizationProfiles, users } from '@voyago/db'
import { scorePlace } from '../src/score.js'
import { recordSignal, inferVibes } from '../src/signal-recorder.js'
import { getOrCreateProfile, updateProfileVibes } from '../src/profile.repo.js'

// ---------------------------------------------------------------------------
// DB availability
// ---------------------------------------------------------------------------

const DB_URL = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago'

async function checkDb(): Promise<boolean> {
  const client = createClient(DB_URL)
  try {
    await client.execute(sql`SELECT 1`)
    return true
  } catch {
    return false
  }
}

const dbAvailable = await checkDb()

let db: Db
const testUserIds: string[] = []

beforeAll(async () => {
  if (!dbAvailable) return
  db = createClient(DB_URL)
})

afterEach(async () => {
  if (!dbAvailable) return
  try {
    for (const id of testUserIds) {
      await db.delete(userPreferenceSignals).where(eq(userPreferenceSignals.userId, id))
      await db.delete(personalizationProfiles).where(eq(personalizationProfiles.userId, id))
      await db.delete(users).where(eq(users.id, id))
    }
    testUserIds.length = 0
  } catch {
    testUserIds.length = 0
  }
})

async function seedUser(): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ email: `persona.test.${Date.now()}@voyago.dev` })
    .returning()
  testUserIds.push(row!.id)
  return row!.id
}

// ---------------------------------------------------------------------------
// scorePlace — pure unit tests (no DB required)
// ---------------------------------------------------------------------------

describe('scorePlace', () => {
  const basePlace = {
    id: 'p1',
    vibeTags: ['beaches', 'leisure'],
    popularity: 0.7,
    enrichedAt: new Date().toISOString(),
    lat: 15.5,
    lng: 73.8,
  }
  const centroid = { lat: 15.5, lng: 73.8 }

  it('returns higher score when user vibes match place vibes', () => {
    const match = scorePlace({
      user: { vibes: ['beaches', 'leisure'], weightsOverride: null },
      place: basePlace,
      reelMentions: 3,
      clusterCentroid: centroid,
    })
    const noMatch = scorePlace({
      user: { vibes: ['mountain', 'adventure'], weightsOverride: null },
      place: basePlace,
      reelMentions: 3,
      clusterCentroid: centroid,
    })
    expect(match.score).toBeGreaterThan(noMatch.score)
    expect(match.breakdown.affinity).toBeGreaterThan(0)
  })

  it('applies distance penalty for places far from centroid', () => {
    const near = scorePlace({
      user: { vibes: [], weightsOverride: null },
      place: { ...basePlace, lat: 15.5, lng: 73.8 },
      reelMentions: 0,
      clusterCentroid: { lat: 15.5, lng: 73.8 },
    })
    const far = scorePlace({
      user: { vibes: [], weightsOverride: null },
      place: { ...basePlace, lat: 16.5, lng: 74.8 },
      reelMentions: 0,
      clusterCentroid: { lat: 15.5, lng: 73.8 },
    })
    expect(near.score).toBeGreaterThan(far.score)
  })

  it('is deterministic for same inputs', () => {
    const input = {
      user: { vibes: ['beaches'], weightsOverride: null },
      place: basePlace,
      reelMentions: 2,
      clusterCentroid: centroid,
    }
    expect(scorePlace(input).score).toBe(scorePlace(input).score)
  })

  it('accepts weightsOverride JSON', () => {
    const result = scorePlace({
      user: {
        vibes: ['beaches'],
        weightsOverride: JSON.stringify({
          affinity: 0.9,
          reelFreq: 0.05,
          popularity: 0.02,
          distancePenalty: 0.02,
          freshness: 0.01,
        }),
      },
      place: basePlace,
      reelMentions: 5,
      clusterCentroid: centroid,
    })
    expect(result.score).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------------------
// signal-recorder + profile.repo — DB tests
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('recordSignal + inferVibes', () => {
  it('records a save signal and creates profile row', async () => {
    const userId = await seedUser()

    await recordSignal(db, userId, {
      signalType: 'save',
      vibes: ['beaches', 'leisure'],
      tripId: null,
    })

    const sigs = await db
      .select()
      .from(userPreferenceSignals)
      .where(eq(userPreferenceSignals.userId, userId))
    expect(sigs).toHaveLength(1)
    expect(sigs[0]?.signalType).toBe('save')

    const profile = await db
      .select()
      .from(personalizationProfiles)
      .where(eq(personalizationProfiles.userId, userId))
      .limit(1)
    expect(profile[0]?.globalSignalCount).toBe(1)
  })

  it('negative remove signal does not appear in inferVibes', async () => {
    const userId = await seedUser()

    await recordSignal(db, userId, { signalType: 'book_completed', vibes: ['adventure'] })
    await recordSignal(db, userId, { signalType: 'remove', vibes: ['beaches'] })

    const vibes = await inferVibes(db, userId)
    expect(vibes).toContain('adventure')
    expect(vibes).not.toContain('beaches')
  })
})

describe.skipIf(!dbAvailable)('getOrCreateProfile', () => {
  it('creates a profile on first call then returns existing on second', async () => {
    const userId = await seedUser()

    const p1 = await getOrCreateProfile(db, userId)
    const p2 = await getOrCreateProfile(db, userId)

    expect(p1.userId).toBe(userId)
    expect(p2.userId).toBe(userId)
    expect(p1.defaultPace).toBe('balanced')
  })

  it('updates vibes', async () => {
    const userId = await seedUser()
    await getOrCreateProfile(db, userId)
    await updateProfileVibes(db, userId, ['mountains', 'adventure'])

    const updated = await getOrCreateProfile(db, userId)
    expect(updated.vibes).toContain('mountains')
  })
})

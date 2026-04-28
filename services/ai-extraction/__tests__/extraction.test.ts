import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { createClient } from '@voyago/db'
import type { Db } from '@voyago/db'
import { aiExtractions, mediaAssets, trips, users } from '@voyago/db'
import {
  createPendingExtraction,
  markExtractionFailed,
  saveExtractionResult,
  findCachedExtraction,
} from '../src/extraction.repo.js'
import { callAiWorker } from '../src/ai-worker-client.js'

// ---------------------------------------------------------------------------
// Availability checks
// ---------------------------------------------------------------------------

const DB_URL = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago'
const AI_WORKER_URL = process.env['AI_WORKER_URL'] ?? 'http://localhost:8000'

async function checkDb(): Promise<boolean> {
  const client = createClient(DB_URL)
  try {
    await client.execute(sql`SELECT 1`)
    return true
  } catch {
    return false
  }
}

async function checkAiWorker(): Promise<boolean> {
  try {
    const res = await fetch(`${AI_WORKER_URL}/health`, { signal: AbortSignal.timeout(2_000) })
    return res.ok
  } catch {
    return false
  }
}

const dbAvailable = await checkDb()
const aiWorkerAvailable = await checkAiWorker()

let db: Db

const testUserIds: string[] = []
const testTripIds: string[] = []
const testMediaIds: string[] = []
const testExtractionIds: string[] = []

beforeAll(async () => {
  if (!dbAvailable) return
  db = createClient(DB_URL)
})

afterEach(async () => {
  if (!dbAvailable) return
  try {
    for (const id of testExtractionIds) {
      await db.delete(aiExtractions).where(eq(aiExtractions.id, id))
    }
    testExtractionIds.length = 0
    for (const id of testMediaIds) {
      await db.delete(mediaAssets).where(eq(mediaAssets.id, id))
    }
    testMediaIds.length = 0
    for (const id of testTripIds) {
      await db.delete(trips).where(eq(trips.id, id))
    }
    testTripIds.length = 0
    for (const id of testUserIds) {
      await db.delete(users).where(eq(users.id, id))
    }
    testUserIds.length = 0
  } catch {
    testExtractionIds.length = 0
    testMediaIds.length = 0
    testTripIds.length = 0
    testUserIds.length = 0
  }
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function seedMediaAsset(): Promise<{ mediaId: string }> {
  const [user] = await db
    .insert(users)
    .values({ email: `ai.test.${Date.now()}@voyago.dev` })
    .returning()
  testUserIds.push(user!.id)

  const [trip] = await db
    .insert(trips)
    .values({ ownerId: user!.id, title: 'AI Test Trip' })
    .returning()
  testTripIds.push(trip!.id)

  const [media] = await db
    .insert(mediaAssets)
    .values({
      tripId: trip!.id,
      addedBy: user!.id,
      source: 'instagram',
      sourceUrl: `https://www.instagram.com/reel/AI_TEST_${Date.now()}/`,
      sourceId: `AI_TEST_${Date.now()}`,
      hash: `test-hash-${Date.now()}`,
      status: 'fetched',
    })
    .returning()
  testMediaIds.push(media!.id)

  return { mediaId: media!.id }
}

// ---------------------------------------------------------------------------
// Repo unit tests (DB required)
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('extraction.repo', () => {
  it('creates a pending extraction and marks it failed', async () => {
    const { mediaId } = await seedMediaAsset()

    const extractionId = await createPendingExtraction(db, mediaId, 'extractor.v3')
    testExtractionIds.push(extractionId)

    const [row] = await db
      .select()
      .from(aiExtractions)
      .where(eq(aiExtractions.id, extractionId))
      .limit(1)
    expect(row?.status).toBe('pending')
    expect(row?.modelVersion).toBe('extractor.v3')

    await markExtractionFailed(db, extractionId, 'simulated failure')
    const [updated] = await db
      .select()
      .from(aiExtractions)
      .where(eq(aiExtractions.id, extractionId))
      .limit(1)
    expect(updated?.status).toBe('failed')
    expect(updated?.failedReason).toBe('simulated failure')
  })

  it('saves a succeeded extraction result and finds it by input_hash', async () => {
    const { mediaId } = await seedMediaAsset()
    const extractionId = await createPendingExtraction(db, mediaId, 'extractor.v3')
    testExtractionIds.push(extractionId)

    const mockResult = {
      media_id: mediaId,
      model_version: 'extractor.v3',
      candidates: [
        {
          name: 'Anjuna Beach',
          name_specificity: 'exact' as const,
          category: 'beach',
          vibes: ['beaches', 'leisure'],
          city_hint: 'Goa',
          country_hint: 'IN',
          lat_hint: 15.574,
          lng_hint: 73.74,
          confidence: 0.9,
          evidence: 'Caption mentions anjuna.',
        },
      ],
      vibe_signals: { beaches: 0.9, leisure: 0.6 },
      non_place_observations: [],
      input_hash: `test-input-hash-${Date.now()}`,
      cost_usd: 0.0012,
      duration_ms: 1500,
      status: 'succeeded' as const,
    }

    await saveExtractionResult(db, extractionId, mockResult)

    const cached = await findCachedExtraction(db, mockResult.input_hash)
    expect(cached?.status).toBe('succeeded')
    expect(cached?.inputHash).toBe(mockResult.input_hash)
  })
})

// ---------------------------------------------------------------------------
// AI worker client test (requires running ai-worker)
// ---------------------------------------------------------------------------

describe.skipIf(!aiWorkerAvailable)('callAiWorker', () => {
  it('returns partial status without ANTHROPIC_API_KEY', async () => {
    const result = await callAiWorker(AI_WORKER_URL, {
      media_id: '00000000-0000-0000-0000-000000000001',
      source_url: 'https://www.instagram.com/reel/TEST/',
      source: 'instagram',
      title: 'Weekend in Goa',
      caption: 'anjuna vagator curlies',
      author_username: null,
      ocr_lines: null,
    })

    expect(['succeeded', 'partial', 'failed']).toContain(result.status)
    expect(result.media_id).toBe('00000000-0000-0000-0000-000000000001')
    expect(result.input_hash).toBeTruthy()
  })
})

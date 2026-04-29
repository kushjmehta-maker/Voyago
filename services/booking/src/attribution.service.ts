import type { Db } from '@voyago/db'
import { affiliateEvents, revenueLedger } from '@voyago/db'
import { eq } from 'drizzle-orm'
import { createHash } from 'crypto'

export async function recordImpression(
  db: Db,
  userId: string,
  tripId: string,
  stayId: string,
  partner: string,
): Promise<void> {
  const trackingId = createHash('sha256')
    .update(`imp:${userId}:${stayId}:${Math.floor(Date.now() / 60_000)}`) // 1-min window dedup
    .digest('hex')
    .slice(0, 32)

  await db
    .insert(affiliateEvents)
    .values({
      userId,
      tripId,
      stayId,
      partner,
      eventType: 'impression',
      trackingId,
      metadata: {},
    })
    .onConflictDoNothing()
}

export async function closeLedgerMonth(
  db: Db,
  period: string, // 'YYYY-MM'
): Promise<(typeof revenueLedger.$inferSelect)[]> {
  // Aggregate affiliate_events for the period
  const rows = await db.execute<{
    partner: string
    conversions: string
    clicks: string
    impressions: string
    gross_inr: string
  }>(
    `SELECT
       partner,
       COUNT(*) FILTER (WHERE event_type = 'conversion') AS conversions,
       COUNT(*) FILTER (WHERE event_type = 'click') AS clicks,
       COUNT(*) FILTER (WHERE event_type = 'impression') AS impressions,
       COALESCE(SUM(amount_inr) FILTER (WHERE event_type = 'conversion'), 0) AS gross_inr
     FROM affiliate_events
     WHERE to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = '${period}'
     GROUP BY partner`,
  )

  const results: (typeof revenueLedger.$inferSelect)[] = []
  for (const row of Array.from(rows)) {
    const grossInr = parseInt(row.gross_inr, 10)
    const commissionInr = Math.floor(grossInr * 0.07) // 7% commission estimate

    const [entry] = await db
      .insert(revenueLedger)
      .values({
        period,
        partner: row.partner,
        grossInr,
        commissionInr,
        conversions: parseInt(row.conversions, 10),
        clicks: parseInt(row.clicks, 10),
        impressions: parseInt(row.impressions, 10),
        closedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [revenueLedger.period, revenueLedger.partner],
        set: {
          grossInr,
          commissionInr,
          conversions: parseInt(row.conversions, 10),
          clicks: parseInt(row.clicks, 10),
          impressions: parseInt(row.impressions, 10),
          closedAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning()

    if (entry) results.push(entry)
  }

  return results
}

export async function getLedger(
  db: Db,
  period: string,
): Promise<(typeof revenueLedger.$inferSelect)[]> {
  return db.select().from(revenueLedger).where(eq(revenueLedger.period, period))
}

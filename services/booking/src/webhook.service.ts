import type { Db } from '@voyago/db'
import { bookingWebhooks, affiliateEvents } from '@voyago/db'
import { eq } from 'drizzle-orm'
import { createHash } from 'crypto'

interface WebhookPayload {
  partner: string
  eventType: string
  data: Record<string, unknown>
}

export async function processWebhook(db: Db, payload: WebhookPayload): Promise<void> {
  // Insert webhook log first
  const [webhook] = await db
    .insert(bookingWebhooks)
    .values({
      partner: payload.partner,
      eventType: payload.eventType,
      payload: payload.data,
    })
    .returning()

  if (!webhook) return

  try {
    // For conversion events, record affiliate event
    if (payload.eventType === 'booking.confirmed' || payload.eventType === 'conversion') {
      const data = payload.data
      const userId = typeof data['userId'] === 'string' ? data['userId'] : null
      const stayId = typeof data['stayId'] === 'string' ? data['stayId'] : null
      const tripId = typeof data['tripId'] === 'string' ? data['tripId'] : null
      const amountInr = typeof data['amountInr'] === 'number' ? data['amountInr'] : null

      if (userId) {
        const trackingId = createHash('sha256')
          .update(`conv:${payload.partner}:${webhook.id}`)
          .digest('hex')
          .slice(0, 32)

        await db
          .insert(affiliateEvents)
          .values({
            userId,
            tripId: tripId ?? null,
            stayId: stayId ?? null,
            partner: payload.partner,
            eventType: 'conversion',
            trackingId,
            amountInr: amountInr ?? null,
            metadata: payload.data,
          })
          .onConflictDoNothing()
      }
    }

    // Mark webhook as processed
    await db
      .update(bookingWebhooks)
      .set({ processedAt: new Date() })
      .where(eq(bookingWebhooks.id, webhook.id))
  } catch (e) {
    await db
      .update(bookingWebhooks)
      .set({ error: e instanceof Error ? e.message : String(e) })
      .where(eq(bookingWebhooks.id, webhook.id))
    throw e
  }
}

import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import { createQueue, QUEUES } from '@voyago/queue'
import type { RedisOptions } from '@voyago/queue'
import type { MediaDTO } from '../types.js'
import { parseUrl } from '../url-parser.js'
import { createMedia, listMedia, deleteMedia, requeueMedia } from '../media.repo.js'

const AddMediaSchema = z.object({
  url: z.string().url(),
})

const BulkAddMediaSchema = z.object({
  urls: z.array(z.string().url()).min(1).max(25),
})

export function registerMediaRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule; redisConnection: RedisOptions },
): void {
  const queue = createQueue(QUEUES.MEDIA_INGEST, deps.redisConnection)

  async function enqueue(mediaId: string): Promise<void> {
    try {
      await queue.add(
        'ingest',
        { mediaId },
        {
          jobId: mediaId,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5_000 },
        },
      )
    } catch {
      // Redis may be unavailable in local dev — log and continue.
      // The media row stays pending and can be retried via POST .../retry.
      app.log.warn({ mediaId }, 'media-ingest queue unavailable; job not enqueued')
    }
  }

  // POST /v1/trips/:tripId/media
  app.post(
    '/v1/trips/:tripId/media',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId } = req.params as { tripId: string }

      const parsed = AddMediaSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new AppError(
          'validation.invalid',
          400,
          parsed.error.errors[0]?.message ?? 'Validation error.',
        )
      }

      const url = parsed.data.url
      const urlParsed = parseUrl(url)
      if (!urlParsed) {
        throw new AppError(
          'media.url.unsupported',
          400,
          'URL must be a public Instagram reel or YouTube video.',
        )
      }

      const media = await createMedia(
        deps.db,
        userId,
        tripId,
        urlParsed.source,
        urlParsed.sourceId,
        url,
      )

      await enqueue(media.id)

      return reply.status(202).send({ data: media })
    },
  )

  // POST /v1/trips/:tripId/media/bulk
  app.post(
    '/v1/trips/:tripId/media/bulk',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId } = req.params as { tripId: string }

      const parsed = BulkAddMediaSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new AppError(
          'validation.invalid',
          400,
          parsed.error.errors[0]?.message ?? 'Validation error.',
        )
      }

      const accepted: MediaDTO[] = []
      const rejected: { url: string; reason: string }[] = []

      for (const url of parsed.data.urls) {
        const urlParsed = parseUrl(url)
        if (!urlParsed) {
          rejected.push({ url, reason: 'media.url.unsupported' })
          continue
        }

        try {
          const media = await createMedia(
            deps.db,
            userId,
            tripId,
            urlParsed.source,
            urlParsed.sourceId,
            url,
          )
          accepted.push(media)
          await enqueue(media.id)
        } catch (err) {
          if (err instanceof AppError) {
            rejected.push({ url, reason: err.code })
          } else {
            rejected.push({ url, reason: 'internal.unexpected' })
          }
        }
      }

      return reply.status(202).send({ data: { accepted, rejected } })
    },
  )

  // GET /v1/trips/:tripId/media
  app.get(
    '/v1/trips/:tripId/media',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId } = req.params as { tripId: string }
      const items = await listMedia(deps.db, userId, tripId)
      return reply.send({ data: items })
    },
  )

  // DELETE /v1/trips/:tripId/media/:mediaId
  app.delete(
    '/v1/trips/:tripId/media/:mediaId',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId, mediaId } = req.params as { tripId: string; mediaId: string }
      await deleteMedia(deps.db, userId, tripId, mediaId)
      return reply.status(204).send()
    },
  )

  // POST /v1/trips/:tripId/media/:mediaId/retry
  app.post(
    '/v1/trips/:tripId/media/:mediaId/retry',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId, mediaId } = req.params as { tripId: string; mediaId: string }
      const media = await requeueMedia(deps.db, userId, tripId, mediaId)
      await enqueue(media.id)
      return reply.status(202).send({ data: media })
    },
  )
}

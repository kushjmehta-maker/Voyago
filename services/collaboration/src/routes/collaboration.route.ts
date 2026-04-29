import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import '@voyago/auth-service'
import {
  inviteCollaborator,
  acceptInvite,
  listCollaborators,
  removeCollaborator,
} from '../invite.service.js'
import { addComment, listComments, resolveComment } from '../comment.service.js'

const TripParams = z.object({ tripId: z.string().uuid() })
const InviteBody = z.object({
  email: z.string().email(),
  role: z.enum(['editor', 'viewer']).default('editor'),
})
const AcceptBody = z.object({ inviteToken: z.string().min(1) })
const CollabParams = z.object({ tripId: z.string().uuid(), userId: z.string().uuid() })
const CommentItemParams = z.object({ tripId: z.string().uuid(), itemId: z.string().uuid() })
const CommentBody = z.object({ body: z.string().min(1).max(2000) })
const CommentResolveParams = z.object({ commentId: z.string().uuid() })

export async function registerCollaborationRoutes(
  app: FastifyInstance,
  db: Db,
  auth: AuthModule,
): Promise<void> {
  // POST /v1/trips/:tripId/collaborators — invite
  app.post(
    '/v1/trips/:tripId/collaborators',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { tripId } = TripParams.parse(req.params)
      const body = InviteBody.parse(req.body)
      const userId = req.user!.id
      const result = await inviteCollaborator(db, tripId, userId, body.email, body.role)
      return reply.code(201).send({ data: result })
    },
  )

  // POST /v1/trips/accept-invite — accept via token
  app.post('/v1/trips/accept-invite', { preHandler: [auth.requireUser] }, async (req, reply) => {
    const body = AcceptBody.parse(req.body)
    const userId = req.user!.id
    const result = await acceptInvite(db, body.inviteToken, userId)
    return reply.send({ data: result })
  })

  // GET /v1/trips/:tripId/collaborators — list
  app.get(
    '/v1/trips/:tripId/collaborators',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { tripId } = TripParams.parse(req.params)
      const userId = req.user!.id
      const result = await listCollaborators(db, tripId, userId)
      return reply.send({ data: result })
    },
  )

  // DELETE /v1/trips/:tripId/collaborators/:userId — remove
  app.delete(
    '/v1/trips/:tripId/collaborators/:userId',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { tripId, userId: targetUserId } = CollabParams.parse(req.params)
      const requesterId = req.user!.id
      await removeCollaborator(db, tripId, targetUserId, requesterId)
      return reply.code(204).send()
    },
  )

  // POST /v1/trips/:tripId/items/:itemId/comments — add comment
  app.post(
    '/v1/trips/:tripId/items/:itemId/comments',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { tripId, itemId } = CommentItemParams.parse(req.params)
      const body = CommentBody.parse(req.body)
      const userId = req.user!.id
      const comment = await addComment(db, tripId, itemId, userId, body.body)
      return reply.code(201).send({ data: comment })
    },
  )

  // GET /v1/trips/:tripId/items/:itemId/comments — list comments
  app.get(
    '/v1/trips/:tripId/items/:itemId/comments',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { tripId, itemId } = CommentItemParams.parse(req.params)
      const userId = req.user!.id
      const comments = await listComments(db, tripId, itemId, userId)
      return reply.send({ data: comments })
    },
  )

  // PATCH /v1/comments/:commentId/resolve — resolve comment
  app.patch(
    '/v1/comments/:commentId/resolve',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { commentId } = CommentResolveParams.parse(req.params)
      const userId = req.user!.id
      await resolveComment(db, commentId, userId)
      return reply.send({ data: { resolved: true } })
    },
  )
}

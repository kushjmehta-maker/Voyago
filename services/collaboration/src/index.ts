import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { registerCollaborationRoutes } from './routes/collaboration.route.js'

export {
  inviteCollaborator,
  acceptInvite,
  listCollaborators,
  removeCollaborator,
} from './invite.service.js'
export { addComment, listComments, resolveComment } from './comment.service.js'

export async function registerCollaborationModule(
  app: FastifyInstance,
  opts: { db: Db; auth: AuthModule },
): Promise<void> {
  await registerCollaborationRoutes(app, opts.db, opts.auth)
}

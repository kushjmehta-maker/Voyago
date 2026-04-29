import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { registerSignalRoutes } from './routes/signal.route.js'

export interface PersonalizationModuleDeps {
  db: Db
  auth: AuthModule
}

export function registerPersonalizationModule(
  app: FastifyInstance,
  deps: PersonalizationModuleDeps,
): void {
  registerSignalRoutes(app, { db: deps.db, auth: deps.auth })
}

export { scorePlace } from './score.js'
export { recordSignal, inferVibes } from './signal-recorder.js'
export { getOrCreateProfile, updateProfileVibes } from './profile.repo.js'
export type { ScoreInput, ScoreResult, ProfileDTO, RecordSignalInput, SignalType } from './types.js'

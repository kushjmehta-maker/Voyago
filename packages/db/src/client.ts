import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema/index.js'

export function createClient(databaseUrl: string) {
  const sql = postgres(databaseUrl)
  return drizzle(sql, { schema })
}

export type Db = ReturnType<typeof createClient>

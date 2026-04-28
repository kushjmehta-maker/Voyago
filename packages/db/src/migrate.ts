import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

const url = process.env['DATABASE_URL']
if (!url) throw new Error('DATABASE_URL is required')

const sql = postgres(url, { max: 1 })
const db = drizzle(sql)

await migrate(db, { migrationsFolder: join(__dirname, '../migrations') })
await sql.end()

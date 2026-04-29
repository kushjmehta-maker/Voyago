import { eq } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { personalizationProfiles } from '@voyago/db'
import type { ProfileDTO } from './types.js'

export async function getOrCreateProfile(db: Db, userId: string): Promise<ProfileDTO> {
  let [row] = await db
    .select()
    .from(personalizationProfiles)
    .where(eq(personalizationProfiles.userId, userId))
    .limit(1)

  if (!row) {
    ;[row] = await db
      .insert(personalizationProfiles)
      .values({ userId })
      .onConflictDoNothing()
      .returning()
    // Row could still be null if concurrent insert raced us
    if (!row) {
      ;[row] = await db
        .select()
        .from(personalizationProfiles)
        .where(eq(personalizationProfiles.userId, userId))
        .limit(1)
    }
  }

  return {
    userId: row!.userId,
    vibes: row!.vibes,
    defaultPace: row!.defaultPace,
    defaultBudget: row!.defaultBudget,
    globalSignalCount: row!.globalSignalCount,
  }
}

export async function updateProfileVibes(db: Db, userId: string, vibes: string[]): Promise<void> {
  await db
    .insert(personalizationProfiles)
    .values({ userId, vibes })
    .onConflictDoUpdate({
      target: personalizationProfiles.userId,
      set: { vibes, updatedAt: new Date() },
    })
}

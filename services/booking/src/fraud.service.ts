interface ClickRecord {
  userId: string
  ip: string
  timestamp: number
}

// In-memory sliding window fraud check (production: use Redis)
const clickWindow = new Map<string, number[]>()
const WINDOW_MS = 60_000 // 1 minute
const MAX_CLICKS_PER_WINDOW = 10

export function checkClickFraud(record: ClickRecord): { flagged: boolean; reason?: string } {
  const key = `${record.ip}:${record.userId}`
  const now = record.timestamp
  const window = (clickWindow.get(key) ?? []).filter((t) => now - t < WINDOW_MS)
  window.push(now)
  clickWindow.set(key, window)

  if (window.length > MAX_CLICKS_PER_WINDOW) {
    return { flagged: true, reason: `${window.length} clicks from same IP within 1 minute` }
  }

  return { flagged: false }
}

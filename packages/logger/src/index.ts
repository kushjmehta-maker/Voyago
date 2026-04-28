import pino from 'pino'

const redact = [
  '*.password',
  '*.refreshToken',
  '*.accessToken',
  '*.code',
  '*.codeHash',
  'req.headers.authorization',
]

export function createLogger(opts: { level: string }) {
  return pino({
    level: opts.level,
    redact,
    base: null,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
  })
}

export type Logger = ReturnType<typeof createLogger>

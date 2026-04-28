import { SignJWT, jwtVerify } from 'jose'
import type { AuthEnv } from './env.js'

const ALG = 'HS256'

function getKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

export interface AccessPayload {
  sub: string
  plan: string
  sid: string
}

export async function signAccess(payload: AccessPayload, env: AuthEnv): Promise<string> {
  return new SignJWT({ plan: payload.plan, sid: payload.sid })
    .setProtectedHeader({ alg: ALG })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.JWT_ACCESS_TTL_SECONDS}s`)
    .sign(getKey(env.JWT_SECRET))
}

export async function verifyAccess(token: string, env: AuthEnv): Promise<AccessPayload> {
  const { payload } = await jwtVerify(token, getKey(env.JWT_SECRET))
  const sub = payload.sub
  const plan = payload['plan']
  const sid = payload['sid']
  if (typeof sub !== 'string' || typeof plan !== 'string' || typeof sid !== 'string') {
    throw new Error('invalid token payload')
  }
  return { sub, plan, sid }
}

export function generateRefreshToken(): string {
  const a = crypto.randomUUID().replace(/-/g, '')
  const b = crypto.randomUUID().replace(/-/g, '')
  return `rt_${a}${b}`
}

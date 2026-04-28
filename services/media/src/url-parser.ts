import type { ParsedUrl } from './types.js'

// Instagram: /reel/{shortcode}/ or /p/{shortcode}/ or /share/{shareId}/
const IG_REEL_RE = /^https?:\/\/(?:www\.)?instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/
const IG_SHARE_RE = /^https?:\/\/(?:www\.)?instagram\.com\/share\/([A-Za-z0-9_-]+)/

// YouTube: /shorts/{id}, /watch?v={id}, youtu.be/{id}
const YT_SHORTS_RE = /^https?:\/\/(?:www\.)?youtube\.com\/shorts\/([A-Za-z0-9_-]+)/
const YT_WATCH_RE = /^https?:\/\/(?:www\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([A-Za-z0-9_-]+)/
const YT_SHORT_RE = /^https?:\/\/youtu\.be\/([A-Za-z0-9_-]+)/

export function parseUrl(url: string): ParsedUrl | null {
  let m: RegExpExecArray | null

  m = IG_REEL_RE.exec(url)
  if (m?.[1]) return { source: 'instagram', sourceId: m[1] }

  m = IG_SHARE_RE.exec(url)
  if (m?.[1]) return { source: 'instagram', sourceId: m[1] }

  m = YT_SHORTS_RE.exec(url)
  if (m?.[1]) return { source: 'youtube', sourceId: m[1] }

  m = YT_WATCH_RE.exec(url)
  if (m?.[1]) return { source: 'youtube', sourceId: m[1] }

  m = YT_SHORT_RE.exec(url)
  if (m?.[1]) return { source: 'youtube', sourceId: m[1] }

  return null
}

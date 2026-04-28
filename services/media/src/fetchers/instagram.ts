import type { FetchedMeta } from '../types.js'

interface OEmbedResponse {
  title?: string
  author_name?: string
  thumbnail_url?: string
  html?: string
  [key: string]: unknown
}

/**
 * Fetch Instagram reel metadata.
 *
 * Strategy:
 *  1. If META_GRAPH_API_TOKEN is set → use Graph API instagram_oembed.
 *  2. Otherwise → noembed.com public oEmbed (no credentials required).
 */
export async function fetchInstagramMeta(sourceUrl: string): Promise<FetchedMeta> {
  const token = process.env['META_GRAPH_API_TOKEN']

  let apiUrl: string
  if (token) {
    const u = new URL('https://graph.facebook.com/v18.0/instagram_oembed')
    u.searchParams.set('url', sourceUrl)
    u.searchParams.set('access_token', token)
    apiUrl = u.toString()
  } else {
    const u = new URL('https://noembed.com/embed')
    u.searchParams.set('url', sourceUrl)
    apiUrl = u.toString()
  }

  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': 'voyago-api/1.0' },
    signal: AbortSignal.timeout(10_000),
  })

  if (!res.ok) {
    throw new Error(`Instagram oEmbed fetch failed: ${res.status} ${res.statusText}`)
  }

  const data = (await res.json()) as OEmbedResponse

  return {
    title: typeof data['title'] === 'string' ? data['title'] : null,
    caption: null, // IG oEmbed doesn't expose caption text
    thumbnailUrl: typeof data['thumbnail_url'] === 'string' ? data['thumbnail_url'] : null,
    durationSeconds: null, // not available via oEmbed
    authorUsername: typeof data['author_name'] === 'string' ? data['author_name'] : null,
    rawMetadata: data as Record<string, unknown>,
  }
}

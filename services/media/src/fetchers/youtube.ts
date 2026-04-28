import type { FetchedMeta } from '../types.js'

interface YtApiSnippet {
  title?: string
  description?: string
  channelTitle?: string
  thumbnails?: { high?: { url?: string }; medium?: { url?: string } }
  [key: string]: unknown
}

interface YtApiResponse {
  items?: Array<{
    snippet?: YtApiSnippet
    contentDetails?: { duration?: string }
    [key: string]: unknown
  }>
  [key: string]: unknown
}

interface OEmbedResponse {
  title?: string
  author_name?: string
  thumbnail_url?: string
  [key: string]: unknown
}

/** Parse ISO 8601 duration (PT1M30S) to seconds. */
function parseDuration(iso: string): number | null {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso)
  if (!m) return null
  const h = parseInt(m[1] ?? '0', 10)
  const min = parseInt(m[2] ?? '0', 10)
  const s = parseInt(m[3] ?? '0', 10)
  return h * 3600 + min * 60 + s
}

/**
 * Fetch YouTube video metadata.
 *
 * Strategy:
 *  1. If YOUTUBE_API_KEY is set → YouTube Data API v3 (richer data).
 *  2. Otherwise → YouTube oEmbed (free, no credentials required).
 */
export async function fetchYouTubeMeta(sourceId: string, sourceUrl: string): Promise<FetchedMeta> {
  const apiKey = process.env['YOUTUBE_API_KEY']

  if (apiKey) {
    const u = new URL('https://www.googleapis.com/youtube/v3/videos')
    u.searchParams.set('id', sourceId)
    u.searchParams.set('part', 'snippet,contentDetails')
    u.searchParams.set('key', apiKey)

    const res = await fetch(u.toString(), {
      headers: { 'User-Agent': 'voyago-api/1.0' },
      signal: AbortSignal.timeout(10_000),
    })

    if (!res.ok) {
      throw new Error(`YouTube Data API fetch failed: ${res.status} ${res.statusText}`)
    }

    const data = (await res.json()) as YtApiResponse
    const item = data.items?.[0]
    const snippet = item?.snippet

    const thumbUrl = snippet?.thumbnails?.high?.url ?? snippet?.thumbnails?.medium?.url ?? null

    const duration = item?.contentDetails?.duration
      ? parseDuration(item.contentDetails.duration as string)
      : null

    return {
      title: typeof snippet?.title === 'string' ? snippet.title : null,
      caption: typeof snippet?.description === 'string' ? snippet.description : null,
      thumbnailUrl: thumbUrl ?? null,
      durationSeconds: duration,
      authorUsername: typeof snippet?.channelTitle === 'string' ? snippet.channelTitle : null,
      rawMetadata: data as unknown as Record<string, unknown>,
    }
  }

  // Fallback: YouTube oEmbed
  const u = new URL('https://www.youtube.com/oembed')
  u.searchParams.set('url', sourceUrl)
  u.searchParams.set('format', 'json')

  const res = await fetch(u.toString(), {
    headers: { 'User-Agent': 'voyago-api/1.0' },
    signal: AbortSignal.timeout(10_000),
  })

  if (!res.ok) {
    throw new Error(`YouTube oEmbed fetch failed: ${res.status} ${res.statusText}`)
  }

  const data = (await res.json()) as OEmbedResponse

  return {
    title: typeof data['title'] === 'string' ? data['title'] : null,
    caption: null,
    thumbnailUrl: typeof data['thumbnail_url'] === 'string' ? data['thumbnail_url'] : null,
    durationSeconds: null,
    authorUsername: typeof data['author_name'] === 'string' ? data['author_name'] : null,
    rawMetadata: data as Record<string, unknown>,
  }
}

import type { ExtractWorkerResponse } from './types.js'

export interface ExtractPayload {
  media_id: string
  source_url: string
  source: string
  title: string | null
  caption: string | null
  author_username: string | null
  ocr_lines: string[] | null
}

export async function callAiWorker(
  baseUrl: string,
  payload: ExtractPayload,
): Promise<ExtractWorkerResponse> {
  const url = `${baseUrl}/extract`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(120_000), // 2 min — LLM + frame sampling can be slow
  })

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    throw new Error(`AI worker returned ${res.status}: ${text}`)
  }

  return res.json() as Promise<ExtractWorkerResponse>
}

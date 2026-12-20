import { parseReply, type Reply, type ScaledUiConfig } from './slippage.ts'

const API = 'https://lite-api.jup.ag'

/**
 * Least time between two requests. One token is 10 or 11 requests, and Jupiter answers in about
 * 50 ms, so this spacing is most of a load's time.
 */
const GAP_MS = 40
/** Jupiter allows about 100 requests in 10 seconds. Staying well under leaves room for other tabs. */
const WINDOW_MS = 10_000
const WINDOW_MAX = 60
const TRIES = 3

/** When each recent request was or will be sent, oldest first. */
let sent: number[] = []

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const stop = () => {
      clearTimeout(t)
      reject(signal.reason)
    }
    const t = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}

/** Waits for the next free slot. Callers may ask at the same time; each gets its own. */
async function slot(signal: AbortSignal): Promise<void> {
  const now = Date.now()
  sent = sent.filter((t) => t > now - WINDOW_MS)
  const at = Math.max(now, (sent.at(-1) ?? 0) + GAP_MS, (sent.at(-WINDOW_MAX) ?? 0) + WINDOW_MS)
  sent.push(at)
  try {
    await wait(at - now, signal)
  } catch (e) {
    // Never sent, so the next token doesn't queue behind it.
    sent = sent.filter((t) => t !== at)
    throw e
  }
}

/** How long a 429 asks us to wait: until the window resets, or 5 seconds when it doesn't say. */
function backoff(r: Response): number {
  const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000 - Date.now()
  return reset > 0 ? Math.min(reset + 500, 15_000) : 5_000
}

/** One paced GET. Retries rate limits and server errors; a 4xx body comes back for the caller to read. */
async function get(path: string, params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    await slot(signal)
    const r = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { signal })
    if (r.status !== 429 && r.status < 500) return r.json()
    if (attempt === TRIES) throw new Error(r.status === 429 ? 'Jupiter is rate limiting this browser' : `Jupiter answered ${r.status}`)
    await wait(r.status === 429 ? backoff(r) : 1_000 * attempt, signal)
  }
}

/** Quotes an exact input amount, in raw units. */
export async function quote(inputMint: string, outputMint: string, amountRaw: number, signal: AbortSignal): Promise<Reply> {
  return parseReply(await get('/swap/v1/quote', { inputMint, outputMint, amount: String(Math.round(amountRaw)) }, signal))
}

/** The token's on-chain share multiplier, as Jupiter reports it. Jupiter leaves it out for tokens where it is 1. */
export async function scaledUiConfig(mint: string, signal: AbortSignal): Promise<ScaledUiConfig | null> {
  const body = (await get('/price/v3', { ids: mint }, signal)) as Record<string, { scaledUiConfig?: ScaledUiConfig } | undefined> | null
  return body?.[mint]?.scaledUiConfig ?? null
}

/** The symbol Jupiter lists for a mint, or null when it lists none. */
export async function tokenSymbol(mint: string, signal: AbortSignal): Promise<string | null> {
  const found = (await get('/tokens/v2/search', { query: mint }, signal)) as { id: string; symbol: string }[] | null
  return (Array.isArray(found) && found.find((t) => t.id === mint)?.symbol) || null
}

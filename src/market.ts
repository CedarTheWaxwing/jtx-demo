const API = 'https://data-api.binance.vision/api/v3/klines'
/** Seconds of prices shown on each side of the trade. */
export const SPAN_S = 60

/** One second: its start, last price, low, high and number of trades. */
export type Second = [at: number, price: number, low: number, high: number, trades: number]

export interface Market {
  market: string
  /** Middle price of the seconds nearest the trade that had any trades. */
  price: number
  /** How many seconds either side of the trade that covers. */
  within: number
  /** How far the price ranged in those seconds, in bps: differences smaller than this are noise. */
  rangeBps: number
  seconds: Second[]
}

export function parseSeconds(body: unknown): Second[] {
  if (!Array.isArray(body)) throw new Error('Binance sent no prices')
  return body.map((k) => [k[0], Number(k[4]), Number(k[3]), Number(k[2]), k[8]] as Second)
}

/** The market price at a moment: the nearest seconds with trades, looking up to 30 seconds away. */
export function priceAt(seconds: Second[], at: number): Omit<Market, 'market' | 'seconds'> | null {
  for (const within of [2, 10, 30]) {
    const near = seconds.filter((s) => Math.abs(s[0] - at) <= within * 1000 && s[4] > 0)
    if (!near.length) continue
    const prices = near.map((s) => s[1]).sort((a, b) => a - b)
    const mid = prices.length >> 1
    const price = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2
    const low = Math.min(...near.map((s) => s[2]))
    const high = Math.max(...near.map((s) => s[3]))
    return { price, within, rangeBps: ((high - low) / price) * 10_000 }
  }
  return null
}

/** Null when nothing traded near that moment. */
export async function readMarket(market: string, at: number, signal: AbortSignal): Promise<Market | null> {
  const query = new URLSearchParams({ symbol: market, interval: '1s', startTime: String(at - SPAN_S * 1000), endTime: String(at + SPAN_S * 1000), limit: '200' })
  const r = await fetch(`${API}?${query}`, { signal })
  if (!r.ok) throw new Error(`Binance answered ${r.status}`)
  const seconds = parseSeconds(await r.json())
  const found = priceAt(seconds, at)
  return found && { market, ...found, seconds }
}

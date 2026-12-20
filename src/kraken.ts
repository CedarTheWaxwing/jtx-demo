import { REFERENCE_SIZE, SIZES, type Side } from './slippage.ts'

/** Kraken's public order book: no key, and browsers may call it. */
const API = 'https://api.kraken.com/0/public/Depth'

/** The most price levels Kraken returns. On 2026-12-19 they held over $2M a side for every coin here. */
const LEVELS = 500
const TIMEOUT_MS = 8_000

type Level = [price: number, coins: number]

export interface Book {
  /** Best price first. */
  bids: Level[]
  asks: Level[]
}

/** The coin on Kraken, read once per load right after Jupiter's $1k quotes. */
export interface KrakenRead {
  /** Middle of the best bid and ask, in US dollars. */
  mid: number
  /** US dollars per USDC, also from Kraken, because Jupiter's prices are in USDC. */
  usdcUsd: number
  /** Slippage against a $1k order in the same book, in the order of SIZES. Null where the levels run out. */
  buy: (number | null)[]
  sell: (number | null)[]
}

export function parseBook(body: unknown): Book {
  const { error, result } = (body ?? {}) as { error?: string[]; result?: Record<string, Record<string, unknown[][]> | undefined> }
  const raw = Object.values(result ?? {})[0]
  if (error?.length || !raw) throw new Error(`Kraken gave no order book${error?.length ? `: ${error[0]}` : ''}`)
  const levels = (side: unknown[][] | undefined) => (side ?? []).map(([price, coins]): Level => [Number(price), Number(coins)])
  const book = { bids: levels(raw.bids), asks: levels(raw.asks) }
  for (const side of [book.bids, book.asks]) {
    if (side.length === 0 || side.some(([p, c]) => !(p > 0 && c >= 0))) throw new Error('Kraken gave an unreadable order book')
  }
  return book
}

const mid = (b: Book) => (b.bids[0][0] + b.asks[0][0]) / 2

/** Average price for spending `usd` on the asks. Null when they don't hold that much. */
function buyPrice(asks: Level[], usd: number): number | null {
  let left = usd
  let coins = 0
  for (const [price, size] of asks) {
    const spent = Math.min(left, price * size)
    coins += spent / price
    left -= spent
    if (left <= 0) return usd / coins
  }
  return null
}

/** Average price for selling `coins` into the bids. Null when they don't want that many. */
function sellPrice(bids: Level[], coins: number): number | null {
  let left = coins
  let usd = 0
  for (const [price, size] of bids) {
    const sold = Math.min(left, size)
    usd += sold * price
    left -= sold
    if (left <= 0) return usd / coins
  }
  return null
}

/** Slippage by walking the book, measured the same way as Jupiter's: against $1k on the same side. */
export function bookSlippage(side: Side, book: Book): (number | null)[] {
  // A sell is sized in coins worth that many dollars at the $1k sell price, as it is for Jupiter.
  const reference = side === 'buy' ? buyPrice(book.asks, REFERENCE_SIZE) : sellPrice(book.bids, REFERENCE_SIZE / book.bids[0][0])
  if (!reference) return SIZES.map(() => null)
  return SIZES.map((size) => {
    const price = side === 'buy' ? buyPrice(book.asks, size) : sellPrice(book.bids, size / reference)
    return price && ((side === 'buy' ? price - reference : reference - price) / reference) * 10_000
  })
}

export async function readKraken(pair: string, signal: AbortSignal): Promise<KrakenRead> {
  const limited = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
  const get = async (p: string, count: number) => {
    const r = await fetch(`${API}?${new URLSearchParams({ pair: p, count: String(count) })}`, { signal: limited })
    if (!r.ok) throw new Error(`Kraken answered ${r.status}`)
    return parseBook(await r.json())
  }
  const [book, usdc] = await Promise.all([get(pair, LEVELS), get('USDCUSD', 1)])
  return { mid: mid(book), usdcUsd: mid(usdc), buy: bookSlippage('buy', book), sell: bookSlippage('sell', book) }
}

/** The token's small-order price in US dollars against the coin on Kraken. Above zero, the token costs more. */
export function krakenGap(reference: Record<Side, number>, kraken: KrakenRead): { price: number; gap: number } {
  const price = ((reference.buy + reference.sell) / 2) * kraken.usdcUsd
  return { price, gap: price / kraken.mid - 1 }
}

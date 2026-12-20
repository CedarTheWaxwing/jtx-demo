/** Backpack's indicative stock quote: GET /api/v1/stockIndicativeQuote, public, per share, no CORS. */
export type Rfq =
  | {
      /** The most a buyer pays or the least a seller gets, per share. */
      limit: number
      /** What Backpack expects the trade to settle at, when it says. */
      estimate: number | null
    }
  | { none: string }

const positive = (v: unknown): number | null => {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Never falls back to `lastClose`, which Backpack sends when it has no quote. */
export function parseRfq(body: unknown): Rfq {
  const b = (body ?? {}) as Record<string, unknown>
  const limit = positive(b.price)
  if (b.available === true && limit) return { limit, estimate: positive(b.estimatedPrice) }
  return { none: typeof b.reason === 'string' ? b.reason : 'unknown' }
}

const REASONS: Record<string, string> = {
  noActiveSession: 'US market closed',
  marketHoliday: 'US market holiday',
  quantityAboveMaximum: 'Over the size limit',
  quantityBelowMinimum: 'Under the size limit',
  quoterUnavailable: 'Quoter offline',
  priceUnavailable: 'No price',
  stalePrice: 'No fresh price',
  symbolNotQuoted: 'Not quoted',
  symbolDisabled: 'Not quoted',
}

export const reasonText = (reason: string): string => REASONS[reason] ?? 'No quote'

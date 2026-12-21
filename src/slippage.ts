export type Side = 'buy' | 'sell'

/** Order sizes in USDC. */
export const SIZES = [10_000, 100_000, 500_000, 1_000_000] as const

/** The small order every size is measured against. */
export const REFERENCE_SIZE = 1_000

/** What Jupiter answered, in raw token units. */
export type Reply =
  | { kind: 'fill'; inRaw: number; outRaw: number; partial: boolean }
  | { kind: 'none'; reason: string }

/** One order size on one side, measured against the $1k price. Prices are USDC per token. */
/**
 * Past this, an order fills only by draining small pools. The number is real, but it shows that
 * there is little to trade against, not a price anyone would choose to pay.
 */
export const THIN_BPS = 500

/** A full fill so costly that the market is better called thin. */
export const isThin = (f: Fill | undefined): boolean => f?.kind === 'full' && f.slippageBps > THIN_BPS

export type Fill =
  | {
      kind: 'full' | 'partial'
      /** How much of the order fills, in dollars at the $1k price. The whole size when full. */
      filledUsd: number
      price: number
      /** Above zero is worse than the $1k price, below zero is better. */
      slippageBps: number
      /** Dollars lost against trading the same tokens at the $1k price. */
      costUsd: number
    }
  | { kind: 'none'; reason: string }

const positive = (v: unknown): number | null => {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Reads a quote body, including the "does not consume all the amount" error, which carries a partial fill. */
export function parseReply(body: unknown): Reply {
  const b = (body ?? {}) as Record<string, unknown>
  if (b.errorCode === 'ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT') {
    const meta = (b.meta ?? {}) as Record<string, unknown>
    const inRaw = positive(meta.partialInAmount)
    const outRaw = positive(meta.partialOutAmount)
    if (inRaw && outRaw) return { kind: 'fill', inRaw, outRaw, partial: true }
    return { kind: 'none', reason: 'Fills only part, amount not given' }
  }
  const inRaw = positive(b.inAmount)
  const outRaw = positive(b.outAmount)
  if (inRaw && outRaw) return { kind: 'fill', inRaw, outRaw, partial: false }
  if (b.errorCode === 'NO_ROUTES_FOUND' || b.errorCode === 'COULD_NOT_FIND_ANY_ROUTE') return { kind: 'none', reason: 'No route' }
  return { kind: 'none', reason: 'No quote' }
}

/** USDC per token for a reply. */
export function replyPrice(side: Side, reply: Reply & { kind: 'fill' }, usdcDecimals: number, tokenDecimals: number): number {
  const [usdcRaw, tokenRaw] = side === 'buy' ? [reply.inRaw, reply.outRaw] : [reply.outRaw, reply.inRaw]
  return usdcRaw / 10 ** usdcDecimals / (tokenRaw / 10 ** tokenDecimals)
}

/** Measures one reply against the $1k price on the same side. */
export function measure(side: Side, size: number, reply: Reply, reference: number, usdcDecimals: number, tokenDecimals: number): Fill {
  if (reply.kind === 'none') return reply
  const price = replyPrice(side, reply, usdcDecimals, tokenDecimals)
  const tokens = (side === 'buy' ? reply.outRaw : reply.inRaw) / 10 ** tokenDecimals
  const worse = side === 'buy' ? price - reference : reference - price
  const filled = side === 'buy' ? reply.inRaw / 10 ** usdcDecimals : tokens * reference
  return {
    kind: reply.partial ? 'partial' : 'full',
    filledUsd: reply.partial ? filled : size,
    price,
    slippageBps: (worse / reference) * 10_000,
    costUsd: worse * tokens,
  }
}

export interface ScaledUiConfig {
  multiplier: number
  newMultiplier: number
  newMultiplierEffectiveAt: string
}

/**
 * Shares of the underlying per token. xStocks reinvest dividends by raising this
 * on-chain multiplier, so a token's price has to be divided by it before it can be
 * compared with a share price. Null when it can't be read: never assume 1.
 */
export function sharesPerToken(config: ScaledUiConfig | null | undefined, now: number): number | null {
  if (!config) return null
  const changesAt = Date.parse(config.newMultiplierEffectiveAt)
  const m = Number.isFinite(changesAt) && now >= changesAt ? config.newMultiplier : config.multiplier
  return positive(m)
}

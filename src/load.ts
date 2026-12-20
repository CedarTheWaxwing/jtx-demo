import { quote, scaledUiConfig } from './jupiter.ts'
import { readKraken, type KrakenRead } from './kraken.ts'
import { measure, REFERENCE_SIZE, replyPrice, sharesPerToken, SIZES, type Fill, type Reply, type Side } from './slippage.ts'
import { USDC, type Token } from './tokens.ts'

export interface Snapshot {
  /** When the last quote in it arrived. */
  at: number
  complete: boolean
  /** Shares per stock token, or null when it couldn't be read. Always 1 for crypto, which is priced per token. */
  shares: number | null
  /** The $1k price on each side, USDC per token. */
  reference: Record<Side, number>
  /** Crypto only: undefined until it is read, null when Kraken couldn't be reached. */
  kraken?: KrakenRead | null
  fills: Partial<Record<`${Side}-${number}`, Fill>>
}

function referencePrice(side: Side, reply: Reply, token: Token): number {
  if (reply.kind === 'none' || reply.partial) throw new Error(`No $1k ${side} quote for ${token.symbol}, so there is nothing to measure against`)
  return replyPrice(side, reply, USDC.decimals, token.decimals)
}

/**
 * Quotes one token, calling `onStep` as each answer arrives. Used by the page and
 * by scripts/snapshot.ts, so saved history is measured exactly like the live table.
 * `savedShares` is the last ratio read on-chain, for tokens where Jupiter gives none.
 */
export async function loadToken(
  token: Token,
  savedShares: number | null,
  signal: AbortSignal,
  onStep: (s: Snapshot) => void = () => {},
): Promise<Snapshot> {
  // Only per-share prices need the multiplier, and only the comparison needs Kraken: slippage loads without them.
  const config = token.kind === 'stock' ? scaledUiConfig(token.mint, signal).catch(() => null) : null
  const ask = (side: Side, raw: number) =>
    side === 'buy' ? quote(USDC.mint, token.mint, raw, signal) : quote(token.mint, USDC.mint, raw, signal)

  const buy = referencePrice('buy', await ask('buy', REFERENCE_SIZE * 10 ** USDC.decimals), token)
  // Sells are sized in tokens: $1k worth at the buy price, then every larger size at the $1k sell price.
  const sell = referencePrice('sell', await ask('sell', (REFERENCE_SIZE / buy) * 10 ** token.decimals), token)

  const shares = token.kind === 'crypto' ? 1 : (sharesPerToken(await config, Date.now()) ?? savedShares)
  signal.throwIfAborted()
  let snap: Snapshot = { at: Date.now(), complete: false, shares, reference: { buy, sell }, fills: {} }
  const step = (p: Partial<Snapshot>) => {
    snap = { ...snap, ...p }
    onStep(snap)
  }
  step({})

  const kraken = async () => {
    if (token.kind === 'crypto') step({ kraken: await readKraken(token.krakenPair, signal).catch(() => null) })
  }
  const size = async (side: Side, usd: number) => {
    const raw = side === 'buy' ? usd * 10 ** USDC.decimals : (usd / sell) * 10 ** token.decimals
    const fill = measure(side, usd, await ask(side, raw), snap.reference[side], USDC.decimals, token.decimals)
    step({ at: Date.now(), fills: { ...snap.fills, [`${side}-${usd}`]: fill } })
  }
  // Sent together, a few hundredths of a second apart, so the market barely moves between them.
  await Promise.all([kraken(), ...SIZES.flatMap((usd) => [size('buy', usd), size('sell', usd)])])
  signal.throwIfAborted()
  step({ complete: true })
  return snap
}

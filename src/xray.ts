import { priced, readFill, USDT, type Fill, type RawTransaction } from './fill.ts'
import { tokenSymbol } from './jupiter.ts'
import { readMarket, type Market } from './market.ts'
import { TOKENS, USDC } from './tokens.ts'

/** A free node that browsers may call. It keeps about a day and a half of transactions. */
export const PUBLIC_NODE = 'https://solana-rpc.publicnode.com'

export interface Xray {
  fill: Fill
  /** Null when there is no market to compare with, or it couldn't be read. */
  market: Market | null
  /** Set when there should have been a market price. */
  marketError?: string
  /** Symbols by mint, where one is known. */
  symbols: Record<string, string>
}

/** One of the saved trades, so the page works without any of the live sources. */
export interface Example extends Xray {
  label: string
}

/** The signature in a pasted signature or explorer link, or null. */
export function findSignature(text: string): string | null {
  return text.match(/(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{80,88}(?![1-9A-HJ-NP-Za-km-z])/)?.[0] ?? null
}

export async function fetchTransaction(signature: string, node: string, signal: AbortSignal): Promise<RawTransaction> {
  const params = [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }]
  const r = await fetch(node, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params }),
    signal,
  }).catch((e: unknown) => {
    if (signal.aborted) throw e
    throw new Error("Couldn't reach the Solana node")
  })
  const body = (await r.json().catch(() => null)) as { result?: RawTransaction | null; error?: { message?: string } } | null
  if (body?.error || !r.ok || !body) throw new Error(r.status === 429 ? 'The Solana node is busy. Try again in a moment' : `The Solana node refused: ${body?.error?.message ?? r.status}`)
  if (!body.result?.meta) {
    throw new Error(
      node === PUBLIC_NODE
        ? 'Not found. The free Solana node only keeps about the last day and a half. For an older trade, add your own node above'
        : 'Your Solana node has no transaction with this signature',
    )
  }
  return body.result
}

const KNOWN: Record<string, string> = { [USDC.mint]: 'USDC', [USDT]: 'USDT', ...Object.fromEntries(TOKENS.map((t) => [t.mint, t.symbol])) }

/** Reads a transaction and the market around it. */
export async function xray(signature: string, node: string, signal: AbortSignal): Promise<Xray> {
  const fill = await readFill(await fetchTransaction(signature, node, signal))
  const name = priced(fill)?.market
  const mints = [...new Set([fill.paid, fill.got, fill.fee].flatMap((l) => (l ? [l.mint] : [])))]
  let marketError: string | undefined
  const [market, ...names] = await Promise.all([
    name
      ? readMarket(name, fill.at, signal).catch((e: unknown) => {
          marketError = e instanceof Error ? e.message : 'Binance could not be read'
          return null
        })
      : null,
    ...mints.map(async (m) => [m, KNOWN[m] ?? (await tokenSymbol(m, signal).catch(() => null))] as const),
  ])
  signal.throwIfAborted()
  return { fill, market, marketError, symbols: Object.fromEntries(names.filter((n): n is readonly [string, string] => n[1] !== null)) }
}

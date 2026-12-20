/**
 * Saves what the page can't fetch itself: dated stock closes (Yahoo), share ratios read on-chain,
 * and one history point per token (Jupiter slippage, plus Backpack's indicative RFQ quote for stocks).
 * Run by .github/workflows/snapshot.yml, or by hand with `npm run snapshot`.
 *
 * latest.json holds each token's newest quotes whole, for the page to show while live ones load.
 *
 * A source that fails is skipped with a warning and its last saved values stay as they were.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { loadToken, type Snapshot } from '../src/load.ts'
import { parseRfq, type Rfq } from '../src/rfq.ts'
import { toRun, type Closes, type History, type Latest, type Run } from '../src/saved.ts'
import { SIZES, type Side } from '../src/slippage.ts'
import { STOCKS, TOKENS, type Stock, type Token } from '../src/tokens.ts'
import { parseMintShares, parseYahoo } from './sources.ts'

const DATA = new URL('../public/data/', import.meta.url)
const KEEP_MS = 30 * 86_400_000
const RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com']

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
const warn = (what: string, e: unknown) => console.log(`::warning::${what}: ${e instanceof Error ? e.message : String(e)}`)

async function readJson<T>(path: string): Promise<T | null> {
  let text: string
  try {
    text = await readFile(new URL(path, DATA), 'utf8')
  } catch {
    return null
  }
  // A damaged file should stop the run, not be replaced by an empty one.
  return JSON.parse(text) as T
}

async function getJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`)
  return r.json()
}

async function onChainShares(): Promise<(number | null)[]> {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [STOCKS.map((s) => s.mint), { encoding: 'jsonParsed' }] })
  for (const rpc of RPCS) {
    try {
      const reply = (await getJson(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body })) as { result?: { value?: unknown[] } }
      if (reply.result?.value?.length === STOCKS.length) return reply.result.value.map((a) => parseMintShares(a, Date.now()))
      throw new Error('unexpected answer')
    } catch (e) {
      warn(`Share ratios from ${rpc}`, e)
    }
  }
  return STOCKS.map(() => null)
}

async function saveCloses(): Promise<Closes> {
  const old = await readJson<Closes>('closes.json')
  const shares = await onChainShares()
  const closes: Closes = { updated: Date.now(), stocks: {} }
  for (const [i, s] of STOCKS.entries()) {
    const before = old?.stocks[s.symbol]
    let dated = before?.closes ?? []
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${s.underlying}?range=3mo&interval=1d`
      dated = parseYahoo(await getJson(url, { headers: { 'user-agent': 'Mozilla/5.0' } }), s.underlying, Date.now())
    } catch (e) {
      warn(`Closes for ${s.underlying}`, e)
    }
    closes.stocks[s.symbol] = { shares: shares[i] ?? before?.shares ?? null, closes: dated }
    await nap(300)
  }
  await writeFile(new URL('closes.json', DATA), `${JSON.stringify(closes)}\n`)
  return closes
}

/** Backpack's quote for the same dollar sizes, in whole shares because extended hours only take those. */
async function backpack(stock: Stock, snap: Snapshot): Promise<Run['rfq']> {
  if (!snap.shares) return null
  const ask = async (side: Side): Promise<Rfq[]> => {
    const out: Rfq[] = []
    const perShare = snap.reference[side] / snap.shares!
    for (const size of SIZES) {
      const q = new URLSearchParams({ symbol: stock.underlying, side: side === 'buy' ? 'Bid' : 'Ask', quantity: String(Math.round(size / perShare)) })
      out.push(parseRfq(await getJson(`https://api.backpack.exchange/api/v1/stockIndicativeQuote?${q}`)))
      await nap(200)
    }
    return out
  }
  try {
    const [buy, sell] = [await ask('buy'), await ask('sell')]
    return { at: Date.now(), buy, sell }
  } catch (e) {
    warn(`Backpack quotes for ${stock.symbol}`, e)
    return null
  }
}

async function saveHistory(token: Token, shares: number | null): Promise<Snapshot | null> {
  const path = `history/${token.symbol}.json`
  const old = await readJson<History>(path)
  try {
    const snap = await loadToken(token, shares, AbortSignal.timeout(120_000))
    const run = toRun(snap, token.kind === 'stock' ? await backpack(token, snap) : null)
    const runs = [...(old?.runs ?? []).filter((r) => r.at > run.at - KEEP_MS), run]
    const history: History = { symbol: token.symbol, sizes: [...SIZES], runs }
    // One run per line keeps the commit diffs small and readable.
    const text = JSON.stringify({ ...history, runs: [] }).replace('[]}', `[\n${runs.map((r) => JSON.stringify(r)).join(',\n')}\n]}`)
    await writeFile(new URL(path, DATA), `${text}\n`)
    console.log(`${token.symbol}: saved, ${runs.length} runs`)
    return snap
  } catch (e) {
    warn(`Quotes for ${token.symbol}`, e)
    return null
  }
}

await mkdir(new URL('history/', DATA), { recursive: true })
const closes = await saveCloses()
const latest = (await readJson<Latest>('latest.json')) ?? {}
let saved = 0
for (const t of TOKENS) {
  const snap = await saveHistory(t, closes.stocks[t.symbol]?.shares ?? null)
  if (!snap) continue
  latest[t.symbol] = snap
  saved++
}
await writeFile(new URL('latest.json', DATA), `${JSON.stringify(latest)}\n`)
if (saved === 0) {
  console.log('::error::Nothing could be quoted')
  process.exitCode = 1
}

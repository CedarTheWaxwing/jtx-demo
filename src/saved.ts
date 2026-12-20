import type { Snapshot } from './load.ts'
import type { Rfq } from './rfq.ts'
import { SIZES, type Fill, type Side } from './slippage.ts'
import type { Example } from './xray.ts'

/** public/data/closes.json, written by scripts/snapshot.ts. */
export interface Closes {
  updated: number
  stocks: Record<string, { shares: number | null; closes: DatedClose[] }>
}

/** public/data/latest.json: every token's last saved quotes, shown while live ones load. */
export type Latest = Record<string, Snapshot | undefined>

/** New York trading date and the regular session close in dollars. */
export type DatedClose = [date: string, close: number]

export type SavedFill = { bps: number; price: number; fills?: number } | { none: string }

/** One scheduled run for one token. Each side's lists follow the order of SIZES. */
export interface Run {
  at: number
  shares: number | null
  reference: Record<Side, number>
  buy: SavedFill[]
  sell: SavedFill[]
  /** Backpack quotes taken right after the Jupiter ones, or null when they couldn't be fetched. Always null for crypto. */
  rfq: { at: number; buy: Rfq[]; sell: Rfq[] } | null
}

/** public/data/history/<symbol>.json, oldest run first. */
export interface History {
  symbol: string
  sizes: number[]
  runs: Run[]
}

const round = (v: number, digits: number) => Number(v.toFixed(digits))

function saveFill(f: Fill | undefined): SavedFill {
  if (!f) return { none: 'No quote' }
  if (f.kind === 'none') return { none: f.reason }
  const saved = { bps: round(f.slippageBps, 2), price: round(f.price, 4) }
  return f.kind === 'partial' ? { ...saved, fills: Math.round(f.filledUsd) } : saved
}

export function toRun(s: Snapshot, rfq: Run['rfq']): Run {
  return {
    at: s.at,
    shares: s.shares,
    reference: { buy: round(s.reference.buy, 4), sell: round(s.reference.sell, 4) },
    buy: SIZES.map((size) => saveFill(s.fills[`buy-${size}`])),
    sell: SIZES.map((size) => saveFill(s.fills[`sell-${size}`])),
    rfq,
  }
}

/** The newest run where Backpack quoted at least one size. */
export function latestRfqRun(h: History): (Run & { rfq: NonNullable<Run['rfq']> }) | null {
  const run = h.runs.findLast((r) => r.rfq && [...r.rfq.buy, ...r.rfq.sell].some((q) => 'limit' in q))
  return run?.rfq ? { ...run, rfq: run.rfq } : null
}

export interface CloseGap {
  date: string
  close: number
  /** Middle of the $1k buy and sell prices, per share. */
  price: number
  /** Above zero, the token is priced over the close. */
  gap: number
}

/** The token's small-order price against the last saved close. Null unless both and the share ratio are known. */
export function closeGap(s: Pick<Snapshot, 'reference' | 'shares'> | null, closes: DatedClose[] | undefined): CloseGap | null {
  const last = closes?.at(-1)
  if (!s?.shares || !last) return null
  const price = (s.reference.buy + s.reference.sell) / 2 / s.shares
  return { date: last[0], close: last[1], price, gap: price / last[1] - 1 }
}

declare global {
  interface Window {
    /** Requests index.html has already started, by file name. */
    early?: Record<string, Promise<Response> | undefined>
  }
}

/** The copy built into the site. */
const BUILT_IN = './data/'
/** How long GitHub gets to answer before the built-in copy is used. */
const PATIENCE_MS = 4_000

async function read<T>(request: Promise<Response>): Promise<T | null> {
  try {
    const r = await request
    // A static host may answer a missing file with its HTML page, which fails to parse.
    return r.ok ? ((await r.json()) as T) : null
  } catch {
    return null
  }
}

const getBuiltIn = <T>(path: string) => read<T>(fetch(BUILT_IN + path, { cache: 'no-cache' }))

/** A file the scheduled job saves: the newest copy from VITE_DATA_URL, else the built-in one. */
async function getJson<T>(path: string): Promise<T | null> {
  const from = import.meta.env.VITE_DATA_URL
  const early = window.early?.[path]
  if (early) delete window.early![path]
  const newest = await read<T>(early ?? fetch(from + path, { cache: 'no-cache', signal: AbortSignal.timeout(PATIENCE_MS) }))
  return newest ?? (from === BUILT_IN ? null : getBuiltIn<T>(path))
}

export const fetchCloses = () => getJson<Closes>('closes.json')
/** Trades saved for the fill X-ray (scripts/fills.ts). */
export const fetchExamples = () => getBuiltIn<Example[]>('fills.json')
export const fetchLatest = () => getJson<Latest>('latest.json')

/** New runs are saved about hourly, so a file is good for a while. */
const HISTORY_MS = 15 * 60_000
const histories = new Map<string, { until: number; file: Promise<History | null> }>()

export function fetchHistory(symbol: string): Promise<History | null> {
  const had = histories.get(symbol)
  if (had && Date.now() < had.until) return had.file
  const file = getJson<History>(`history/${symbol}.json`)
  histories.set(symbol, { until: Date.now() + HISTORY_MS, file })
  // Ask again next time after a failure.
  file.then((h) => h ?? histories.delete(symbol))
  return file
}

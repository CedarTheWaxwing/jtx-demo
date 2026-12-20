import type { DatedClose } from '../src/saved.ts'
import { sharesPerToken } from '../src/slippage.ts'

const nyDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
const nyClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' })

/** Today's bar is still moving until the session ends. 16:15 leaves time for the closing auction to settle. */
const CLOSE_FINAL = '16:15'

/** Dated closes from a Yahoo chart answer, oldest first, leaving out a session that hasn't finished. */
export function parseYahoo(body: unknown, ticker: string, now: number): DatedClose[] {
  const result = (body as { chart?: { result?: YahooChart[] } })?.chart?.result?.[0]
  if (!result || result.meta.symbol !== ticker || result.meta.currency !== 'USD') throw new Error(`Yahoo gave no USD chart for ${ticker}`)
  const closes = result.indicators.quote[0]?.close ?? []
  const today = nyDate.format(now)
  const done = nyClock.format(now) >= CLOSE_FINAL
  const out = new Map<string, number>()
  ;(result.timestamp ?? []).forEach((t, i) => {
    const date = nyDate.format(t * 1000)
    const close = closes[i]
    if (typeof close === 'number' && close > 0 && (date < today || (date === today && done))) out.set(date, Number(close.toFixed(4)))
  })
  if (out.size === 0) throw new Error(`Yahoo gave no closes for ${ticker}`)
  return [...out].sort(([a], [b]) => (a < b ? -1 : 1))
}

interface YahooChart {
  meta: { symbol: string; currency: string }
  timestamp?: number[]
  indicators: { quote: { close?: (number | null)[] }[] }
}

/** Shares per token from a Token-2022 mint account's scaledUiAmountConfig. Null when the mint has none. */
export function parseMintShares(account: unknown, now: number): number | null {
  const info = (account as { data?: { parsed?: { info?: { extensions?: { extension: string; state: Record<string, unknown> }[] } } } })?.data?.parsed?.info
  const state = info?.extensions?.find((e) => e.extension === 'scaledUiAmountConfig')?.state
  if (!state) return null
  return sharesPerToken(
    {
      multiplier: Number(state.multiplier),
      newMultiplier: Number(state.newMultiplier),
      newMultiplierEffectiveAt: new Date(Number(state.newMultiplierEffectiveTimestamp) * 1000).toISOString(),
    },
    now,
  )
}

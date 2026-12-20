/** Bps with one decimal. A value that rounds to zero is "0.0", never "−0.0". */
export function bps(v: number): string {
  const s = Math.abs(v).toFixed(1)
  return v < 0 && Number(s) !== 0 ? `−${s}` : s
}

/**
 * Compact dollars, the same everywhere: $1.4M, $14M, $893k, $13k, $1.2k, $250, $2.50.
 * One decimal below 10 of a unit, none above; a value that rounds up to the next unit moves to it.
 */
export function usd(v: number): string {
  const sign = v < 0 ? '−' : ''
  const a = Math.abs(v)
  const scaled = (x: number, unit: string) => {
    const s = x.toFixed(x < 9.95 ? 1 : 0)
    return `${sign}$${s.endsWith('.0') ? s.slice(0, -2) : s}${unit}`
  }
  if (a >= 999_500) return scaled(a / 1e6, 'M')
  if (a >= 999.5) return scaled(a / 1e3, 'k')
  if (a > 0 && a < 0.01) return `${sign}<$0.01`
  return `${sign}$${a.toFixed(a < 10 ? 2 : 0)}`
}

/** Made once: building a formatter for every figure is slow. */
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function sharePrice(v: number): string {
  return `$${cents.format(v)}`
}

/** Colour for slippage, where above zero is a cost. Anything that prints as 0.0 is flat. */
export function tone(slippageBps: number): 'good' | 'bad' | 'flat' {
  if (Math.abs(slippageBps) < 0.05) return 'flat'
  return slippageBps > 0 ? 'bad' : 'good'
}

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })

/** "10:19:42 AM", in the reader's own time zone. */
export function clockTime(ms: number): string {
  return clock.format(ms)
}

const dayOnly = new Intl.DateTimeFormat('en-CA')
const utc = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' })

/** "9:14:41 PM" today, "Dec 18, 9:14 PM" before that. The built page can't know the reader's zone, so it says UTC. */
export function quoteTime(ms: number): string {
  if (import.meta.env.SSR) return utc.format(ms)
  return dayOnly.format(ms) === dayOnly.format(Date.now()) ? clockTime(ms) : dayTime(ms)
}

/** Signed percent with two decimals: "+0.28%", "−1.10%", "0.00%". */
export function signedPct(ratio: number): string {
  const s = Math.abs(ratio * 100).toFixed(2)
  if (Number(s) === 0) return `${s}%`
  return `${ratio > 0 ? '+' : '−'}${s}%`
}

/** Signed bps, for differences: "+12.0", "−3.4", "0.0". */
export function signedBps(v: number): string {
  const s = bps(v)
  return v > 0 && Number(s) !== 0 ? `+${s}` : s
}

const tradingDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** "Fri, Dec 18" for a "2026-12-18" trading date. */
export function closeDate(date: string): string {
  return tradingDay.format(Date.parse(`${date}T00:00:00Z`))
}

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const minute = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const hourMinute = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })

/** These three use the reader's own time zone. */
export const shortDate = (ms: number): string => day.format(ms)
export const dayTime = (ms: number): string => minute.format(ms)
export const shortTime = (ms: number): string => hourMinute.format(ms)

const figures = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 })

/** An amount to six figures: "54.5", "1.18025", "0.0000120". */
export const exact = (v: number): string => figures.format(v)

/** Dollars for small costs, to the cent or to two figures below that: "$3.41", "$0.014". */
export function money(v: number): string {
  if (v >= 0.1 || v === 0) return sharePrice(v)
  return v < 0.001 ? '<$0.001' : `$${v.toFixed(3)}`
}

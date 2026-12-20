import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMintShares, parseYahoo } from '../scripts/sources.ts'
import { parseRfq } from '../src/rfq.ts'
import { closeGap, latestRfqRun, toRun, type Run } from '../src/saved.ts'

const bar = (iso: string) => Date.parse(iso) / 1000
const yahoo = (times: string[], close: (number | null)[], symbol = 'SPY') => ({
  chart: { result: [{ meta: { symbol, currency: 'USD' }, timestamp: times.map(bar), indicators: { quote: [{ close }] } }] },
})

test('an unfinished session is not a close', () => {
  const body = yahoo(['2026-12-17T14:30:00Z', '2026-12-18T14:30:00Z'], [719.14, 727.39])
  assert.deepEqual(parseYahoo(body, 'SPY', Date.parse('2026-12-18T18:00:00Z')), [['2026-12-17', 719.14]])
  // 4:20 PM in New York.
  assert.equal(parseYahoo(body, 'SPY', Date.parse('2026-12-18T21:20:00Z')).at(-1)?.[0], '2026-12-18')
  assert.equal(parseYahoo(body, 'SPY', Date.parse('2026-12-19T15:00:00Z')).at(-1)?.[1], 727.39)
})

test('missing closes are skipped, and the wrong ticker is refused', () => {
  const now = Date.parse('2026-12-19T15:00:00Z')
  assert.deepEqual(parseYahoo(yahoo(['2026-12-17T14:30:00Z', '2026-12-18T14:30:00Z'], [719.14, null]), 'SPY', now), [['2026-12-17', 719.14]])
  assert.throws(() => parseYahoo(yahoo(['2026-12-17T14:30:00Z'], [719.14], 'SPYX'), 'SPY', now))
  assert.throws(() => parseYahoo({ chart: { result: null } }, 'SPY', now))
})

test('share ratios come from the mint, and switch on time', () => {
  const mint = (state: object) => ({ data: { parsed: { info: { extensions: [{ extension: 'scaledUiAmountConfig', state }] } } } })
  const nvda = mint({ multiplier: '1.0017', newMultiplier: '1.0028', newMultiplierEffectiveTimestamp: 1796175000 })
  assert.equal(parseMintShares(nvda, 1796174999_000), 1.0017)
  assert.equal(parseMintShares(nvda, 1796175000_000), 1.0028)
  assert.equal(parseMintShares(mint({ multiplier: '1', newMultiplier: '1', newMultiplierEffectiveTimestamp: 0 }), Date.now()), 1)
  assert.equal(parseMintShares({ data: { parsed: { info: { extensions: [] } } } }, Date.now()), null)
  assert.equal(parseMintShares(null, Date.now()), null)
})

test("Backpack's lastClose is never read as a quote", () => {
  const closed = { available: false, lastClose: '727.33', quantity: '100', reason: 'noActiveSession', side: 'Bid', symbol: 'SPY.US' }
  assert.deepEqual(parseRfq(closed), { none: 'noActiveSession' })
  assert.deepEqual(parseRfq({ available: true, price: '728.1', estimatedPrice: '727.9' }), { limit: 728.1, estimate: 727.9 })
  assert.deepEqual(parseRfq({ available: true, price: '728.1' }), { limit: 728.1, estimate: null })
  assert.deepEqual(parseRfq({ available: true }), { none: 'unknown' })
})

test('the close gap divides by the share ratio, and needs one', () => {
  const closes: [string, number][] = [['2026-12-17', 719.14], ['2026-12-18', 727.39]]
  const reference = { buy: 736.6, sell: 736.5 }
  const g = closeGap({ reference, shares: 1.0097654634480615 }, closes)!
  assert.equal(g.date, '2026-12-18')
  assert.ok(Math.abs(g.price - 729.427) < 0.01)
  assert.ok(Math.abs(g.gap - 0.0028) < 0.0001)
  assert.equal(closeGap({ reference, shares: null }, closes), null)
  assert.equal(closeGap({ reference, shares: 1 }, []), null)
})

test('a saved run keeps partial fills, and the newest RFQ quote skips closed sessions', () => {
  const run = toRun(
    {
      at: 1,
      complete: true,
      shares: 1,
      reference: { buy: 100, sell: 100 },
      fills: { 'buy-1000000': { kind: 'partial', filledUsd: 660_000.4, price: 106.45, slippageBps: 645.123, costUsd: 1 } },
    },
    null,
  )
  assert.deepEqual(run.buy[3], { bps: 645.12, price: 106.45, fills: 660_000 })
  assert.deepEqual(run.sell[0], { none: 'No quote' })

  const quoted: Run = { ...run, rfq: { at: 2, buy: [{ limit: 100, estimate: null }], sell: [] } }
  const shut: Run = { ...run, at: 3, rfq: { at: 3, buy: [{ none: 'noActiveSession' }], sell: [] } }
  assert.equal(latestRfqRun({ symbol: 'X', sizes: [], runs: [quoted, shut] })?.rfq.at, 2)
  assert.equal(latestRfqRun({ symbol: 'X', sizes: [], runs: [shut] }), null)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bookSlippage, krakenGap, parseBook } from '../src/kraken.ts'

const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-6, `${a} is not ${b}`)
const body = (bids: unknown[], asks: unknown[]) => ({ error: [], result: { XXBTZUSD: { bids, asks } } })

test('slippage walks the book, and is null where the book runs out', () => {
  // $5k at the best price, then $200k at 1% worse.
  const book = parseBook(body([['100', '50', 1], ['99', '2000', 1]], [['100', '50', 1], ['101', '2000', 1]]))
  const buy = bookSlippage('buy', book)
  near(buy[0], (10_000 / (50 + 5_000 / 101) / 100 - 1) * 10_000)
  const sell = bookSlippage('sell', book)
  near(sell[0], 50) // 50 coins at 100 and 50 at 99
  near(sell[1], 95)
  assert.deepEqual([buy[2], buy[3], sell[2], sell[3]], [null, null, null, null])
})

test('an error or unreadable book is refused, not read as zero', () => {
  assert.throws(() => parseBook({ error: ['EQuery:Unknown asset pair'] }))
  assert.throws(() => parseBook(body([], [['100', '1', 1]])))
  assert.throws(() => parseBook(body([['x', '1', 1]], [['100', '1', 1]])))
  assert.throws(() => parseBook(null))
})

test('the gap converts USDC to dollars first', () => {
  const g = krakenGap({ buy: 101, sell: 99 }, { mid: 100, usdcUsd: 0.999, buy: [], sell: [] })
  near(g.price, 99.9)
  near(g.gap, -0.001)
})

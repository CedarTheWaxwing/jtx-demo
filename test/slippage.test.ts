import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measure, parseReply, replyPrice, sharesPerToken, type Reply } from '../src/slippage.ts'

// Real SPYx answers from lite-api.jup.ag, 2026-12-19. USDC has 6 decimals, SPYx 8.
const BUY_1K = { inAmount: '1000000000', outAmount: '135752131' }
const BUY_500K = { inAmount: '500000000000', outAmount: '65894978583' }
const BUY_1M = {
  error: 'The route plan does not consume all the amount, please lower your amount',
  errorCode: 'ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT',
  meta: { partialInAmount: '660000000000', partialOutAmount: '84170447839' },
}
const SELL_1K = { inAmount: '137000000', outAmount: '1009074626' }
const SELL_1M = {
  errorCode: 'ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT',
  meta: { partialInAmount: '105490000000', partialOutAmount: '721293864078' },
}

const price = (side: 'buy' | 'sell', body: unknown) => replyPrice(side, parseReply(body) as Reply & { kind: 'fill' }, 6, 8)
const near = (a: number, b: number, within: number) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`)

test('a full buy is measured against the $1k price', () => {
  const ref = price('buy', BUY_1K)
  near(ref, 736.637, 0.01)
  const f = measure('buy', 500_000, parseReply(BUY_500K), ref, 6, 8)
  assert.ok(f.kind === 'full')
  assert.equal(f.filledUsd, 500_000)
  near(f.slippageBps, 300.6, 0.5)
  near(f.costUsd, 500_000 - 658.94978583 * ref, 0.01)
})

test('a partial buy reports what filled instead of failing', () => {
  const f = measure('buy', 1_000_000, parseReply(BUY_1M), price('buy', BUY_1K), 6, 8)
  assert.ok(f.kind === 'partial')
  assert.equal(f.filledUsd, 660_000)
  near(f.price, 784.12, 0.01)
  assert.ok(f.slippageBps > 600)
})

test('a partial sell is sized at the $1k price, not by the proceeds', () => {
  const ref = price('sell', SELL_1K)
  const f = measure('sell', 1_000_000, parseReply(SELL_1M), ref, 6, 8)
  assert.ok(f.kind === 'partial')
  near(f.filledUsd, 1054.9 * ref, 0.01)
  near(f.costUsd, f.filledUsd - 721_293.864078, 0.01)
  assert.ok(f.slippageBps > 0)
})

test('better than the $1k price is negative on both sides', () => {
  const buy = measure('buy', 10_000, { kind: 'fill', inRaw: 99e6, outRaw: 1e8, partial: false }, 100, 6, 8)
  const sell = measure('sell', 10_000, { kind: 'fill', inRaw: 1e8, outRaw: 101e6, partial: false }, 100, 6, 8)
  assert.ok(buy.kind === 'full' && sell.kind === 'full')
  near(buy.slippageBps, -100, 1e-6)
  near(sell.slippageBps, -100, 1e-6)
})

test('anything without usable amounts is never a number', () => {
  assert.deepEqual(parseReply({ errorCode: 'NO_ROUTES_FOUND' }), { kind: 'none', reason: 'No route' })
  assert.equal(parseReply({ inAmount: '1000', outAmount: '0' }).kind, 'none')
  assert.equal(parseReply({ errorCode: BUY_1M.errorCode }).kind, 'none')
  assert.equal(parseReply(null).kind, 'none')
})

test('the share ratio switches when the new multiplier takes effect, and is never assumed', () => {
  const c = { multiplier: 1.005, newMultiplier: 1.0097, newMultiplierEffectiveAt: '2026-12-18T03:00:00Z' }
  assert.equal(sharesPerToken(c, Date.parse('2026-12-18T02:59:59Z')), 1.005)
  assert.equal(sharesPerToken(c, Date.parse('2026-12-18T03:00:00Z')), 1.0097)
  assert.equal(sharesPerToken(null, Date.now()), null)
})

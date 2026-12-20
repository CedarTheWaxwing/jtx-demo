import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { costBps, failure, priced, readFill, SOL, type RawTransaction } from '../src/fill.ts'
import { priceAt, type Second } from '../src/market.ts'
import { decode58, encode58, programAddress } from '../src/pda.ts'
import { findSignature } from '../src/xray.ts'

/** Real transactions, cut down to the parts that are read. */
const real = JSON.parse(readFileSync(new URL('fixtures/transactions.json', import.meta.url), 'utf8')) as Record<string, RawTransaction>
const near = (a: number | undefined, b: number, by = 1e-6) => assert.ok(a !== undefined && Math.abs(a - b) <= by, `${a} is not ${b}`)

test("a wallet's JTX fee account comes from its address", async () => {
  const wallet = '3erBdG2z47uhQ93CDKzBHZfYB39sUbGCgzmYoqKkRFFy'
  assert.equal(encode58(decode58(wallet)), wallet)
  assert.equal(await programAddress([new TextEncoder().encode('fee-user'), decode58(wallet)], 'JTXJTXfr1wVRMEzqiPhXUr69zJtfGuLh5qEiXG772Zj'), 'HNzQ9cmDBiw6yLhjdEPEmyjJFYrFp9gE3w14ZHPnRSCQ')
})

test('a market buy: both sides, the fee and the router', async () => {
  const f = await readFill(real.buy)
  assert.deepEqual([f.kind, f.jtx, f.automated, f.error, f.router], ['swap', true, false, null, 'Titan'])
  near(f.paid?.amount, 68.18)
  assert.equal(f.got?.mint, SOL)
  near(f.got?.amount, 1.180252875)
  near(f.fee?.bps, 2, 0.01)
  const p = priced(f)
  assert.deepEqual([p?.side, p?.market], ['buy', 'SOLUSDC'])
  near(p?.price, 68.18 / 1.180252875)
})

test('an automated order is told apart from a market order', async () => {
  const f = await readFill(real.auto)
  assert.deepEqual([f.kind, f.jtx, f.automated], ['swap', true, true])
})

test('limit orders: what was set aside, and what was paid out', async () => {
  const placed = await readFill(real.placed)
  assert.deepEqual([placed.kind, placed.paid?.amount], ['limit-placed', 51])
  const paid = await readFill(real.limit)
  assert.equal(paid.kind, 'limit-step')
  near(paid.got?.amount, 40.651105)
  near(paid.fee?.bps, 7, 0.01)
  assert.equal(priced(paid), null)
})

test('a fee collection is not read as a trade', async () => {
  const f = await readFill(real.sweep)
  assert.deepEqual([f.kind, f.paid, f.got], ['fee-sweep', null, null])
})

test('a failed swap has a reason and no price', async () => {
  const f = await readFill(real.failed)
  assert.equal(f.error, 'The program stopped it: Liquidity is zero.')
  assert.deepEqual([f.jtx, f.paid, f.got, priced(f)], [true, null, null, null])
  assert.match(failure({ InstructionError: [2, { Custom: 6001 }] }, ['Program JUP failed: custom program error: 0x1771']), /slippage limit/)
})

test('the market price is the middle of the nearest seconds with trades', () => {
  const at = 1_000_000
  const second = (s: number, price: number, trades: number): Second => [at + s * 1000, price, price, price, trades]
  assert.equal(priceAt([second(0, 100, 0), second(40, 100, 5)], at), null)
  const found = priceAt([second(-1, 100, 1), second(0, 999, 0), second(1, 102, 2), second(8, 500, 9)], at)
  assert.deepEqual([found?.price, found?.within], [101, 2])
  near(found?.rangeBps, (2 / 101) * 10_000)
  assert.equal(priceAt([second(8, 500, 9)], at)?.within, 10)
})

test('cost is above zero when the trade did worse than the market', () => {
  near(costBps({ side: 'buy', price: 101 }, 100), 100)
  near(costBps({ side: 'sell', price: 101 }, 100), -100)
})

test('a signature is found alone or in a link', () => {
  const s = real.buy.transaction.signatures[0]
  assert.equal(findSignature(` ${s}\n`), s)
  assert.equal(findSignature(`https://explorer.solana.com/tx/${s}?cluster=mainnet`), s)
  assert.equal(findSignature('3erBdG2z47uhQ93CDKzBHZfYB39sUbGCgzmYoqKkRFFy'), null)
})

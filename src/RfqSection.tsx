import { memo } from 'react'
import { dayTime, sharePrice, signedBps, usd } from './format'
import { reasonText, type Rfq } from './rfq'
import { latestRfqRun, type History, type Run, type SavedFill } from './saved'
import type { Side } from './slippage'
import type { Stock } from './tokens'

/** Jupiter against Backpack's indicative RFQ quote, both saved by the same scheduled run. */
export const RfqSection = memo(function RfqSection({ stock, history }: { stock: Stock; history: History | null | undefined }) {
  const run = history ? latestRfqRun(history) : null
  // Backpack only quotes while the US market is open. Until it has, this is one line, not a section.
  if (history !== undefined && !(run && run.shares)) {
    return (
      <section className="block rfq-empty">
        <h3>Price against RFQ</h3>
        <p className="note">
          {emptyText(history)} Not compared: Ondo (needs an API key) and JTX (no
          public quote API found).
        </p>
      </section>
    )
  }
  return (
    <section className="block">
      <h3>Price against RFQ</h3>
      <p className="lede">Jupiter and Backpack's stock desk, same order.</p>
      {history === undefined ? (
        <p className="note">Loading saved quotes.</p>
      ) : run && run.shares ? (
        <>
          <p className="note">
            Saved {dayTime(run.at)}, not live.
          </p>
          <div className="sides">
            <RfqTable side="buy" stock={stock} run={run} shares={run.shares} sizes={history!.sizes} />
            <RfqTable side="sell" stock={stock} run={run} shares={run.shares} sizes={history!.sizes} />
          </div>
          <p className="note">
            Per share. Backpack's price is its indicative estimate, with the worst-case limit below; any RFQ fee isn't shown.
            “Fills only” rows aren't compared.
          </p>
        </>
      ) : null}
      <p className="note">
        Not compared: Ondo (needs an API key) and JTX (no public quote API found).
      </p>
    </section>
  )
})

function emptyText(history: History | null): string {
  const last = history?.runs.findLast((r) => r.rfq)
  const first = last?.rfq?.buy[0]
  if (!last || !first || !('none' in first)) return 'No Backpack quote saved yet. It quotes only while the US market is open.'
  if (first.none === 'noActiveSession') return `No Backpack quote yet: it quotes only while the US market is open. Last checked ${dayTime(last.at)}.`
  return `No Backpack quote saved yet. Last check ${dayTime(last.at)}: ${reasonText(first.none).toLowerCase().replace('us ', 'US ')}.`
}

function RfqTable({ side, stock, run, shares, sizes }: { side: Side; stock: Stock; run: Run; shares: number; sizes: number[] }) {
  return (
    <section className="side-card">
      <h4>{side === 'buy' ? 'Buy' : 'Sell'}</h4>
      <div className="scroll">
        <table className="cols-compare">
          <caption className="sr-only">
            Jupiter and Backpack prices to {side} {stock.underlying} by order size
          </caption>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col" className="num">Jupiter</th>
              <th scope="col" className="num">Backpack</th>
              <th scope="col" className="num wrap">RFQ saves, bps</th>
            </tr>
          </thead>
          <tbody>
            {sizes.map((size, i) => (
              <Row key={size} side={side} size={size} fill={run[side][i]} rfq={run.rfq![side][i]} shares={shares} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Row({ side, size, fill, rfq, shares }: { side: Side; size: number; fill: SavedFill; rfq: Rfq; shares: number }) {
  const jupiter = 'price' in fill ? fill.price / shares : null
  const partial = 'fills' in fill && fill.fills !== undefined
  const backpack = 'limit' in rfq ? (rfq.estimate ?? rfq.limit) : null
  // A partial fill is a different, smaller trade, so it gets no comparison.
  const saves = jupiter && backpack && !partial ? ((side === 'buy' ? jupiter - backpack : backpack - jupiter) / jupiter) * 10_000 : null
  return (
    <tr>
      <th scope="row">
        {usd(size)}
        {partial && <span className="fills-only">fills only {usd(fill.fills!)}</span>}
      </th>
      <td className="num">{jupiter ? sharePrice(jupiter) : 'n/a'}</td>
      <td className="num">
        {backpack ? sharePrice(backpack) : <span className="flat reason">{'none' in rfq ? reasonText(rfq.none) : 'n/a'}</span>}
        {'limit' in rfq && <span className="sub">{rfq.estimate ? `limit ${sharePrice(rfq.limit)}` : 'limit price'}</span>}
      </td>
      <td className={`num strong ${saves === null || Math.abs(saves) < 0.05 ? 'flat' : saves > 0 ? 'good' : 'bad'}`}>{saves === null ? 'n/a' : signedBps(saves)}</td>
    </tr>
  )
}

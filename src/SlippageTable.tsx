import { memo } from 'react'
import { bps, sharePrice, tone, usd } from './format'
import { Num } from './Num'
import type { Snapshot } from './load'
import { isThin, REFERENCE_SIZE, SIZES, type Fill, type Side } from './slippage'
import type { Token } from './tokens'

export const SlippageTable = memo(function SlippageTable({ side, token, snapshot, loading }: { side: Side; token: Token; snapshot: Snapshot | null; loading: boolean }) {
  const perShare = (tokenPrice: number) => (snapshot?.shares ? sharePrice(tokenPrice / snapshot.shares) : 'n/a')
  // A row with no quote yet: still coming, or given up on after an error.
  const missing = loading ? '' : 'n/a'
  return (
    <section className="side-card">
      <h3>{side === 'buy' ? 'Buy' : 'Sell'}</h3>
      <div className="scroll">
        <table className="cols-quote">
          <caption className="sr-only">
            Slippage to {side} {token.symbol} by order size
          </caption>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col" className="num">Slippage, bps</th>
              <th scope="col" className="num">Cost</th>
              <th scope="col" className="num">{token.kind === 'stock' ? 'Price / share' : 'Price'}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="reference">
              <th scope="row">{usd(REFERENCE_SIZE)}</th>
              <td className="num" colSpan={2}>baseline</td>
              <td className="num">
                <Num>{snapshot ? perShare(snapshot.reference[side]) : missing}</Num>
              </td>
            </tr>
            {SIZES.map((size, i) => (
              <Row key={size} i={i} size={size} fill={snapshot?.fills[`${side}-${size}`]} missing={missing} perShare={perShare} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
})

function Row({ i, size, fill, missing, perShare }: { i: number; size: number; fill: Fill | undefined; missing: string; perShare: (v: number) => string }) {
  if (fill?.kind === 'none') {
    return (
      <tr>
        <th scope="row">{usd(size)}</th>
        <td className="num flat" colSpan={3}>{fill.reason}</td>
      </tr>
    )
  }
  return (
    <tr style={{ '--i': i } as React.CSSProperties}>
      <th scope="row">
        {usd(size)}
        {fill?.kind === 'partial' && <span className="fills-only">fills only {usd(fill.filledUsd)}</span>}
        {isThin(fill) && <span className="fills-only">very thin market</span>}
      </th>
      <td className={`num strong ${fill ? tone(fill.slippageBps) : 'flat'}`}>
        <Num>{fill ? bps(fill.slippageBps) : missing}</Num>
      </td>
      <td className="num">
        <Num>{fill ? usd(fill.costUsd) : missing}</Num>
      </td>
      <td className="num">
        <Num>{fill ? perShare(fill.price) : missing}</Num>
      </td>
    </tr>
  )
}

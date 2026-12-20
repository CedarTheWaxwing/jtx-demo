import { memo } from 'react'
import { bps, sharePrice, signedBps, signedPct, usd } from './format'
import { krakenGap } from './kraken'
import { Num } from './Num'
import type { Snapshot } from './load'
import { SIZES, type Side } from './slippage'
import type { Crypto } from './tokens'

/** Crypto has no daily close, so it is held against the coin's live order book on Kraken instead. */
export const KrakenSections = memo(function KrakenSections({ token, snapshot, loading }: { token: Crypto; snapshot: Snapshot | null; loading: boolean }) {
  const kraken = snapshot?.kraken
  const g = snapshot && kraken ? krakenGap(snapshot.reference, kraken) : null
  const waiting = loading ? '' : 'n/a'
  const failed = <p className="note">Couldn't read Kraken's order book. Slippage above isn't affected.</p>
  return (
    <>
      <section className="block">
        <h3>Gap to Kraken</h3>
        {kraken === null ? (
          failed
        ) : (
          <dl className="tiles">
            <div className="tile">
              <dt>{token.symbol} on Solana</dt>
              <dd className="tile-value"><Num>{g ? sharePrice(g.price) : waiting}</Num></dd>
              <dd className="tile-sub">$1k mid, in USD</dd>
            </div>
            <div className="tile">
              <dt>{token.coin} on Kraken</dt>
              <dd className="tile-value"><Num>{kraken ? sharePrice(kraken.mid) : waiting}</Num></dd>
              <dd className="tile-sub">book mid</dd>
            </div>
            <div className="tile">
              <dt>Gap</dt>
              <dd className="tile-value"><Num>{g ? signedPct(g.gap) : waiting}</Num></dd>
              <dd className="tile-sub">{g ? gapWords(g.gap) : '\u00a0'}</dd>
            </div>
          </dl>
        )}
      </section>
      <section className="block">
        <h3>Slippage against Kraken</h3>
        <p className="lede">Same order, each against $1k on its own venue.</p>
        {kraken === null ? (
          failed
        ) : (
          <>
            <div className="sides">
              <CompareTable side="buy" token={token} snapshot={snapshot} waiting={waiting} />
              <CompareTable side="sell" token={token} snapshot={snapshot} waiting={waiting} />
            </div>
            <p className="note">
              Excludes Kraken's trading fee, which can be larger than these differences. “Fills only” rows aren't compared.
            </p>
          </>
        )}
      </section>
    </>
  )
})

function gapWords(gap: number): string {
  if (Math.abs(gap) < 0.00005) return 'in line with Kraken'
  return gap > 0 ? 'above Kraken' : 'below Kraken'
}

function CompareTable({ side, token, snapshot, waiting }: { side: Side; token: Crypto; snapshot: Snapshot | null; waiting: string }) {
  return (
    <section className="side-card">
      <h4>{side === 'buy' ? 'Buy' : 'Sell'}</h4>
      <div className="scroll">
        <table className="cols-compare">
          <caption className="sr-only">
            Jupiter and Kraken slippage to {side} {token.coin} by order size
          </caption>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col" className="num wrap">Jupiter, bps</th>
              <th scope="col" className="num wrap">Kraken, bps</th>
              <th scope="col" className="num wrap">Kraken saves, bps</th>
            </tr>
          </thead>
          <tbody>
            {SIZES.map((size, i) => {
              const fill = snapshot?.fills[`${side}-${size}`]
              const jupiter = fill && fill.kind !== 'none' ? fill.slippageBps : null
              const book = snapshot?.kraken?.[side][i]
              const saves = fill?.kind === 'full' && typeof book === 'number' ? fill.slippageBps - book : null
              const done = fill && book !== undefined
              return (
                <tr key={size} style={{ '--i': i } as React.CSSProperties}>
                  <th scope="row">
                    {usd(size)}
                    {fill?.kind === 'partial' && <span className="fills-only">fills only {usd(fill.filledUsd)}</span>}
                  </th>
                  <td className="num"><Num>{jupiter !== null ? bps(jupiter) : fill ? 'n/a' : waiting}</Num></td>
                  <td className="num">
                    {book === null ? <span className="flat reason">Beyond top 500 levels</span> : <Num>{book === undefined ? waiting : bps(book)}</Num>}
                  </td>
                  <td className={`num strong ${saves === null || Math.abs(saves) < 0.05 ? 'flat' : saves > 0 ? 'good' : 'bad'}`}>
                    <Num>{saves !== null ? signedBps(saves) : done ? 'n/a' : waiting}</Num>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

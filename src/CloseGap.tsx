import { memo } from 'react'
import { closeDate, sharePrice, signedPct } from './format'
import { Num } from './Num'
import type { Snapshot } from './load'
import { closeGap, type DatedClose } from './saved'
import type { Stock } from './tokens'

/** A close older than this is more than a long weekend old, so the scheduled save has probably stopped. */
const STALE_MS = 5 * 86_400_000

/** How far the token trades from the last stock close. Kept apart from slippage: it is there at any order size. */
export const CloseGap = memo(function CloseGap({ stock, snapshot, closes }: { stock: Stock; snapshot: Snapshot | null; closes: DatedClose[] | undefined | null }) {
  const g = closeGap(snapshot, closes ?? undefined)
  const last = closes?.at(-1)
  const stale = last && snapshot && snapshot.at - Date.parse(`${last[0]}T21:00:00Z`) > STALE_MS
  return (
    <section className="block">
      <h3>Gap to the last close</h3>
      {closes === null || (closes && !last) ? (
        <p className="note">No saved close for {stock.underlying}.</p>
      ) : (
        <dl className="tiles">
          <div className="tile">
            <dt>{stock.symbol} now</dt>
            <dd className="tile-value"><Num>{g ? sharePrice(g.price) : ''}</Num></dd>
            <dd className="tile-sub">per share, $1k mid</dd>
          </div>
          <div className="tile">
            <dt>{stock.underlying} close</dt>
            <dd className="tile-value"><Num>{last ? sharePrice(last[1]) : ''}</Num></dd>
            <dd className="tile-sub">{last ? `${closeDate(last[0])}, regular session` : '\u00a0'}</dd>
          </div>
          <div className="tile">
            <dt>Gap</dt>
            <dd className="tile-value"><Num>{g ? signedPct(g.gap) : ''}</Num></dd>
            <dd className="tile-sub">{g ? gapWords(g.gap) : '\u00a0'}</dd>
          </div>
        </dl>
      )}
      {stale && <p className="note warn">Stale: this close is more than 5 days old.</p>}
    </section>
  )
})

function gapWords(gap: number): string {
  if (Math.abs(gap) < 0.00005) return 'in line with close'
  return gap > 0 ? 'above close' : 'below close'
}

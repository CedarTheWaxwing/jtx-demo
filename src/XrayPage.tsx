import { useEffect, useMemo, useState } from 'react'
import { costBps, priced, type Fill, type Leg, type Priced } from './fill'
import { bps, clockTime, dayTime, exact, money, sharePrice, tone } from './format'
import type { Market } from './market'
import { Num } from './Num'
import { fetchExamples } from './saved'
import { useWidth } from './useWidth'
import { findSignature, PUBLIC_NODE, xray, type Example, type Xray } from './xray'

const NODE_KEY = 'demo-node'

/** Kept for this tab only, because a node address often has a private key in it. */
function storedNode(): string {
  try {
    return sessionStorage.getItem(NODE_KEY) ?? ''
  } catch {
    return ''
  }
}

type Found = { signature: string; node: string } & ({ xray: Xray } | { error: string })

const done = new Map<string, Xray>()

/** A trade by signature: from the saved examples or an earlier look when it can be, and read live otherwise. */
function useXray(signature: string | null, node: string, examples: Example[] | null | undefined) {
  const saved = examples?.find((e) => e.fill.signature === signature) ?? (signature ? done.get(signature) : undefined)
  const [found, setFound] = useState<Found | null>(null)
  const live = signature !== null && examples !== undefined && !saved
  useEffect(() => {
    if (!live) return
    const stop = new AbortController()
    const timeout = AbortSignal.timeout(20_000)
    xray(signature, node, AbortSignal.any([stop.signal, timeout])).then(
      (x) => {
        // A missing market price is worth asking for again.
        if (!x.marketError) done.set(signature, x)
        setFound({ signature, node, xray: x })
      },
      (e: unknown) => {
        if (stop.signal.aborted) return
        setFound({ signature, node, error: timeout.aborted ? 'The Solana node took too long to answer' : e instanceof Error ? e.message : 'This transaction could not be read' })
      },
    )
    return () => stop.abort()
  }, [live, signature, node])
  if (saved) return { shown: saved, error: null, loading: false }
  const current = found?.signature === signature && found.node === node ? found : null
  return {
    shown: current && 'xray' in current ? current.xray : null,
    error: current && 'error' in current ? current.error : null,
    loading: signature !== null && !current,
  }
}

/** `saved` is the example trades when they are already here: always in the built page, so it is drawn complete. */
export default function XrayPage({ signature: linked, saved }: { signature: string | null; saved?: Example[] | null }) {
  const [examples, setExamples] = useState<Example[] | null | undefined>(saved)
  const [node, setNode] = useState(storedNode)
  useEffect(() => {
    if (saved === undefined) fetchExamples().then(setExamples)
  }, [saved])
  const signature = linked ?? examples?.[0]?.fill.signature ?? null
  const { shown, error, loading } = useXray(signature, node || PUBLIC_NODE, examples)
  return (
    <main className="xray">
      <div className="xray-head">
        <h2>Fills</h2>
        <p>Paste a JTX trade to see what it really cost: the price, the fee and the market that second.</p>
        <Search key={linked} linked={linked} />
        {examples && (
          <nav className="examples" aria-label="Example trades">
            <span>Real trades:</span>
            {examples.map((e) => (
              <a key={e.label} href={`#fills/${e.fill.signature}`} aria-current={e.fill.signature === signature ? 'true' : undefined}>
                {e.label}
              </a>
            ))}
          </nav>
        )}
        <OwnNode
          node={node}
          onSave={(next) => {
            try {
              sessionStorage.setItem(NODE_KEY, next)
            } catch {
              /* private mode */
            }
            setNode(next)
          }}
        />
      </div>
      <div aria-live="polite">
        {error && <p className="error xray-error">{error}.</p>}
        {loading && <p className="xray-wait">Reading the transaction…</p>}
        {!signature && examples === null && <p className="xray-wait">The saved examples didn't load. A pasted trade still works.</p>}
      </div>
      {shown && <Result key={shown.fill.signature} {...shown} />}
      <Method />
    </main>
  )
}

function Search({ linked }: { linked: string | null }) {
  const [text, setText] = useState(linked ?? '')
  const [bad, setBad] = useState(false)
  return (
    <form
      className="xray-search"
      onSubmit={(e) => {
        e.preventDefault()
        const signature = findSignature(text)
        setBad(!signature)
        if (signature) location.hash = `fills/${signature}`
      }}
    >
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setBad(false)
        }}
        onFocus={(e) => e.target.select()}
        aria-label="Transaction signature or explorer link"
        aria-invalid={bad}
        aria-describedby={bad ? 'xray-bad' : undefined}
        placeholder="Transaction signature or explorer link"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
      />
      <button type="submit" className="primary">
        Look up
      </button>
      {bad && (
        <p id="xray-bad" className="bad" role="alert">
          That isn't a transaction signature. It should be about 88 letters and numbers.
        </p>
      )}
    </form>
  )
}

function OwnNode({ node, onSave }: { node: string; onSave: (node: string) => void }) {
  const [text, setText] = useState(node)
  return (
    <details className="own-node">
      <summary>{node ? 'Using your own Solana node' : 'Older than a day and a half?'}</summary>
      <p>
        The free node only keeps recent trades. Your own node's address reaches older ones. It stays in this tab and is only used to
        ask that node for transactions.
      </p>
      <form
        className="xray-search"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(text.trim())
        }}
      >
        <input type="url" pattern="https://.*" title="An address starting with https://" value={text} onChange={(e) => setText(e.target.value)} aria-label="Solana node address" placeholder="https://…" spellCheck={false} autoComplete="off" />
        <button type="submit" className="primary">
          {text.trim() || !node ? 'Use' : 'Clear'}
        </button>
      </form>
    </details>
  )
}

function Result({ fill, market, marketError, symbols }: Xray) {
  const name = (mint: string) => symbols[mint] ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`
  const leg = (l: Leg) => `${exact(l.amount)} ${name(l.mint)}`
  const p = priced(fill)
  const cost = p && market ? costBps(p, market.price) : null
  return (
    <article className="xray-result">
      <p className="xray-kind">
        <i className={fill.error ? 'dot failed' : 'dot'} aria-hidden="true" />
        {kindWords(fill)}, {dayTime(fill.at)}
      </p>
      <h3 className="xray-title">{title(fill, leg)}</h3>
      {fill.error && <p className="error">{fill.error}</p>}
      {p && market && cost !== null ? (
        <Scored fill={fill} p={p} market={market} cost={cost} name={name} />
      ) : (
        <Unscored fill={fill} p={p} name={name} reason={noScore(fill, p, marketError, name)} />
      )}
      <Facts fill={fill} />
    </article>
  )
}

function kindWords(f: Fill): string {
  if (!f.jtx) return 'Not a JTX trade: no JTX fee account in it'
  if (f.kind === 'fee-sweep') return 'JTX fee collection'
  if (f.kind === 'limit-placed' || f.kind === 'limit-step') return 'JTX limit order'
  if (f.kind === 'swap') return f.automated ? 'JTX automated order' : 'JTX market order'
  return 'JTX transaction'
}

function title(f: Fill, leg: (l: Leg) => string): string {
  if (f.error) return 'This one failed'
  const p = priced(f)
  if (p && f.paid && f.got) return p.side === 'buy' ? `Bought ${leg(f.got)} for ${sharePrice(p.dollars)}` : `Sold ${leg(f.paid)} for ${sharePrice(p.dollars)}`
  if (f.kind === 'swap' && f.paid && f.got) return `Swapped ${leg(f.paid)} for ${leg(f.got)}`
  if (f.kind === 'limit-placed' && f.paid) return `Set aside ${leg(f.paid)} for a limit order`
  if (f.kind === 'limit-step') return f.got ? `Limit order paid out ${leg(f.got)}` : 'A step in a limit order'
  if (f.kind === 'fee-sweep') return "JTX collected a wallet's fees"
  return 'No trade to measure here'
}

/** Why there is no cost figure. Empty when the title already says so. */
function noScore(f: Fill, p: Priced | null, marketError: string | undefined, name: (mint: string) => string): string {
  if (marketError) return `No cost figure: the market price couldn't be read. ${marketError}.`
  if (f.error || f.kind === 'other' || f.kind === 'fee-sweep') return ''
  if (f.kind === 'limit-placed') return 'The fill comes in a later transaction.'
  if (f.kind === 'limit-step') return f.got ? "The fill itself happened in an earlier transaction, so its price isn't in this one." : ''
  if (p?.market) return 'No cost figure: nobody traded on Binance within 30 seconds of this.'
  return p
    ? `No cost figure: there is no market price to the second for ${name(p.mint)} here.`
    : 'No cost figure: only a coin bought or sold for USDC or USDT is compared with a market price.'
}

const dollarsWorse = (p: Priced, market: Market, cost: number) => (cost / 10_000) * p.size * market.price

function Scored({ fill, p, market, cost, name }: { fill: Fill; p: Priced; market: Market; cost: number; name: (mint: string) => string }) {
  const coin = name(p.mint)
  const total = dollarsWorse(p, market, cost)
  const fee = fill.fee?.bps ?? 0
  const rest = cost - fee
  const worst = Math.max(Math.abs(fee), Math.abs(rest), Math.abs(cost), 0.1)
  const rows = [
    { label: 'JTX fee', value: fee, note: fill.fee ? money(fill.fee.amount * (fill.fee.mint === p.mint ? market.price : 1)) : 'none found' },
    { label: 'Price against the market', value: rest, note: rest < 0 ? `${money(-dollarsWorse(p, market, rest))} better` : money(dollarsWorse(p, market, rest)) },
    { label: 'Total', value: cost, note: cost < 0 ? `${money(-total)} better` : money(total) },
  ]
  const pair = `${market.market.slice(0, -4)}/${market.market.slice(-4)}`
  return (
    <>
      <dl className="tiles">
        <div className="tile">
          <dt>Price with fee</dt>
          <dd className="tile-value">{unitPrice(p.price)}</dd>
          <dd className="tile-sub">per {coin}</dd>
        </div>
        <div className="tile">
          <dt>Market that second</dt>
          <dd className="tile-value">{unitPrice(market.price)}</dd>
          <dd className="tile-sub">
            Binance {pair}, within {market.within}s
          </dd>
        </div>
        <div className="tile">
          <dt>Total cost</dt>
          <dd className={`tile-value ${tone(cost)}`}>
            <Num>{bps(cost)}</Num> bps
          </dd>
          <dd className="tile-sub">{cost < 0 ? `${money(-total)} better than the market` : `${money(total)} on this trade`}</dd>
        </div>
      </dl>
      <section className="split" aria-label="Where the cost went">
        {rows.map((r, i) => (
          <div key={r.label} className={i === 2 ? 'split-row total' : 'split-row'}>
            <span>{r.label}</span>
            <span className="split-bar" aria-hidden="true">
              <i
                className={r.value < 0 ? 'better' : undefined}
                style={{ width: `${(Math.abs(r.value) / worst) * 100}%`, '--i': i * 4 } as React.CSSProperties}
              />
            </span>
            <b className={tone(r.value)}>{bps(r.value)} bps</b>
            <span className="split-note">{r.note}</span>
          </div>
        ))}
      </section>
      <PriceChart fill={fill} p={p} market={market} pair={pair} />
      <p className="note">
        {market.rangeBps < 0.05
          ? `Binance's ${pair} price didn't move in those seconds.`
          : `Binance's ${pair} price ranged over ${bps(market.rangeBps)} bps in those seconds.`}{' '}
        Solana only gives the time to the second, so a few bps on one trade can be noise.
      </p>
    </>
  )
}

/** Four decimals in the middle range, so two prices line up and a tenth of a bp shows. */
const unitPrice = (v: number) => (v >= 1000 ? sharePrice(v) : v >= 1 ? `$${v.toFixed(4)}` : `$${exact(v)}`)

function Unscored({ fill, p, name, reason }: { fill: Fill; p: Priced | null; name: (mint: string) => string; reason: string }) {
  const tiles = [
    p && { label: 'Price with fee', value: unitPrice(p.price), sub: `per ${name(p.mint)}` },
    fill.fee && { label: 'JTX fee', value: `${bps(fill.fee.bps)} bps`, sub: `${exact(fill.fee.amount)} ${name(fill.fee.mint)}` },
  ].filter((t) => t !== null)
  return (
    <>
      {tiles.length > 0 && (
        <dl className="tiles two">
          {tiles.map((t) => (
            <div key={t.label} className="tile">
              <dt>{t.label}</dt>
              <dd className="tile-value">{t.value}</dd>
              <dd className="tile-sub">{t.sub}</dd>
            </div>
          ))}
        </dl>
      )}
      {reason && <p className="note">{reason}</p>}
    </>
  )
}

function Facts({ fill }: { fill: Fill }) {
  const n = fill.network
  const facts: [string, string][] = []
  if (fill.router) facts.push(['Routed by', fill.router])
  if (fill.venues.length) facts.push(['Traded on', fill.venues.join(', ')])
  if (n) {
    facts.push(['Network fee', `${exact(n.fee)} SOL`])
    if (n.tip) facts.push(['Jito tip', `${exact(n.tip)} SOL`])
    if (n.deposit) facts.push(['Account deposits', `${exact(n.deposit)} SOL`])
  }
  return (
    <div className="facts">
      <dl>
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <a href={`https://explorer.solana.com/tx/${fill.signature}`} target="_blank" rel="noreferrer">
        See it on Solana Explorer
      </a>
    </div>
  )
}

const H = 260
const PAD = { top: 20, right: 20, bottom: 34, left: 76 }

/** The market for a minute either side, with this trade on it. */
function PriceChart({ fill, p, market, pair }: { fill: Fill; p: Priced; market: Market; pair: string }) {
  const [ref, W] = useWidth<HTMLElement>(1000)
  const { line, x, y, ticks } = useMemo(() => {
    const prices = [...market.seconds.map((s) => s[1]), p.price]
    const [lo, hi] = [Math.min(...prices), Math.max(...prices)]
    const room = (hi - lo || p.price * 1e-4) * 0.12
    const [from, to] = [market.seconds[0][0], market.seconds.at(-1)![0]]
    const x = (at: number) => PAD.left + ((at - from) / (to - from || 1)) * (W - PAD.left - PAD.right)
    const y = (v: number) => PAD.top + ((hi + room - v) / (hi - lo + 2 * room)) * (H - PAD.top - PAD.bottom)
    const line = market.seconds.map((s, i) => `${i ? 'L' : 'M'}${x(s[0]).toFixed(1)},${y(s[1]).toFixed(1)}`).join(' ')
    return { line, x, y, ticks: [lo, (lo + hi) / 2, hi] }
  }, [market, p.price, W])
  const digits = p.price >= 1000 ? 0 : p.price >= 10 ? 2 : 4
  return (
    <figure className="curve xray-curve" ref={ref}>
      <div className="trend-legend" aria-hidden="true">
        <span className="key key-market" /> Binance {pair}
        <i className="key-fill" /> this trade, fee included
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Binance ${pair} from a minute before the trade to a minute after. The trade was at ${unitPrice(p.price)}, the market at ${unitPrice(market.price)}.`}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className="tick" x={PAD.left - 10} y={y(t)} textAnchor="end" dominantBaseline="middle">
              {t.toFixed(digits)}
            </text>
          </g>
        ))}
        <line className="hover-line" x1={x(fill.at)} x2={x(fill.at)} y1={PAD.top} y2={H - PAD.bottom} />
        <g className="lines series-market">
          <path d={line} />
        </g>
        <circle className="fill-dot" cx={x(fill.at)} cy={y(p.price)} r={6} />
        <text className="tick" x={PAD.left} y={H - 10}>
          −60s
        </text>
        <text className="tick" x={x(fill.at)} y={H - 10} textAnchor="middle">
          {clockTime(fill.at)}
        </text>
        <text className="tick" x={W - PAD.right} y={H - 10} textAnchor="end">
          +60s
        </text>
      </svg>
    </figure>
  )
}

function Method() {
  return (
    <footer className="coverage">
      <p>Trades come from Solana's public record, market prices from Binance. The examples were picked by hand and aren't a measure of JTX overall.</p>
      <details className="method">
        <summary>How a trade is measured</summary>
        <p>
          JTX takes its fee into an account whose address is worked out from the trader's wallet, whichever router fills the order. A
          trade with that account in it is a JTX trade.
        </p>
        <p>
          The price is the dollars that moved divided by the tokens that moved, so it includes JTX's fee. Solana's network fee, any
          tip and account deposits are shown apart. Deposits come back when the accounts are closed.
        </p>
        <p>
          The market price is the middle of Binance's last prices in the 2 seconds either side, or up to 30 when nobody traded. Solana
          gives a trade's time to the second. Costs can be worked out for SOL, cbBTC, ETH and HYPE against USDC or USDT.
        </p>
        <p>The quote shown to the trader isn't public, so slippage against it can't be measured.</p>
      </details>
    </footer>
  )
}

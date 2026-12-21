import { createElement, lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { CloseGap } from './CloseGap'
import { bps, quoteTime } from './format'
import { HistorySection } from './HistoryChart'
import { KrakenSections } from './KrakenSections'
import { loadedXray, loadXray } from './loadXray'
import type { Snapshot } from './load'
import { Num } from './Num'
import { RfqSection } from './RfqSection'
import { isThin, THIN_BPS } from './slippage'
import { fetchCloses, fetchHistory, type Closes, type History, type Latest } from './saved'
import type { Example } from './xray'
import { SlippageTable } from './SlippageTable'
import { CRYPTO, STOCKS, TOKENS, type Stock, type Token } from './tokens'
import { Switch } from './Switch'
import { initialTheme, storeTheme, THEMES, type Theme } from './theme'
import { REFRESH_MS, useQuotes } from './useQuotes'

/** The token named in the address (#NVDAx), so a link opens the same one. */
const tokenFromHash = (): Token => TOKENS.find((s) => `#${s.symbol}` === globalThis.location?.hash) ?? STOCKS[0]

const XrayPage = lazy(loadXray)

/**
 * The trade named in the address: a signature, null for the Fills page without one, undefined for the market pages.
 * The site opens on Fills, so no address at all is Fills too. #xray was its old name, and old links still work.
 */
function tradeFromHash(): string | null | undefined {
  const [page, signature] = (globalThis.location?.hash ?? '').slice(1).split('/')
  if (page === '') return null
  return page === 'fills' || page === 'xray' ? signature || null : undefined
}

const GROUPS: { label: string; tokens: Token[] }[] = [
  { label: 'Stocks', tokens: STOCKS },
  { label: 'Crypto', tokens: CRYPTO },
]

const THEME_OPTIONS = THEMES.map((t) => [t.id, t.label] as const)

/** Drawn at once when its code is already here, as it is on the page the site opens on. */
function Xray({ signature, examples }: { signature: string | null; examples: Example[] | null | undefined }) {
  // Decided once per visit: switching from one to the other later would start the page over.
  const [ready] = useState(() => loadedXray() !== undefined)
  const props = { signature, saved: examples }
  if (ready) return createElement(loadedXray()!, props)
  return (
    <Suspense fallback={<main className="xray" />}>
      <XrayPage {...props} />
    </Suspense>
  )
}

/** The bar can be used from far down a page, and the next one should start at its top. */
const toTop = () => scrollTo(0, 0)

export default function App({ latest, closes: early, examples }: { latest: Latest; closes: Closes | null | undefined; examples?: Example[] | null }) {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [token, setToken] = useState<Token>(tokenFromHash)
  const [trade, setTrade] = useState(tradeFromHash)
  // Undefined while loading, null when there is no saved file.
  const [closes, setCloses] = useState<Closes | null | undefined>(early)

  useEffect(() => {
    const follow = () => {
      const next = tradeFromHash()
      setTrade(next)
      if (next === undefined) setToken(tokenFromHash())
    }
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => {
    if (!early) fetchCloses().then(setCloses)
  }, [early])
  // The page that was built in has been replaced by the right one.
  useLayoutEffect(() => document.documentElement.classList.remove('other-page'), [])

  const group = GROUPS.find((g) => g.tokens.includes(token)) ?? GROUPS[0]
  const options = useMemo(() => group.tokens.map((t) => [t.symbol, t.symbol] as const), [group])
  return (
    <>
      <header className="topbar">
        <h1>Demo</h1>
        <nav aria-label="Pages">
          <a href="#fills" onClick={toTop} aria-current={trade !== undefined ? 'true' : undefined}>
            Fills
          </a>
          {GROUPS.map((g) => (
            <a key={g.label} href={`#${g.tokens[0].symbol}`} onClick={toTop} aria-current={trade === undefined && g === group ? 'true' : undefined}>
              {g.label}
            </a>
          ))}
        </nav>
        <Switch
          label="Color theme"
          value={theme}
          options={THEME_OPTIONS}
          onChange={(next) => {
            const change = () => {
              storeTheme(next)
              flushSync(() => setTheme(next))
            }
            // Cross-fades the whole page where the browser can.
            if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(change)
            else change()
          }}
        />
      </header>
      <div className="page">
        <div className="intro">
          <p>
            {trade === undefined
              ? 'Live slippage for large orders in tokenized stocks and major crypto on Solana.'
              : 'What a JTX trade really cost, read from the public record.'}
          </p>
          <p className="disclaimer">Unofficial, not affiliated with JTX</p>
        </div>
        {trade === undefined && (
          <a className="xray-promo" href="#fills" onClick={toTop} onPointerEnter={loadXray}>
            <span className="xray-promo-label">Fills</span>
            <span className="xray-promo-text">Paste a JTX trade and see what it really cost: price, fee and the market that second.</span>
            <span className="xray-promo-go" aria-hidden="true">
              →
            </span>
          </a>
        )}
        {trade !== undefined ? (
          <Xray signature={trade} examples={examples} />
        ) : (
          <>
            <main>
              <Switch
                className="chips"
                label={group.label}
                value={token.symbol}
                options={options}
                onHint={fetchHistory}
                onChange={(symbol) => {
                  location.hash = symbol
                }}
              />
              <TokenView token={token} latest={latest[token.symbol]} closes={closes} />
            </main>
            <Method />
          </>
        )}
      </div>
    </>
  )
}

/** The saved runs for a token: undefined while loading, null when there is no file. */
function useHistory(symbol: string): History | null | undefined {
  const [got, setGot] = useState<{ symbol: string; history: History | null }>()
  useEffect(() => {
    let current = true
    fetchHistory(symbol).then((history) => current && setGot({ symbol, history }))
    return () => {
      current = false
    }
  }, [symbol])
  return got?.symbol === symbol ? got.history : undefined
}

/** Stays mounted when the token changes, so the figures roll from one token's to the next. */
function TokenView({ token, latest, closes }: { token: Token; latest: Snapshot | undefined; closes: Closes | null | undefined }) {
  const { snapshot: quoted, behind, loading, error, refresh } = useQuotes(token, latest)
  const history = useHistory(token.symbol)

  const saved = closes?.stocks[token.symbol]
  // Jupiter gives no ratio for tokens where it is 1; the saved one was read from the token on-chain.
  const savedShares = saved?.shares ?? null
  const snapshot = useMemo(() => quoted && { ...quoted, shares: quoted.shares ?? savedShares }, [quoted, savedShares])
  return (
    <article className={loading ? (behind ? 'loading behind' : 'loading') : undefined}>
      <div className="block-head">
        <div className="stock-title">
          <h2>{token.symbol}</h2>
          <span>
            {token.name}, {token.kind === 'stock' ? `tracks ${token.underlying}` : token.about}
          </span>
        </div>
        <div className="status">
          <span className="quoted">
            <i className={error ? 'dot failed' : 'dot'} aria-hidden="true" />
            {snapshot ? (behind && loading ? `Updating quotes from ${quoteTime(snapshot.at)}` : `Quoted ${quoteTime(snapshot.at)}`) : loading ? 'Quoting' : 'No quotes'}
          </span>
          <button type="button" className="primary" onClick={() => loading || refresh()}>
            Refresh
          </button>
        </div>
      </div>
      <p className="summary">{summary(snapshot)}</p>
      {error && (
        <p className="error" role="alert">
          {error}. {snapshot?.complete ? `Showing quotes from ${quoteTime(snapshot.at)}.` : ''} Retrying every {REFRESH_MS / 1000}s.
        </p>
      )}
      <div className="sides">
        <SlippageTable side="buy" token={token} snapshot={snapshot} loading={loading} />
        <SlippageTable side="sell" token={token} snapshot={snapshot} loading={loading} />
      </div>
      {hasPartial(snapshot) && (
        <p className="note">
          “Fills only”: the part Jupiter's route could fill, and the slippage on that part. Not a ceiling: a smaller order can
          route differently and fill more.
        </p>
      )}
      {hasThin(snapshot) && (
        <p className="note">
          “Very thin market”: the order fills, but only by moving the price more than {THIN_BPS / 100}%. It shows how little is
          there to trade against, not a price worth paying.
        </p>
      )}
      {token.kind === 'stock' ? (
        <>
          <p className="note">{snapshot && closes !== undefined ? ratioText(token, snapshot.shares) : ' '}</p>
          <CloseGap stock={token} snapshot={snapshot} closes={closes === undefined ? undefined : (saved?.closes ?? null)} />
        </>
      ) : (
        <>
          <p className="note">Solana liquidity only.</p>
          <KrakenSections token={token} snapshot={snapshot} loading={loading} />
        </>
      )}
      <HistorySection history={history} />
      {token.kind === 'stock' && <RfqSection stock={token} history={history} />}
    </article>
  )
}

function ratioText(stock: Stock, shares: number | null): string {
  if (!shares) return `Couldn't read the ${stock.symbol} share ratio, so no per-share prices. Slippage isn't affected.`
  const n = shares === 1 ? `1 ${stock.underlying} share` : `${shares.toFixed(5)} ${stock.underlying} shares`
  return `1 ${stock.symbol} = ${n} (on-chain multiplier). Prices are per share.`
}

function hasThin(s: Snapshot | null): boolean {
  return Object.values(s?.fills ?? {}).some(isThin)
}

function hasPartial(s: Snapshot | null): boolean {
  return Object.values(s?.fills ?? {}).some((f) => f?.kind === 'partial')
}

/** The $100k row in words. */
function summary(s: Snapshot | null): React.ReactNode {
  const buy = s?.fills['buy-100000']
  const sell = s?.fills['sell-100000']
  if (buy?.kind !== 'full' || sell?.kind !== 'full') return ' '
  const part = (v: number) => (
    <strong>
      <Num>{bps(v)}</Num> bps
    </strong>
  )
  return (
    <>
      $100k slippage: buy {part(buy.slippageBps)}, sell {part(sell.slippageBps)}
    </>
  )
}

const Method = memo(function Method() {
  return (
    <footer className="coverage">
      <p>
        Jupiter quotes, refreshed every {REFRESH_MS / 1000}s. Dollar amounts are USDC.
      </p>
      <details className="method">
        <summary>How slippage is measured</summary>
        <p>
          Average price against a $1k quote on the same side, taken just before. Negative means better than the $1k price. Cost is
          the same gap in dollars.
        </p>
        <p>
          Sells are sized in tokens at the $1k sell price. Quotes use Jupiter's default routing, land within about a second of
          each other, and exclude network fees. Dimmed figures are the last quotes, shown until new ones arrive. Quotes are not
          fills.
        </p>
        <p>Stock closes are from Yahoo Finance. Share ratios are read on-chain.</p>
        <p>
          Kraken slippage is worked out from the top 500 levels of its public book, read right after the $1k quotes, against a $1k
          order in the same book. The price gap converts USDC to USD at Kraken's rate.
        </p>
      </details>
    </footer>
  )
})

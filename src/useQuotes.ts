import { useCallback, useEffect, useRef, useState } from 'react'
import { wait } from './jupiter'
import { loadToken, type Snapshot } from './load'
import type { Token } from './tokens'

export const REFRESH_MS = 30_000

/** Older quotes than this aren't worth showing while new ones load. */
const USABLE_MS = 86_400_000

const KEY = 'demo-quotes'

/** The last full set this browser quoted for each token, kept between visits. */
const recent: Record<string, Snapshot | undefined> = readRecent()

function readRecent(): Record<string, Snapshot | undefined> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

function remember(symbol: string, s: Snapshot) {
  recent[symbol] = s
  try {
    localStorage.setItem(KEY, JSON.stringify(recent))
  } catch {
    /* private mode */
  }
}

/** The newest quotes at hand: this browser's own, or the ones saved by the scheduled job. */
function held(symbol: string, saved: Snapshot | undefined): Snapshot | null {
  const own = recent[symbol]
  const newest = own && saved ? (own.at > saved.at ? own : saved) : (own ?? saved)
  return newest?.complete && Date.now() - newest.at < USABLE_MS ? newest : null
}

/** Resolves once the tab is visible. A hidden tab makes no requests. */
function visible(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (!document.hidden) return resolve()
    document.addEventListener('visibilitychange', () => resolve(), { once: true, signal })
  })
}

interface State {
  symbol: string
  snapshot: Snapshot | null
  loading: boolean
  error: string | null
}

const start = (symbol: string): State => ({ symbol, snapshot: null, loading: true, error: null })

/**
 * Live quotes for one token. Until a new full set is in, the last one at hand stays on screen with
 * its own time, so a table never mixes two references. With none at hand, quotes fill in as they arrive.
 */
export function useQuotes(token: Token, saved: Snapshot | undefined) {
  const { symbol } = token
  const [stored, setState] = useState<State>(() => start(symbol))
  const [run, setRun] = useState(0)
  const forced = useRef(false)

  // Right after a switch the stored state is still the other token's.
  const state = stored.symbol === symbol ? stored : start(symbol)
  const snapshot = state.snapshot?.complete ? state.snapshot : (held(symbol, saved) ?? state.snapshot)

  // Steps of a load aren't drawn while an older full set is on screen.
  const hasHeld = useRef(false)
  useEffect(() => {
    hasHeld.current = snapshot?.complete === true
  })

  useEffect(() => {
    const ctl = new AbortController()
    const { signal } = ctl
    const patch = (p: Partial<State>) => {
      if (!signal.aborted) setState((s) => ({ ...(s.symbol === symbol ? s : start(symbol)), ...p }))
    }
    const loop = async () => {
      // Coming back to a token quoted moments ago: those quotes are still current.
      const last = recent[symbol]
      const left = last ? last.at + REFRESH_MS - Date.now() : 0
      if (last && left > 0 && !forced.current) {
        patch({ snapshot: last, loading: false })
        await wait(left, signal)
      }
      forced.current = false
      // The first load is asked for, by opening the page or choosing a token, so it runs even in a
      // background tab. Only the repeats wait until the tab can be seen.
      for (let first = true; !signal.aborted; first = false) {
        if (!first) await visible(signal)
        patch({ loading: true })
        try {
          await loadToken(token, null, signal, (s) => {
            if (signal.aborted) return
            if (s.complete) {
              remember(symbol, s)
              patch({ snapshot: s, error: null })
            } else if (!hasHeld.current) setState((was) => (was.symbol === symbol && !was.snapshot?.complete ? { ...was, snapshot: s } : was))
          })
        } catch (e) {
          if (signal.aborted) return
          patch({ error: e instanceof TypeError ? "Couldn't reach Jupiter" : e instanceof Error ? e.message : String(e) })
        }
        patch({ loading: false })
        await wait(REFRESH_MS, signal)
      }
    }
    loop().catch(() => {
      /* aborted */
    })
    return () => ctl.abort()
  }, [token, symbol, run])

  const refresh = useCallback(() => {
    forced.current = true
    setRun((n) => n + 1)
  }, [])
  // Behind: what is on screen was quoted before this load began.
  return { snapshot, behind: snapshot !== null && snapshot !== state.snapshot, loading: state.loading, error: state.error, refresh }
}

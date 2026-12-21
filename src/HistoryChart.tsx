import { memo, useEffect, useMemo, useState } from 'react'
import { bps, dayTime, shortDate, shortTime, usd } from './format'
import type { History, SavedFill } from './saved'
import { SIZES, type Side } from './slippage'
import { Switch } from './Switch'
import { useWidth } from './useWidth'

const H = 300
const PAD = { top: 24, right: 20, bottom: 36, left: 60 }
const HOUR = 3_600_000
/** Runs are every 2 hours but GitHub starts some late or skips them. A longer hole than this is bridged by a faint line. */
const BREAK_MS = 6 * HOUR

function niceStep(range: number): number {
  const raw = range / 5
  const mag = 10 ** Math.floor(Math.log10(raw))
  const n = raw / mag
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag
}

/** The axes for a set of points, or null when none has a figure. */
function scales(pts: Point[], W: number) {
  const values = pts.flatMap((p) => [value(p.buy), value(p.sell)]).filter((v): v is number => v !== null)
  if (values.length === 0) return null
  const step = niceStep((Math.max(0, ...values) - Math.min(0, ...values)) * 1.1 || 1)
  const lo = Math.floor(Math.min(0, ...values) / step) * step
  const hi = Math.max(step, Math.ceil(Math.max(0, ...values) / step) * step)
  const ticks: number[] = []
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6)

  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom
  const [t0, t1] = [pts[0].at, pts[pts.length - 1].at]
  const INSET = 8
  const x = (at: number) => PAD.left + INSET + ((at - t0) / (t1 - t0 || 1)) * (innerW - 2 * INSET)
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * innerH
  return { step, ticks, t0, t1, x, y }
}

type Point = { at: number; buy: SavedFill; sell: SavedFill }

const value = (f: SavedFill): number | null => ('bps' in f ? f.bps : null)
const partial = (f: SavedFill): boolean => 'fills' in f && f.fills !== undefined

/**
 * The line through one side's runs, and apart from it the stretches over a long hole in the saves, or
 * over runs with no quote at this size: those join up, so the line reads as one, but faintly, as nothing was measured there.
 */
function path(pts: Point[], side: Side, x: (at: number) => number, y: (v: number) => number): { line: string; holes: string } {
  let line = ''
  let holes = ''
  let last: { at: number; xy: string } | null = null
  let missed = false
  for (const p of pts) {
    const v = value(p[side])
    if (v === null) {
      missed = true
      continue
    }
    const xy = `${x(p.at).toFixed(1)},${y(v).toFixed(1)}`
    const joined = last !== null && !missed && p.at - last.at <= BREAK_MS
    if (last && !joined) holes += `M${last.xy} L${xy} `
    line += `${joined ? 'L' : 'M'}${xy} `
    last = { at: p.at, xy }
    missed = false
  }
  return { line: line.trim(), holes: holes.trim() }
}

/** Saved slippage over time for one order size, buys and sells. */
export const HistorySection = memo(function HistorySection({ history }: { history: History | null | undefined }) {
  const sizes: readonly number[] = history?.sizes ?? SIZES
  const [size, setSize] = useState('100000')
  const i = Math.max(0, sizes.indexOf(Number(size)))
  const pts = useMemo(() => (history?.runs ?? []).map((r): Point => ({ at: r.at, buy: r.buy[i], sell: r.sell[i] })), [history, i])
  const options = useMemo(() => (history?.sizes ?? SIZES).map((s) => [String(s), usd(s)] as const), [history])
  return (
    <section className="block">
      <div className="block-head">
        <h3>Slippage over time</h3>
        <Switch className="range" label="Order size" value={size} options={options} onChange={setSize} />
      </div>
      {history === undefined ? (
        <div className="curve room" />
      ) : pts.length < 2 ? (
        <p className="note">
          {pts.length === 1 ? `One run saved so far, ${dayTime(pts[0].at)}` : 'No runs saved yet'}. The chart needs two.
        </p>
      ) : (
        <Chart pts={pts} size={Number(size)} />
      )}
    </section>
  )
})

/** The lines and dots. Apart from the chart, so moving the pointer never redraws them. */
const Lines = memo(function Lines({ pts, x, y }: { pts: Point[]; x: (at: number) => number; y: (v: number) => number }) {
  return (
    <g className="lines">
      {(['sell', 'buy'] as const).map((side) => {
        const { line, holes } = path(pts, side, x, y)
        return (
          <g key={side} className={`series-${side}`}>
            {holes && <path className="hole" d={holes} />}
            <path d={line} />
            {pts.map((p, i) => {
              const v = value(p[side])
              if (v === null || (pts.length > 60 && !partial(p[side]))) return null
              const at = `translate(${x(p.at).toFixed(1)}px, ${y(v).toFixed(1)}px)`
              return <circle key={i} className={partial(p[side]) ? 'partial' : undefined} style={{ transform: at }} r={3} />
            })}
          </g>
        )
      })}
    </g>
  )
})

function Chart({ pts, size }: { pts: Point[]; size: number }) {
  const [ref, W] = useWidth<HTMLElement>(1000)
  const [hover, setHover] = useState<number | null>(null)
  // After a tap the tooltip stays until the next tap somewhere else.
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!ref.current?.querySelector('svg')?.contains(e.target as Node)) setHover(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [ref])
  const plot = useMemo(() => scales(pts, W), [pts, W])
  if (!plot) return <p className="note">No {usd(size)} quote in the saved runs.</p>
  const { step, ticks, t0, t1, x, y } = plot
  const timeLabel = t1 - t0 < 48 * HOUR ? (t1 - t0 < 12 * HOUR ? shortTime : dayTime) : shortDate
  // As many labels as fit. The end labels hang inward, so the gap between two must be about 1.5 labels wide:
  // a date with a time is about 118px in the tick font, a date or a time alone about 70px.
  const labels = Math.min(5, Math.max(2, Math.floor((W - PAD.left) / (timeLabel === dayTime ? 180 : 110)) + 1))

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    pts.forEach((p, i) => {
      if (Math.abs(x(p.at) - px) < Math.abs(x(pts[best].at) - px)) best = i
    })
    setHover(best)
  }
  const h = hover === null ? null : pts[hover]
  const latest = pts[pts.length - 1]
  const words = (f: SavedFill) => ('bps' in f ? `${bps(f.bps)} bps${partial(f) ? `, fills only ${usd(f.fills!)}` : ''}` : f.none.toLowerCase())

  return (
    <figure className="curve" ref={ref}>
      <div className="trend-legend" aria-hidden="true">
        <span className="key key-buy" /> buy
        <span className="key key-sell" /> sell
      </div>
      <div className="plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Slippage for ${usd(size)} orders, ${dayTime(t0)} to ${dayTime(t1)}. Latest: buy ${words(latest.buy)}, sell ${words(latest.sell)}.`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t} className="appear">
              <line className={t === 0 ? 'zero' : 'grid'} x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={PAD.left - 10} y={y(t)} textAnchor="end" dominantBaseline="middle">
                {step < 1 ? bps(t) : bps(t).replace('.0', '')}
              </text>
            </g>
          ))}
          <text className="tick" x={PAD.left - 10} y={PAD.top - 12} textAnchor="end">
            bps
          </text>
          <Lines pts={pts} x={x} y={y} />
          {h &&
            (['sell', 'buy'] as const).map((side) => {
              const v = value(h[side])
              return (
                v !== null && (
                  <g key={side} className={`series-${side}`}>
                    <circle className={partial(h[side]) ? 'partial' : undefined} cx={x(h.at)} cy={y(v)} r={5} />
                  </g>
                )
              )
            })}
          {Array.from({ length: labels }, (_, i) => {
            const at = t0 + ((t1 - t0) * i) / (labels - 1)
            return (
              <text key={i} className="tick" x={x(at)} y={H - 10} textAnchor={i === 0 ? 'start' : i === labels - 1 ? 'end' : 'middle'}>
                {timeLabel(at)}
              </text>
            )
          })}
        </svg>
        {h && <Tip point={h} x={x(h.at)} y={y} W={W} />}
      </div>
      <figcaption>
        Saved about every 2 hours, kept 30 days. A faint line crosses hours with no saved run. Hollow dots are partial fills, with slippage on the filled part only.
      </figcaption>
    </figure>
  )
}

/** The hovered run's figures, beside its dots: on the right, or on the left past the middle. */
function Tip({ point, x, y, W }: { point: Point; x: number; y: (v: number) => number; W: number }) {
  const sides = (['buy', 'sell'] as const).map((side) => ({ side, fill: point[side] }))
  const heights = sides.map((s) => value(s.fill)).filter((v) => v !== null).map(y)
  const middle = heights.length ? (Math.min(...heights) + Math.max(...heights)) / 2 : H / 2
  const left = x > W / 2
  return (
    <div className={left ? 'tip left' : 'tip'} style={{ '--x': `${x}px`, '--y': `${Math.min(Math.max(middle, 64), H - 80)}px` } as React.CSSProperties}>
      <span className="tip-time">{dayTime(point.at)}</span>
      {sides.map(({ side, fill }) => (
        <span key={side} className="tip-row">
          <i className={`key key-${side}`} />
          {side === 'buy' ? 'Buy' : 'Sell'}
          <b>{'bps' in fill ? `${bps(fill.bps)} bps` : fill.none.toLowerCase()}</b>
          {'fills' in fill && fill.fills !== undefined && <small>fills only {usd(fill.fills)}</small>}
        </span>
      ))}
    </div>
  )
}

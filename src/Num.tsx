import { useEffect, useState } from 'react'

const amount = (s: string) => Number(s.replace('−', '-').replace(/[^\d.-]/g, '')) * (s.endsWith('M') ? 1e6 : s.endsWith('k') ? 1e3 : 1)

/** Longer than the longest roll, row delays included (see .roll in index.css). */
const SETTLE_MS = 800

/** Figures waiting to turn back into plain text. They go together, in one render, once nothing moves. */
const waiting = new Set<() => void>()
let timer = 0

function settleLater(settle: () => void): () => void {
  waiting.add(settle)
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    for (const s of waiting) s()
    waiting.clear()
  }, SETTLE_MS)
  return () => waiting.delete(settle)
}

/**
 * A figure that rolls to its new value, from the first digit that changed. It is only split into
 * elements while it moves; at rest it is plain text. An empty string draws a placeholder bar.
 */
export function Num({ children: text }: { children: string }) {
  const [shown, setShown] = useState<{ text: string; from: string | null }>({ text, from: null })
  if (shown.text !== text) setShown({ text, from: shown.text })
  const from = shown.text === text ? shown.from : null

  useEffect(() => {
    if (from !== null) return settleLater(() => setShown({ text, from: null }))
  }, [text, from])

  if (text === '') return <span className="bone" />
  if (from === null) return text
  if (!/\d/.test(from) || !/\d/.test(text)) {
    return (
      <span key={text} className="appear">
        {text}
      </span>
    )
  }
  // Lined up from the right, so ones stay under ones when the length changes.
  const before = from.padStart(text.length).slice(-text.length)
  let same = 0
  while (from.length <= text.length && text[same] === before[same]) same++
  // One moving piece per figure: a layer for every digit made slower phones drop frames.
  return (
    <>
      {text.slice(0, same)}
      <span key={text} className={`roll ${amount(text) < amount(from) ? 'down' : 'up'}`} data-was={from.length > text.length ? from : before.slice(same)}>
        <span>{text.slice(same)}</span>
      </span>
    </>
  )
}

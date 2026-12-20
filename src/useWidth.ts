import { useLayoutEffect, useRef, useState } from 'react'

/** The element's rendered width, so charts draw at real size and text stays readable on phones. */
export function useWidth<T extends HTMLElement>(fallback: number): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Measured before the first paint, so a chart never draws at the fallback size first.
    const measure = () => setW(Math.max(300, el.clientWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

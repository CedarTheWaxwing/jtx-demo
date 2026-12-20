import { useLayoutEffect, useRef } from 'react'

interface Props<T extends string> {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
  /** The pointer is on an option, so it may be chosen next. */
  onHint?: (v: T) => void
  className?: string
}

/** A row of buttons where one is chosen. The marker behind the chosen one slides between them. */
export function Switch<T extends string>({ label, value, options, onChange, onHint, className = '' }: Props<T>) {
  const row = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const place = () => {
      const on = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (!on || !thumb.current) return
      thumb.current.style.cssText = `width:${on.offsetWidth}px;height:${on.offsetHeight}px;transform:translate(${on.offsetLeft}px,${on.offsetTop}px)`
    }
    place()
    const ro = new ResizeObserver(place)
    if (row.current) for (const el of [row.current, ...row.current.querySelectorAll('button')]) ro.observe(el)
    return () => ro.disconnect()
  }, [value, options])

  return (
    <div className={`theme-toggle ${className}`} role="group" aria-label={label} ref={row}>
      <span className="thumb" ref={thumb} aria-hidden="true" />
      {options.map(([v, text]) => (
        <button key={v} type="button" className="theme-btn" aria-pressed={v === value} onClick={() => onChange(v)} onPointerEnter={onHint && (() => onHint(v))}>
          <span>{text}</span>
        </button>
      ))}
    </div>
  )
}

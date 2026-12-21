import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const WIDTH = 300
const MARGIN = 8

/**
 * A short label that explains itself in a popup: on hover with a mouse, on keyboard focus, and on tap.
 * The popup is drawn at the top of the page, because the tables it sits in scroll sideways and would cut it off.
 */
export function InfoLabel({ className, label, children }: { className?: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null)
  // A tap also focuses the label, so focus alone opens the popup only from the keyboard.
  const pointer = useRef<string | null>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const id = useId()
  const show = () => setAt(ref.current?.getBoundingClientRect() ?? null)
  const hide = () => setAt(null)

  // An open popup closes when the page moves under it, or on a tap anywhere else.
  useEffect(() => {
    if (!at) return
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) hide()
    }
    addEventListener('scroll', hide, { passive: true, capture: true })
    addEventListener('resize', hide)
    document.addEventListener('pointerdown', away)
    return () => {
      removeEventListener('scroll', hide, { capture: true })
      removeEventListener('resize', hide)
      document.removeEventListener('pointerdown', away)
    }
  }, [at])

  // Below the label, or above it when there's no room below; never past either side of the window.
  const below = at && at.bottom + 140 < innerHeight
  const place = at && {
    left: Math.max(MARGIN, Math.min(at.left, innerWidth - MARGIN - WIDTH)),
    top: below ? at.bottom + 6 : at.top - 6,
  }
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`info-label ${className ?? ''}`}
        aria-describedby={id}
        aria-expanded={at !== null}
        onPointerEnter={(e) => e.pointerType === 'mouse' && show()}
        onPointerLeave={(e) => e.pointerType === 'mouse' && hide()}
        onPointerDown={(e) => {
          pointer.current = e.pointerType
        }}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && show()}
        onBlur={hide}
        // A mouse is already showing it on hover; a tap, or Enter, opens and closes it.
        onClick={() => (pointer.current === 'mouse' ? show() : at ? hide() : show())}
        onKeyDown={(e) => e.key === 'Escape' && hide()}
      >
        {label}
        <svg className="info-mark" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.5" />
          <path d="M8 7.2v4M8 4.8v.1" />
        </svg>
      </button>
      {/* Always here for screen readers; the popup is the same words for the eye. */}
      <span id={id} className="sr-only">
        {children}
      </span>
      {at &&
        place &&
        createPortal(
          <span className={below ? 'info-tip' : 'info-tip above'} style={place} aria-hidden="true">
            {children}
          </span>,
          document.body,
        )}
    </>
  )
}

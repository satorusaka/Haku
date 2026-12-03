import { useEffect, useRef, useState, type CSSProperties } from 'react'

export function Marquee({ text }: { text: string }) {
  const viewport = useRef<HTMLSpanElement>(null)
  const content = useRef<HTMLSpanElement>(null)
  const [overflow, setOverflow] = useState(0)

  useEffect(() => {
    const clip = viewport.current
    const line = content.current
    if (!clip || !line) return
    const measure = () => setOverflow(Math.max(0, Math.ceil(line.getBoundingClientRect().width - clip.clientWidth)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(clip)
    observer.observe(line)
    return () => observer.disconnect()
  }, [text])

  // A single pass keeps the tile quiet once the line has been read.
  return <span className="hd2-marquee" ref={viewport} data-overflow={overflow > 0 || undefined}
    style={{ '--hd2-marquee-distance': `${overflow}px`, '--hd2-marquee-time': `${Math.max(2, overflow / 36)}s` } as CSSProperties}>
    <span ref={content}>{text}</span>
  </span>
}

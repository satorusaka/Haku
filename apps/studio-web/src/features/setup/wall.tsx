import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { formatDisplayRequestCode, gridPitch, referenceProfile, type GridProfile, type V1Background, type V1DisplayRequest } from "@haku/contracts"
import { DisplayGrid, DisplaySurface, defaultDisplayStyle, type DisplayStyle } from "@haku/renderer-react"
import "@haku/renderer-react/style.css"
import { backgroundImageUrl, kioskUrl } from "@/api/client"
import { useBackgroundPhoto } from "@/features/backgrounds/photo-data"
import { DisplayBezel } from "@/components/haku/display-bezel"
import { WidgetPreview } from "@/features/editor/catalog"
import type { BindableLight } from "@/features/editor/widget-inspector"
import { screenSize } from "@/features/displays/screen-labels"
import type { Tile } from "./starters"

/** The look a display gets in setup: glass over a still gradient. */
export const setupLook = {
  surface: "glass" as const,
  background: { type: "shader", preset: "meshGradient", colors: null, speed: 0 } satisfies V1Background as V1Background,
}
const setupStyle = { ...defaultDisplayStyle, appearance: "dark" as const, surface: setupLook.surface }
type WallLook = { style: Omit<DisplayStyle, "cellPitch">; background: V1Background | null }

/** Scales a screen of `width` × `height` to fit the space it is given. */
function Fit({ width, height, children }: { width: number; height: number; children: (scale: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useLayoutEffect(() => {
    const element = box.current!
    const measure = () => setScale(Math.max(0, Math.min(1.4, (element.clientWidth - 32) / width, (element.clientHeight - 32) / height)))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [width, height])
  return <div ref={box} className="grid size-full min-h-0 min-w-0 place-items-center overflow-hidden">{scale > 0 && children(scale)}</div>
}

/** The screen being set up: each answer in the flow shows here. A place with nothing to show yet is an outline. */
export function Wall({ profile = referenceProfile, tiles = [], resources = [], look = { style: setupStyle, background: setupLook.background }, children }: {
  profile?: GridProfile; tiles?: (Tile & { id: string })[]; resources?: readonly BindableLight[]; look?: WallLook
  /** Drawn over the background at the screen's own size, instead of the tiles. */
  children?: ReactNode
}) {
  const orientation = profile.widthCssPx >= profile.heightCssPx ? "landscape" as const : "portrait" as const
  const photo = useBackgroundPhoto(look.background, profile)
  const shown = children ? [] : tiles.filter(({ at: [col, row, cols, rows] }) => col + cols <= profile.cols && row + rows <= profile.rows)
  const placements = shown.map(({ id, at: [col, row, cols, rows] }) => ({ instanceId: id, col, row, cols, rows }))
  const layout = { type: "grid" as const, placements }
  const page = {
    id: "setup", name: "Home", background: null, layouts: { [orientation]: layout },
    widgets: shown.map(({ id, widget }) => ({ ...widget ?? { definitionId: "", settings: {}, bindings: {} }, id })),
  }
  return <Fit width={profile.widthCssPx} height={profile.heightCssPx}>{scale =>
    <DisplayBezel size={Math.max(6, 13 * scale)} className="[&>.display-bezel-screen]:size-full" style={{ width: profile.widthCssPx * scale, height: profile.heightCssPx * scale }}>
      <div inert style={{ width: profile.widthCssPx, height: profile.heightCssPx, transform: `scale(${scale})`, transformOrigin: "top left" }}
        className="absolute top-0 left-0 [&>[data-haku-display-theme]]:size-full">
        <DisplaySurface style={{ ...look.style, cellPitch: gridPitch(profile) }}>
          <DisplayGrid page={page} layout={layout} profile={profile} background={look.background} imageUrl={backgroundImageUrl} photo={photo} backgroundPaused
            renderWidget={(placed, rows, cols) => {
              const tile = shown.find(item => item.id === placed.id)
              if (!tile?.entry || !tile.widget) return tile ? <Outline label={tile.title} /> : null
              return <div key={tile.entry.key} className="setup-tile size-full">
                <WidgetPreview widget={tile.widget} entry={tile.entry} rows={rows} cols={cols} resources={resources} profile={profile} />
              </div>
            }} />
        </DisplaySurface>
        {children}
      </div>
    </DisplayBezel>}
  </Fit>
}

function Outline({ label }: { label: string }) {
  return <div className="grid size-full place-items-center rounded-[22px] border-[1.5px] border-dashed border-white/25 bg-white/[0.03] text-[13px] text-white/60">{label}</div>
}

/** Before the first account there is nothing to read widgets with, so the screen only says hello. */
export function Hello({ name }: { name: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer) }, [])
  const hour = now.getHours()
  const greeting = hour < 5 || hour >= 18 ? "Good evening" : hour < 12 ? "Good morning" : "Good afternoon"
  return <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 font-haku text-white">
    <p className="text-[148px] leading-none font-light tabular-nums">{new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)}</p>
    <p className="max-w-[640px] truncate text-[28px] font-light">{name ? `${greeting}, ${name}` : greeting}</p>
  </div>
}

/** What the new screen shows while it waits: its code once it has asked, else where to point it. */
export function WaitingScreen({ request }: { request: V1DisplayRequest | undefined }) {
  return <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 px-8 text-center font-haku text-white">
    {request ? <>
      <p className="text-[20px] text-white/75">Add this screen in Haku Studio</p>
      <p className="font-mono text-[76px] leading-none tracking-[0.06em]">{formatDisplayRequestCode(request.code)}</p>
      <p className="text-[15px] text-white/60">{screenSize(request.screen)}</p>
    </> : <>
      <p className="text-[20px] text-white/75">On your screen, open</p>
      <p className="font-mono text-[34px] break-all">{kioskUrl().replace(/^https?:\/\//, "")}</p>
    </>}
  </div>
}

import { useEffect, useId, useRef, useState, type ChangeEvent, type MouseEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { keyRamp, shaderFallback } from "@haku/renderer-react"
import type { V1Background } from "@haku/contracts"
import { Delete02Icon, Image02Icon, Upload01Icon } from "@hugeicons/core-free-icons"
import { backgroundImageUrl, studioApi, type BackgroundImage } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useBackgroundImageUsage, useBackgroundImages } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { SettingsBlock, SettingsSelectRow, SettingsSubRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import {
  backgroundOf, focusFromPoint, labelFromFile, shaderPresets, solidColors, uploadProblem, uploadTypes, usageLabel, type BackgroundKind,
} from "./backgrounds"

type Image = Extract<V1Background, { type: "image" }>
type Shader = Extract<V1Background, { type: "shader" }>
// Still frames of each preset in the default key colours, drawn by the display renderer (/display/fixture?shaderThumbs).
const shaderPictures = Object.fromEntries(Object.entries(import.meta.glob<string>("./shaders/*.webp", { eager: true, import: "default" }))
  .map(([path, url]) => [path.slice("./shaders/".length, -".webp".length), url]))

/**
 * Chooses a background: none (or the display default, for a page), a colour, an uploaded image or a shader. Every
 * change goes to the draft at once, so the canvas shows it and undo takes it back. The settings variant draws its parts
 * as rows of a settings card (ADR-030), for the display settings sheet.
 */
export function BackgroundPicker({ value, onChange, noneLabel, keyColor, appearance, readOnly, variant = "inspector" }: {
  value: V1Background | null
  onChange: (value: V1Background | null) => void
  /** "None" for the display, "Display default" for a page. */
  noneLabel: string
  keyColor: string
  appearance: "light" | "dark"
  readOnly?: boolean
  variant?: "inspector" | "settings"
}) {
  const labelId = useId()
  const [kind, setKind] = useState<BackgroundKind>(value?.type ?? "none")
  useEffect(() => setKind(value?.type ?? "none"), [value?.type])
  const kinds: [BackgroundKind, string][] = [["none", noneLabel], ["solid", "Colour"], ["image", "Image"], ["shader", "Shader"]]

  function choose(next: BackgroundKind) {
    setKind(next)
    if (next === "none") onChange(null)
    else if (next === "solid" || next === "shader") onChange(backgroundOf(next))
    // An image waits until one is picked.
  }

  const kindSelect = (props: { "aria-labelledby"?: string; "aria-label"?: string; className?: string }) =>
    <Select items={kinds.map(([value, label]) => ({ value, label }))} value={kind} disabled={readOnly}
      onValueChange={picked => { if (picked && picked !== kind) choose(picked as BackgroundKind) }}>
      <SelectTrigger {...props} size="sm"><SelectValue /></SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>{kinds.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectPopup>
    </Select>

  if (variant === "settings") return <>
    <SettingsSelectRow icon={Image02Icon} label="Type" value={kind} disabled={readOnly}
      items={kinds.map(([id, label]) => ({ value: id, label }))} onChange={choose} />
    {kind === "solid" && value?.type === "solid" && <SettingsBlock>
      <SolidOptions value={value.color} readOnly={readOnly} onChange={color => onChange({ type: "solid", color })} />
    </SettingsBlock>}
    {kind === "image" && <SettingsBlock><ImageOptions value={value?.type === "image" ? value : null} readOnly={readOnly} onChange={onChange} /></SettingsBlock>}
    {kind === "shader" && value?.type === "shader" && <ShaderOptions value={value} keyColor={keyColor} appearance={appearance} readOnly={readOnly} onChange={onChange} rows />}
  </>

  return <div className="grid gap-4">
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
      <span id={labelId} className="text-sm text-haku-secondary">Background</span>
      {kindSelect({ "aria-labelledby": labelId })}
    </div>
    {kind === "solid" && value?.type === "solid" && <SolidOptions value={value.color} readOnly={readOnly} onChange={color => onChange({ type: "solid", color })} />}
    {kind === "image" && <ImageOptions value={value?.type === "image" ? value : null} readOnly={readOnly} onChange={onChange} />}
    {kind === "shader" && value?.type === "shader" && <ShaderOptions value={value} keyColor={keyColor} appearance={appearance} readOnly={readOnly} onChange={onChange} />}
  </div>
}

function SolidOptions({ value, readOnly, onChange }: { value: string; readOnly?: boolean; onChange: (value: string) => void }) {
  return <div role="radiogroup" aria-label="Colour" className="flex flex-wrap items-center gap-2">
    {solidColors.map(color => <button key={color} type="button" role="radio" aria-checked={value.toLowerCase() === color} aria-label={color}
      disabled={readOnly} className={cn("size-7 rounded-full border border-white/15", value.toLowerCase() === color && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
      style={{ backgroundColor: color }} onClick={() => onChange(color)} />)}
    <ColorInput label="Custom colour" value={value} readOnly={readOnly} onChange={onChange} />
  </div>
}

/** A native colour picker that saves once it settles, so dragging in the picker makes one change. */
function ColorInput({ label, value, readOnly, onChange, className }: {
  label: string; value: string; readOnly?: boolean; onChange: (value: string) => void; className?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return <input type="color" aria-label={label} disabled={readOnly} value={draft ?? value}
    className={cn("size-7 cursor-pointer rounded-full border border-input bg-transparent p-0.5 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0", className)}
    onChange={(event: ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value.toLowerCase()
      setDraft(next)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { setDraft(null); if (next !== value) onChange(next) }, 400)
    }} />
}

function ImageOptions({ value, readOnly, onChange }: { value: Image | null; readOnly?: boolean; onChange: (value: V1Background) => void }) {
  const client = useQueryClient()
  const images = useBackgroundImages()
  const usage = useBackgroundImageUsage()
  const file = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState("")
  const upload = useMutation({
    mutationFn: (picked: File) => studioApi.uploadBackgroundImage(picked, labelFromFile(picked.name)),
    onSuccess: image => {
      client.setQueryData<BackgroundImage[]>(keys.backgroundImages, list => [image, ...(list ?? [])])
      void client.invalidateQueries({ queryKey: [...keys.backgroundImages, "usage"] })
      onChange(value ? { ...value, imageId: image.id } : backgroundOf("image", image.id))
    },
    onError: error => setProblem(problemMessage(error)),
  })
  const remove = useMutation({
    mutationFn: (id: string) => studioApi.deleteBackgroundImage(id),
    onSuccess: (_, id) => {
      client.setQueryData<BackgroundImage[]>(keys.backgroundImages, list => list?.filter(image => image.id !== id))
      void client.invalidateQueries({ queryKey: [...keys.backgroundImages, "usage"] })
    },
    onError: error => setProblem(problemMessage(error)),
  })

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ""
    if (!chosen) return
    const issue = uploadProblem(chosen)
    setProblem(issue ?? "")
    if (!issue) upload.mutate(chosen)
  }

  return <div className="grid gap-4">
    {value && <ImageFocus value={value} readOnly={readOnly} onChange={onChange} />}
    {value && <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Fit</span>
        <ToggleGroup aria-label="Image fit" variant="outline" size="sm" value={[value.fit]} disabled={readOnly}
          onValueChange={next => { const fit = next.at(-1) as Image["fit"] | undefined; if (fit && fit !== value.fit) onChange({ ...value, fit }) }}>
          <ToggleGroupItem value="fill">Fill</ToggleGroupItem>
          <ToggleGroupItem value="fit">Fit</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <Level label="Dim" min={0} max={80} step={5} value={value.dim} readOnly={readOnly} format={dim => `${dim}%`}
        onCommit={dim => onChange({ ...value, dim })} />
    </>}
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">Library</span>
      <span className="font-mono text-xs text-haku-secondary">{usage.data ? usageLabel(usage.data.usedBytes, usage.data.capBytes) : ""}</span>
    </div>
    {images.isPending ? <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Loading images…</p>
      : images.isError ? <Alert variant="error">{problemMessage(images.error)}</Alert>
      : <div role="radiogroup" aria-label="Images" className="grid grid-cols-3 gap-2">
        {images.data.map(image => <div key={image.id} className="group relative">
          <button type="button" role="radio" aria-checked={value?.imageId === image.id} aria-label={image.label} disabled={readOnly}
            className={cn("block aspect-video w-full overflow-hidden rounded-md border border-haku-divider bg-haku-raised",
              value?.imageId === image.id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
            onClick={() => onChange(value ? { ...value, imageId: image.id } : backgroundOf("image", image.id))}>
            <img alt="" src={backgroundImageUrl(image.id, { width: 640, height: 0 })} loading="lazy" className="size-full object-cover" />
          </button>
          {!readOnly && value?.imageId !== image.id && <Button variant="ghost" size="icon-xs" aria-label={`Delete ${image.label}`}
            className="absolute end-1 top-1 bg-black/60 text-white opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
            loading={remove.isPending && remove.variables === image.id} onClick={() => { setProblem(""); remove.mutate(image.id) }}>
            <StudioIcon icon={Delete02Icon} />
          </Button>}
        </div>)}
        {!readOnly && <button type="button" onClick={() => file.current?.click()} disabled={upload.isPending}
          className="grid aspect-video place-content-center justify-items-center gap-1 rounded-md border border-dashed border-haku-divider text-xs text-haku-secondary hover:bg-accent">
          {upload.isPending ? <Spinner /> : <StudioIcon icon={Upload01Icon} />}{upload.isPending ? "Uploading…" : "Upload"}
        </button>}
      </div>}
    <input ref={file} type="file" accept={uploadTypes.join(",")} className="hidden" onChange={picked} />
    {problem && <Alert variant="error">{problem}</Alert>}
    {images.data?.length === 0 && !readOnly && <p className="text-xs text-haku-secondary">Upload a photo: JPEG, PNG, WebP or AVIF up to 20 MB. Haku keeps resized copies for displays, not the original.</p>}
  </div>
}

/** The chosen image with its focus point. A click moves the point kept in view when the image is cropped. */
function ImageFocus({ value, readOnly, onChange }: { value: Image; readOnly?: boolean; onChange: (value: V1Background) => void }) {
  function place(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    onChange({ ...value, focus: focusFromPoint(event.clientX - box.left, event.clientY - box.top, box.width, box.height) })
  }
  return <div className="grid gap-1.5">
    <button type="button" disabled={readOnly} onClick={place} aria-label="Set the focus point"
      className="relative block aspect-video w-full cursor-crosshair overflow-hidden rounded-md border border-haku-divider bg-black">
      <img alt="" src={backgroundImageUrl(value.imageId, { width: 1280, height: 0 })} className="size-full"
        style={{ objectFit: value.fit === "fill" ? "cover" : "contain", objectPosition: `${value.focus.x * 100}% ${value.focus.y * 100}%` }} />
      {value.dim > 0 && <span className="absolute inset-0 bg-black" style={{ opacity: value.dim / 100 }} />}
      <span aria-hidden className="absolute size-4 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#0008]"
        style={{ left: `${value.focus.x * 100}%`, top: `${value.focus.y * 100}%` }} />
    </button>
    <p className="text-xs text-haku-secondary">Click the image to choose the part that stays in view.</p>
  </div>
}

function ShaderOptions({ value, keyColor, appearance, readOnly, onChange, rows }: {
  value: Shader; keyColor: string; appearance: "light" | "dark"; readOnly?: boolean; onChange: (value: V1Background) => void
  /** Draw as settings card rows: the presets four across, then Colours and Speed as follow-on rows. */
  rows?: boolean
}) {
  const ramp = keyRamp(keyColor, appearance)
  const colors = value.colors ?? ramp
  const presets = <div role="radiogroup" aria-label="Shader" className={cn("grid gap-2", rows ? "grid-cols-4" : "grid-cols-2")}>
      {shaderPresets.map(preset => <button key={preset.id} type="button" role="radio" aria-checked={value.preset === preset.id} disabled={readOnly}
        className={cn("grid gap-1.5 rounded-md border border-haku-divider p-1.5 text-start text-xs", value.preset === preset.id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
        onClick={() => onChange({ ...value, preset: preset.id })}>
        {/* A still picture of the real shader, recoloured toward the chosen colours: four live shaders beside the
            canvas would cost more than they show. */}
        <span aria-hidden className="relative block aspect-video overflow-hidden rounded-sm bg-cover bg-center"
          style={{ backgroundImage: `url(${shaderPictures[`${preset.id}-${appearance}`]})` }}>
          <span className="absolute inset-0 mix-blend-color" style={{ backgroundImage: shaderFallback(colors) }} />
        </span>
        {preset.label}
      </button>)}
    </div>
  const colourChoice = <ToggleGroup aria-label="Shader colours" variant="outline" size="sm" value={[value.colors ? "custom" : "key"]} disabled={readOnly}
        onValueChange={next => {
          const picked = next.at(-1)
          if (picked === "key" && value.colors) onChange({ ...value, colors: null })
          if (picked === "custom" && !value.colors) onChange({ ...value, colors: [...ramp] })
        }}>
        <ToggleGroupItem value="key">Key colour</ToggleGroupItem>
        <ToggleGroupItem value="custom">Custom</ToggleGroupItem>
      </ToggleGroup>
  const customColours = value.colors && <div className="flex gap-2.5">
    {value.colors.map((color, index) => <ColorInput key={index} label={`Shader colour ${index + 1}`} value={color} readOnly={readOnly}
      onChange={next => onChange({ ...value, colors: value.colors!.map((item, at) => at === index ? next : item) })} />)}
  </div>
  const speed = (inline?: boolean) => <Level label="Speed" min={0} max={2} step={0.25} value={value.speed} readOnly={readOnly} inline={inline}
    format={speed => speed === 0 ? "Still" : `${speed}×`} onCommit={speed => onChange({ ...value, speed })} />

  if (rows) return <>
    <SettingsBlock>{presets}</SettingsBlock>
    <SettingsSubRow label="Colours">
      <RadioGroup aria-label="Shader colours" value={value.colors ? "custom" : "key"} disabled={readOnly} render={<SegmentedControl />}
        onValueChange={picked => {
          if (picked === "key" && value.colors) onChange({ ...value, colors: null })
          if (picked === "custom" && !value.colors) onChange({ ...value, colors: [...ramp] })
        }}>
        <Radio.Root value="key" nativeButton render={<SegmentedControlItem />}>Key colour</Radio.Root>
        <Radio.Root value="custom" nativeButton render={<SegmentedControlItem />}>Custom</Radio.Root>
      </RadioGroup>
    </SettingsSubRow>
    {customColours && <SettingsSubRow>{customColours}</SettingsSubRow>}
    <SettingsSubRow label="Speed">{speed(true)}</SettingsSubRow>
  </>

  return <div className="grid gap-4">
    {presets}
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">Colours</span>
      {colourChoice}
    </div>
    {customColours}
    {speed()}
    <p className="text-xs text-haku-secondary">Shaders hold still in Low power and when the display asks for reduced motion.</p>
  </div>
}

function Level({ label, min, max, step, value, readOnly, inline, format, onCommit }: {
  label: string; min: number; max: number; step: number; value: number; readOnly?: boolean; inline?: boolean
  format: (value: number) => string; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? value
  const first = (next: number | readonly number[]) => typeof next === "number" ? next : next[0]!
  if (inline) return <div className="flex w-56 items-center gap-3">
    <Slider getAriaLabel={() => label} min={min} max={max} step={step} value={shown} disabled={readOnly} className="flex-1"
      onValueChange={next => setDraft(first(next))}
      onValueCommitted={next => { const committed = first(next); setDraft(null); if (committed !== value) onCommit(committed) }} />
    <span className="w-9 text-end font-mono text-xs tabular-nums">{format(shown)}</span>
  </div>
  return <div className="grid gap-2">
    <div className="flex items-center justify-between text-sm"><span>{label}</span><span className="font-mono text-xs tabular-nums">{format(shown)}</span></div>
    <Slider getAriaLabel={() => label} min={min} max={max} step={step} value={shown} disabled={readOnly}
      onValueChange={next => setDraft(first(next))}
      onValueCommitted={next => { const committed = first(next); setDraft(null); if (committed !== value) onCommit(committed) }} />
  </div>
}

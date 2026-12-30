import { useEffect, useId, useRef, useState, type ChangeEvent, type MouseEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { keyRamp, shaderFallback } from "@haku/renderer-react"
import type { V1Background } from "@haku/contracts"
import { Delete02Icon, Image02Icon, Upload01Icon } from "@hugeicons/core-free-icons"
import { backgroundImageUrl, studioApi, type BackgroundImage } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useBackgroundImageUsage, useBackgroundImages } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { ColorInput } from "@/components/haku/color-input"
import { SwatchPicker } from "@/components/haku/swatch-picker"
import { SettingsBlock, SettingsSelectRow, SettingsSubRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioPrimitive } from "@/components/ui/radio-group"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { BackdropImage } from "./backdrop-image"
import { Level } from "./level"
import { PhotoOptions } from "./photo-options"
import {
  backgroundOf, focusFromPoint, labelFromFile, shaderPresets, solidColors, uploadProblem, uploadTypes, usageLabel, type BackgroundKind,
} from "./backgrounds"

/** The selection ring on a picture tile, and the focus ring keyboard users see while moving between tiles. */
const tileRing = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-checked:ring-2 data-checked:ring-foreground data-checked:ring-offset-2 data-checked:ring-offset-background data-disabled:cursor-not-allowed"
const fitOptions = [{ value: "fill", label: "Fill" }, { value: "fit", label: "Fit" }] as const
const colourOptions = [{ value: "key", label: "Key colour" }, { value: "custom", label: "Custom" }] as const

type Image = Extract<V1Background, { type: "image" }>
type Shader = Extract<V1Background, { type: "shader" }>
// Still frames of each preset in the default key colours, drawn by the display renderer (/display/fixture?shaderThumbs).
const shaderPictures = Object.fromEntries(Object.entries(import.meta.glob<string>("./shaders/*.webp", { eager: true, import: "default" }))
  .map(([path, url]) => [path.slice("./shaders/".length, -".webp".length), url]))

/**
 * Chooses a background: none (or the display default, for a page), a colour, an uploaded image, photos from a
 * connection or a shader. Every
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
  const kinds: [BackgroundKind, string][] = [["none", noneLabel], ["solid", "Colour"], ["image", "Image"], ["photos", "Photos"], ["shader", "Shader"]]

  function choose(next: BackgroundKind) {
    setKind(next)
    if (next === "none") onChange(null)
    else if (next === "solid" || next === "shader") onChange(backgroundOf(next))
    // An image or photos wait until something is picked.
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
    {kind === "image" && <SettingsBlock><ImageOptions value={value?.type === "image" ? value : null} readOnly={readOnly} onChange={onChange} keyColor={keyColor} appearance={appearance} wide /></SettingsBlock>}
    {kind === "shader" && value?.type === "shader" && <ShaderOptions value={value} keyColor={keyColor} appearance={appearance} readOnly={readOnly} onChange={onChange} rows />}
    {kind === "photos" && <PhotoOptions value={value?.type === "photos" ? value : null} readOnly={readOnly} onChange={onChange} rows />}
  </>

  return <div className="grid gap-4">
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
      <span id={labelId} className="text-sm text-haku-secondary">Background</span>
      {kindSelect({ "aria-labelledby": labelId })}
    </div>
    {kind === "solid" && value?.type === "solid" && <SolidOptions value={value.color} readOnly={readOnly} onChange={color => onChange({ type: "solid", color })} />}
    {kind === "image" && <ImageOptions value={value?.type === "image" ? value : null} readOnly={readOnly} onChange={onChange} keyColor={keyColor} appearance={appearance} />}
    {kind === "shader" && value?.type === "shader" && <ShaderOptions value={value} keyColor={keyColor} appearance={appearance} readOnly={readOnly} onChange={onChange} />}
    {kind === "photos" && <PhotoOptions value={value?.type === "photos" ? value : null} readOnly={readOnly} onChange={onChange} />}
  </div>
}

function SolidOptions({ value, readOnly, onChange }: { value: string; readOnly?: boolean; onChange: (value: string) => void }) {
  return <SwatchPicker label="Colour" value={value} swatches={solidColors.map(color => ({ value: color }))} disabled={readOnly} onChange={onChange} />
}

function ImageOptions({ value, readOnly, onChange, keyColor, appearance, wide }: { value: Image | null; readOnly?: boolean; onChange: (value: V1Background) => void; keyColor: string; appearance: "light" | "dark"; wide?: boolean }) {
  const client = useQueryClient()
  const images = useBackgroundImages()
  const usage = useBackgroundImageUsage()
  const file = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState("")
  // The image as a slider being dragged would leave it, so the preview follows the drag.
  const [draft, setDraft] = useState<Image | null>(null)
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
    {value && <ImageFocus keyColor={keyColor} appearance={appearance} value={value} shown={draft ?? value} readOnly={readOnly} onChange={onChange} />}
    {value && <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Fit</span>
        <ChoiceSegments aria-label="Image fit" value={value.fit} disabled={readOnly} size="sm" options={fitOptions}
          onChange={fit => onChange({ ...value, fit })} />
      </div>
      <FilterOptions value={value} readOnly={readOnly} onChange={onChange} onDraft={setDraft} keyColor={keyColor} appearance={appearance} wide={wide} />
      <Level label="Dim" min={0} max={80} step={5} value={value.dim} readOnly={readOnly} format={dim => `${dim}%`}
        onDraft={dim => setDraft(dim === null ? null : { ...value, dim })} onCommit={dim => onChange({ ...value, dim })} />
      <Level label="Blur" min={0} max={100} step={5} value={value.blur} readOnly={readOnly} format={blur => `${blur}%`}
        onDraft={blur => setDraft(blur === null ? null : { ...value, blur })} onCommit={blur => onChange({ ...value, blur })} />
    </>}
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">Library</span>
      <span className="font-mono text-xs text-haku-secondary">{usage.data ? usageLabel(usage.data.usedBytes, usage.data.capBytes) : ""}</span>
    </div>
    {images.isPending ? <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Loading images…</p>
      : images.isError ? <Alert variant="error">{problemMessage(images.error)}</Alert>
      : <RadioGroup aria-label="Images" value={value?.imageId ?? ""} disabled={readOnly} className="grid grid-cols-3 gap-2"
        onValueChange={id => { if (typeof id === "string" && id !== value?.imageId) onChange(value ? { ...value, imageId: id } : backgroundOf("image", id)) }}>
        {images.data.map(image => <div key={image.id} className="group relative">
          <RadioPrimitive.Root value={image.id} aria-label={image.label} nativeButton render={<button type="button" />}
            className={cn("block aspect-video w-full cursor-pointer overflow-hidden rounded-md border border-haku-divider bg-haku-raised outline-none", tileRing)}>
            <img alt="" src={backgroundImageUrl(image.id, { width: 640, height: 0 })} loading="lazy" className="size-full object-cover" />
          </RadioPrimitive.Root>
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
      </RadioGroup>}
    <input ref={file} type="file" accept={uploadTypes.join(",")} className="hidden" onChange={picked} />
    {problem && <Alert variant="error">{problem}</Alert>}
    {images.data?.length === 0 && !readOnly && <p className="text-xs text-haku-secondary">JPEG, PNG, WebP or AVIF, up to 20 MB.</p>}
  </div>
}

type Filter = NonNullable<Image["filter"]>
const filters: { id: Filter["preset"]; label: string; start: number; thumb: number; slider: string; colours?: boolean }[] = [
  { id: "paper", label: "Paper", start: 50, thumb: 90, slider: "Strength" },
  { id: "glass", label: "Fluted glass", start: 60, thumb: 95, slider: "Size" },
  { id: "halftone", label: "Halftone", start: 50, thumb: 150, slider: "Size", colours: true },
  { id: "dither", label: "Dither", start: 20, thumb: 10, slider: "Size", colours: true },
]
const filterColours = [{ value: "image", label: "Image" }, { value: "key", label: "Key colour" }] as const

/** SPIKE: the image drawn through each filter, and the chosen filter's one slider. */
function FilterOptions({ value, readOnly, onChange, onDraft, keyColor, appearance, wide }: {
  value: Image; readOnly?: boolean; onChange: (value: V1Background) => void; onDraft: (value: Image | null) => void
  keyColor: string; appearance: "light" | "dark"; wide?: boolean
}) {
  const { filter, ...plain } = value
  const chosen = filters.find(item => item.id === filter?.preset)
  const src = backgroundImageUrl(value.imageId, { width: 640, height: 0 })
  return <div className="grid gap-3">
    <span className="text-sm">Filter</span>
    <RadioGroup aria-label="Filter" value={filter?.preset ?? "none"} disabled={readOnly} className={cn("grid gap-2", wide ? "grid-cols-5" : "grid-cols-3")}
      onValueChange={id => {
        const next = filters.find(item => item.id === id)
        onChange(next ? { ...plain, filter: { preset: next.id, amount: next.start, colors: next.colours ? filter?.colors ?? "image" : "image" } } : plain)
      }}>
      {[{ id: "none", label: "None" } as const, ...filters].map(item => <RadioPrimitive.Root key={item.id} value={item.id} nativeButton render={<button type="button" />}
        className={cn("grid cursor-pointer gap-1.5 rounded-md border border-haku-divider p-1.5 text-start text-xs outline-none", tileRing)}>
        <span aria-hidden className="relative block aspect-video overflow-hidden rounded-sm">
          <BackdropImage src={src} fit="fill" focus={value.focus} dim={0} blur={0} keyColor={keyColor} appearance={appearance}
            filter={item.id === "none" ? undefined : { preset: item.id, amount: item.thumb, colors: item.colours ? filter?.colors ?? "image" : "image" }} />
        </span>
        <span className="truncate">{item.label}</span>
      </RadioPrimitive.Root>)}
    </RadioGroup>
    {filter && chosen && <>
      {chosen.colours && <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Colours</span>
        <ChoiceSegments aria-label="Filter colours" value={filter.colors} disabled={readOnly} size="sm" options={filterColours}
          onChange={colors => onChange({ ...value, filter: { ...filter, colors } })} />
      </div>}
      <Level label={chosen.slider} min={0} max={100} step={5} value={filter.amount} readOnly={readOnly} format={amount => `${amount}%`}
        onDraft={amount => onDraft(amount === null ? null : { ...value, filter: { ...filter, amount } })}
        onCommit={amount => onChange({ ...value, filter: { ...filter, amount } })} />
    </>}
  </div>
}

/** The chosen image with its focus point. A click moves the point kept in view when the image is cropped. */
function ImageFocus({ value, shown, readOnly, onChange, keyColor, appearance }: {
  keyColor: string; appearance: "light" | "dark"
  value: Image; shown: Image; readOnly?: boolean; onChange: (value: V1Background) => void
}) {
  function place(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    onChange({ ...value, focus: focusFromPoint(event.clientX - box.left, event.clientY - box.top, box.width, box.height) })
  }
  return <div className="grid gap-1.5">
    <button type="button" disabled={readOnly} onClick={place} aria-label="Set the focus point"
      className="relative block aspect-video w-full cursor-crosshair overflow-hidden rounded-md border border-haku-divider bg-black">
      <BackdropImage src={backgroundImageUrl(value.imageId, { width: 1280, height: 0 })} fit={value.fit} focus={value.focus} dim={shown.dim} blur={shown.blur} filter={shown.filter} keyColor={keyColor} appearance={appearance} />
      <span aria-hidden className="absolute size-4 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#0008]"
        style={{ left: `${value.focus.x * 100}%`, top: `${value.focus.y * 100}%` }} />
    </button>
    <p className="text-xs text-haku-secondary">Click to choose what stays in view.</p>
  </div>
}

function ShaderOptions({ value, keyColor, appearance, readOnly, onChange, rows }: {
  value: Shader; keyColor: string; appearance: "light" | "dark"; readOnly?: boolean; onChange: (value: V1Background) => void
  /** Draw as settings card rows: the presets four across, then Colours and Speed as follow-on rows. */
  rows?: boolean
}) {
  const ramp = keyRamp(keyColor, appearance)
  const colors = value.colors ?? ramp
  const presets = <RadioGroup aria-label="Shader" value={value.preset} disabled={readOnly} className={cn("grid gap-2", rows ? "grid-cols-4" : "grid-cols-2")}
      onValueChange={preset => { if (preset !== value.preset) onChange({ ...value, preset: preset as Shader["preset"] }) }}>
      {shaderPresets.map(preset => <RadioPrimitive.Root key={preset.id} value={preset.id} nativeButton render={<button type="button" />}
        className={cn("grid cursor-pointer gap-1.5 rounded-md border border-haku-divider p-1.5 text-start text-xs outline-none", tileRing)}>
        {/* A still picture of the real shader, recoloured toward the chosen colours: four live shaders beside the
            canvas would cost more than they show. */}
        <span aria-hidden className="relative block aspect-video overflow-hidden rounded-sm bg-cover bg-center"
          style={{ backgroundImage: `url(${shaderPictures[`${preset.id}-${appearance}`]})` }}>
          <span className="absolute inset-0 mix-blend-color" style={{ backgroundImage: shaderFallback(colors) }} />
        </span>
        {preset.label}
      </RadioPrimitive.Root>)}
    </RadioGroup>
  const pickColours = (picked: "key" | "custom") => {
    if (picked === "key" && value.colors) onChange({ ...value, colors: null })
    if (picked === "custom" && !value.colors) onChange({ ...value, colors: [...ramp] })
  }
  const colourChoice = <ChoiceSegments aria-label="Shader colours" value={value.colors ? "custom" : "key"} disabled={readOnly}
    options={colourOptions} onChange={pickColours} />
  const customColours = value.colors && <div className="flex gap-2.5">
    {value.colors.map((color, index) => <ColorInput key={index} label={`Shader colour ${index + 1}`} value={color} disabled={readOnly}
      onChange={next => onChange({ ...value, colors: value.colors!.map((item, at) => at === index ? next : item) })} />)}
  </div>
  const speed = (inline?: boolean) => <Level label="Speed" min={0} max={2} step={0.25} value={value.speed} readOnly={readOnly} inline={inline}
    format={speed => speed === 0 ? "Still" : `${speed}×`} onCommit={speed => onChange({ ...value, speed })} />

  if (rows) return <>
    <SettingsBlock>{presets}</SettingsBlock>
    <SettingsSubRow label="Colours">
      {colourChoice}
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
  </div>
}

import { chosenPhotoKind } from "@haku/contracts"
import type { LabelledPick, PhotoSelection } from "@haku/contracts"
import { AlbumIcon, Alert02Icon, Clock01Icon } from "@hugeicons/core-free-icons"
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { SettingsBlock, SettingsLinkRow, SettingsSelectRow, SettingsSubRow } from "@/components/haku/settings-card"
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { useIsOwner } from "@/session/session"
import { BackdropImage, type FilterInk } from "./backdrop-image"
import { describeBackground } from "./backgrounds"
import { CollectionPicker } from "./collection-picker"
import { FilterOptions } from "./filter-options"
import { Level } from "./level"
import { PhotoPicker } from "./photo-picker"
import { usePhotoPreview, usePhotoSources } from "./photo-data"
import { choosePhoto, intervalItems, missingLabels, orderItems, photosOf, previewPhotoUrl, samePick, type PhotosBackground, type Show } from "./photos"

const percent = (value: number) => `${value}%`

/**
 * What a Photos background shows and how it plays: rows of a settings card, or stacked fields in the page inspector.
 * Without a value it only offers the source and what to pick from it; picking some makes the background.
 */
export function PhotoOptions({ value, readOnly, onChange, ink, rows, widget }: {
  value: PhotosBackground | null; readOnly?: boolean; onChange: (value: PhotosBackground) => void; rows?: boolean
  /** What a filter is drawn with. Without it there is no filter to choose. */
  ink?: FilterInk
  /** For a Photos widget: the canvas shows its photo already, and it has no dim, blur or filter. */
  widget?: boolean
}) {
  const owner = useIsOwner()
  const sources = usePhotoSources()
  const preview = usePhotoPreview(value)
  // Another source, or its photos instead of its collections, holds here until something of it is picked, so the display never goes without photos in between.
  const [otherId, setOtherId] = useState<string | null>(null)
  const [otherShow, setOtherShow] = useState<Show | null>(null)
  const [picking, setPicking] = useState(false)
  // The background as a slider being dragged would leave it.
  const [draft, setDraft] = useState<PhotosBackground | null>(null)
  const block = (children: ReactNode) => rows ? <SettingsBlock>{children}</SettingsBlock> : children

  if (sources.isPending) return block(<p role="status" className="flex items-center gap-2 text-sm"><Spinner />Loading sources…</p>)
  if (sources.isError) return block(<Alert variant="error">{problemMessage(sources.error)}</Alert>)
  if (!sources.data.length) return block(<div className="grid justify-items-center gap-3 py-4 text-center text-sm">
    <StudioIcon icon={AlbumIcon} size={22} className="text-haku-secondary" />
    <p>{owner ? "No photo source" : "Ask an Owner to add a photo source"}</p>
    {owner && <Button variant="outline" size="sm" render={<Link to="/integrations/new" />}>Add integration</Button>}
  </div>)

  const sourceId = otherId ?? value?.source.integrationId ?? (sources.data.find(item => item.ready) ?? sources.data[0]!).integrationId
  const source = sources.data.find(item => item.integrationId === sourceId)
  const saved = value?.source.integrationId === sourceId ? value : null
  const shows: Show[] = source ? [
    ...source.picks.some(kind => kind !== chosenPhotoKind) ? ["collections" as const] : [], ...source.picks.includes(chosenPhotoKind) ? ["photos" as const] : [],
  ] : []
  const show = otherShow ?? saved?.source.show ?? shows[0] ?? "collections"
  const kept = saved?.source.show === show ? saved : null
  const noun = show === "photos" ? "Photos" : "Collections"
  const picks = kept?.source.picks ?? []
  // A single chosen photo never changes, so how photos follow each other has nothing to say.
  const still = show === "photos" && picks.length === 1
  const gone = kept ? preview.data?.missing ?? [] : []
  const left = picks.filter(pick => !gone.some(item => samePick(item, pick)))
  const deleted = missingLabels(picks, gone)
  const set = (change: Partial<PhotosBackground>) => { if (kept) onChange({ ...kept, ...change }) }

  const warnings = [
    source && !source.ready && <Alert key="offline" variant="warning"><StudioIcon icon={Alert02Icon} aria-hidden /><AlertTitle>{source.name} is offline</AlertTitle></Alert>,
    source?.ready && kept && preview.isError && <Alert key="problem" variant="warning"><StudioIcon icon={Alert02Icon} aria-hidden /><AlertTitle>{problemMessage(preview.error)}</AlertTitle></Alert>,
    deleted && <Alert key="deleted" variant="warning"><StudioIcon icon={Alert02Icon} aria-hidden /><AlertTitle>{deleted}</AlertTitle>
      {left.length > 0 && !readOnly && <AlertAction><Button variant="outline" size="sm" onClick={() => onChange(photosOf(sourceId, show, left, kept))}>Remove</Button></AlertAction>}
    </Alert>,
  ].filter(Boolean)
  const photo = kept && preview.data && choosePhoto(preview.data.photos, { width: 16, height: 9 }, kept.orientation)
  const shown = draft ?? kept
  const picture = kept && (preview.isPending || preview.data) && <div className="relative grid aspect-video w-full overflow-hidden rounded-md border border-haku-divider bg-haku-raised">
    {preview.isPending ? <Skeleton className="size-full rounded-none" />
      : photo ? <BackdropImage key={photo.image} src={previewPhotoUrl(photo.image, shown!)} fit="fill" focus={photo.focus} dim={shown!.dim} blur={shown!.filter ? 0 : shown!.blur}
          filter={shown!.filter} ink={ink} />
      : <p className="place-self-center text-sm text-haku-secondary">No photos</p>}
  </div>
  const filters = kept && ink && !widget && <FilterOptions value={kept} src={photo?.image} focus={photo?.focus} readOnly={readOnly} onChange={onChange} onDraft={setDraft} ink={ink} wide={rows} />
  const names = kept ? describeBackground(kept) : "Choose"
  const level = (label: string, key: "dim" | "blur", max: number) => kept && <Level inline label={label} min={0} max={max} step={5} value={kept[key]}
    readOnly={readOnly} className={rows ? "max-sm:w-48" : "w-full"} format={percent}
    onDraft={next => setDraft(next === null ? null : { ...kept, [key]: next })} onCommit={next => set({ [key]: next })} />
  const sourceItems = sources.data.map(item => ({ value: item.integrationId, label: item.name }))
  const fits = kept && <Switch aria-label="Prefer photos that fit" checked={kept.orientation === "match"} disabled={readOnly}
    onCheckedChange={match => set({ orientation: match ? "match" : "any" })} />
  const chooseSource = (id: string) => { setOtherId(id); setOtherShow(null) }
  const showOptions = shows.length > 1 && <ChoiceSegments aria-label="Show" size="sm" value={show} disabled={readOnly} onChange={setOtherShow}
    options={[{ value: "collections", label: "Collections" }, { value: "photos", label: "Photos" }]} />
  const popup = { open: picking, onOpenChange: setPicking, integrationId: sourceId, value: left, onDone: (chosen: LabelledPick[]) => {
    setPicking(false); setOtherId(null); setOtherShow(null); onChange(photosOf(sourceId, show, chosen, value))
  } }
  const picker = source && (show === "photos" ? <PhotoPicker key={sourceId} {...popup} search={source.search} thumbnails={kept ? preview.data?.chosen : undefined} />
    : <CollectionPicker key={sourceId} {...popup} />)

  if (rows) return <>
    <SettingsSelectRow label="Source" value={source ? sourceId : null} items={sourceItems} disabled={readOnly} onChange={chooseSource} />
    {showOptions && <SettingsSubRow label="Show">{showOptions}</SettingsSubRow>}
    {warnings.length > 0 && <SettingsBlock className="grid gap-2">{warnings}</SettingsBlock>}
    {source && (readOnly ? <SettingsSubRow label={noun}><span className="truncate text-haku-secondary">{names}</span></SettingsSubRow>
      : <SettingsLinkRow label={noun} value={names} onClick={() => setPicking(true)} />)}
    {picture && <SettingsBlock>{picture}</SettingsBlock>}
    {kept && !still && <>
      <SettingsSelectRow icon={Clock01Icon} label="Change every" value={kept.interval} items={intervalItems(kept.interval)} disabled={readOnly} onChange={interval => set({ interval })} />
      <SettingsSelectRow label="Order" value={kept.order} items={orderItems} disabled={readOnly} onChange={order => set({ order })} />
      <SettingsSubRow label="Prefer photos that fit">{fits}</SettingsSubRow>
    </>}
    {filters && <SettingsBlock>{filters}</SettingsBlock>}
    {kept && <>
      <SettingsSubRow label="Dim">{level("Dim", "dim", 80)}</SettingsSubRow>
      <SettingsSubRow label="Blur">{level("Blur", "blur", 100)}</SettingsSubRow>
    </>}
    {picker}
  </>

  return <div className="grid grid-cols-1 gap-4">
    <Pick label="Source" value={source ? sourceId : null} items={sourceItems} disabled={readOnly} onChange={chooseSource} />
    {showOptions && <div className="flex items-center justify-between gap-3"><span className="text-sm text-haku-secondary">Show</span>{showOptions}</div>}
    {warnings}
    {!widget && picture}
    {source && <Button variant="outline" size="sm" className="justify-between" disabled={readOnly} aria-label={`${noun}: ${names}`} onClick={() => setPicking(true)}>
      <span className="truncate">{kept ? names : noun}</span><span className="text-haku-secondary">{kept ? "Change…" : "Choose…"}</span>
    </Button>}
    {kept && !still && <>
      <Pick label="Change every" value={kept.interval} items={intervalItems(kept.interval)} disabled={readOnly} onChange={interval => set({ interval })} />
      <Pick label="Order" value={kept.order} items={orderItems} disabled={readOnly} onChange={order => set({ order })} />
      <div className="flex items-center justify-between gap-3 text-sm"><span>Prefer photos that fit</span>{fits}</div>
    </>}
    {filters}
    {kept && !widget && <>
      <div className="flex items-center gap-3 text-sm"><span className="w-10 shrink-0">Dim</span>{level("Dim", "dim", 80)}</div>
      <div className="flex items-center gap-3 text-sm"><span className="w-10 shrink-0">Blur</span>{level("Blur", "blur", 100)}</div>
    </>}
    {picker}
  </div>
}

/** A Photos widget's photos (HAK-548), chosen and played as a Photos background's are. */
export function WidgetPhotos({ value, onChange }: { value: PhotoSelection | null; onChange: (value: PhotoSelection) => void }) {
  return <PhotoOptions widget value={value && { type: "photos", dim: 0, blur: 0, ...value }}
    onChange={({ type: _type, dim: _dim, blur: _blur, ...selection }) => onChange(selection)} />
}

/** A label and its menu, as the inspector lines them up. */
function Pick<T extends string | number>({ label, value, items, disabled, onChange }: {
  label: string; value: T | null; items: readonly { value: T; label: string }[]; disabled?: boolean; onChange: (value: T) => void
}) {
  return <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
    <span className="text-sm text-haku-secondary">{label}</span>
    <Select items={items as { value: T; label: string }[]} value={value} disabled={disabled} onValueChange={next => { if (next !== null && next !== value) onChange(next as T) }}>
      <SelectTrigger aria-label={label} size="sm"><SelectValue placeholder="Choose" /></SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>{items.map(item => <SelectItem key={String(item.value)} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
    </Select>
  </div>
}

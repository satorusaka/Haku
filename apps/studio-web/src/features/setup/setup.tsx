import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Add01Icon, ArrowLeft02Icon, ArrowRight02Icon, Calendar03Icon, CheckmarkCircle02Icon, Clock01Icon, DashboardSquare01Icon, File01Icon,
  PlugSocketIcon, PuzzleIcon, Tv02Icon, UserAdd01Icon,
} from "@hugeicons/core-free-icons"
import { formatDisplayRequestCode, referenceProfile, type V1Configuration, type V1DisplayRequest } from "@haku/contracts"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router"
import { kioskUrl, studioApi, type Display, type IntegrationProvider } from "@/api/client"
import { fieldIssues, problemMessage } from "@/api/errors"
import { fallbackPollMs, keys, useAuthState, useDisplayRequests, useDisplaySettings, useFleet, useHousehold, useHouseholdDefaults } from "@/api/queries"
import { spaceValuesKey, useWatchSpaceValues } from "@/api/studio-stream"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { AuthMessage } from "@/features/auth/auth-gate"
import { editorStyle } from "@/features/displays/display-settings"
import { HouseholdDialog } from "@/features/displays/household-dialog"
import { screenSize } from "@/features/displays/screen-labels"
import { StudioSpaceContext } from "@/features/editor/catalog"
import { firstScreen } from "@/features/editor/screen"
import { useWidgetCatalog } from "@/features/editor/use-widget-catalog"
import { Connect } from "@/features/integrations/add-integration"
import { clearSignInDraft, readSignInDraft, readSignInReturn, signInOutcome, withoutSignInReturn } from "@/features/integrations/address-sign-in"
import { integrationKeys, useIntegrationResources, useIntegrations, useProviders } from "@/features/integrations/data"
import { ProviderIcon } from "@/features/integrations/provider-icon"
import { SignInRow } from "@/features/integrations/sign-in-row"
import { SettingsForm } from "@/features/settings/household-settings"
import { useSession } from "@/session/session"
import { useMediaQuery } from "@/shell/use-media-query"
import { AccountStep } from "./account-step"
import { CalendarRow, isCalendar, SkippedCalendarRow } from "./calendar-row"
import { SetupLayout, SetupRow, setupCard, setupSteps, type SetupStep } from "./setup-layout"
import { plannedHome, starterConfiguration, type Sources, type Starter, type Tile } from "./starters"
import { setupLook, WaitingScreen, Wall } from "./wall"
import { isWeather, WeatherRow } from "./weather-row"

// Guided first-time setup (P-HAK-13, doc 02). Every step saves through the routes its normal page uses, so leaving
// halfway loses nothing; the server only remembers that setup is over.

const stepKey = (accountId: string) => `haku.setup.${accountId}`
function readStep(accountId: string): SetupStep | null {
  try { return setupSteps.find(step => step === localStorage.getItem(stepKey(accountId))) ?? null } catch { return null }
}
function keepStep(accountId: string, step: SetupStep) {
  try { localStorage.setItem(stepKey(accountId), step) } catch { /* Private browsing: setup resumes from what the server has. */ }
}
const further = (a: SetupStep, b: SetupStep) => setupSteps.indexOf(a) >= setupSteps.indexOf(b) ? a : b

/** /setup: the first account when there is none, else the step the Owner was on. */
export function SetupEntry() {
  const auth = useAuthState()
  if (auth.isPending) return <AuthMessage title="Loading Studio"><Spinner /></AuthMessage>
  if (auth.isError) return <AuthMessage title="Couldn’t reach Haku">
    <p>{problemMessage(auth.error)}</p>
    <Button variant="outline" onClick={() => void auth.refetch()}>Try again</Button>
  </AuthMessage>
  if (auth.data.bootstrapRequired) return <AccountStep oidcAvailable={auth.data.oidcAvailable} />
  return <Navigate to={"/setup/resume" + window.location.search} replace />
}

/** /setup/:step for the signed-in Owner. */
export default function Setup() {
  const auth = useAuthState()
  // Decided once: the step that ends setup also picks the page to leave for.
  const [open] = useState(auth.data?.setupOpen)
  return open ? <Steps /> : <Navigate to="/overview" replace />
}

function Steps() {
  const { step: asked } = useParams()
  const [params] = useSearchParams()
  const { account } = useSession()
  const fleet = useFleet()
  const integrations = useIntegrations()
  const providers = useProviders()
  // The first display is the one being set up; more are added once setup is over.
  const display = [...fleet.displays].sort((a, b) => Number(Boolean(b.activeRevisionId)) - Number(Boolean(a.activeRevisionId)))[0]
  const step = setupSteps.find((item): item is Exclude<SetupStep, "account"> => item === asked && item !== "account")
  const known = !fleet.pending && !integrations.isPending && !providers.isPending
  // Setup connects Weather by itself, so on its own it only says the Owner got to that step.
  const weather = providers.data?.find(isWeather)
  const connected = integrations.data?.map(item => item.extensionId && item.extensionId === weather?.extensionId ? "connect" as const : "screen" as const) ?? []
  const reached: SetupStep = display?.activeRevisionId ? "done" : display ? "page" : connected.reduce<SetupStep>(further, "household")
  useEffect(() => { if (step && known) keepStep(account.id, step) }, [step, known, account.id])

  if (fleet.error) return <AuthMessage title="Couldn’t load setup">
    <p>{problemMessage(fleet.error)}</p>
    <Button variant="outline" onClick={() => void fleet.refetch()}>Try again</Button>
  </AuthMessage>
  if (!known) return <AuthMessage title="Loading setup"><Spinner /></AuthMessage>
  // The editor has just published: the list of displays catches up first.
  if (step === "done" && !display?.activeRevisionId && fleet.fetching) return <AuthMessage title="Loading setup"><Spinner /></AuthMessage>
  // Back from an integration's sign-in page.
  if (!step) return <Navigate replace to={params.has("signIn") ? `/setup/connect?${params}` : `/setup/${further(reached, display?.activeRevisionId ? "done" : beforePage(readStep(account.id), display))}`} />
  if ((step === "page" && !display) || (step === "done" && !display?.activeRevisionId)) return <Navigate replace to={`/setup/${display ? "page" : "screen"}`} />
  return <Step step={step} display={display} spaceId={display?.spaceId ?? fleet.spaces[0]?.id} />
}

/** A step kept in this browser counts only as far as the server's displays allow. */
const beforePage = (kept: SetupStep | null, display: Display | undefined): SetupStep =>
  !kept ? "household" : display ? (kept === "done" ? "page" : kept) : (kept === "done" || kept === "page" ? "screen" : kept)

type StepProps = {
  display: Display | undefined; spaceId: string | undefined; sources: Sources | undefined
  go: (step: SetupStep) => void
  /** Ends setup and opens a page of Studio. */
  leave: (to?: string) => void
  frame: (parts: { title: string; note: string; actions: ReactNode; children: ReactNode; tiles?: Tile[]; screen?: ReactNode }) => ReactNode
}

function Step({ step, display, spaceId }: { step: Exclude<SetupStep, "account">; display: Display | undefined; spaceId: string | undefined }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const { catalog } = useWidgetCatalog()
  const household = useHouseholdDefaults()
  const resources = useQuery({
    queryKey: spaceValuesKey(spaceId ?? ""), queryFn: ({ signal }) => studioApi.spaceResourceValues(spaceId!, signal),
    enabled: Boolean(spaceId), refetchInterval: fallbackPollMs,
  })
  useWatchSpaceValues([spaceId])
  const draft = useQuery({ queryKey: keys.draft(display?.id ?? ""), queryFn: ({ signal }) => studioApi.draft(display!.id, signal), enabled: Boolean(display) })
  const settings = useDisplaySettings(display?.id ?? "", Boolean(display))
  const sources = useMemo<Sources | undefined>(() => catalog && resources.data && !household.isPending
    ? { catalog, resources: resources.data, household: household.data?.resolved } : undefined, [catalog, resources.data, household.isPending, household.data])
  const configuration = draft.data?.configuration
  const profile = configuration?.profiles[configuration.defaultOrientation] ?? referenceProfile
  const planned = useMemo(() => sources ? plannedHome(profile.widthCssPx >= profile.heightCssPx ? "landscape" : "portrait", sources) : [], [sources, profile])
  const finish = useMutation({
    mutationFn: (_to: string) => studioApi.finishSetup(),
    onSuccess: (_, to) => {
      // Leave first: once setup is over its page only leads to Overview.
      navigate(to, { replace: true })
      client.setQueryData<Awaited<ReturnType<typeof studioApi.authState>>>(keys.auth, current => current && { ...current, setupOpen: false })
    },
  })
  const leave = (to = "/overview") => { if (!finish.isPending) finish.mutate(to) }
  const go = (next: SetupStep) => navigate(`/setup/${next}`)
  const frame: StepProps["frame"] = ({ title, note, actions, children, tiles = planned, screen }) => {
    // The template's cells, until the starter on the page step brings its own grid.
    const template = profile.widthCssPx >= profile.heightCssPx ? referenceProfile : { ...referenceProfile, cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800 }
    const look = settings.data && step !== "screen" ? { style: editorStyle(settings.data), background: settings.data.settings.background } : undefined
    return <SetupLayout step={step} title={title} note={note} actions={actions} onSkip={step === "done" ? undefined : () => leave()}
      screen={screen ?? <Wall profile={template} resources={resources.data ?? []} tiles={withIds(tiles)} look={look} />}>
      {finish.isError && <Alert variant="error">{problemMessage(finish.error)}</Alert>}
      {children}
    </SetupLayout>
  }
  const Body = bodies[step]
  return <StudioSpaceContext.Provider value={spaceId}><Body key={step} {...{ display, spaceId, sources, go, leave, frame }} /></StudioSpaceContext.Provider>
}

/** Tiles keep their identity by place, so only what changed animates in. */
const withIds = (tiles: Tile[]) => tiles.map((tile, index) => ({ ...tile, id: `tile-${index}` }))
/** What the home page of a draft or publication shows. */
function homeTiles(configuration: V1Configuration | undefined, sources: Sources | undefined) {
  const page = configuration?.pages.find(item => item.id === configuration.homePageId) ?? configuration?.pages[0]
  const layout = page?.layouts[configuration!.defaultOrientation]
  if (!sources || layout?.type !== "grid") return []
  return layout.placements.flatMap(({ instanceId, col, row, cols, rows }) => {
    const widget = page!.widgets.find(item => item.id === instanceId)
    const entry = widget && sources.catalog.get(widget.definitionId)
    return widget && entry ? [{ id: widget.id, at: [col, row, cols, rows] as Tile["at"], title: entry.title, entry, widget }] : []
  })
}
const Back = ({ onClick }: { onClick: () => void }) => <Button variant="outline" className="me-auto" onClick={onClick}><StudioIcon icon={ArrowLeft02Icon} />Back</Button>
const Tick = () => <StudioIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-haku-positive" />
const Next = ({ children, quiet, ...props }: { children: ReactNode; quiet?: boolean; onClick?: () => void; loading?: boolean; disabled?: boolean; type?: "submit"; form?: string }) =>
  <Button {...props} className="ms-auto" variant={quiet ? "outline" : "jade"}>{children}<StudioIcon icon={ArrowRight02Icon} /></Button>

// ── Household ──────────────────────────────────────────────────────────────────────────────────────────────────────

function HouseholdStep({ go, frame }: StepProps) {
  const household = useHousehold()
  const [locating, setLocating] = useState(false)
  return frame({
    title: "Where is home?", note: "We guessed from your browser. Every screen follows this.",
    actions: <Next onClick={() => go("connect")}>Looks right</Next>,
    children: <>
      {household.isPending ? <p role="status" className="flex items-center gap-2 text-sm text-haku-secondary"><Spinner />Loading…</p>
        : household.isError ? <Alert variant="error">{problemMessage(household.error)}</Alert>
        : <SettingsForm household={household.data} onLocation={() => setLocating(true)} />}
      <HouseholdDialog household={household.data} open={locating} onOpenChange={setLocating} />
    </>,
  })
}

// ── Integrations ───────────────────────────────────────────────────────────────────────────────────────────────────

function ConnectStep({ sources, go, frame }: StepProps) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const phone = useMediaQuery("(width < 768px)")
  const providers = useProviders()
  const integrations = useIntegrations()
  const household = useHousehold()
  const [locating, setLocating] = useState(false)
  const [params, setParams] = useSearchParams()
  const [picked, setPicked] = useState<IntegrationProvider | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  // Back from a provider's sign-in page: a new connection that wasn't added reopens its form as it was.
  const [returned, setReturned] = useState(() => {
    const outcome = readSignInReturn(params)
    return outcome && outcome.code !== "signed-in" ? { outcome, draft: readSignInDraft() } : null
  })
  useEffect(() => {
    if (!params.has("signIn")) return
    clearSignInDraft()
    void client.invalidateQueries({ queryKey: integrationKeys.providers })
    setParams(withoutSignInReturn(params), { replace: true })
  }, [params, setParams, client])
  const from = returned?.draft && !returned.draft.integrationId ? providers.data?.find(item => item.signsInAtAddress && item.id === returned.draft!.provider) : undefined
  useEffect(() => { if (from) { setPicked(from); setOpen(true) } }, [from])

  const connections = integrations.data ?? []
  const weather = providers.data?.find(isWeather)
  const calendar = providers.data?.find(isCalendar)
  return frame({
    title: "What should Haku show?", note: "Add more any time.",
    actions: <><Back onClick={() => go("household")} /><Next onClick={() => go("screen")}>Continue</Next></>,
    children: <>
      {returned && !from && <Alert variant="error">{signInOutcome(returned.outcome, "the service").text}</Alert>}
      {providers.isPending ? <p role="status" className="flex items-center gap-2 text-sm text-haku-secondary"><Spinner />Loading integrations…</p>
        : providers.isError ? <Alert variant="error">{problemMessage(providers.error)}
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void providers.refetch()}>Try again</Button></Alert>
        : <div className={setupCard}>
          {weather && sources && household.isSuccess && integrations.isSuccess && <WeatherRow provider={weather}
            connection={connections.find(item => item.extensionId === weather.extensionId)} resources={sources.resources}
            located={Boolean(household.data.location)} hasWeather={Boolean(sources.household?.weather)} onLocate={() => setLocating(true)} />}
          {calendar && integrations.isSuccess && <CalendarRow provider={calendar} phone={phone}
            connection={connections.find(item => item.extensionId === calendar.extensionId)} />}
          {providers.data.filter(provider => provider !== weather && provider !== calendar).map(provider => {
            const mine = connections.filter(item => item.kind === provider.kind && (item.extensionId ?? null) === provider.extensionId)
            return <div key={provider.id}>
              <SetupRow icon={<ProviderIcon provider={provider} />} title={provider.title}
                note={mine[0] ? <Found integration={mine[0].id} status={mine[0].status} /> : provider.builtIn && provider.signsInAtAddress ? "Lights, climate and media" : provider.description}>
                {mine.length ? <Tick /> : <Button variant="outline" size="sm" aria-label={`Connect ${provider.title}`}
                  onClick={event => { trigger.current = event.currentTarget; setPicked(provider); setOpen(true) }}>Connect</Button>}
              </SetupRow>
              {mine[0]?.kind === "extension" && !provider.signsInAtAddress && <SignInRow integration={mine[0]} />}
            </div>
          })}
          <SetupRow icon={<StudioIcon icon={PuzzleIcon} />} title="Something else" note="Install an extension">
            <Button variant="outline" size="sm" onClick={() => navigate("/extensions")}>Browse</Button>
          </SetupRow>
        </div>}
      <HouseholdDialog household={household.data} open={locating} onOpenChange={setLocating} />
      {picked && <Connect key={picked.id} provider={picked} phone={phone} open={open} onOpenChange={setOpen} finalFocus={() => trigger.current}
        returned={from && returned ? { outcome: signInOutcome(returned.outcome, picked.title).text, draft: returned.draft } : undefined}
        onAdded={() => setOpen(false)} onDismissed={() => { setPicked(null); setReturned(null) }} />}
    </>,
  })
}

/** "23 devices and sensors found", counting up while a new connection reads them. */
function Found({ integration, status }: { integration: string; status: string }) {
  const resources = useIntegrationResources(integration)
  const count = resources.data?.filter(item => item.availability !== "retired").length ?? 0
  if (status === "offline" || status === "invalidCredentials" || status === "incompatible") return <>Not connected. Check it in Integrations.</>
  return <span role="status">{count ? `${count} ${count === 1 ? "thing" : "things"} found` : "Looking around…"}</span>
}

// ── Screen ─────────────────────────────────────────────────────────────────────────────────────────────────────────

function ScreenStep({ display, spaceId, go, frame }: StepProps) {
  const client = useQueryClient()
  const requests = useDisplayRequests(!display)
  const waiting = requests.data?.items ?? []
  const [chosen, setChosen] = useState<string | null>(null)
  const [without, setWithout] = useState(false)
  const [shape, setShape] = useState<"landscape" | "portrait">("landscape")
  const [name, setName] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const request = waiting.find(item => item.id === chosen)
  const add = useMutation({
    mutationFn: async (screen: V1DisplayRequest | null) => {
      let id: string
      if (screen) id = (await studioApi.approveDisplayRequest({ code: screen.code, target: { kind: "new", name: name.trim(), spaceId: spaceId! } })).displayId
      else {
        id = (await studioApi.createDisplay(spaceId!, name.trim())).id
        const draft = await studioApi.draft(id)
        const { widthCssPx, heightCssPx } = referenceProfile
        const sized = firstScreen(draft.configuration, shape === "landscape" ? { widthCssPx, heightCssPx } : { widthCssPx: heightCssPx, heightCssPx: widthCssPx })
        if (sized) await studioApi.saveDraft(id, draft.version, sized, draft.parking ?? [])
      }
      // The look is a nicety: a display that keeps its plain default is still set up.
      await studioApi.displaySettings(id).then(current => studioApi.saveDisplaySettings(id, current.version, { ...current.settings, ...setupLook })).catch(() => undefined)
      await Promise.all([client.invalidateQueries({ queryKey: keys.spaces }), client.invalidateQueries({ queryKey: keys.displayRequests }), client.invalidateQueries({ queryKey: keys.notifications })])
    },
    onSuccess: () => go("page"),
  })
  const nameError = fieldIssues(add.error).name ?? (submitted && !name.trim() ? "Enter a name." : undefined)
  function submit() {
    if (add.isPending) return
    setSubmitted(true)
    if (!name.trim() || !spaceId) return input.current?.focus()
    add.mutate(without ? null : request!)
  }
  useEffect(() => { if (request || without) input.current?.focus() }, [request, without])

  if (display) return frame({
    title: `${display.name} is ready`, note: "You can add more screens later.",
    actions: <><Back onClick={() => go("connect")} /><Next onClick={() => go("page")}>Continue</Next></>,
    children: <div className={setupCard}><SetupRow icon={<StudioIcon icon={Tv02Icon} />} title={display.name} note={display.lastSeenAt ? "Paired" : "No screen paired yet"}><Tick /></SetupRow></div>,
  })
  const ready = Boolean(request) || without
  return frame({
    title: "Add your first screen", note: "A tablet, a Pi, or any browser on your network.",
    screen: without ? <Wall profile={shape === "landscape" ? referenceProfile : { ...referenceProfile, cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800 }}><span /></Wall>
      : <Wall><WaitingScreen request={request ?? waiting[0]} /></Wall>,
    actions: <><Back onClick={() => go("connect")} /><Next onClick={submit} loading={add.isPending} disabled={!ready}>{without ? "Create display" : "Add screen"}</Next></>,
    children: <form className="grid gap-5" noValidate onSubmit={event => { event.preventDefault(); if (ready) submit() }}>
      {add.isError && !nameError && <Alert variant="error">{problemMessage(add.error, "create-display")}</Alert>}
      {without ? <Field><FieldLabel>Shape</FieldLabel>
        <ChoiceSegments aria-label="Shape" value={shape} onChange={setShape} className="w-full" itemClassName="flex-1"
          options={[{ value: "landscape", label: "Landscape" }, { value: "portrait", label: "Portrait" }]} />
      </Field> : <>
        <div className="grid gap-2">
          <p className="text-sm">On the screen, open</p>
          <p className="rounded-xl border border-haku-divider bg-haku-raised px-4 py-3 font-mono text-base break-all select-all">{kioskUrl()}</p>
        </div>
        <div className="grid gap-2">
          {waiting.length > 0 && <p className="text-sm">Pick the code your screen shows</p>}
          <div className={setupCard} aria-live="polite">
            {!waiting.length ? <SetupRow icon={<Spinner />} title="Waiting for a screen…" />
              : waiting.map(item => <SetupRow key={item.id} icon={<StudioIcon icon={Tv02Icon} />} title={<span className="font-mono">{formatDisplayRequestCode(item.code)}</span>}
                note={`${screenSize(item.screen)} · ${item.client.browser} on ${item.client.os}`}>
                {item.id === chosen ? <Tick /> : <Button variant="outline" size="sm" aria-label={`${formatDisplayRequestCode(item.code)} is mine`} onClick={() => { setChosen(item.id); add.reset() }}>That’s mine</Button>}
              </SetupRow>)}
          </div>
        </div>
        {requests.isError && <Alert variant="error">{problemMessage(requests.error)}</Alert>}
      </>}
      {ready && <Field invalid={Boolean(nameError)}>
        <FieldLabel>Name</FieldLabel>
        <Input ref={input} value={name} maxLength={120} placeholder="Kitchen" onChange={event => { setName(event.target.value); if (add.isError) add.reset() }} />
        {nameError && <FieldError match>{nameError}</FieldError>}
      </Field>}
      <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" onClick={() => { setWithout(!without); setChosen(null); setSubmitted(false); add.reset() }}>
        {without ? "Pair a screen instead" : "I don’t have a screen yet"}</Button>
    </form>,
  })
}

// ── First page ─────────────────────────────────────────────────────────────────────────────────────────────────────

const starters: { value: Starter; label: string; note: string; icon: StudioGlyph }[] = [
  { value: "home", label: "Home", note: "A bit of everything", icon: DashboardSquare01Icon },
  { value: "calendar", label: "Calendar", note: "Month and what’s next", icon: Calendar03Icon },
  { value: "clock", label: "Clock", note: "Big and quiet", icon: Clock01Icon },
  { value: "blank", label: "Blank", note: "Start from nothing", icon: Add01Icon },
]

function PageStep({ display: found, sources, go, frame }: StepProps) {
  const display = found!
  const client = useQueryClient()
  const navigate = useNavigate()
  // The editor needs a desktop's room; a phone publishes the starter as it is.
  const roomy = useMediaQuery("(width >= 1024px)")
  const integrations = useIntegrations()
  const draft = useQuery({ queryKey: keys.draft(display.id), queryFn: ({ signal }) => studioApi.draft(display.id, signal) })
  const settings = useDisplaySettings(display.id)
  const begun = draft.data?.configuration.pages.some(page => page.widgets.length) ?? false
  const [picked, setPicked] = useState<Starter | "mine" | null>(null)
  const starter = picked ?? (begun ? "mine" : integrations.data?.length ? "home" : "clock")
  const current = draft.data?.configuration
  // Built once per choice, so what is previewed is exactly what gets saved.
  const configuration = useMemo(() => !current || !sources ? undefined : starter === "mine" ? current : starterConfiguration(current, starter, sources), [current, sources, starter])
  const save = useMutation({
    mutationFn: async () => {
      let saved = draft.data!
      if (starter !== "mine") {
        saved = await studioApi.saveDraft(display.id, saved.version, configuration!, [])
        client.setQueryData(keys.draft(display.id), saved)
      }
      if (roomy) return
      await studioApi.publish(display.id, saved.version, saved.activeRevisionId)
      await client.invalidateQueries({ queryKey: keys.spaces })
      void client.invalidateQueries({ queryKey: keys.display(display.id) })
    },
    onSuccess: () => roomy ? navigate(`/displays/${display.id}/editor?setup`) : go("done"),
    onError: () => void draft.refetch(),
  })
  const profile = configuration?.profiles[configuration.defaultOrientation]
  const tiles = homeTiles(configuration, sources)
  const options = begun ? [{ value: "mine" as const, label: "Your page", note: "Keep what you made", icon: File01Icon }, ...starters] : starters
  return frame({
    title: "Pick a first page", note: "You can change all of it later.",
    screen: <Wall profile={profile} tiles={tiles} resources={sources?.resources}
      look={settings.data && { style: editorStyle(settings.data), background: settings.data.settings.background }} />,
    actions: <><Back onClick={() => go("screen")} /><Next loading={save.isPending} disabled={!configuration} onClick={() => save.mutate()}>
      {roomy ? "Open in the editor" : `Publish to ${display.name}`}</Next></>,
    children: <>
      {(save.error ?? draft.error) && <Alert variant="error">{fieldIssues(save.error).configuration ?? problemMessage(save.error ?? draft.error)}</Alert>}
      <div role="radiogroup" aria-label="First page" className="grid grid-cols-2 gap-3">
        {options.map(item => <label key={item.value}
          className="relative grid cursor-pointer gap-3 rounded-xl border border-haku-divider-subtle bg-card p-3.5 text-left text-sm transition-colors hover:bg-accent has-checked:border-haku-primary has-checked:ring-1 has-checked:ring-haku-primary has-focus-visible:ring-2 has-focus-visible:ring-ring">
          <input type="radio" name="starter" className="sr-only" checked={starter === item.value} onChange={() => { setPicked(item.value); save.reset() }} />
          <StudioIcon icon={item.icon} className="text-haku-secondary" />
          <span><span className="block">{item.label}</span><span className="block text-xs text-haku-secondary">{item.note}</span></span>
        </label>)}
      </div>
    </>,
  })
}

// ── Done ───────────────────────────────────────────────────────────────────────────────────────────────────────────

function DoneStep({ display: found, sources, leave, frame }: StepProps) {
  const phone = useMediaQuery("(width < 768px)")
  const display = found!
  const integrations = useIntegrations()
  const weather = useProviders().data?.find(isWeather)
  const others = integrations.data?.some(item => !weather || item.extensionId !== weather.extensionId)
  const settings = useDisplaySettings(display.id)
  const revision = useQuery({
    queryKey: keys.configuration(display.id, display.activeRevisionId),
    queryFn: async ({ signal }) => {
      const published = await studioApi.revision(display.id, display.activeRevisionId!, signal)
      return { source: "published" as const, configuration: published.configuration, publishedAt: published.publishedAt }
    },
  })
  const configuration = revision.data?.configuration
  const orientation = configuration?.defaultOrientation ?? "landscape"
  const tiles = homeTiles(configuration, sources)
  const paired = Boolean(display.lastSeenAt)
  const rows: { icon: StudioGlyph; title: string; note: string; action: string; to: string }[] = [
    ...paired ? [] : [{ icon: Tv02Icon, title: "Pair a screen", note: `Open ${kioskUrl().replace(/^https?:\/\//, "")} on it`, action: "Pair", to: `/displays/${display.id}` }],
    ...others ? [] : [{ icon: PlugSocketIcon, title: "Connect an integration", note: "You skipped this", action: "Connect", to: "/integrations/new" }],
    ...paired ? [{ icon: Tv02Icon, title: "Add another screen", note: `Open ${kioskUrl().replace(/^https?:\/\//, "")} on it`, action: "Add", to: "/displays/add" }] : [],
    { icon: UserAdd01Icon, title: "Invite someone", note: "They can edit pages too", action: "Invite", to: "/people" },
    { icon: PuzzleIcon, title: "Find more widgets", note: "In Extensions", action: "Browse", to: "/extensions" },
  ]
  return frame({
    title: paired ? `${display.name} is live` : `${display.name} is published`, note: paired ? "Changes you publish show up right away." : "It shows up as soon as you pair a screen.",
    screen: <Wall profile={configuration?.profiles[orientation]} tiles={tiles} resources={sources?.resources}
      look={settings.data && { style: editorStyle(settings.data), background: settings.data.settings.background }} />,
    actions: <Next onClick={() => leave()}>Go to Overview</Next>,
    children: <div className={setupCard}>
      <SkippedCalendarRow phone={phone} />
      {rows.map(row => <SetupRow key={row.title} icon={<StudioIcon icon={row.icon} />} title={row.title} note={row.note}>
        <Button variant="outline" size="sm" aria-label={row.title} onClick={() => leave(row.to)}>{row.action}</Button>
      </SetupRow>)}
    </div>,
  })
}

const bodies = { household: HouseholdStep, connect: ConnectStep, screen: ScreenStep, page: PageStep, done: DoneStep }

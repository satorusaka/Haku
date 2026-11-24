import { computed, defineComponent, h, onMounted, ref } from 'vue'
import type { PropType } from 'vue'
import { api, errorMessage, RequestError } from '@haku/browser'
import { builtinLight, draftConfigSchema, fieldIssues, gridProfileSchema, overlaps, referenceProfile } from '@haku/contracts'
import type { DisplayDraft, DisplaySummary, DraftConfig, DraftPage, FieldIssue, GridProfile, Orientation, Placement, PowerIntent, Resource, WidgetState } from '@haku/contracts'
import { CanvasFit, GridPage } from '@haku/renderer'
import { authoringV1, studioDraftFromV1 } from './authoringV1.ts'
import type { AuthoringResource } from './authoringV1.ts'
import { alert, badge, button, field, Modal, status, textInput } from './ui.ts'

const profiles: [keyof GridProfile, string][] = [
  ['widthCssPx', 'Width (CSS px)'], ['heightCssPx', 'Height (CSS px)'], ['cols', 'Columns'], ['rows', 'Rows'],
  ['paddingCssPx', 'Padding (CSS px)'], ['gapCssPx', 'Gap (CSS px)'],
]
const emptyLayout = () => ({ type: 'grid' as const, placements: [] as Placement[] })
const select = (value: string, options: [string, string][], change: (value: string) => void) => h('select', {
  value, onChange: (event: Event) => change((event.target as HTMLSelectElement).value),
}, options.map(([id, label]) => h('option', { value: id }, label)))

function placementProblem(p: Placement, profile: GridProfile, others: Placement[]) {
  if (!Number.isInteger(p.col) || !Number.isInteger(p.row) || p.col < 0 || p.row < 0
    || p.col + p.cols > profile.cols || p.row + p.rows > profile.rows) return 'The widget does not fit at that position.'
  if (others.some((other) => other.instanceId !== p.instanceId && overlaps(p, other))) return 'This position overlaps another widget.'
  return ''
}

type PairLink = { launchUrl: string; url: string; expiresAt: string; qrSvg?: string }
type CatalogResource = Resource & Partial<Pick<AuthoringResource, 'allowDeviceControl' | 'availability'>>
type Publication = { display: { revisionId: string; config: DraftConfig } | null; grants: string[] }

export const DisplayEditor = defineComponent({
  props: {
    display: { type: Object as PropType<DisplaySummary>, required: true },
    displays: { type: Array as PropType<DisplaySummary[]>, required: true },
    spaceId: String,
    canManage: { type: Boolean, default: true },
  },
  emits: ['back', 'updated'],
  setup(props, { emit }) {
    const path = `/studio/displays/${props.display.id}`
    const draft = ref<DisplayDraft>()
    const signature = ref('')
    const published = ref<Publication>()
    const resources = ref<CatalogResource[]>([])
    const pageId = ref('')
    const widgetId = ref('')
    const orientation = ref<Orientation>('landscape')
    const col = ref(0)
    const row = ref(0)
    const copyTo = ref('')
    const busy = ref(false)
    const error = ref('')
    const notice = ref('')
    const issues = ref<FieldIssue[]>([])
    const pairLink = ref<PairLink>()
    const activePairing = ref<string>()
    const confirmRevoke = ref<string>()
    const simulated = ref<Record<string, boolean>>({})
    const config = computed(() => draft.value?.config)
    const dirty = computed(() => !!config.value && JSON.stringify(config.value) !== signature.value)
    const page = computed(() => config.value?.pages.find(({ id }) => id === pageId.value))
    const widgets = computed(() => page.value?.widgets ?? [])
    const widget = computed(() => widgets.value.find(({ id }) => id === widgetId.value))
    const profile = computed(() => config.value?.profiles[orientation.value])
    const layout = computed(() => page.value?.layouts[orientation.value])
    const launchUrl = `${location.origin}/display/${props.display.id}`
    const usesV1 = Boolean(props.spaceId)
    const pairingId = computed(() => usesV1 ? activePairing.value : props.display.pairingId)
    let lightDefinitionId = ''

    async function run(work: () => Promise<void>) {
      if (busy.value) return
      busy.value = true
      error.value = ''; notice.value = ''; issues.value = []
      try { await work() } catch (cause) {
        error.value = errorMessage(cause)
        if (cause instanceof RequestError) issues.value = cause.problem.issues ?? []
      } finally { busy.value = false }
    }
    function selectWidget(id: string) {
      widgetId.value = id
      const saved = layout.value?.placements.find(({ instanceId }) => instanceId === id)
      col.value = saved?.col ?? 0
      row.value = saved?.row ?? 0
    }
    function selectPage(id: string) {
      pageId.value = id
      selectWidget(page.value?.widgets[0]?.id ?? '')
    }
    async function readPublication(revisionId: string | null) {
      if (!usesV1) return api<Publication>(path + '/published')
      if (!revisionId) return { display: null, grants: [] }
      const revision = await authoringV1.revision(props.display.id, revisionId)
      const config = studioDraftFromV1(revision.configuration, lightDefinitionId)
      return { display: { revisionId: revision.id, config }, grants: [] }
    }
    async function load() {
      let saved: DisplayDraft
      let live: Publication
      let catalog: CatalogResource[]
      if (props.spaceId) {
        lightDefinitionId ||= (await authoringV1.lightDefinition()).id
        const [next, resources, currentPairing] = await Promise.all([
          authoringV1.draft(props.display.id, lightDefinitionId), authoringV1.resources(props.spaceId),
          props.canManage ? authoringV1.activePairing(props.display.id) : undefined,
        ])
        saved = next
        live = await readPublication(saved.activeRevisionId)
        catalog = resources
        activePairing.value = currentPairing?.id
      } else {
        [saved, live, catalog] = await Promise.all([
          api<DisplayDraft>(path + '/draft'), api<Publication>(path + '/published'), api<Resource[]>('/studio/resources?capability=light.v1'),
        ])
      }
      draft.value = saved
      signature.value = JSON.stringify(saved.config)
      published.value = live
      resources.value = catalog
      orientation.value = saved.config.defaultOrientation
      selectPage(saved.config.pageOrder.includes(pageId.value) ? pageId.value : saved.config.homePageId ?? saved.config.pageOrder[0] ?? '')
      emit('updated')
    }
    onMounted(() => { void run(load) })

    async function save() {
      const current = draft.value
      if (!current || !dirty.value) return
      const parsed = draftConfigSchema.safeParse(current.config)
      if (!parsed.success) throw new RequestError(400, { code: 'INVALID_DRAFT', message: 'Check the draft fields.', issues: fieldIssues(parsed.error) })
      const sent = JSON.stringify(current.config)
      const savedVersion = usesV1
        ? (await authoringV1.save(props.display.id, current.draftVersion, parsed.data, lightDefinitionId)).version
        : (await api<DisplayDraft>(path + '/draft', { method: 'PUT', body: { expectedDraftVersion: current.draftVersion, config: parsed.data } })).draftVersion
      // Keep edits entered while the request was running and track the exact saved snapshot.
      current.draftVersion = savedVersion
      signature.value = sent
    }
    async function publish() {
      await save()
      const current = draft.value
      if (!current) return
      if (dirty.value) {
        notice.value = 'The draft changed during the save. Review it and publish again.'
        return
      }
      const revisionId = usesV1
        ? (await authoringV1.publish(props.display.id, current.draftVersion, current.activeRevisionId)).id
        : (await api<{ revisionId: string }>(path + '/publish', {
          method: 'POST', body: { expectedDraftVersion: current.draftVersion, expectedActiveRevisionId: current.activeRevisionId },
        })).revisionId
      current.activeRevisionId = revisionId
      published.value = await readPublication(revisionId)
      notice.value = 'Published to the display.'
      emit('updated')
    }
    function addPage() {
      if (!config.value) return
      const id = crypto.randomUUID()
      const newPage: DraftPage = { id, title: 'New page', background: null, widgets: [], layouts: { [orientation.value]: emptyLayout() } }
      newPage.layouts[config.value.defaultOrientation] ??= emptyLayout()
      config.value.pages.push(newPage)
      config.value.pageOrder.push(id)
      config.value.homePageId ??= id
      selectPage(id)
    }
    function movePage(step: number) {
      const order = config.value?.pageOrder
      if (!order) return
      const from = order.indexOf(pageId.value)
      const to = from + step
      if (from < 0 || to < 0 || to >= order.length) return
      const previous = order[to]
      order[to] = order[from]
      order[from] = previous
    }
    function removePage() {
      const current = config.value
      if (!current) return
      current.pages = current.pages.filter(({ id }) => id !== pageId.value)
      current.pageOrder = current.pageOrder.filter((id) => id !== pageId.value)
      if (current.homePageId === pageId.value) current.homePageId = current.pageOrder[0] ?? null
      selectPage(current.homePageId ?? '')
    }
    async function copyPage() {
      if (!page.value || !copyTo.value) return
      const source: DraftPage = JSON.parse(JSON.stringify(page.value))
      const destination = `/studio/displays/${copyTo.value}/draft`
      const target = usesV1 ? await authoringV1.draft(copyTo.value, lightDefinitionId) : await api<DisplayDraft>(destination)
      const widgetsById = new Map(source.widgets.map(({ id }) => [id, crypto.randomUUID()]))
      const enabled = Object.keys(target.config.profiles) as Orientation[]
      const copied: DraftPage = {
        ...source, id: crypto.randomUUID(), title: `${source.title.slice(0, 113)} (copy)`,
        widgets: source.widgets.map((item) => ({ ...item, id: widgetsById.get(item.id) ?? crypto.randomUUID() })), layouts: {},
      }
      for (const variant of enabled) {
        const destinationProfile = target.config.profiles[variant]
        if (!destinationProfile) continue
        const placements = source.layouts[variant]?.placements ?? []
        if (placements.some((placement) => placementProblem(placement, destinationProfile, placements))) {
          error.value = `The copied page has a placement that does not fit the destination's ${variant} grid.`
          return
        }
        if (placements.length || variant === target.config.defaultOrientation) copied.layouts[variant] = {
          type: 'grid', placements: placements.flatMap((item) => {
            const instanceId = widgetsById.get(item.instanceId)
            return instanceId ? [{ ...item, instanceId }] : []
          }),
        }
      }
      target.config.pages.push(copied)
      target.config.pageOrder.push(copied.id)
      target.config.homePageId ??= copied.id
      if (usesV1) await authoringV1.save(target.displayId, target.draftVersion, target.config, lightDefinitionId)
      else await api(destination, { method: 'PUT', body: { expectedDraftVersion: target.draftVersion, config: target.config } })
      notice.value = 'Page copied to the destination draft.'
      copyTo.value = ''
    }
    function newWidget() {
      const current = page.value
      if (!current) return
      const id = crypto.randomUUID()
      current.widgets.push({ id, definitionId: builtinLight.id, settings: { label: 'Light' }, bindings: { light: null } })
      selectWidget(id)
    }
    function removeWidget() {
      const current = page.value
      if (!current) return
      current.widgets = current.widgets.filter(({ id }) => id !== widgetId.value)
      for (const variant of Object.values(current.layouts)) {
        if (variant) variant.placements = variant.placements.filter(({ instanceId }) => instanceId !== widgetId.value)
      }
      selectWidget(current.widgets[0]?.id ?? '')
    }
    function applyPosition() {
      const current = page.value
      if (!current || !widget.value || !profile.value) return
      const position = { instanceId: widget.value.id, col: col.value, row: row.value, cols: 2, rows: 2 }
      const currentLayout = current.layouts[orientation.value] ?? emptyLayout()
      const invalid = placementProblem(position, profile.value, currentLayout.placements)
      error.value = invalid
      if (invalid) return
      currentLayout.placements = [...currentLayout.placements.filter(({ instanceId }) => instanceId !== position.instanceId), position]
      current.layouts[orientation.value] = currentLayout
    }
    function unplace() {
      const current = layout.value
      if (current) current.placements = current.placements.filter(({ instanceId }) => instanceId !== widgetId.value)
    }
    function preview() {
      const current = page.value
      const validProfile = gridProfileSchema.safeParse(profile.value)
      if (!validProfile.success) return h('div', { class: 'empty editor-empty' }, 'Enter a valid grid profile to preview it.')
      if (!current) return h('div', { class: 'empty editor-empty' }, 'Add a page to start editing.')
      const placements = layout.value?.placements ?? []
      const visible = placements.filter((position) => !placementProblem(position, validProfile.data, placements)
        && current.widgets.some(({ id }) => id === position.instanceId))
      const states: WidgetState[] = current.widgets.map((item) => ({
        instanceId: item.id, powerAllowed: true,
        light: { availability: 'ready', report: { isOn: simulated.value[item.id] ?? false, receivedAt: '2026-11-19T04:00:00.000Z' } },
      }))
      return h('div', { class: 'preview-area' }, [
        h('div', { class: 'preview-title' }, [h('span', 'Simulated preview'), h('code', `${validProfile.data.widthCssPx} × ${validProfile.data.heightCssPx}`)]),
        h('div', { class: 'editor-canvas' }, [h(CanvasFit, { profile: validProfile.data }, { default: () => h(GridPage, {
          profile: validProfile.data, page: current, layout: { type: 'grid', placements: visible }, definitions: [builtinLight], states,
          guides: true, selectedInstanceId: widgetId.value,
          onIntent: (intent: PowerIntent) => { simulated.value[intent.instanceId] = intent.args.isOn },
        }) })]),
        visible.length !== current.widgets.length ? h('p', { class: 'preview-note' }, `${current.widgets.length - visible.length} widgets need a valid placement in this view.`) : null,
      ])
    }
    function editProfile() {
      const current = config.value
      if (!current) return null
      const selected = orientation.value
      const variants: [string, string][] = [['landscape', 'Landscape'], ['portrait', 'Portrait']]
      return h('details', { class: 'panel geometry' }, [h('summary', 'Grid profile'), h('div', { class: 'geometry-fields' }, [
        field('Profile', select(selected, variants, (value) => {
          orientation.value = value as Orientation
          selectWidget(widgetId.value)
        })),
        !profile.value ? button('Enable portrait', () => {
          current.profiles[selected] = { ...referenceProfile, cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800 }
        }) : profiles.map(([key, label]) => field(label, textInput(profile.value?.[key] ?? '', (value) => {
          if (profile.value) profile.value[key] = value === '' ? -1 : Number(value)
        }, { type: 'number', min: key === 'paddingCssPx' || key === 'gapCssPx' ? 0 : 1 }))),
        profile.value && current.defaultOrientation !== selected ? button('Make default orientation', () => {
          current.defaultOrientation = selected
          for (const item of current.pages) item.layouts[selected] ??= emptyLayout()
        }) : null,
      ])])
    }
    function inspector() {
      const item = widget.value
      const placed = layout.value?.placements.some(({ instanceId }) => instanceId === item?.id)
      return h('aside', { class: 'editor-inspector' }, [h('h2', 'Widget inspector'), item ? h('div', { class: 'form' }, [
        h('div', { class: 'panel-header' }, [badge('Light · 2 × 2'), badge(placed ? 'Placed' : 'Unplaced', placed ? '' : 'warning')]),
        field('Label', textInput(item.settings.label, (value) => { item.settings.label = value }, { maxlength: 120 })),
        field('Light resource', select(item.bindings.light ?? '', [
          ['', 'Choose a light'], ...(item.bindings.light && !resources.value.some(({ id }) => id === item.bindings.light) ? [[item.bindings.light, 'Rebinding required'] as [string, string]] : []),
          ...resources.value.map(({ id, label }): [string, string] => [id, label]),
        ], (value) => { item.bindings.light = value || null })),
        h('div', { class: 'positions' }, [
          field('Column', textInput(Number.isNaN(col.value) ? '' : col.value, (v) => { col.value = v === '' ? Number.NaN : Number(v) }, { type: 'number', min: 0, step: 1 })),
          field('Row', textInput(Number.isNaN(row.value) ? '' : row.value, (v) => { row.value = v === '' ? Number.NaN : Number(v) }, { type: 'number', min: 0, step: 1 })),
        ]),
        h('small', { class: 'muted' }, 'Coordinates start at zero.'),
        h('div', { class: 'actions' }, [button('Apply position', applyPosition, { disabled: !profile.value }), placed ? button('Unplace', unplace, { kind: 'quiet' }) : null]),
        button('Remove widget', removeWidget, { kind: 'danger quiet' }),
      ]) : h('p', { class: 'muted' }, 'Add or select a widget to edit its label, binding, and position.')])
    }
    function controls() {
      const live = published.value?.display
      if (!live) return null
      const bound = live.config.pages.flatMap((item) => item.widgets)
      if (!bound.length) return null
      return h('section', { class: 'panel grant-panel' }, [h('h2', 'Published controls'),
        h('p', { class: 'muted' }, usesV1
          ? 'Published lights show state. Paired displays can use controls when the integration allows device control and the state is current.'
          : 'Grant device control for a specific published widget and light.'),
        ...bound.map((item) => {
          const allowed = published.value?.grants.includes(item.id)
          const resource = resources.value.find(({ id }) => id === item.bindings.light)
          const label = resource?.label ?? 'Rebinding required'
          const controlStatus = usesV1
            ? resource?.allowDeviceControl ? (resource.availability === 'ready' ? 'Control allowed' : 'Waiting for fresh state') : 'Read only'
            : allowed ? 'Allowed' : 'Read only'
          return h('div', { class: 'grant-row' }, [h('div', [h('strong', item.settings.label), h('small', label)]),
            badge(controlStatus, controlStatus === 'Control allowed' || allowed ? 'success' : ''),
            !usesV1 && props.canManage && item.bindings.light ? button(allowed ? 'Remove control' : 'Allow control', () => run(async () => {
              const resource = item.bindings.light
              if (!resource) return
              await api(`${path}/control-grants/${encodeURIComponent(item.id)}`, { method: 'PUT', body: {
                expectedActiveRevisionId: live.revisionId, resourceId: resource, action: 'setPower', enabled: !allowed,
              } })
              published.value = await readPublication(live.revisionId)
              notice.value = allowed ? 'Control removed.' : 'Control allowed for this light.'
            }), { disabled: busy.value }) : null,
          ])
        }),
      ])
    }

    return () => h('div', { class: 'display-editor' }, [
      h('div', { class: 'breadcrumb' }, [button('Displays', () => emit('back'), { kind: 'quiet' }), h('span', { 'aria-hidden': 'true' }, '/'), props.display.name]),
      h('header', { class: 'page-header' }, [h('div', [h('h1', props.display.name),
        h('p', { class: 'muted' }, [h('a', { href: launchUrl, target: '_blank', rel: 'noopener' }, 'Open display'),
          props.canManage ? (pairingId.value ? ' · Paired' : ' · Unpaired') : null])]),
        props.canManage ? h('div', { class: 'actions' }, [
          pairingId.value ? button('Revoke pairing', () => { confirmRevoke.value = pairingId.value ?? undefined }, { kind: 'danger quiet', disabled: busy.value }) : null,
          button(pairingId.value ? 'Pair replacement' : 'Pair display', () => run(async () => {
            pairLink.value = usesV1 ? await authoringV1.issuePairing(props.display.id) : await api(path + '/pairing-links', { method: 'POST', body: {} })
          }), { disabled: busy.value }),
        ]) : null,
      ]),
      alert(error.value), status(notice.value),
      issues.value.length ? h('ul', { class: 'notice issues' }, issues.value.map((issue) => h('li', [issue.message, ' ', h('code', issue.path)]))) : null,
      !draft.value ? button(busy.value ? 'Loading…' : 'Retry loading', () => run(load), { disabled: busy.value }) : [
        h('div', { class: 'publish-bar panel' }, [h('div', { class: 'actions' }, [badge(dirty.value ? 'Unsaved changes' : `Draft v${draft.value.draftVersion}`, dirty.value ? 'warning' : ''),
          badge(draft.value.activeRevisionId ? 'Active publication' : 'Unpublished', draft.value.activeRevisionId ? 'success' : '')]),
          h('div', { class: 'actions' }, [
            button('Reload', () => run(async () => {
              if (!dirty.value || window.confirm('Discard local edits and reload the latest draft?')) await load()
            }), { kind: 'quiet', disabled: busy.value }),
            button('Save draft', () => run(async () => { await save(); notice.value = 'Draft saved.' }), { disabled: !dirty.value || busy.value }),
            button('Publish', () => run(publish), { kind: 'primary', disabled: busy.value }),
          ]),
        ]),
        editProfile(),
        h('section', { class: 'panel editor' }, [
          h('section', { class: 'editor-pages' }, [h('h2', 'Pages'),
            h('div', { class: 'editor-list' }, config.value?.pageOrder.map((id) => {
              const item = config.value?.pages.find((entry) => entry.id === id)
              return h('button', { type: 'button', onClick: () => selectPage(id), 'aria-pressed': id === pageId.value }, [item?.title ?? 'Page', id === config.value?.homePageId ? h('small', 'Home') : null])
            })),
            button('Add page', addPage),
            page.value ? [h('h2', 'Widgets'), h('div', { class: 'editor-list' }, widgets.value.map((item) => h('button', {
              type: 'button', 'aria-pressed': item.id === widgetId.value, onClick: () => selectWidget(item.id),
            }, item.settings.label || 'Light'))), button('Add light', newWidget)] : null,
          ]),
          h('section', { class: 'editor-work' }, [page.value ? h('div', { class: 'page-tools' }, [
            field('Page title', textInput(page.value.title, (value) => { if (page.value) page.value.title = value }, { maxlength: 120 })),
            h('div', { class: 'actions' }, [button('Move earlier', () => movePage(-1), { disabled: config.value?.pageOrder[0] === pageId.value }),
              button('Move later', () => movePage(1), { disabled: config.value?.pageOrder.at(-1) === pageId.value }),
              config.value?.homePageId !== pageId.value ? button('Set as Home', () => { if (config.value) config.value.homePageId = pageId.value }) : null]),
          ]) : null, preview(), page.value ? h('div', { class: 'page-tools' }, [
            props.displays.length > 1 ? h('div', { class: 'inline-form compact' }, [field('Copy to display', select(copyTo.value, [['', 'Choose display'],
              ...props.displays.filter(({ id }) => id !== props.display.id).map(({ id, name }): [string, string] => [id, name])], (value) => { copyTo.value = value })),
              button('Copy page', () => run(copyPage), { disabled: busy.value || !copyTo.value })]) : null,
            button('Remove page', removePage, { kind: 'danger quiet' }),
          ]) : null]), inspector(),
        ]), controls(),
      ],
      pairLink.value ? h(Modal, { title: 'Pair display', onClose: () => { pairLink.value = undefined } }, { default: () => {
        const link = pairLink.value
        if (!link) return null
        return [h('p', { class: 'muted' }, 'Open this link on the target browser and confirm pairing.'),
          link.qrSvg ? h('img', { class: 'pair-qr', alt: 'QR code for the pairing link', src: 'data:image/svg+xml,' + encodeURIComponent(link.qrSvg) }) : null,
          field('Pairing link', h('input', { readonly: true, value: link.url })), h('p', { class: 'muted' }, `Expires at ${new Date(link.expiresAt).toLocaleTimeString()}.`),
          h('div', { class: 'actions' }, [button('Copy link', async () => {
            try { await navigator.clipboard.writeText(link.url); notice.value = 'Pairing link copied.' } catch { error.value = 'Select and copy the pairing link above.' }
          }), h('a', { href: link.url, target: '_blank', rel: 'noopener' }, 'Open pairing link')])]
      } }) : null,
      confirmRevoke.value ? h(Modal, { title: 'Revoke this browser pairing?', onClose: () => { confirmRevoke.value = undefined } }, { default: () => [
        h('p', { class: 'muted' }, 'The paired browser will lose access. The display and its publication will remain available for a new pairing.'),
        button('Revoke browser', () => run(async () => {
          if (confirmRevoke.value && usesV1) {
            await authoringV1.revokePairing(props.display.id, confirmRevoke.value)
            activePairing.value = undefined
          } else if (confirmRevoke.value) await api(`${path}/pairings/${confirmRevoke.value}`, { method: 'DELETE' })
          confirmRevoke.value = undefined
          emit('updated')
          notice.value = 'Browser pairing revoked.'
        }), { kind: 'danger', disabled: busy.value }), alert(error.value),
      ] }) : null,
    ])
  },
})

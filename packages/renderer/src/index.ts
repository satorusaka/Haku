import { defineComponent, h } from 'vue'
import type { PropType, VNode } from 'vue'
import type {
  DraftPage, GridLayout, GridProfile, PowerIntent, ReportedLight, WidgetDefinitionV1, WidgetNode, WidgetState,
} from '@haku/contracts'

export { CanvasFit, fitScale } from './CanvasFit.ts'

export type PowerFeedback = { requested?: boolean; pending?: boolean; message?: string }

interface NodeContext {
  widget: DraftPage['widgets'][number]
  state: WidgetState | undefined
  feedback: PowerFeedback | undefined
  emitIntent: (intent: PowerIntent) => void
}

function statusText(light: ReportedLight | undefined): string {
  if (!light || light.availability === 'unavailable') return 'Unavailable'
  const value = light.report.isOn ? 'On' : 'Off'
  return light.availability === 'stale' ? `${value} · Stale` : value
}

function renderNode(node: WidgetNode, context: NodeContext): VNode {
  const { widget, state, feedback, emitIntent } = context

  switch (node.type) {
    case 'stack':
      return h('div', { class: 'haku-stack' }, node.children.map((child) => renderNode(child, context)))
    case 'text': {
      const label = widget.settings[node.setting]
      return h('div', { class: 'haku-label', title: label }, label)
    }
    case 'lightStatus': {
      const light = state?.[node.input]
      return h('div', {
        class: 'haku-status',
        role: 'status',
        'data-lit': light?.availability === 'ready' && light.report.isOn,
      }, statusText(light))
    }
    case 'powerControl': {
      const light = state?.[node.input]
      const isOn = feedback?.requested ?? light?.report?.isOn ?? false
      const enabled = light?.availability === 'ready' && state?.powerAllowed === true && feedback?.requested === undefined
      return h('div', { class: 'haku-control' }, [h('button', {
        class: 'haku-power',
        type: 'button',
        role: 'switch',
        'aria-label': `${widget.settings.label} power`,
        'aria-checked': isOn,
        disabled: !enabled,
        onClick: () => {
          if (!enabled) return
          emitIntent({ instanceId: widget.id, action: node.action, args: { isOn: !isOn } })
        },
      }, [feedback?.pending ? 'Pending' : 'Power', h('span', { class: 'haku-switch-track', 'aria-hidden': 'true' })]),
      feedback?.message ? h('small', { class: 'haku-feedback', role: 'status' }, feedback.message) : null])
    }
  }
}

export const GridPage = defineComponent({
  name: 'GridPage',
  props: {
    page: { type: Object as PropType<DraftPage>, required: true },
    layout: { type: Object as PropType<GridLayout>, required: true },
    profile: { type: Object as PropType<GridProfile>, required: true },
    definitions: { type: Array as PropType<readonly WidgetDefinitionV1[]>, required: true },
    states: { type: Array as PropType<readonly WidgetState[]>, required: true },
    powerFeedback: { type: Object as PropType<ReadonlyMap<string, PowerFeedback>> },
    guides: Boolean,
    selectedInstanceId: String,
  },
  emits: { intent: (_intent: PowerIntent) => true },
  setup(props, { emit }) {
    return () => {
      const { page, layout, profile, definitions, states } = props
      const widgetsById = new Map(page.widgets.map((widget) => [widget.id, widget]))
      const definitionsById = new Map(definitions.map((definition) => [definition.id, definition]))
      const statesById = new Map(states.map((state) => [state.instanceId, state]))

      const placements = [...layout.placements].sort((a, b) => a.row - b.row || a.col - b.col)

      const stepX = (profile.widthCssPx - 2 * profile.paddingCssPx + profile.gapCssPx) / profile.cols
      const stepY = (profile.heightCssPx - 2 * profile.paddingCssPx + profile.gapCssPx) / profile.rows

      return h('section', {
        class: 'haku-grid',
        'aria-label': page.title,
        style: {
          width: `${profile.widthCssPx}px`,
          height: `${profile.heightCssPx}px`,
          padding: `${profile.paddingCssPx}px`,
          gap: `${profile.gapCssPx}px`,
          gridTemplateColumns: `repeat(${profile.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${profile.rows}, minmax(0, 1fr))`,
          backgroundColor: page.background?.color,
        },
      }, [props.guides ? h('div', {
        class: 'haku-grid-guides', 'aria-hidden': 'true',
        style: { inset: `${profile.paddingCssPx}px`, backgroundSize: `${stepX}px ${stepY}px` },
      }) : null, ...placements.map((placement) => {
        const widget = widgetsById.get(placement.instanceId)
        const definition = widget && definitionsById.get(widget.definitionId)
        if (!widget || !definition) throw new Error(`Missing widget or definition for ${placement.instanceId}.`)

        return h('div', {
          class: ['haku-widget', props.selectedInstanceId === widget.id && 'haku-widget-selected'],
          key: widget.id,
          style: {
            gridColumn: `${placement.col + 1} / span ${placement.cols}`,
            gridRow: `${placement.row + 1} / span ${placement.rows}`,
          },
        }, [renderNode(definition.root, {
          widget,
          state: statesById.get(widget.id),
          feedback: props.powerFeedback?.get(widget.id),
          emitIntent: (intent) => emit('intent', intent),
        })])
      })])
    }
  },
})

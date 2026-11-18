import { defineComponent, h, shallowRef } from 'vue'
import { publishedDisplaySchema, widgetStateSchema } from '@haku/contracts'
import type { PowerIntent } from '@haku/contracts'
import { CanvasFit, GridPage } from '@haku/renderer'
import '@haku/renderer/style.css'
import { displayFixture } from './data.ts'
import lightStateJson from './light-state.json'

const { config, definitions } = publishedDisplaySchema.parse(displayFixture)
const initialState = widgetStateSchema.parse(lightStateJson)

export const FixtureDisplay = defineComponent({
  name: 'FixtureDisplay',
  props: { fit: Boolean },
  setup(props) {
    const page = config.pages.find(({ id }) => id === config.homePageId)
    const layout = page?.layouts[config.defaultOrientation]
    const profile = config.profiles[config.defaultOrientation]
    if (!page || !layout || !profile) throw new Error('The fixture is missing a Home layout.')

    const state = shallowRef(initialState)
    function simulatePower(intent: PowerIntent) {
      const current = state.value
      if (intent.instanceId !== current.instanceId || !current.powerAllowed || current.light.availability !== 'ready') return

      state.value = {
        ...current,
        light: { availability: 'ready', report: { isOn: intent.args.isOn, receivedAt: new Date().toISOString() } },
      }
    }

    const grid = () => h(GridPage, { page, layout, profile, definitions, states: [state.value], onIntent: simulatePower })
    return () => props.fit ? h(CanvasFit, { profile, calibrationHint: true }, { default: grid }) : grid()
  },
})

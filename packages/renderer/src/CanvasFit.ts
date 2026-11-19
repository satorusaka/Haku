import { defineComponent, h, onMounted, onUnmounted, ref } from 'vue'
import type { PropType } from 'vue'
import type { GridProfile } from '@haku/contracts'

export function fitScale(width: number, height: number, profile: Pick<GridProfile, 'widthCssPx' | 'heightCssPx'>) {
  return Math.min(1, width / profile.widthCssPx, height / profile.heightCssPx)
}

export const CanvasFit = defineComponent({
  name: 'CanvasFit',
  props: {
    profile: { type: Object as PropType<GridProfile>, required: true },
    calibrationHint: Boolean,
  },
  setup(props, { slots }) {
    const viewport = ref<HTMLElement>()
    const size = ref<{ width: number; height: number }>()
    let observer: ResizeObserver | undefined
    onMounted(() => {
      if (!viewport.value) return
      const { width, height } = viewport.value.getBoundingClientRect()
      size.value = { width, height }
      observer = new ResizeObserver(([{ contentRect }]) => {
        size.value = { width: contentRect.width, height: contentRect.height }
      })
      observer.observe(viewport.value)
    })
    onUnmounted(() => observer?.disconnect())

    return () => {
      const { profile } = props
      const bounds = size.value
      const scale = bounds ? fitScale(bounds.width, bounds.height, profile) : 1
      const mismatch = bounds && (bounds.width !== profile.widthCssPx || bounds.height !== profile.heightCssPx)
      return h('div', { ref: viewport, class: 'haku-fit' }, [
        h('div', {
          class: 'haku-fit-frame',
          style: { width: `${profile.widthCssPx * scale}px`, height: `${profile.heightCssPx * scale}px` },
        }, [h('div', {
          class: 'haku-fit-canvas',
          style: { width: `${profile.widthCssPx}px`, height: `${profile.heightCssPx}px`, transform: `scale(${scale})` },
        }, slots.default?.())]),
        props.calibrationHint && mismatch
          ? h('div', { class: 'haku-calibration', role: 'status' },
            `Calibration mismatch · ${Math.round(bounds.width)} × ${Math.round(bounds.height)} vs ${profile.widthCssPx} × ${profile.heightCssPx}`)
          : null,
      ])
    }
  },
})

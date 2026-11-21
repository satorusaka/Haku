import { computed, defineComponent, h, onMounted, onUnmounted, ref } from 'vue'
import { CanvasFit, GridPage } from '@haku/renderer'
import type { Orientation } from '@haku/contracts'
import { useDisplay } from './useDisplay.ts'
import { useDisplayV1 } from './useDisplayV1.ts'

const action = (label: string, onClick: () => unknown, options: { disabled?: boolean; primary?: boolean } = {}) => h('button', {
  class: ['device-button', options.primary && 'primary'], type: 'button', onClick, disabled: options.disabled,
}, label)

export const DisplayRuntime = defineComponent({
  props: { displayId: { type: String, required: true } },
  setup(props) {
    const runtime = import.meta.env.VITE_HAKU_REFERENCE_V1 === '1' ? useDisplayV1(props.displayId) : useDisplay(props.displayId)
    const settings = ref<HTMLDialogElement>()
    const viewport = window.matchMedia('(orientation: portrait)')
    const detected = ref<Orientation>(viewport.matches ? 'portrait' : 'landscape')
    const key = `haku-orientation:${props.displayId}`
    const preference = ref('auto')
    try {
      const saved = localStorage.getItem(key)
      if (saved === 'portrait' || saved === 'landscape') preference.value = saved
    } catch { /* The display remains usable without optional local preferences. */ }
    const config = computed(() => runtime.view.value?.config.config)
    const page = computed(() => config.value?.pages.find(({ id }) => id === runtime.pageId.value))
    const order = computed(() => config.value?.pageOrder ?? [])
    const pageIndex = computed(() => order.value.indexOf(runtime.pageId.value ?? ''))
    const orientation = computed(() => {
      const wanted = preference.value === 'auto' ? detected.value : preference.value as Orientation
      if (config.value?.profiles[wanted] && page.value?.layouts[wanted]) return wanted
      return config.value?.defaultOrientation ?? 'landscape'
    })
    function navigate(next: string | undefined) {
      if ('navigate' in runtime) runtime.navigate(next)
      else runtime.pageId.value = next
    }
    function move(step: number) {
      const next = order.value[pageIndex.value + step]
      if (next) navigate(next)
    }
    function keypress(event: KeyboardEvent) {
      if (settings.value?.open || event.altKey || event.ctrlKey || event.metaKey || order.value.length < 2) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        move(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    const resize = () => { detected.value = viewport.matches ? 'portrait' : 'landscape' }
    onMounted(() => { window.addEventListener('keydown', keypress); viewport.addEventListener('change', resize) })
    onUnmounted(() => { window.removeEventListener('keydown', keypress); viewport.removeEventListener('change', resize) })

    let swipe: { x: number; y: number; id: number } | undefined
    function startSwipe(event: PointerEvent) {
      if (event.pointerType !== 'touch' || (event.target as Element).closest('button,select,dialog')) return
      swipe = { x: event.clientX, y: event.clientY, id: event.pointerId }
    }
    function endSwipe(event: PointerEvent) {
      if (!swipe || event.pointerId !== swipe.id) return
      const dx = event.clientX - swipe.x
      const dy = event.clientY - swipe.y
      swipe = undefined
      if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1)
    }
    function messageScreen() {
      const mode = runtime.mode.value
      const title = { live: 'Haku display', offline: 'Haku is offline', waiting: 'Waiting for a publication', pairing: 'Pair this display', starting: 'Connecting to Haku' }[mode]
      const offlineMessage = runtime.status.value === 'Offline' ? 'Connect to Haku to load this display.' : runtime.status.value
      return h('section', { class: 'kiosk-message' }, [h('i', { class: 'display-mark', 'aria-hidden': 'true' }), h('h1', title),
        h('p', mode === 'pairing' ? 'Open a pairing link from Studio on this browser.' : mode === 'waiting'
          ? 'Publish a Grid page in Studio to show it here.' : mode === 'offline' ? offlineMessage : 'Checking this browser’s pairing.'),
        runtime.pairError.value ? h('p', { role: 'alert', class: 'device-error' }, runtime.pairError.value) : null,
        mode === 'pairing' && runtime.token.value ? action(runtime.pairing.value ? 'Pairing…' : 'Confirm pairing', runtime.redeem, { primary: true, disabled: runtime.pairing.value }) : null,
        mode === 'offline' ? action('Retry connection', runtime.connect) : null,
      ])
    }
    function deviceSettings() {
      const available = config.value?.profiles
      return h('dialog', { class: 'device-settings', ref: settings, 'aria-label': 'Device settings' }, [
        h('header', [h('h2', 'Device settings'), action('Done', () => settings.value?.close())]),
        h('dl', [h('dt', 'Connection'), h('dd', runtime.status.value), h('dt', 'Viewport'), h('dd', `${innerWidth} × ${innerHeight} CSS px`),
          h('dt', 'Offline storage'), h('dd', runtime.cacheAvailable.value ? 'Available' : 'Unavailable')]),
        available ? h('label', ['Orientation', h('select', { value: preference.value, onChange: (event: Event) => {
          preference.value = (event.target as HTMLSelectElement).value
          try { localStorage.setItem(key, preference.value) } catch { /* Optional preference. */ }
        } }, [h('option', { value: 'auto' }, 'Automatic'), available.landscape ? h('option', { value: 'landscape' }, 'Landscape') : null,
          available.portrait ? h('option', { value: 'portrait' }, 'Portrait') : null])]) : null,
        action('Reconnect', () => { settings.value?.close(); void runtime.connect() }),
      ])
    }
    return () => {
      const snapshot = runtime.view.value
      const currentPage = page.value
      const active = orientation.value
      const layout = currentPage?.layouts[active]
      const profile = config.value?.profiles[active]
      return h('div', { class: 'kiosk', onPointerdown: startSwipe, onPointerup: endSwipe, onPointercancel: () => { swipe = undefined } }, [
        snapshot && currentPage && profile && layout ? h(CanvasFit, { profile, calibrationHint: true }, { default: () => h(GridPage, {
          page: currentPage, profile, layout, definitions: snapshot.config.definitions, states: snapshot.widgets,
          onIntent: runtime.command, powerFeedback: runtime.feedback.value,
        }) }) : messageScreen(),
        h('nav', { class: 'device-nav', 'aria-label': 'Display controls' }, [
          runtime.mode.value === 'offline' && snapshot ? h('span', { class: 'device-offline', role: 'status' }, runtime.status.value) : null,
          order.value.length > 1 ? [action('Previous', () => move(-1), { disabled: pageIndex.value <= 0 }),
            action('Home', () => navigate(config.value?.homePageId)),
            action('Next', () => move(1), { disabled: pageIndex.value >= order.value.length - 1 })] : null,
          action('Settings', () => settings.value?.showModal()),
        ]),
        deviceSettings(),
      ])
    }
  },
})

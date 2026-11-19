import { defineComponent, h, onMounted, ref } from 'vue'
import type { VNodeChild } from 'vue'

export const brand = () => h('div', { class: 'brand' }, [h('i', { 'aria-hidden': 'true' }), h('span', 'Haku'), h('small', 'Studio')])

export function button(label: string, click?: () => unknown, options: { kind?: string; disabled?: boolean; title?: string } = {}) {
  return h('button', { type: click ? 'button' : 'submit', onClick: click, disabled: options.disabled, title: options.title,
    class: ['button', options.kind] }, label)
}

export function field(label: string, control: VNodeChild, help?: string) {
  return h('label', { class: 'field' }, [h('span', label), control, help ? h('small', help) : null])
}

export function textInput(value: string | number, set: (value: string) => void, attributes: Record<string, unknown> = {}) {
  return h('input', { value, onInput: (event: Event) => set((event.target as HTMLInputElement).value), ...attributes })
}

export const alert = (text: string) => text ? h('p', { class: 'notice error', role: 'alert' }, text) : null
export const status = (text: string) => text ? h('p', { class: 'notice', role: 'status' }, text) : null
export const badge = (text: string, tone = '') => h('span', { class: ['badge', tone] }, text)

export const Modal = defineComponent({
  props: { title: { type: String, required: true } },
  emits: ['close'],
  setup(props, { emit, slots }) {
    const panel = ref<HTMLDialogElement>()
    onMounted(() => panel.value?.showModal())
    return () => h('dialog', { ref: panel, class: 'dialog', 'aria-label': props.title, onClose: () => emit('close') }, [
      h('header', { class: 'panel-header' }, [h('h2', props.title), button('Close', () => panel.value?.close(), { kind: 'quiet' })]),
      slots.default?.(),
    ])
  },
})

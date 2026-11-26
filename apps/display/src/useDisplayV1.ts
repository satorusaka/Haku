import { computed, onMounted, onUnmounted, shallowRef } from 'vue'
import { createV1DisplayController } from './v1-controller.ts'

export function useDisplayV1(displayId: string) {
  const controller = createV1DisplayController(displayId)
  const current = shallowRef(controller.getSnapshot())
  const unsubscribe = controller.subscribe(() => { current.value = controller.getSnapshot() })
  onMounted(controller.start)
  onUnmounted(() => { unsubscribe(); controller.stop() })
  const field = <K extends keyof typeof current.value>(key: K) => computed(() => current.value[key])
  return {
    mode: field('mode'), view: field('view'), pageId: field('pageId'), status: field('status'),
    ready: field('ready'), cacheAvailable: field('cacheAvailable'), pairError: field('pairError'),
    pairing: field('pairing'), token: field('token'), feedback: field('feedback'),
    redeem: controller.redeem, command: controller.command, connect: controller.connect, navigate: controller.navigate,
  }
}

import { defineComponent, h, onMounted, onUnmounted, ref } from 'vue'
import { api, errorMessage, RequestError } from '@haku/browser'
import type { DisplaySummary } from '@haku/contracts'
import { DisplayEditor } from './DisplayEditor.ts'
import { alert, badge, brand, button, field, status, textInput } from './ui.ts'

type Auth = { authenticated: boolean; needsSetup: boolean; oidcAvailable: boolean; oidcLinked: boolean; username: string | null }
type Integration = { mode: 'fixture' | 'home-assistant'; status: 'unconfigured' | 'connecting' | 'ready' | 'offline'; count: number }

export const Studio = defineComponent({
  name: 'Studio',
  setup() {
    const auth = ref<Auth>()
    const pending = ref(false)
    const error = ref('')
    const notice = ref('')
    const username = ref('')
    const password = ref('')
    const setupCode = ref('')
    const displays = ref<DisplaySummary[]>([])
    const selection = ref<string>()
    const section = ref<'displays' | 'integration'>('displays')
    const creating = ref(false)
    const displayName = ref('')
    const search = ref('')
    const integration = ref<Integration>()
    const endpoint = ref('')
    const token = ref('')
    const integrationPath = '/studio/integrations/home-assistant'

    let displaysRequest = 0
    async function refreshDisplays() {
      const generation = ++displaysRequest
      const current = await api<DisplaySummary[]>('/studio/displays')
      if (generation === displaysRequest) displays.value = current
    }
    async function refreshIntegration() { integration.value = await api(integrationPath) }
    async function loadAuth() {
      auth.value = await api('/studio/auth')
      if (auth.value?.authenticated) await refreshDisplays()
    }
    async function work(action: () => Promise<void>) {
      if (pending.value) return
      pending.value = true
      error.value = ''
      notice.value = ''
      try { await action() } catch (cause) {
        error.value = errorMessage(cause)
        if (cause instanceof RequestError && cause.problem.code === 'OWNER_REQUIRED') {
          selection.value = undefined
          auth.value = await api<Auth>('/studio/auth').catch(() => undefined)
        }
      } finally { pending.value = false }
    }
    onMounted(() => { void work(async () => {
      await loadAuth()
      const result = new URLSearchParams(location.search).get('oidc')
      if (result === 'linked') notice.value = 'OpenID Connect identity linked.'
      if (result === 'failed') error.value = 'The identity flow did not complete. Local sign-in is available.'
      if (result) history.replaceState(null, '', location.pathname)
    }) })

    let statusTimer: number | undefined
    onMounted(() => {
      statusTimer = window.setInterval(() => {
        if (auth.value?.authenticated && section.value === 'displays' && !pending.value) void refreshDisplays().catch(() => undefined)
      }, 5000)
    })
    onUnmounted(() => window.clearInterval(statusTimer))

    function submit(action: () => Promise<void>) {
      return (event: Event) => { event.preventDefault(); void work(action) }
    }
    async function startOidc(mode: 'link' | 'sign-in') {
      const { url } = await api<{ url: string }>('/studio/auth/oidc/start', { method: 'POST', body: { mode } })
      location.assign(url)
    }
    function signIn() {
      const isSetup = auth.value?.needsSetup
      return h('main', { class: 'access' }, [h('div', { class: 'access-wrap' }, [
        brand(),
        h('section', { class: 'panel access-panel' }, [
          h('h1', isSetup ? 'Set up Haku Studio' : 'Sign in to Studio'),
          h('p', { class: 'muted' }, isSetup ? 'Create the local owner using the one-time code in the Haku server console.' : 'Manage your displays, pages, and integrations.'),
          alert(error.value),
          h('form', { class: 'form', onSubmit: submit(async () => {
            await api(`/studio/auth/${isSetup ? 'setup' : 'sign-in'}`, {
              method: 'POST', body: { username: username.value, password: password.value, ...(isSetup ? { code: setupCode.value } : {}) },
            })
            password.value = ''
            setupCode.value = ''
            await loadAuth()
          }) }, [
            isSetup ? field('One-time setup code', textInput(setupCode.value, (v) => { setupCode.value = v }, { required: true, autocomplete: 'one-time-code' })) : null,
            field('Username', textInput(username.value, (v) => { username.value = v }, { required: true, autocomplete: 'username', maxlength: 80 })),
            field('Password', textInput(password.value, (v) => { password.value = v }, {
              required: true, type: 'password', autocomplete: isSetup ? 'new-password' : 'current-password', minlength: isSetup ? 12 : undefined, maxlength: 256,
            }), isSetup ? 'Use at least 12 characters.' : undefined),
            button(isSetup ? 'Create owner' : 'Sign in', undefined, { kind: 'primary', disabled: pending.value }),
          ]),
          !isSetup && auth.value?.oidcAvailable ? button('Sign in with OpenID Connect', () => work(() => startOidc('sign-in')), { disabled: pending.value }) : null,
        ]),
      ])])
    }

    function displaysPage() {
      const visible = displays.value.filter(({ name }) => name.toLowerCase().includes(search.value.trim().toLowerCase()))
      return [
        h('header', { class: 'page-header' }, [h('div', [h('h1', 'Displays'), h('p', { class: 'muted' }, 'Pair browsers, edit pages, and publish configurations.')]),
          button('New display', () => { creating.value = !creating.value }, { kind: 'primary' })]),
        creating.value ? h('form', { class: 'panel inline-form', onSubmit: submit(async () => {
          const item = await api<DisplaySummary>('/studio/displays', { method: 'POST', body: { name: displayName.value.trim() } })
          displays.value = [...displays.value, item]
          selection.value = item.id
          displayName.value = ''
          creating.value = false
        }) }, [field('Display name', textInput(displayName.value, (v) => { displayName.value = v }, { placeholder: 'Kitchen display', required: true, maxlength: 80 })),
          button('Create display', undefined, { kind: 'primary', disabled: pending.value }), button('Cancel', () => { creating.value = false }, { kind: 'quiet' })]) : null,
        h('div', { class: 'panel table-panel' }, [
          h('div', { class: 'table-bar' }, [h('h2', `Displays (${displays.value.length})`), h('input', {
            type: 'search', placeholder: 'Find a display', 'aria-label': 'Find a display', value: search.value,
            onInput: (event: Event) => { search.value = (event.target as HTMLInputElement).value },
          }), button('Refresh', () => work(refreshDisplays), { kind: 'quiet', disabled: pending.value })]),
          visible.length ? h('div', { class: 'table-scroll' }, [h('table', [
            h('thead', [h('tr', ['Name', 'Pairing', 'Publication', 'Last seen', 'Actions'].map((label) => h('th', { scope: 'col' }, label)))]),
            h('tbody', visible.map((item) => h('tr', { key: item.id }, [
              h('th', { scope: 'row' }, item.name), h('td', [badge(item.pairingId ? 'Paired' : 'Unpaired', item.pairingId ? 'success' : '')]),
              h('td', [badge(item.activeRevisionId ? 'Published' : 'Draft')]),
              h('td', item.lastSeenAt ? new Date(item.lastSeenAt).toLocaleString() : '—'),
              h('td', [button('Manage', () => { selection.value = item.id }, { kind: 'quiet', title: `Manage ${item.name}` })]),
            ]))),
          ])]) : h('div', { class: 'empty' }, displays.value.length ? 'No displays match your search.' : 'Create a display to start editing its Home page.'),
        ]),
      ]
    }

    function integrationsPage() {
      const connection = integration.value
      const integrationStatus = connection ? { unconfigured: 'Setup required', connecting: 'Connecting', ready: 'Connected', offline: 'Offline' }[connection.status] : 'Loading'
      return [
        h('header', { class: 'page-header' }, [h('div', [h('h1', 'Integrations'), h('p', { class: 'muted' }, 'Connect the light resources available in the page editor.')]),
          button('Refresh status', () => work(refreshIntegration), { disabled: pending.value })]),
        h('section', { class: 'panel integration-panel' }, [
          h('div', { class: 'panel-header' }, [h('h2', connection?.mode === 'fixture' ? 'Fixture lights' : 'Home Assistant'), badge(integrationStatus, connection?.status === 'ready' ? 'success' : 'warning')]),
          connection ? h('p', { class: 'muted' }, `${connection.count} light resources`) : null,
          connection?.mode === 'home-assistant' ? h('form', { class: 'form', onSubmit: submit(async () => {
            integration.value = await api(integrationPath, { method: 'PUT', body: { endpoint: endpoint.value.trim(), token: token.value } })
            token.value = ''
            notice.value = 'Home Assistant connected.'
          }) }, [
            field('Home Assistant URL', textInput(endpoint.value, (v) => { endpoint.value = v }, { type: 'url', required: true, placeholder: 'https://home-assistant.example' })),
            field('Long-lived access token', textInput(token.value, (v) => { token.value = v }, { type: 'password', required: true, autocomplete: 'off' }), 'Haku stores credentials on the server.'),
            connection.status !== 'unconfigured' ? h('p', { class: 'muted' }, 'Saving a replacement connection requires rebinding its lights and granting control again.') : null,
            button('Test and connect', undefined, { kind: 'primary', disabled: pending.value }),
          ]) : null,
        ]),
      ]
    }

    return () => {
      if (!auth.value) return h('main', { class: 'access' }, [h('div', { class: 'access-wrap' }, [brand(), alert(error.value),
        pending.value ? h('p', { role: 'status' }, 'Connecting to Haku…') : button('Retry', () => work(loadAuth))])])
      if (!auth.value.authenticated) return signIn()
      const selected = displays.value.find(({ id }) => id === selection.value)
      return h('div', { class: 'studio' }, [
        h('aside', { class: 'sidebar' }, [brand(), h('nav', { 'aria-label': 'Studio' }, [
          h('button', { type: 'button', 'aria-current': section.value === 'displays' ? 'page' : undefined, onClick: () => {
            section.value = 'displays'; selection.value = undefined; void work(refreshDisplays)
          } }, 'Displays'),
          h('button', { type: 'button', 'aria-current': section.value === 'integration' ? 'page' : undefined, onClick: () => {
            section.value = 'integration'; selection.value = undefined; void work(refreshIntegration)
          } }, 'Integrations'),
        ])]),
        h('div', { class: 'workspace' }, [
          h('header', { class: 'topbar' }, [h('a', { href: '/studio/fixture' }, 'Fixture preview'), h('div', { class: 'account' }, [
            h('span', { class: 'muted account-name' }, auth.value.username ?? ''),
            auth.value.oidcAvailable && !auth.value.oidcLinked ? button('Link identity', () => work(() => startOidc('link')), { kind: 'quiet', disabled: pending.value }) : null,
            button('Sign out', () => work(async () => {
              await api('/studio/auth/sign-out', { method: 'POST' })
              selection.value = undefined
              section.value = 'displays'
              await loadAuth()
            }), { kind: 'quiet', disabled: pending.value }),
          ])]),
          h('main', { class: 'studio-main' }, [alert(error.value), status(notice.value),
            ...(selected ? [h(DisplayEditor, { key: selected.id, display: selected, displays: displays.value, onBack: () => {
              selection.value = undefined; void work(refreshDisplays)
            }, onUpdated: () => { void refreshDisplays().catch(() => undefined) } })] : section.value === 'displays' ? displaysPage() : integrationsPage()),
          ]),
        ]),
      ])
    }
  },
})

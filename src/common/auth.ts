import { computed, ref } from 'vue'
import { makeRequest } from './packetHandler'

type Translate = (key: string) => string
type AuthMode = 'browser' | 'legacy'
type Profile = { person?: string; username?: string; email?: string; avatarUrl?: string }
type ActiveSession = {
  authenticated: true
  profile: Profile
  authorizedAsns: number[]
  activeAsn: number | null
  capabilities: { admin: boolean }
  authContextVersion: string
  csrfToken: string
}
export type BrowserSession = ActiveSession | { authenticated: false }
export type AuthProvider = { id: string; name: string; iconUrl?: string }
export type AuthProviders = { providers: AuthProvider[] }
export type OidcStart = { authorizationUrl: string; binding: string }
export type OidcComplete = { status: 'signed_in' | 'cancelled' }

function readLegacySession() {
  const token = localStorage.getItem('token')
  const asn = localStorage.getItem('asn')
  return token && asn ? { token, asn, person: localStorage.getItem('person') || '', email: localStorage.getItem('email') || '' } : null
}

const legacy = ref(readLegacySession())
export const authMode = ref<AuthMode | null>(null)
export const browserSession = ref<ActiveSession | null>(null)
export const authProviders = ref<AuthProvider[]>([])
export const authRevision = ref(0)
export const signingOut = ref(false)
const sessionChangeKey = 'peerhub:session-change'

const legacySession = computed(() => authMode.value === 'legacy' ? legacy.value : null)
export const authenticated = computed(() => Boolean(browserSession.value || legacySession.value))
export const currentAsn = computed(() => String(browserSession.value?.activeAsn ?? legacySession.value?.asn ?? ''))
export const loggedIn = computed(() => authenticated.value && Boolean(currentAsn.value))
export const sessionPerson = computed(() => browserSession.value?.profile.person || browserSession.value?.profile.username || legacySession.value?.person || '')
export const sessionEmail = computed(() => browserSession.value?.profile.email || legacySession.value?.email || '')
export const sessionAvatar = computed(() => browserSession.value?.profile.avatarUrl || '')

export function clearLegacySession() {
  if (legacy.value) authRevision.value++
  legacy.value = null
  for (const key of ['token', 'asn', 'person', 'email']) localStorage.removeItem(key)
}

export function getLegacyToken() {
  return legacy.value?.token
}

export function updateLegacyToken(token: string) {
  if (!legacy.value) return
  legacy.value.token = token
  localStorage.setItem('token', token)
}

export function setLoggedInSession(token: string, asn: string | number, person = '', email = '') {
  const normalizedAsn = String(asn).replace(/^AS/i, '').trim()
  legacy.value = { token, asn: normalizedAsn, person, email }
  authRevision.value++
  for (const [key, value] of Object.entries(legacy.value)) {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  }
  localStorage.setItem('lastAsn', normalizedAsn)
}

function applyBrowserSession(session: BrowserSession) {
  const previous = browserSession.value
  const next = session.authenticated ? session : null
  if (previous?.authContextVersion !== next?.authContextVersion ||
      previous?.capabilities.admin !== next?.capabilities.admin || previous?.csrfToken !== next?.csrfToken) {
    authRevision.value++
  }
  browserSession.value = next
  if (next?.activeAsn) localStorage.setItem('lastAsn', String(next.activeAsn))
}

let discovering: Promise<AuthMode | null> | undefined
let initialSessionLoaded = false
let initializing: Promise<void> | undefined
let refreshingSession: { revision: number; request: Promise<boolean> } | undefined

export function discoverAuth(t: Translate): Promise<AuthMode | null> {
  if (authMode.value) return Promise.resolve(authMode.value)
  discovering ??= (async () => {
    const result = await makeRequest(t, '/auth/providers', undefined, true, AbortSignal.timeout(8000))
    const data = result.response as AuthProviders | undefined
    if (result.success && Array.isArray(data?.providers)) {
      authProviders.value = data.providers
      authMode.value = 'browser'
      clearLegacySession()
    } else if (result.status === 401 || result.status === 404 || result.status === 405) {
      authMode.value = 'legacy'
    }
    return authMode.value
  })().finally(() => { discovering = undefined })
  return discovering
}

export function refreshBrowserSession(t: Translate): Promise<boolean> {
  const revision = authRevision.value
  if (refreshingSession?.revision === revision) return refreshingSession.request

  const request = (async () => {
    const result = await makeRequest(t, '/auth/session', undefined, true, AbortSignal.timeout(8000))
    if (revision !== authRevision.value || !result.success || !result.response) return false
    applyBrowserSession(result.response as BrowserSession)
    initialSessionLoaded = true
    return true
  })().finally(() => {
    if (refreshingSession?.revision === revision) refreshingSession = undefined
  })
  refreshingSession = { revision, request }
  return request
}

export function initializeAuth(t: Translate) {
  initializing ??= (async () => {
    if (await discoverAuth(t) === 'browser' && !initialSessionLoaded) await refreshBrowserSession(t)
  })().finally(() => { initializing = undefined })
  return initializing
}

export async function nativeAuth(t: Translate, action: 'query' | 'request' | 'challenge', data: object) {
  const mode = await discoverAuth(t)
  if (mode === 'browser') return makeRequest(t, `/auth/native/${action}`, data)
  if (mode === 'legacy') return makeRequest(t, '/auth', { action, ...data })
  throw new Error('Unable to detect PeerAPI authentication endpoints')
}

export function legacyCallbackUrl(provider: 'oidc' | 'kioubit') {
  const callback = new URL('/openAuth', window.location.origin)
  if (provider === 'kioubit') callback.searchParams.set('token', 'kioubit.dn42')
  else callback.searchParams.set('type', 'oidc')
  return callback.href
}

export const oidcBindingKey = (provider: string) => `peerhub:oidc:${provider}`

function notifySessionChange() {
  localStorage.setItem(sessionChangeKey, crypto.randomUUID())
}

export async function finishBrowserLogin(t: Translate) {
  authRevision.value++
  if (!await refreshBrowserSession(t) || !browserSession.value) return false
  notifySessionChange()
  return true
}

export async function selectSessionAsn(t: Translate, asn: number) {
  const revision = authRevision.value
  const result = await makeRequest(t, '/auth/session/asn', { asn })
  if (result.status === 409) await refreshBrowserSession(t)
  if (revision !== authRevision.value || !result.success || !result.response) return false
  applyBrowserSession(result.response as BrowserSession)
  notifySessionChange()
  return true
}

export async function signOut(t: Translate) {
  if (signingOut.value) return false
  signingOut.value = true
  try {
    if (authMode.value === 'browser') {
      const result = await makeRequest(t, '/auth/logout', {})
      if (!result.success) return false
      applyBrowserSession({ authenticated: false })
      notifySessionChange()
    } else {
      clearLegacySession()
    }
    return true
  } finally {
    signingOut.value = false
  }
}

export function syncAuthAcrossTabs(t: Translate) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === sessionChangeKey && authMode.value === 'browser') {
      authRevision.value++
      void refreshBrowserSession(t)
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

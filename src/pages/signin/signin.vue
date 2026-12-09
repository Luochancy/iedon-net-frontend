<!--
*******************************************************************
pages/signin/signin.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showSnackbar, themeName, registerPageTitle } from '../../common/helper'
import { makeRequest, AuthQueryResponse, AuthRequestResponse, AuthChallengeResponse, AvailableAuthMethod } from '../../common/packetHandler'
import { authenticated, authMode, authProviders, finishBrowserLogin, initializeAuth, legacyCallbackUrl, nativeAuth, oidcBindingKey, setLoggedInSession } from '../../common/auth'
import type { AuthProvider, OidcStart } from '../../common/auth'
import config from '../../config'
import OtpInput from '../../components/OtpInput.vue'
import kioubitAuthIcon from '../../assets/openAuth/kioubit/auth.svg'
import kioubitAuthIconDark from '../../assets/openAuth/kioubit/auth-dark.svg'
import { useRouter } from 'vue-router'

const t = useI18n().t
const router = useRouter()

type Step = 'query' | 'choose' | 'challenge' | 'done'

const currentStep = ref<Step>('query')
const loading = ref(false)
const snackbarError = ref(false)

// Kioubit icon
const kioubitIcon = computed(() => themeName.value === 'dark' ? kioubitAuthIcon : kioubitAuthIconDark)
const showLegacyKioubit = computed(() => authMode.value === 'legacy' && config.openAuthOptions.enableKioubit)
const showLegacyOidc = computed(() => authMode.value === 'legacy' && config.openAuthOptions.enableOidc && Boolean(config.oidc.clientId))
const busyProvider = ref('')
const failedIcons = ref(new Set<string>())

// ── Step 1: ASN Query ──
const asn = ref(localStorage.getItem('lastAsn') || '424242')

const onAsnInput = (e: Event) => {
  const target = e.target as HTMLInputElement
  target.value = target.value.replace(/\D/g, '')
  asn.value = target.value
}

let authState = ''
let challengeAuthState = ''

const submitAsn = async () => {
  const val = Number(asn.value.trim())
  if (!val) return
  loading.value = true
  try {
    const resp = await nativeAuth(t, 'query', {
      asn: val
    })
    if (resp.success && resp.response) {
      const data = resp.response as AuthQueryResponse
      if (!data || !data.availableAuthMethods || data.availableAuthMethods.length === 0) {
        showSnackbar(t('pages.signIn.couldNotFindAuthMethodShort'), 'error', 8000)
        return
      }
      const webMethods = data.availableAuthMethods.filter(m => m.type !== AvailableAuthMethod.PASSWORD)
      if (webMethods.length === 0) {
        showSnackbar(t('pages.signIn.noWebAuthMethods'), 'error', 8000)
        return
      }
      asn.value = String(val)
      authQueryResp.value = data
      authState = data.authState || ''
      currentStep.value = 'choose'
    }
  } catch {
    snackbarError.value = true
  } finally {
    loading.value = false
  }
}

// ── Step 2: Choose Method ──
const authQueryResp = ref<AuthQueryResponse | null>(null)
const methodsLoading = ref(false)

const filteredMethods = computed(() =>
  (authQueryResp.value?.availableAuthMethods || []).filter(
    m => m.type !== AvailableAuthMethod.PASSWORD
  )
)

const goMethod = async (methodIdx: number) => {
  methodsLoading.value = true
  try {
    const resp = await nativeAuth(t, 'request', {
      authMethod: methodIdx,
      authState
    })
    if (resp.success && resp.response) {
      const data = resp.response as AuthRequestResponse
      if (!data || !data.authState || !data.authChallenge) {
        showSnackbar(t('pages.signIn.errorOccurred'), 'error', 8000)
        return
      }
      authRequestResp.value = data
      selectedIndex.value = methodIdx
      challengeText.value = ''
      publicKey.value = ''
      challengeAuthState = data.authState || ''
      currentStep.value = 'challenge'
    }
  } catch {
    snackbarError.value = true
  } finally {
    methodsLoading.value = false
  }
}

// ── Step 3: Challenge ──
const authRequestResp = ref<AuthRequestResponse | null>(null)
const selectedIndex = ref(0)
const publicKey = ref('')
const challengeText = ref('')
const verifyLoading = ref(false)

const selectedMethodType = computed(() =>
  authQueryResp.value?.availableAuthMethods.find(m => Number(m.id) === selectedIndex.value)
)

const isPgp = computed(() => selectedMethodType.value?.type === AvailableAuthMethod.PGP_ASCII_ARMORED_CLEAR_SIGN)
const isEmail = computed(() => selectedMethodType.value?.type === AvailableAuthMethod.EMAIL)
const isSSH = computed(() => selectedMethodType.value?.type === AvailableAuthMethod.SSH)

// Infer the conventional private key filename from the selected whois public key type,
// so the suggested command points at the key that actually matches (not always id_rsa).
const sshKeyFile = computed(() => {
  const keyType = (selectedMethodType.value?.data || '').trim().split(/\s+/)[0].toLowerCase()
  if (keyType.startsWith('sk-ssh-ed25519')) return 'id_ed25519_sk'
  if (keyType.startsWith('sk-ecdsa')) return 'id_ecdsa_sk'
  if (keyType.startsWith('ssh-ed25519')) return 'id_ed25519'
  if (keyType.startsWith('ecdsa-')) return 'id_ecdsa'
  if (keyType.startsWith('ssh-dss')) return 'id_dsa'
  if (keyType.startsWith('ssh-rsa')) return 'id_rsa'
  return 'id_ed25519'
})

const sshSignCommand = computed(() =>
  `echo -n "${authRequestResp.value?.authChallenge || ''}" | ssh-keygen -Y sign -f ~/.ssh/${sshKeyFile.value} -n peerhub`
)

const emailSentSnackbar = ref(false)
const copyBtnText = ref(t('pages.signIn.copy'))
const emailAddr = computed(() =>
  filteredMethods.value.find(
    m => Number(m.id) === selectedIndex.value && m.type === AvailableAuthMethod.EMAIL
  )?.data || ''
)

const copyChallengeCommand = async () => {
  const challenge = authRequestResp.value?.authChallenge || ''
  const fp = authQueryResp.value?.availableAuthMethods.find(v => Number(v.id) === selectedIndex.value)?.data
  let cmd = `echo "${challenge}" | gpg --clearsign --armor`
  if (fp) cmd += ` -u ${fp}`
  try {
    await navigator.clipboard.writeText(cmd)
    copyBtnText.value = t('pages.nodes.copied')
    setTimeout(() => { copyBtnText.value = t('pages.signIn.copy') }, 2000)
  } catch {
    // Fallback: try execCommand
    const ta = document.createElement('textarea')
    ta.value = cmd
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    copyBtnText.value = t('pages.nodes.copied')
    setTimeout(() => { copyBtnText.value = t('pages.signIn.copy') }, 2000)
  }
}

const copySshCommand = async () => {
  const cmd = sshSignCommand.value
  try {
    await navigator.clipboard.writeText(cmd)
    copyBtnText.value = t('pages.nodes.copied')
    setTimeout(() => { copyBtnText.value = t('pages.signIn.copy') }, 2000)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = cmd
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    copyBtnText.value = t('pages.nodes.copied')
    setTimeout(() => { copyBtnText.value = t('pages.signIn.copy') }, 2000)
  }
}


async function finishNativeLogin(data: AuthChallengeResponse, email?: string) {
  if (authMode.value === 'browser') return finishBrowserLogin(t)
  if (!data.token) return false
  setLoggedInSession(data.token, asn.value, authQueryResp.value?.person || '', email)
  return true
}

const doVerify = async () => {
  if (!challengeText.value.trim()) return
  // For PGP, publicKey is required
  if (isPgp.value && !publicKey.value.trim()) {
    showSnackbar(`${t('pages.signIn.pleaseInput')} ${t('pages.signIn.pgpPublicKey')}`, 'error', 5000)
    return
  }
  verifyLoading.value = true
  try {
    const challengeData = isPgp.value
      ? { publicKey: publicKey.value.trim(), signedMessage: challengeText.value.trim() }
      : challengeText.value.trim()
    const resp = await nativeAuth(t, 'challenge', {
      authState: challengeAuthState,
      data: challengeData
    })
    if (resp.success && resp.response) {
      const data = resp.response as AuthChallengeResponse
      if (!data.authResult || !await finishNativeLogin(data)) {
        showSnackbar(t('pages.signIn.signInFailed'), 'error', 8000)
        return
      }
      currentStep.value = 'done'
    }
  } catch {
    snackbarError.value = true
  } finally {
    verifyLoading.value = false
  }
}

const doVerifyEmail = async () => {
  if (verifyLoading.value) return // guard against auto-complete + manual double submit
  if (challengeText.value.trim().length < 8) return
  verifyLoading.value = true
  try {
    const resp = await nativeAuth(t, 'challenge', {
      authState: challengeAuthState,
      data: challengeText.value.trim()
    })
    if (resp.success && resp.response) {
      const data = resp.response as AuthChallengeResponse
      if (!data.authResult || !await finishNativeLogin(data, emailAddr.value || undefined)) {
        showSnackbar(t('pages.signIn.signInFailed'), 'error', 8000)
        challengeText.value = '' // clear the boxes so the user can re-enter
        return
      }
      currentStep.value = 'done'
    }
  } catch {
    snackbarError.value = true
  } finally {
    verifyLoading.value = false
  }
}

const doVerifySSH = async () => {
  if (!challengeText.value.trim()) return
  verifyLoading.value = true
  try {
    const resp = await nativeAuth(t, 'challenge', {
      authState: challengeAuthState,
      data: challengeText.value.replace(/\r\n/g, '\n')
    })
    if (resp.success && resp.response) {
      const data = resp.response as AuthChallengeResponse
      if (!data.authResult || !await finishNativeLogin(data)) {
        showSnackbar(t('pages.signIn.sshVerifyFailed'), 'error', 8000)
        return
      }
      currentStep.value = 'done'
    }
  } catch {
    snackbarError.value = true
  } finally {
    verifyLoading.value = false
  }
}

// ── Step 4: Done ──
const signInAgain = () => {
  currentStep.value = 'query'
  asn.value = localStorage.getItem('lastAsn') || '424242'
  publicKey.value = ''
  challengeText.value = ''
  authQueryResp.value = null
  authRequestResp.value = null
  authState = ''
}

// ── OIDC Login ──
const startOidcLogin = async () => {
  if (!config.oidc.clientId) {
    showSnackbar(t('pages.signIn.errorOccurred'), 'error', 5000)
    return
  }
  try {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map(b => b.toString(16).padStart(2, '0')).join('')
    const codeVerifier = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map(b => b.toString(16).padStart(2, '0')).join('')

    const encoder = new TextEncoder()
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(codeVerifier))
    const codeChallenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

    sessionStorage.setItem('oidc_state', state)
    sessionStorage.setItem('oidc_code_verifier', codeVerifier)

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: config.oidc.clientId,
      redirect_uri: legacyCallbackUrl('oidc'),
      scope: config.oidc.scope,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    })

    window.location.href = `${config.oidc.authorizationEndpoint}?${params.toString()}`
  } catch (error) {
    console.error('OIDC login initialization failed:', error)
    showSnackbar(t('pages.signIn.errorOccurred'), 'error', 5000)
  }
}

async function startConfiguredOidc(provider: AuthProvider) {
  if (busyProvider.value) return
  busyProvider.value = provider.id
  try {
    const result = await makeRequest(t, `/auth/oidc/${encodeURIComponent(provider.id)}/start`, {}, true)
    const data = result.response as OidcStart | undefined
    if (!result.success || !data?.authorizationUrl || !data.binding) throw new Error('OIDC start failed')
    const authorizationUrl = new URL(data.authorizationUrl)
    if (authorizationUrl.protocol !== 'https:') throw new Error('Invalid OIDC authorization URL')
    sessionStorage.setItem(oidcBindingKey(provider.id), data.binding)
    window.location.assign(authorizationUrl.href)
  } catch {
    busyProvider.value = ''
    showSnackbar(t('pages.signIn.errorOccurred'), 'error', 5000)
  }
}

onMounted(async () => {
  registerPageTitle(t('pages.signIn.signIn'))
  await initializeAuth(t)
  if (authenticated.value) {
    router.replace('/manage')
    return
  }
  window.scrollTo(0, 0)
})
</script>

<template>
  <section class="signin-page">
    <v-container class="pa-6 d-flex justify-center">
      <div style="max-width: 440px; width: 100%;" class="d-flex flex-column">

        <div class="step-wrapper">
          <transition name="step" mode="out-in">
            <div :key="currentStep">

              <!-- ═══════ Step 1: ASN Query ═══════ -->
              <template v-if="currentStep === 'query'">
                <div class="text-center mb-6">
                  <div class="signin-hero-badge mx-auto mb-3">
                    <v-icon size="28">mdi-shield-lock-outline</v-icon>
                  </div>
                  <h1 class="text-h5 font-weight-bold">{{ t('pages.signIn.signInToPeerHub') }}</h1>
                  <p class="text-body-2 text-medium-emphasis mt-1">{{ t('pages.signIn.authenticateWithDn42') }}</p>
                </div>

                <v-alert type="info" variant="tonal" rounded="xl" class="mb-6"
                  :text="t('pages.signIn.step1Introduction')" />

                <v-card color="surface-container-low" border class="pa-5 mb-5">
                  <div class="d-flex align-center mb-3">
                    <v-icon size="18" color="primary" class="mr-2">mdi-account-circle</v-icon>
                    <span class="text-subtitle-2 font-weight-medium">{{ t('pages.signIn.asnLogin') }}</span>
                  </div>

                <v-text-field
                    v-model="asn"
                    type="number"
                    prefix="AS"
                    :placeholder="t('pages.signIn.asnPlaceholder')"
                    variant="solo-filled"
                    rounded="pill"
                    density="default"
                    flat
                    bg-color="surface-container-high"
                    hide-details
                    class="mb-3"
                    @input="onAsnInput"
                    @keydown.enter="submitAsn"
                  />

                  <v-btn
                    color="primary"
                    rounded="pill"
                    size="large"
                    block
                    :disabled="!asn.trim() || loading"
                    :loading="loading"
                    @click="submitAsn"
                  >
                    {{ t('pages.signIn.continue') }}
                    <v-icon end size="18">mdi-arrow-right</v-icon>
                  </v-btn>
                </v-card>

                <!-- Divider -->
                <v-divider v-if="authProviders.length || showLegacyKioubit || showLegacyOidc" class="my-6">
                  <span class="px-3 text-caption text-medium-emphasis">{{ t('pages.signIn.youCanAlso') }}</span>
                </v-divider>

                <!-- External auth -->
                <div class="d-flex flex-column align-center ga-2" style="max-width: 95%; margin: 0 auto;">
                  <v-btn v-for="provider in authProviders" :key="provider.id" color="secondary" variant="tonal"
                    rounded="xl" size="large" block class="text-none"
                    :loading="busyProvider === provider.id" :disabled="Boolean(busyProvider)" @click="startConfiguredOidc(provider)">
                    <img v-if="provider.id === 'kioubit'" :src="kioubitIcon" alt="" width="20" height="20" class="mr-2">
                    <svg v-else-if="provider.id === 'lyraid'" viewBox="0 0 100 100" width="20" height="20" fill="none" aria-hidden="true" class="mr-2 flex-shrink-0">
                      <g stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M 42.93 68.38 L 14.64 40.10 A 18 18 0 0 1 40.10 14.64 L 42.93 17.47" />
                        <path d="M 31.62 42.93 L 59.90 14.64 A 18 18 0 0 1 85.36 40.10 L 82.53 42.93" />
                        <path d="M 57.07 31.62 L 85.36 59.90 A 18 18 0 0 1 59.90 85.36 L 57.07 82.53" />
                        <path d="M 68.38 57.07 L 40.10 85.36 A 18 18 0 0 1 14.64 59.90 L 17.47 57.07" />
                      </g>
                    </svg>
                    <img v-else-if="provider.iconUrl && !failedIcons.has(provider.id)" :src="provider.iconUrl" alt=""
                      width="20" height="20" class="mr-2" @error="failedIcons.add(provider.id)">
                    <v-icon v-else start>mdi-key-variant</v-icon>
                    {{ t('pages.signIn.signInWithProvider', { name: provider.name }) }}
                  </v-btn>
                  <form v-if="showLegacyKioubit" class="d-flex justify-center"
                    action="https://dn42.g-load.eu/auth/" style="width: 100%;">
                    <input type="hidden" name="return" :value="legacyCallbackUrl('kioubit')">
                    <v-btn type="submit" color="secondary" variant="tonal" rounded="xl" size="large" class="text-none" style="width: 100%;">
                      <v-avatar size="20" class="mr-2">
                        <v-img :src="kioubitIcon" width="20" height="20" />
                      </v-avatar>
                      {{ t('pages.signIn.authWithKioubit') }}
                    </v-btn>
                  </form>
                  <v-btn v-if="showLegacyOidc" color="secondary" variant="tonal" rounded="xl" size="large" class="text-none" style="width: 100%;" @click="startOidcLogin">
                    <v-img src="https://auth.iedon.net/static/img/logo.svg" width="20" height="20" class="mr-2" />
                    {{ t('pages.signIn.authWithOidc') }}
                  </v-btn>
                </div>
              </template>

              <!-- ═══════ Step 2: Choose Method ═══════ -->
              <template v-if="currentStep === 'choose'">
                <div class="text-center mb-6">
                  <v-icon size="36" color="primary" class="mb-2">mdi-account-lock-open</v-icon>
                  <h2 class="text-h5 font-weight-bold">{{ t('pages.signIn.step2') }}</h2>
                  <p class="text-body-3 text-medium-emphasis mt-2">{{ t('pages.signIn.weFoundMethods') }}</p>
                  <v-chip size="small" color="primary" variant="tonal" class="mt-1">
                    AS {{ asn }}
                  </v-chip>
                </div>

                <div class="position-relative" style="border-radius: 12px;">
                  <v-card color="surface-container-low" border class="pa-4">
                    <v-list variant="text" rounded="xl" density="compact" class="bg-transparent pa-0">
                      <v-list-item
                        v-for="(method, i) in filteredMethods"
                        :key="i"
                        rounded="xl"
                        class="mb-1"
                        color="surface-container-high"
                        @click="goMethod(Number(method.id))"
                      >
                        <template #prepend>
                          <v-icon size="18" color="primary">
                            {{ method.type === AvailableAuthMethod.PGP_ASCII_ARMORED_CLEAR_SIGN ? 'mdi-lock-outline' : method.type === AvailableAuthMethod.SSH ? 'mdi-key-outline' : 'mdi-email-outline' }}
                          </v-icon>
                        </template>
                        <v-list-item-title class="text-body-1 font-weight-medium">
                          {{ method.type === AvailableAuthMethod.PGP_ASCII_ARMORED_CLEAR_SIGN ? 'PGP' : method.type === AvailableAuthMethod.SSH ? 'SSH' : 'Email' }}
                        </v-list-item-title>
                        <v-list-item-subtitle class="text-caption text-medium-emphasis">
                          {{ method.data }}
                        </v-list-item-subtitle>
                        <template #append>
                          <v-icon size="16" color="on-surface-variant">mdi-chevron-right</v-icon>
                        </template>
                      </v-list-item>
                    </v-list>
                  </v-card>

                  <!-- Loading overlay -->
                  <div v-if="methodsLoading" class="position-absolute d-flex justify-center align-center"
                    style="inset: 0; background: rgba(var(--v-theme-surface-container-low), 0.7); border-radius: inherit;">
                    <v-progress-circular indeterminate size="32" color="primary" />
                  </div>
                </div>

                <!-- Back -->
                <div class="text-center mt-4">
                  <v-btn variant="text" color="medium-emphasis" size="small" rounded="lg"
                    @click="currentStep = 'query'" class="text-none">
                    <v-icon start size="14">mdi-arrow-left</v-icon>
                    {{ $t('pages.signIn.changeAsn') }}
                  </v-btn>
                </div>
              </template>

              <!-- ═══════ Step 3: Challenge ═══════ -->
              <template v-if="currentStep === 'challenge'">
                <div class="text-center mb-6">
                  <v-icon size="36" color="primary" class="mb-2">
                    {{ isPgp ? 'mdi-lock-outline' : isSSH ? 'mdi-key-outline' : 'mdi-email-outline' }}
                  </v-icon>
                  <h2 class="text-h5 font-weight-bold">
                    {{ isPgp ? 'PGP' : isSSH ? 'SSH' : 'Email' }}
                  </h2>
                  <v-chip size="small" color="primary" variant="tonal" class="mt-1">
                    AS {{ asn }}
                  </v-chip>
                </div>

                <!-- PGP -->
                <template v-if="isPgp">
                  <v-card color="surface-container-low" border class="pa-3 mb-3">
                    <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.signIn.challengeHint') }}</div>
                    <v-card color="surface-container-high" variant="flat" rounded="lg" class="pa-2">
                      <code class="text-caption cursor-pointer" style="word-break: break-all; user-select: text;"
                        @click="copyChallengeCommand">echo "{{ authRequestResp?.authChallenge }}" | gpg --clearsign --armor{{ authQueryResp?.availableAuthMethods.find(v => Number(v.id) === selectedIndex)?.data ? ` -u ${authQueryResp?.availableAuthMethods.find(v => Number(v.id) === selectedIndex)?.data}` : '' }}</code>
                    </v-card>
                    <div class="d-flex mt-2">
                      <v-btn variant="text" size="x-small" color="primary" rounded="lg" class="text-none"
                        @click="copyChallengeCommand">
                        <v-icon start size="12">mdi-content-copy</v-icon>
                        {{ copyBtnText }}
                      </v-btn>
                    </div>
                  </v-card>

                  <v-card color="surface-container-low" border rounded="xl" class="pa-4 mb-3">
                    <v-textarea
                      v-model="publicKey"
                      :label="t('pages.signIn.pgpPublicKey')"
                      :placeholder="t('pages.signIn.pgpPublicKeyPlaceholder')"
                      auto-grow
                      variant="solo-filled"
                      rounded="xl"
                      flat
                      bg-color="surface-container-high"
                      hide-details
                      rows="3"
                      class="mb-3"
                    />
                    <v-divider class="mb-3" />
                    <v-textarea
                      v-model="challengeText"
                      :label="t('pages.signIn.challengeText')"
                      :placeholder="t('pages.signIn.pgpPlaceholder')"
                      auto-grow
                      variant="solo-filled"
                      rounded="xl"
                      flat
                      bg-color="surface-container-high"
                      hide-details
                      rows="3"
                    />
                  </v-card>

                  <v-btn
                    color="primary"
                    rounded="pill"
                    block
                    size="large"
                    :disabled="!challengeText.trim()"
                    :loading="verifyLoading"
                    @click="doVerify"
                  >
                    <v-icon start>mdi-send</v-icon>
                    {{ t('pages.signIn.continue') }}
                  </v-btn>
                </template>

                <!-- Email -->
                <template v-else-if="isEmail">
                  <v-alert type="info" variant="tonal" rounded="xl" class="mb-4">
                    {{ t('pages.signIn.emailSentInfo', { email: emailAddr }) }}
                  </v-alert>
                  <div class="mb-4">
                    <OtpInput
                      v-model="challengeText"
                      :length="8"
                      :disabled="verifyLoading"
                      autofocus
                      @complete="doVerifyEmail"
                    />
                  </div>
                  <v-btn
                    color="primary"
                    rounded="pill"
                    block
                    size="large"
                    :disabled="challengeText.trim().length < 8"
                    :loading="verifyLoading"
                    @click="doVerifyEmail"
                  >
                    {{ t('pages.signIn.continue') }}
                    <v-icon end size="16">mdi-send</v-icon>
                  </v-btn>
                </template>

                <!-- SSH -->
                <template v-else-if="isSSH">
                  <v-card color="surface-container-low" border class="pa-3 mb-3">
                    <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.signIn.sshChallengePayload') }}</div>
                    <v-card color="surface-container-high" variant="flat" rounded="lg" class="pa-2">
                      <code class="text-caption cursor-pointer" style="word-break: break-all; user-select: text;"
                        @click="copySshCommand">{{ authRequestResp?.authChallenge || '' }}</code>
                    </v-card>
                  </v-card>

                  <v-card color="surface-container-low" border class="pa-3 mb-3">
                    <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.signIn.sshExampleCommand') }}</div>
                    <v-card color="surface-container-high" variant="flat" rounded="lg" class="pa-2">
                      <code class="text-caption cursor-pointer" style="word-break: break-all; user-select: text;"
                        @click="copySshCommand">{{ sshSignCommand }}</code>
                    </v-card>
                    <div class="d-flex mt-2">
                      <v-btn variant="text" size="x-small" color="primary" rounded="lg" class="text-none"
                        @click="copySshCommand">
                        <v-icon start size="12">mdi-content-copy</v-icon>
                        {{ copyBtnText }}
                      </v-btn>
                    </div>
                  </v-card>

                  <v-alert type="info" variant="tonal" rounded="xl" class="mb-4">
                    {{ t('pages.signIn.sshSignHint') }}
                  </v-alert>

                  <v-card color="surface-container-low" border rounded="xl" class="pa-4 mb-3">
                    <v-textarea
                      v-model="challengeText"
                      :label="t('pages.signIn.challengeText')"
                      :placeholder="t('pages.signIn.sshPlaceholder')"
                      auto-grow
                      variant="solo-filled"
                      rounded="xl"
                      flat
                      bg-color="surface-container-high"
                      hide-details
                      rows="5"
                    />
                  </v-card>

                  <v-btn
                    color="primary"
                    rounded="pill"
                    block
                    size="large"
                    :disabled="!challengeText.trim()"
                    :loading="verifyLoading"
                    @click="doVerifySSH"
                  >
                    <v-icon start>mdi-send</v-icon>
                    {{ t('pages.signIn.continue') }}
                  </v-btn>
                </template>

                <div class="d-flex justify-center mt-4 ga-2">
                  <v-btn variant="text" color="medium-emphasis" size="small" rounded="lg"
                    @click="currentStep = 'choose'" class="text-none">
                    <v-icon start size="14">mdi-arrow-left</v-icon>
                    {{ t('pages.peering.back') }}
                  </v-btn>
                </div>

                <!-- Email sent snackbar -->
                <v-snackbar v-model="emailSentSnackbar" :timeout="5000" color="success" location="bottom right" rounded="lg" variant="elevated">
                  <div class="d-flex align-center">
                    <v-icon start size="20" class="mr-2">mdi-check-circle-outline</v-icon>
                    {{ t('pages.signIn.emailSentSnackbar', { email: emailAddr }) }}
                  </div>
                  <template #actions>
                    <v-btn icon size="small" rounded="lg" variant="text" @click="emailSentSnackbar = false">
                      <v-icon>mdi-close</v-icon>
                    </v-btn>
                  </template>
                </v-snackbar>
              </template>

              <!-- ═══════ Step 4: Done ═══════ -->
              <template v-if="currentStep === 'done'">
                <div class="d-flex flex-column align-center text-center">
                  <v-icon size="56" color="primary" class="mb-4">mdi-check-circle</v-icon>
                  <h1 class="text-h4 font-weight-bold mb-2">{{ t('pages.signIn.welcome') }}</h1>
                  <p class="text-body-2 text-medium-emphasis mb-6">{{ t('pages.signIn.welcomeBack', { name: authQueryResp?.person || '' }) }}</p>
                  <v-btn color="primary" rounded="pill" @click="router.replace('/manage')">
                    <v-icon start size="16">mdi-view-dashboard</v-icon>
                    {{ t('pages.signIn.goToDashboard') }}
                  </v-btn>
                </div>
              </template>

            </div>
          </transition>
        </div>

        <!-- Error snackbar -->
        <v-snackbar v-model="snackbarError" :timeout="5000" color="error" location="bottom right" rounded="lg" variant="elevated">
          <div class="d-flex align-center">
            <v-icon start size="20" class="mr-2">mdi-alert-circle-outline</v-icon>
            {{ t('pages.signIn.errorOccurred') }}
          </div>
          <template #actions>
            <v-btn icon size="small" rounded="lg" variant="text" @click="snackbarError = false">
              <v-icon>mdi-close</v-icon>
            </v-btn>
          </template>
        </v-snackbar>

      </div>
    </v-container>
  </section>
</template>

<style>
.signin-hero-badge {
  width: 60px;
  height: 60px;
  border-radius: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgb(var(--v-theme-primary-container));
  color: rgb(var(--v-theme-on-primary-container));
}

.step-enter-active,
.step-leave-active {
  transition: opacity 0.22s cubic-bezier(0.2, 0, 0, 1), transform 0.22s cubic-bezier(0.2, 0, 0, 1);
}

.step-enter-from {
  opacity: 0;
  transform: translateY(12px);
}

.step-leave-to {
  opacity: 0;
  transform: translateY(-12px);
}
</style>

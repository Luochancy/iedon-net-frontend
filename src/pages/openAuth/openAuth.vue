<!--
*******************************************************************
pages/openAuth/openAuth.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AuthOpenResponse, makeRequest } from '../../common/packetHandler'
import { registerPageTitle, setLoggedInSession, showSnackbar } from '../../common/helper'
import { discoverAuth, finishBrowserLogin, oidcBindingKey, sessionPerson } from '../../common/auth'
import type { OidcComplete } from '../../common/auth'

const t = useI18n().t
const router = useRouter()
const route = useRoute()

onMounted(async () => {
    window.scrollTo(0, 0)
    await router.isReady()
    registerPageTitle(t('pages.signIn.completingSignIn'))

    const provider = route.params.provider
    if (typeof provider === 'string' && provider) return configuredOidc(provider)

    const { type, token, code, state, params, signature } = route.query
    window.history.replaceState(window.history.state, '', route.path)
    if (await discoverAuth(t) !== 'legacy') return signInFailed()

    if ((type === 'kioubit' || (!type && token === 'kioubit.dn42')) &&
        typeof params === 'string' && typeof signature === 'string' && params && signature) {
        return kioubit(params, signature)
    }
    if (type === 'oidc' && typeof code === 'string' && typeof state === 'string') return oidcLogin(code, state)
    return signInFailed()
})

const signInFailed = () => {
    showSnackbar(t('pages.signIn.signInFailed'), 'error')
    router.replace({ path: '/signin' })
}

async function configuredOidc(provider: string) {
    const query = window.location.search
    window.history.replaceState(window.history.state, '', route.path)
    try {
        const storageKey = oidcBindingKey(provider)
        const binding = sessionStorage.getItem(storageKey)
        sessionStorage.removeItem(storageKey)
        if (!binding || !query || await discoverAuth(t) !== 'browser') return signInFailed()
        const result = await makeRequest(t, `/auth/oidc/${encodeURIComponent(provider)}/complete`, { query, binding }, true)
        const data = result.response as OidcComplete | undefined
        if (!result.success || !data) return signInFailed()
        if (data.status === 'cancelled') return router.replace({ name: 'signin' })
        if (data.status !== 'signed_in' || !await finishBrowserLogin(t)) return signInFailed()
        showSnackbar(t('pages.signIn.welcomeBack', { name: sessionPerson.value || 'PeerHub' }))
        return router.replace({ name: 'manage' })
    } catch {
        return signInFailed()
    }
}

const oidcLogin = async (code: string, state: string) => {
    try {
        const savedState = sessionStorage.getItem('oidc_state')
        const codeVerifier = sessionStorage.getItem('oidc_code_verifier')
        sessionStorage.removeItem('oidc_state')
        sessionStorage.removeItem('oidc_code_verifier')

        if (!code || !state || !savedState || state !== savedState || !codeVerifier) return signInFailed()

        const resp = await makeRequest(t, '/auth', {
            action: 'open',
            type: 'oidc',
            data: { code, code_verifier: codeVerifier }
        })
        if (resp.success && resp.response) {
            const data = resp.response as AuthOpenResponse
            if (!data?.authResult || !data.token) return signInFailed()

            setLoggedInSession(data.token, data.asn, data.person, data.email)

            showSnackbar(t('pages.signIn.welcomeBack', { name: data.person || data.asn }))
            router.replace({ path: '/' })
            window.scrollTo(0, 0)
            return
        }
        signInFailed()
    } catch (error) {
        console.error(error)
        signInFailed()
    }
}

const kioubit = async (params: string, signature: string) => {
    try {
        const resp = await makeRequest(t, '/auth', {
            action: 'open',
            type: "kioubit",
            data: {
                params,
                signature
            }
        })
        if (resp.success && resp.response) {
            const data = resp.response as AuthOpenResponse
            if (!data?.authResult || !data.token) return signInFailed()

            setLoggedInSession(data.token, data.asn, data.person, data.email)

            showSnackbar(t('pages.signIn.welcomeBack', { name: data.person || data.asn }))
            router.replace({ path: '/' })
            window.scrollTo(0, 0)
            return
        }
        signInFailed()
    } catch (error) {
        console.error(error)
        signInFailed()
    }
}

</script>

<template>
    <section class="signin-page">
        <v-container class="pa-6" max-width="488">
            <v-card color="surface-container-low" rounded="xl" border class="pa-5" role="status">
                <div class="d-flex align-center ga-3">
                    <v-avatar color="primary-container" rounded="lg" size="44">
                        <v-icon color="on-primary-container" size="24" aria-hidden="true">mdi-shield-check-outline</v-icon>
                    </v-avatar>
                    <h1 class="text-subtitle-1 font-weight-bold flex-grow-1">{{ t('pages.signIn.completingSignIn') }}</h1>
                    <v-progress-circular indeterminate color="primary" size="24" width="3" aria-hidden="true" />
                </div>
            </v-card>
        </v-container>
    </section>
</template>

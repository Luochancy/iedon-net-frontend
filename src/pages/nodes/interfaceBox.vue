<!--
*******************************************************************
pages/nodes/interfaceBox.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { IPV4_REGEX, IPV6_REGEX } from '../../common/helper'
import { RouterInfoResponse, RouterMetadata } from '../../common/packetHandler'
import PeerInfoCard from './peerInfoCard.vue'
import { ref } from 'vue'

const HOSTNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/
const IPV6_LINK_LOCAL_PREFIX_RE = /^fe[89ab][0-9a-f]:/i

const parseHostPortEndpoint = (raw: string): string | null => {
    const s = raw.trim()
    if (!s || /[\s/@?#\\]/.test(s)) return null
    let host = ''
    let portStr = ''
    if (s.startsWith('[')) {
        const closeIdx = s.indexOf(']')
        if (closeIdx === -1 || s[closeIdx + 1] !== ':') return null
        host = s.slice(1, closeIdx)
        portStr = s.slice(closeIdx + 2)
        if (!IPV6_REGEX.test(host)) return null
    } else {
        const colonIdx = s.lastIndexOf(':')
        if (colonIdx <= 0 || s.indexOf(':') !== colonIdx) return null
        host = s.slice(0, colonIdx)
        portStr = s.slice(colonIdx + 1)
        if (!IPV4_REGEX.test(host) && !HOSTNAME_REGEX.test(host)) return null
        if (host.length > 253) return null
    }
    if (!/^\d{1,5}$/.test(portStr)) return null
    const port = Number(portStr)
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null
    return s.startsWith('[') ? `[${host}]:${port}` : `${host}:${port}`
}

const showErrorDialog = ref(false)
const errorDialogTitle = ref('')
const errorDialogContent = ref('')

const showError = (title: string, content: string) => {
    errorDialogTitle.value = title
    errorDialogContent.value = content
    showErrorDialog.value = true
}

const props = defineProps<{
    router: RouterMetadata,
    nextStep: Function,
    prevStep: Function,
    routerInfo: RouterInfoResponse | null, preferenceForm: {
        linkType: string,
        bgpExtensions: ("mp-bgp" | "extended-nexthop")[],
        routingPolicy: number
    },
    interfaceForm: {
        useIpv4: boolean,
        ipv4: string,
        useIpv6: boolean,
        ipv6: string,
        useIpv6LinkLocal: boolean,
        ipv6LinkLocal: string,
        endpoint: string,
        credential: string,
        mtu: number
    }
}>()

const t = useI18n().t

const checkAndContinue = () => {
    props.interfaceForm.ipv4 = props.interfaceForm.useIpv4 ? props.interfaceForm.ipv4.trim() : ''
    props.interfaceForm.ipv6 = props.interfaceForm.useIpv6 ? props.interfaceForm.ipv6.trim() : ''
    props.interfaceForm.ipv6LinkLocal = props.interfaceForm.useIpv6LinkLocal ? props.interfaceForm.ipv6LinkLocal.trim() : ''
    props.interfaceForm.endpoint = props.interfaceForm.endpoint.trim()
    props.interfaceForm.credential = props.interfaceForm.credential.trim()

    if (props.preferenceForm.linkType === 'direct') {
        props.interfaceForm.endpoint = ''
        props.interfaceForm.credential = ''
    } else if (props.preferenceForm.linkType === 'gre' || props.preferenceForm.linkType === 'ip6gre') {
        props.interfaceForm.credential = ''
    }

    if ((!props.interfaceForm.ipv4 && !props.interfaceForm.ipv6 && !props.interfaceForm.ipv6LinkLocal) ||
        (!props.interfaceForm.useIpv4 && !props.interfaceForm.useIpv6 && !props.interfaceForm.useIpv6LinkLocal)) {
        showError(t('pages.peering.step2'), t('pages.peering.mustEnableAtleastOneProtocol'))
        return
    }

    if (props.preferenceForm.linkType !== 'direct' &&
        props.preferenceForm.linkType !== 'gre' &&
        props.preferenceForm.linkType !== 'ip6gre' &&
        !props.interfaceForm.credential) {
        showError(t('pages.peering.step2'), t('pages.peering.mustEnterTunnelInformation'))
        return
    }

    if (!props.interfaceForm.mtu || !Number.isInteger(props.interfaceForm.mtu) || props.interfaceForm.mtu < 1280 || props.interfaceForm.mtu > 9999) {
        showError(t('pages.peering.step2'), t('pages.peering.inputValidMTU'))
        return
    }

    if (!props.routerInfo || !props.routerInfo.passthrough) {
        showError(t('pages.peering.step2'), t('pages.signIn.errorOccurred'))
        return
    }

    if ((props.interfaceForm.useIpv4 && !props.interfaceForm.ipv4) ||
        (props.interfaceForm.useIpv6 && !props.interfaceForm.ipv6) ||
        (props.interfaceForm.useIpv6LinkLocal && !props.interfaceForm.ipv6LinkLocal)) {
        showError(t('pages.peering.step2'), t('pages.peering.inputValid'))
        return
    }

    try {
        if ((props.interfaceForm.ipv4 !== '' && !IPV4_REGEX.test(props.interfaceForm.ipv4)) ||
            (props.interfaceForm.ipv6 !== '' && !IPV6_REGEX.test(props.interfaceForm.ipv6)) ||
            (props.interfaceForm.ipv6LinkLocal !== '' && !IPV6_REGEX.test(props.interfaceForm.ipv6LinkLocal))) {
            throw new Error('Invalid IP')
        }

        if (props.interfaceForm.ipv6LinkLocal !== '' &&
            !IPV6_LINK_LOCAL_PREFIX_RE.test(props.interfaceForm.ipv6LinkLocal)) {
            throw new Error('Invalid IPv6 Link Local')
        }

        if (props.interfaceForm.endpoint !== '') {
            if (props.preferenceForm.linkType === 'gre') {
                if (!IPV4_REGEX.test(props.interfaceForm.endpoint)) throw new Error('Invalid endpoint for GRE')
            } else if (props.preferenceForm.linkType === 'ip6gre') {
                if (!IPV6_REGEX.test(props.interfaceForm.endpoint)) throw new Error('Invalid endpoint for IP6GRE')
            } else if (props.preferenceForm.linkType === 'direct') {
                if (!IPV4_REGEX.test(props.interfaceForm.endpoint) && !IPV6_REGEX.test(props.interfaceForm.endpoint)) {
                    throw new Error('Invalid endpoint for Direct')
                }
            } else {
                const parsed = parseHostPortEndpoint(props.interfaceForm.endpoint)
                if (!parsed) throw new Error('Invalid endpoint')
                props.interfaceForm.endpoint = parsed
            }
        } else {
            if (props.preferenceForm.linkType !== 'wireguard' && props.preferenceForm.linkType !== 'direct') {
                throw new Error('Invalid endpoint')
            }
            props.interfaceForm.endpoint = ''
        }

    } catch /*(error)*/ {
        showError(t('pages.peering.step2'), t('pages.peering.inputValid'))
        return
    }

    props.nextStep()
}
</script>

<template>
    <peer-info-card :router="props.router" :router-info="props.routerInfo" :link-type="props.preferenceForm.linkType"></peer-info-card>
    <v-form class="interface-form">

        <!-- IPv4 -->
        <div class="form-card mb-4">
            <div class="section-label mb-2">{{ t('pages.peering.ipv4') }}</div>
            <v-switch v-model="props.interfaceForm.useIpv4" :label="t('pages.peering.useIpv4')" color="primary" hide-details class="mb-3" />
            <v-textarea v-if="props.interfaceForm.useIpv4" v-model="props.interfaceForm.ipv4"
                :label="t('pages.peering.ipv4')" auto-grow rows="1" variant="outlined" rounded="lg" density="comfortable"
                :placeholder="`${t('pages.signIn.pleaseInput')} ${t('pages.peering.ipv4')}`" />
        </div>

        <!-- IPv6 -->
        <div class="form-card mb-4">
            <div class="section-label mb-2">{{ t('pages.peering.ipv6') }}</div>
            <v-switch v-model="interfaceForm.useIpv6" :label="t('pages.peering.useIpv6')" color="primary" hide-details class="mb-3" />
            <v-textarea v-if="props.interfaceForm.useIpv6" v-model="props.interfaceForm.ipv6"
                :label="t('pages.peering.ipv6')" auto-grow rows="1" variant="outlined" rounded="lg" density="comfortable"
                :placeholder="`${t('pages.signIn.pleaseInput')} ${t('pages.peering.ipv6')}`" />
        </div>

        <!-- IPv6 LL -->
        <div class="form-card mb-4">
            <div class="section-label mb-2">{{ t('pages.peering.ipv6LinkLocal') }}</div>
            <v-switch v-model="interfaceForm.useIpv6LinkLocal" :label="t('pages.peering.useIpv6LinkLocal')" color="primary" hide-details class="mb-3" />
            <v-textarea v-if="props.interfaceForm.useIpv6LinkLocal" v-model="props.interfaceForm.ipv6LinkLocal"
                :label="t('pages.peering.ipv6LinkLocal')" auto-grow rows="1" variant="outlined" rounded="lg" density="comfortable"
                :placeholder="`${t('pages.signIn.pleaseInput')} ${t('pages.peering.ipv6LinkLocal')}`" />
        </div>

        <!-- Endpoint & Credential — hidden for direct (no tunnel) -->
        <div v-if="props.preferenceForm.linkType !== 'direct'" class="form-card mb-4">
            <div class="section-label mb-3">{{ t('pages.peering.endpoint') }} &amp; {{ t('pages.peering.credential') }}</div>
            <v-textarea
                v-model="props.interfaceForm.endpoint"
                :label="t('pages.peering.endpoint')" auto-grow rows="1" variant="outlined" rounded="lg" density="comfortable"
                :placeholder="`${t('pages.peering.tunnelEndpointHint')}`"
                class="mb-3" />

            <v-textarea
                v-if="props.preferenceForm.linkType !== 'gre' && props.preferenceForm.linkType !== 'ip6gre'"
                v-model="props.interfaceForm.credential"
                :label="t('pages.peering.credential')" auto-grow rows="1" variant="outlined" rounded="lg" density="comfortable"
                :placeholder="`${t('pages.peering.tunnelCredentialHint')}`"
                class="mb-3" />
        </div>

        <!-- MTU -->
        <div class="form-card mb-4">
            <div class="section-label mb-3">{{ t('pages.peering.mtu') }}</div>
            <v-text-field v-model.number="props.interfaceForm.mtu" variant="outlined" rounded="lg" density="comfortable"
                :label="t('pages.peering.mtu')" type="number" :min="1280" :max="9999"
                :placeholder="`${t('pages.signIn.pleaseInput')} MTU`" />
        </div>

        <div class="d-flex justify-center mt-6 ga-3">
            <v-btn variant="outlined" rounded="xl" @click="props.prevStep()">{{ t('pages.peering.back') }}</v-btn>
            <v-btn color="primary" prepend-icon="mdi-send" rounded="pill" @click="checkAndContinue">
                {{ t('pages.signIn.continue') }}
            </v-btn>
        </div>
    </v-form>

    <v-dialog v-model="showErrorDialog" max-width="400">
        <v-card rounded="xl" class="pa-2">
            <v-card-title class="text-h6">{{ errorDialogTitle }}</v-card-title>
            <v-card-text>{{ errorDialogContent }}</v-card-text>
            <v-card-actions>
                <v-spacer />
                <v-btn color="primary" @click="showErrorDialog = false" rounded="xl">{{ t('common.ok') }}</v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<style scoped>
.interface-form {
    padding: 0;
}

/* ============================================================
   Form Card
   ============================================================ */
.form-card {
    background: rgba(var(--v-theme-surface-variant), 0.35);
    border-radius: 12px;
    padding: 16px;
    margin-bottom: 12px;
}

/* ============================================================
   Section Label
   ============================================================ */
.section-label {
    font-size: 11px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
    text-transform: uppercase;
    letter-spacing: 0.04em;
}
</style>

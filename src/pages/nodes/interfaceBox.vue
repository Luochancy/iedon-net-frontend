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
import { isDirectLikeLinkType, isIxLinkType } from '../../common/linkType'
import PeerInfoCard from './peerInfoCard.vue'
import { computed, ref } from 'vue'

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
    routerInfo: RouterInfoResponse | null,
    preferenceForm: {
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

const { t } = useI18n()

const isDirectLike = computed(() => isDirectLikeLinkType(props.preferenceForm.linkType))
const isIx = computed(() => isIxLinkType(props.preferenceForm.linkType))
const isGre = computed(() => props.preferenceForm.linkType === 'gre' || props.preferenceForm.linkType === 'ip6gre')

const ixLocalIps = computed(() => (isIx.value ? props.routerInfo?.directLocalIps || null : null))
const ixStrictFamilies = computed(() => Boolean(isIx.value && ixLocalIps.value && !ixLocalIps.value.managePeerIP))
const ixAllowsIpv4 = computed(() => !ixStrictFamilies.value || Boolean(ixLocalIps.value?.ipv4))
const ixAllowsIpv6 = computed(() => !ixStrictFamilies.value || Boolean(ixLocalIps.value?.ipv6))
const ixAllowsIpv6LinkLocal = computed(() => !ixStrictFamilies.value || Boolean(ixLocalIps.value?.ipv6LinkLocal))
const ixSubnet4 = computed(() => ixLocalIps.value?.subnet4 || '')
const ixSubnet6 = computed(() => ixLocalIps.value?.subnet6 || '')

const mtuPresets = computed(() => {
    const set = new Set<number>([1420, 1456, 1476, 1500])
    const def = props.routerInfo?.directLocalIps?.defaultMTU
    if (def && def >= 1280 && def <= 9999) set.add(def)
    return Array.from(set).sort((a, b) => a - b)
})

const checkAndContinue = () => {
    if (!ixAllowsIpv4.value) {
        props.interfaceForm.useIpv4 = false
        props.interfaceForm.ipv4 = ''
    }
    if (!ixAllowsIpv6.value) {
        props.interfaceForm.useIpv6 = false
        props.interfaceForm.ipv6 = ''
    }
    if (!ixAllowsIpv6LinkLocal.value) {
        props.interfaceForm.useIpv6LinkLocal = false
        props.interfaceForm.ipv6LinkLocal = ''
    }
    props.interfaceForm.ipv4 = props.interfaceForm.useIpv4 ? props.interfaceForm.ipv4.trim() : ''
    props.interfaceForm.ipv6 = props.interfaceForm.useIpv6 ? props.interfaceForm.ipv6.trim() : ''
    props.interfaceForm.ipv6LinkLocal = props.interfaceForm.useIpv6LinkLocal ? props.interfaceForm.ipv6LinkLocal.trim() : ''
    props.interfaceForm.endpoint = props.interfaceForm.endpoint.trim()
    props.interfaceForm.credential = props.interfaceForm.credential.trim()

    if (isDirectLike.value) {
        props.interfaceForm.endpoint = ''
        props.interfaceForm.credential = ''
        const fixedMtu = props.routerInfo?.directLocalIps?.defaultMTU
        if (fixedMtu && fixedMtu >= 1280 && fixedMtu <= 9999) {
            props.interfaceForm.mtu = fixedMtu
        }
    } else if (isGre.value) {
        props.interfaceForm.credential = ''
    }

    if ((!props.interfaceForm.ipv4 && !props.interfaceForm.ipv6 && !props.interfaceForm.ipv6LinkLocal) ||
        (!props.interfaceForm.useIpv4 && !props.interfaceForm.useIpv6 && !props.interfaceForm.useIpv6LinkLocal)) {
        showError(t('pages.peering.step2'), t('pages.peering.mustEnableAtleastOneProtocol'))
        return
    }

    if (!isDirectLike.value && !isGre.value && !props.interfaceForm.credential) {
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
            } else if (isDirectLike.value) {
                if (!IPV4_REGEX.test(props.interfaceForm.endpoint) && !IPV6_REGEX.test(props.interfaceForm.endpoint)) {
                    throw new Error('Invalid endpoint for Direct/IX')
                }
            } else {
                const parsed = parseHostPortEndpoint(props.interfaceForm.endpoint)
                if (!parsed) throw new Error('Invalid endpoint')
                props.interfaceForm.endpoint = parsed
            }
        } else {
            if (props.preferenceForm.linkType !== 'wireguard' && !isDirectLike.value) {
                throw new Error('Invalid endpoint')
            }
            props.interfaceForm.endpoint = ''
        }
    } catch {
        showError(t('pages.peering.step2'), t('pages.peering.inputValid'))
        return
    }

    props.nextStep()
}
</script>

<template>
    <peer-info-card :router="props.router" :router-info="props.routerInfo" :link-type="props.preferenceForm.linkType"></peer-info-card>

    <v-form class="interface-form" @submit.prevent="checkAndContinue">
        <!-- Address Families Group -->
        <div class="form-card mb-4">
            <div class="section-label mb-3">{{ t('pages.manage.session.ipAddresses') }}</div>

            <!-- IPv4 -->
            <div class="proto-row mb-3">
                <div class="d-flex align-center flex-wrap ga-2">
                    <v-switch
                        v-model="props.interfaceForm.useIpv4"
                        :label="t('pages.peering.useIpv4')"
                        :disabled="!ixAllowsIpv4"
                        color="primary"
                        density="compact"
                        hide-details
                    />
                    <v-chip v-if="!ixAllowsIpv4" size="x-small" variant="tonal" rounded="lg">
                        {{ t('pages.peering.ixFamilyUnsupported') }}
                    </v-chip>
                </div>
                <v-expand-transition>
                    <div v-if="props.interfaceForm.useIpv4 && ixAllowsIpv4" class="mt-2">
                        <v-text-field
                            v-model="props.interfaceForm.ipv4"
                            :label="t('pages.peering.ipv4')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            :hint="ixSubnet4 ? t('pages.peering.ixSubnetHint', { subnet: ixSubnet4 }) : undefined"
                            :persistent-hint="!!ixSubnet4"
                            :hide-details="!ixSubnet4"
                            :placeholder="ixSubnet4 || '172.20.x.x'"
                        />
                    </div>
                </v-expand-transition>
            </div>

            <!-- IPv6 -->
            <div class="proto-row mb-3">
                <div class="d-flex align-center flex-wrap ga-2">
                    <v-switch
                        v-model="props.interfaceForm.useIpv6"
                        :label="t('pages.peering.useIpv6')"
                        :disabled="!ixAllowsIpv6"
                        color="primary"
                        density="compact"
                        hide-details
                    />
                    <v-chip v-if="!ixAllowsIpv6" size="x-small" variant="tonal" rounded="lg">
                        {{ t('pages.peering.ixFamilyUnsupported') }}
                    </v-chip>
                </div>
                <v-expand-transition>
                    <div v-if="props.interfaceForm.useIpv6 && ixAllowsIpv6" class="mt-2">
                        <v-text-field
                            v-model="props.interfaceForm.ipv6"
                            :label="t('pages.peering.ipv6')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            :hint="ixSubnet6 ? t('pages.peering.ixSubnetHint', { subnet: ixSubnet6 }) : undefined"
                            :persistent-hint="!!ixSubnet6"
                            :hide-details="!ixSubnet6"
                            :placeholder="ixSubnet6 || 'fd42::x'"
                        />
                    </div>
                </v-expand-transition>
            </div>

            <!-- IPv6 Link-Local -->
            <div class="proto-row">
                <div class="d-flex align-center flex-wrap ga-2">
                    <v-switch
                        v-model="props.interfaceForm.useIpv6LinkLocal"
                        :label="t('pages.peering.useIpv6LinkLocal')"
                        :disabled="!ixAllowsIpv6LinkLocal"
                        color="primary"
                        density="compact"
                        hide-details
                    />
                    <v-chip v-if="!ixAllowsIpv6LinkLocal" size="x-small" variant="tonal" rounded="lg">
                        {{ t('pages.peering.ixFamilyUnsupported') }}
                    </v-chip>
                </div>
                <v-expand-transition>
                    <div v-if="props.interfaceForm.useIpv6LinkLocal && ixAllowsIpv6LinkLocal" class="mt-2">
                        <v-text-field
                            v-model="props.interfaceForm.ipv6LinkLocal"
                            :label="t('pages.peering.ipv6LinkLocal')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            hide-details
                            placeholder="fe80::xxxx"
                        />
                    </div>
                </v-expand-transition>
            </div>
        </div>

        <!-- Endpoint & Credential — hidden for direct Ethernet and IX (no tunnel) -->
        <div v-if="!isDirectLike" class="form-card mb-4">
            <div class="section-label mb-3">{{ t('pages.peering.endpoint') }}<span v-if="!isGre"> &amp; {{ t('pages.peering.credential') }}</span></div>
            <v-text-field
                v-model="props.interfaceForm.endpoint"
                :label="t('pages.peering.endpoint')"
                variant="outlined"
                rounded="lg"
                density="comfortable"
                :placeholder="t('pages.peering.tunnelEndpointHint')"
                :class="{ 'mb-3': !isGre }"
                hide-details
            />

            <v-text-field
                v-if="!isGre"
                v-model="props.interfaceForm.credential"
                :label="t('pages.peering.credential')"
                variant="outlined"
                rounded="lg"
                density="comfortable"
                :placeholder="t('pages.peering.tunnelCredentialHint')"
                hide-details
            />
        </div>

        <!-- MTU -->
        <div class="form-card mb-4">
            <template v-if="isDirectLike">
                <div class="d-flex align-center justify-space-between flex-wrap ga-2">
                    <div>
                        <div class="section-label">{{ t('pages.peering.mtu') }}</div>
                        <div class="text-caption text-medium-emphasis mt-1">{{ t('pages.peering.ixFixedMtuHint') }}</div>
                    </div>
                    <v-chip size="small" variant="tonal" color="primary" rounded="lg" class="font-mono font-weight-semibold">
                        MTU {{ props.interfaceForm.mtu }}
                    </v-chip>
                </div>
            </template>
            <template v-else>
                <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3">
                    <span class="section-label">{{ t('pages.peering.mtu') }}</span>
                    <div class="d-flex flex-wrap ga-1">
                        <v-chip
                            v-for="preset in mtuPresets"
                            :key="preset"
                            size="x-small"
                            rounded="lg"
                            :variant="props.interfaceForm.mtu === preset ? 'flat' : 'outlined'"
                            :color="props.interfaceForm.mtu === preset ? 'primary' : undefined"
                            class="font-mono cursor-pointer"
                            @click="props.interfaceForm.mtu = preset"
                        >
                            {{ preset }}
                        </v-chip>
                    </div>
                </div>
                <v-text-field
                    v-model.number="props.interfaceForm.mtu"
                    variant="outlined"
                    rounded="lg"
                    density="comfortable"
                    :label="t('pages.peering.mtu')"
                    type="number"
                    :min="1280"
                    :max="9999"
                    hide-details
                />
            </template>
        </div>

        <div class="d-flex justify-center mt-6 ga-3">
            <v-btn variant="tonal" rounded="pill" prepend-icon="mdi-arrow-left" class="px-6" @click="props.prevStep()">
                {{ t('pages.peering.back') }}
            </v-btn>
            <v-btn type="submit" color="primary" variant="flat" append-icon="mdi-arrow-right" rounded="pill" class="px-7">
                {{ t('pages.signIn.continue') }}
            </v-btn>
        </div>
    </v-form>

    <v-dialog v-model="showErrorDialog" max-width="400">
        <v-card rounded="xl" color="surface-container-low" class="pa-2">
            <v-card-title class="text-h6 pt-4 px-5">{{ errorDialogTitle }}</v-card-title>
            <v-card-text class="px-5 text-body-2 text-medium-emphasis">{{ errorDialogContent }}</v-card-text>
            <v-card-actions class="px-5 pb-4">
                <v-spacer />
                <v-btn color="primary" variant="flat" rounded="pill" class="px-5" @click="showErrorDialog = false">{{ t('common.ok') }}</v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<style scoped>
.form-card {
    background-color: rgb(var(--v-theme-surface-container-high));
    border-radius: 18px;
    padding: 16px 18px;
}

.section-label {
    font-size: 12px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
    letter-spacing: 0.03em;
}

.cursor-pointer {
    cursor: pointer;
}
</style>

<!--
*******************************************************************
pages/nodes/preferenceBox.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { isAdmin } from '../../common/helper'
import { RouterMetadata, RoutingPolicy } from '../../common/packetHandler'
import { findRouterIxMeta, getLinkTypeDisplayLabel, isDirectLikeLinkType, isIxLinkType } from '../../common/linkType'

const props = defineProps<{
    router: RouterMetadata,
    nextStep: Function,
    preferenceForm: {
        asn: string,
        linkType: string,
        bgpExtensions: ("mp-bgp" | "extended-nexthop")[],
        routingPolicy: number
    },
    isEditMode?: boolean,
    existingSession?: any,
    reuseExistingConfig?: boolean
}>()

const emit = defineEmits<{
    'update:reuseExistingConfig': [value: boolean]
}>()

const updateReuseConfig = (value: boolean) => {
    emit('update:reuseExistingConfig', value)
}

const { t } = useI18n()
const router = useRouter()

const backToTop = () => {
    router.back()
    nextTick(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
}

const getLinkIcon = (linkType: string) => {
    if (isIxLinkType(linkType)) return 'mdi-swap-horizontal-bold'
    const map: Record<string, string> = {
        wireguard: 'mdi-lightning-bolt',
        openvpn: 'mdi-web',
        ipsec: 'mdi-shield-key-outline',
        gre: 'mdi-wifi',
        ip6gre: 'mdi-wifi',
        direct: 'mdi-lan-connect',
    }
    return map[linkType] || 'mdi-connection'
}

const getLinkSubtext = (linkType: string) => {
    if (isIxLinkType(linkType)) {
        const meta = findRouterIxMeta(props.router, linkType)
        if (meta) {
            return [meta.interface, meta.ipv4 || meta.ipv6].filter(Boolean).join(' · ')
        }
        return t('pages.peering.ixTitle')
    }
    const subtextMap: Record<string, string> = {
        wireguard: 'pages.peering.linkSubtext.wireguard',
        direct: 'pages.peering.linkSubtext.direct',
        gre: 'pages.peering.linkSubtext.gre',
        ip6gre: 'pages.peering.linkSubtext.ip6gre',
        openvpn: 'pages.peering.linkSubtext.openvpn',
        ipsec: 'pages.peering.linkSubtext.ipsec',
    }
    const key = subtextMap[linkType]
    return key ? t(key) : ''
}

const toggleExtension = (ext: "mp-bgp" | "extended-nexthop") => {
    const idx = props.preferenceForm.bgpExtensions.indexOf(ext)
    if (idx >= 0) {
        props.preferenceForm.bgpExtensions.splice(idx, 1)
    } else {
        props.preferenceForm.bgpExtensions.push(ext)
    }
}

const ALL_ROUTING_POLICIES: RoutingPolicy[] = [
    RoutingPolicy.FULL,
    RoutingPolicy.TRANSIT,
    RoutingPolicy.PEER,
    RoutingPolicy.DOWNSTREAM,
    RoutingPolicy.UPSTREAM
]

const availablePolicySet = computed(() => {
    const provided = props.router.allowedPolicies
    const fallback = new Set(ALL_ROUTING_POLICIES)
    if (!provided || provided.length === 0) return fallback
    return new Set(provided)
})

const routingPolicyOptions = computed(() => {
    const set = availablePolicySet.value
    return ALL_ROUTING_POLICIES
        .filter(policy => !(policy === RoutingPolicy.UPSTREAM && !isAdmin.value))
        .map(policy => {
            const key = RoutingPolicy[policy]
            return {
                value: policy,
                label: t(`pages.peering.routingPolicyTypes.${key}`),
                description: t(`pages.peering.routingPolicyTypes.${key}_DESC`),
                disabled: !set.has(policy)
            }
        })
})

let routingPolicyWatcherStopHandle: Function | null = null
onMounted(() => {
    routingPolicyWatcherStopHandle = watch(routingPolicyOptions, (options) => {
        const validOption = options.find(option => option.value === props.preferenceForm.routingPolicy && !option.disabled)
        if (validOption) return
        const fallbackOption = options.find(option => !option.disabled)
        if (fallbackOption) {
            props.preferenceForm.routingPolicy = fallbackOption.value
        }
    }, { immediate: true })
    try {
        const urlParams = new URLSearchParams(window.location.search)
        const linkTypeParam = urlParams.get('linkType')
        const matchedLinkType = props.router.linkTypes.find(type => type === linkTypeParam)
        if (matchedLinkType) {
            props.preferenceForm.linkType = matchedLinkType
        }
    } catch (e) {
        console.error('Failed to parse URL parameters', e)
    }
})

onUnmounted(() => {
    if (routingPolicyWatcherStopHandle) {
        routingPolicyWatcherStopHandle()
    }
})
</script>

<template>
    <div class="info-banner mb-6 d-flex align-center ga-3">
        <v-icon size="20" color="primary">mdi-information-outline</v-icon>
        <span class="text-body-2">{{ t('pages.peering.step1Introduction') }}</span>
    </div>

    <v-form class="preference-form">
        <v-text-field
            v-if="isAdmin"
            v-model="props.preferenceForm.asn"
            type="number"
            variant="outlined"
            rounded="lg"
            density="comfortable"
            :label="t('pages.peering.asn')"
            prefix="AS"
            :placeholder="`${t('pages.signIn.pleaseInput')} ${t('pages.peering.asn')}`"
            class="mb-6"
        />

        <!-- Link Type: Selectable MD3 Tonal Cards -->
        <div class="mb-6">
            <div class="section-label mb-3">{{ t('pages.peering.linkType') }}</div>
            <div class="link-type-grid">
                <div
                    v-for="linkType in props.router.linkTypes"
                    :key="`linkType_${linkType}`"
                    class="link-option-card"
                    :class="{ 'link-option-card--selected': props.preferenceForm.linkType === linkType }"
                    @click="props.preferenceForm.linkType = linkType"
                >
                    <div class="link-option-icon" :class="{ 'link-option-icon--selected': props.preferenceForm.linkType === linkType }">
                        <v-icon size="18">{{ getLinkIcon(linkType) }}</v-icon>
                    </div>
                    <div class="min-width-0 flex-grow-1">
                        <div class="text-body-2 font-weight-semibold">
                            {{ getLinkTypeDisplayLabel(t, linkType, props.router) }}
                        </div>
                        <div v-if="getLinkSubtext(linkType)" class="link-option-sub">
                            {{ getLinkSubtext(linkType) }}
                        </div>
                    </div>
                    <v-icon
                        size="18"
                        :color="props.preferenceForm.linkType === linkType ? 'primary' : 'outline'"
                    >
                        {{ props.preferenceForm.linkType === linkType ? 'mdi-check-circle' : 'mdi-circle-outline' }}
                    </v-icon>
                </div>
            </div>
        </div>

        <!-- BGP Extensions: Clean Toggle Cards -->
        <div class="mb-6" v-if="props.router.extensions && props.router.extensions.length > 0">
            <div class="section-label mb-3">{{ t('pages.peering.bgpExtensions') }}</div>
            <div class="d-flex flex-wrap ga-2">
                <v-chip
                    v-for="extension in props.router.extensions"
                    :key="`extension_${extension}`"
                    rounded="lg"
                    size="default"
                    :variant="props.preferenceForm.bgpExtensions.includes(extension) ? 'flat' : 'outlined'"
                    :color="props.preferenceForm.bgpExtensions.includes(extension) ? 'secondary-container' : undefined"
                    :class="props.preferenceForm.bgpExtensions.includes(extension) ? 'ext-chip--active' : 'ext-chip'"
                    @click="toggleExtension(extension)"
                >
                    <v-icon start size="16">
                        {{ props.preferenceForm.bgpExtensions.includes(extension) ? 'mdi-check' : 'mdi-plus' }}
                    </v-icon>
                    {{ t(`pages.peering['${extension}']`) }}
                </v-chip>
            </div>
        </div>

        <!-- Routing Policy -->
        <div class="mb-6">
            <div class="section-label mb-3">{{ t('pages.peering.routingPolicy') }}</div>
            <div class="d-flex flex-column ga-2">
                <div
                    v-for="option in routingPolicyOptions"
                    :key="`policy_${option.value}`"
                    class="policy-card"
                    :class="{
                        'policy-card--selected': props.preferenceForm.routingPolicy === option.value,
                        'policy-card--disabled': option.disabled
                    }"
                    @click="!option.disabled && (props.preferenceForm.routingPolicy = option.value)"
                >
                    <div class="d-flex align-start ga-3">
                        <v-icon
                            size="20"
                            class="mt-0.5 flex-shrink-0"
                            :color="props.preferenceForm.routingPolicy === option.value ? 'primary' : 'outline'"
                        >
                            {{ props.preferenceForm.routingPolicy === option.value ? 'mdi-radiobox-marked' : 'mdi-radiobox-blank' }}
                        </v-icon>
                        <div class="min-width-0">
                            <div class="policy-name">{{ option.label }}</div>
                            <div class="policy-description">{{ option.description }}</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Reuse existing config option for edit mode (only applies to tunnels with port/endpoint assignments) -->
        <div v-if="props.isEditMode && props.existingSession?.type === props.preferenceForm.linkType && !isDirectLikeLinkType(props.preferenceForm.linkType)" class="mb-5">
            <v-checkbox
                :model-value="props.reuseExistingConfig"
                @update:model-value="(val: boolean | null) => updateReuseConfig(val ?? false)"
                :label="t('pages.peering.reuseExistingConfig')"
                color="primary"
                hide-details
            />
        </div>

        <div class="d-flex justify-center mt-6 ga-3">
            <v-btn variant="tonal" rounded="pill" class="px-6" @click="backToTop()">{{ t('pages.peering.backTop') }}</v-btn>
            <v-btn color="primary" variant="flat" append-icon="mdi-arrow-right" rounded="pill" class="px-7" @click="props.nextStep()">
                {{ t('pages.signIn.continue') }}
            </v-btn>
        </div>
    </v-form>
</template>

<style scoped>
.min-width-0 {
    min-width: 0;
}

.info-banner {
    background-color: rgb(var(--v-theme-surface-container-high));
    border-radius: 16px;
    padding: 12px 16px;
    color: rgb(var(--v-theme-on-surface-variant));
}

.section-label {
    font-size: 12px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
    letter-spacing: 0.03em;
}

.link-type-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    gap: 10px;
}

.link-option-sub {
    font-size: 12px;
    line-height: 1.35;
    margin-top: 2px;
    color: rgb(var(--v-theme-on-surface-variant));
    font-variant-numeric: tabular-nums;
    word-break: break-word;
}

.link-option-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 16px;
    background-color: rgb(var(--v-theme-surface-container-high));
    border: 1.5px solid transparent;
    cursor: pointer;
    transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.15s var(--md-easing-emphasized);
}

.link-option-card:hover {
    border-color: rgba(var(--v-theme-primary), 0.4);
}

.link-option-card:active {
    transform: scale(0.985);
}

.link-option-card--selected {
    border-color: rgb(var(--v-theme-primary));
    background-color: rgba(var(--v-theme-primary), 0.08);
}

.link-option-icon {
    width: 36px;
    height: 36px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background-color: rgb(var(--v-theme-surface-container-low));
    color: rgb(var(--v-theme-on-surface-variant));
}

.link-option-icon--selected {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}

.ext-chip {
    color: rgb(var(--v-theme-on-surface-variant)) !important;
    border-color: rgba(var(--v-theme-outline), 0.5) !important;
    cursor: pointer;
}
.ext-chip--active {
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600;
    cursor: pointer;
}

.policy-card {
    background: rgb(var(--v-theme-surface-container-high));
    border: 1.5px solid transparent;
    border-radius: 16px;
    padding: 13px 16px;
    cursor: pointer;
    transition: border-color 0.18s ease, background-color 0.18s ease;
}

.policy-card:not(.policy-card--disabled):hover {
    border-color: rgba(var(--v-theme-primary), 0.4);
}

.policy-card--selected {
    border-color: rgb(var(--v-theme-primary));
    background-color: rgba(var(--v-theme-primary), 0.08);
}

.policy-card--disabled {
    opacity: 0.48;
    cursor: not-allowed;
}

.policy-name {
    font-weight: 600;
    font-size: 14px;
    color: rgb(var(--v-theme-on-surface));
}

.policy-description {
    font-size: 13px;
    margin-top: 3px;
    color: rgb(var(--v-theme-on-surface-variant));
    line-height: 1.45;
}
</style>

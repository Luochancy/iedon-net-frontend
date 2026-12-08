<!--
*******************************************************************
pages/nodes/peerInfoCard.vue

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
import { onMounted, onUnmounted, nextTick, ref, watch, computed } from 'vue'
import { RouterInfoResponse, RouterMetadata } from '../../common/packetHandler'
import { siteConfig, showSnackbar } from '../../common/helper'
import { parseI18nContent } from '../../common/i18nContent'
import { extractIxId, findRouterIxMeta, formatIxName, isDirectLikeLinkType, isIxLinkType } from '../../common/linkType'

// @ts-ignore
import markdown_it from 'markdown-it'
// @ts-ignore
import mila from 'markdown-it-link-attributes'

const md = new markdown_it({ html: false }).use(mila, { attrs: { target: "_blank", rel: "noopener noreferrer" } })

const props = defineProps<{
    router: RouterMetadata,
    routerInfo: RouterInfoResponse | null,
    linkType?: string,
}>()

const { t, locale } = useI18n()
const cardRef = ref<any>()
const codeClickHandlers = new Map<HTMLElement, () => void>()

const isDirectLike = computed(() => isDirectLikeLinkType(props.linkType))
const isIx = computed(() => isIxLinkType(props.linkType))
const ixDisplayName = computed(() => {
    if (!isIx.value) return ''
    const infoName = props.routerInfo?.directLocalIps?.ixName
    const metaName = findRouterIxMeta(props.router, props.linkType)?.name
    const fallbackId = extractIxId(props.linkType) || ''
    return formatIxName(infoName || metaName || fallbackId)
})
const directCardTitle = computed(() =>
    isIx.value ? `${t('pages.peering.ixTitle')} — ${ixDisplayName.value}` : t('pages.peering.directTitle')
)
const directCardSubtitle = computed(() =>
    isIx.value ? t('pages.peering.ixLanInfo') : t('pages.peering.directLanInfo')
)

const lanItems = computed(() => {
    const ips = props.routerInfo?.directLocalIps
    const rows: { label: string; value: string; copyable?: boolean }[] = []
    if (ips?.ipv4 || !isIx.value) rows.push({ label: 'LAN IPv4', value: ips?.ipv4 || '(none)', copyable: !!ips?.ipv4 })
    if (ips?.ipv6 || !isIx.value) rows.push({ label: 'LAN IPv6', value: ips?.ipv6 || '(none)', copyable: !!ips?.ipv6 })
    if (ips?.ipv6LinkLocal || !isIx.value) rows.push({ label: 'Link-Local', value: ips?.ipv6LinkLocal || '(none)', copyable: !!ips?.ipv6LinkLocal })
    if (ips?.subnet4) rows.push({ label: t('pages.peering.ixSubnet4'), value: ips.subnet4, copyable: true })
    if (ips?.subnet6) rows.push({ label: t('pages.peering.ixSubnet6'), value: ips.subnet6, copyable: true })
    rows.push({ label: t('pages.peering.directLocalInterface'), value: ips?.defaultInterface || '(none)', copyable: !!ips?.defaultInterface })
    rows.push({ label: 'MTU', value: String(ips?.defaultMTU || 1500), copyable: false })
    return rows
})

const copyToClipboard = async (text: string) => {
    try {
        await navigator.clipboard.writeText(text)
        showSnackbar(t('pages.nodes.copied'), 'info')
    } catch (err) {
        console.error(`Failed to copy ${text}:`, err)
    }
}

const setupCodeListeners = () => {
    const el = cardRef.value?.$el || cardRef.value
    if (!el) return
    const codeElements = el.querySelectorAll('.desc code') as NodeListOf<HTMLElement>
    codeElements.forEach(code => {
        const handler = () => copyToClipboard(code.textContent || '')
        code.addEventListener('click', handler)
        code.style.cursor = 'pointer'
        codeClickHandlers.set(code as HTMLElement, handler)
    })
}

const cleanupCodeListeners = () => {
    codeClickHandlers.forEach((handler, element) => element.removeEventListener('click', handler))
    codeClickHandlers.clear()
}

const rebindCodeListeners = () => {
    cleanupCodeListeners()
    nextTick(setupCodeListeners)
}

watch([locale, () => props.router.description, () => props.routerInfo?.info], rebindCodeListeners)
onMounted(rebindCodeListeners)
onUnmounted(cleanupCodeListeners)
</script>

<template>
    <div
        v-if="!isDirectLike || siteConfig.netAsn || props.router.description || props.routerInfo?.info"
        ref="cardRef"
        class="peer-info-box pa-4 mb-4"
    >
        <div class="d-flex align-center ga-2 mb-3">
            <v-icon size="18" color="primary">mdi-server-network</v-icon>
            <h3 class="text-subtitle-2 font-weight-semibold">{{ t('pages.peering.step2Introduction') }}</h3>
        </div>

        <div class="d-flex flex-wrap ga-2 mb-3">
            <v-chip v-if="siteConfig.netAsn" variant="tonal" color="primary" rounded="lg" size="small" @click="copyToClipboard(siteConfig.netAsn)" class="cursor-pointer font-mono">
                ASN {{ siteConfig.netAsn }}
                <v-icon end size="12">mdi-content-copy</v-icon>
            </v-chip>
            <template v-if="!isDirectLike">
                <v-chip v-if="props.router.ipv4" variant="tonal" rounded="lg" size="small" @click="copyToClipboard(props.router.ipv4)" class="cursor-pointer font-mono">
                    V4 {{ props.router.ipv4 }}
                    <v-icon end size="12">mdi-content-copy</v-icon>
                </v-chip>
                <v-chip v-if="props.router.ipv6" variant="tonal" rounded="lg" size="small" @click="copyToClipboard(props.router.ipv6)" class="cursor-pointer font-mono">
                    V6 {{ props.router.ipv6 }}
                    <v-icon end size="12">mdi-content-copy</v-icon>
                </v-chip>
                <v-chip v-if="props.router.ipv6LinkLocal" variant="tonal" rounded="lg" size="small" @click="copyToClipboard(props.router.ipv6LinkLocal)" class="cursor-pointer font-mono">
                    LL {{ props.router.ipv6LinkLocal }}
                    <v-icon end size="12">mdi-content-copy</v-icon>
                </v-chip>
            </template>
        </div>

        <p v-if="!isDirectLike" class="text-caption text-medium-emphasis mb-2">{{ t('pages.peering.v4v6force') }}</p>

        <div v-if="props.router.description" class="desc text-body-2" v-html="md.render(parseI18nContent(props.router.description, locale))"></div>
        <div v-if="props.routerInfo?.info" class="desc text-body-2 mt-2" v-html="md.render(props.routerInfo.info)"></div>
    </div>

    <!-- Direct Ethernet / IX Interface: structured copyable LAN grid -->
    <div v-if="isDirectLike" class="peer-info-box pa-4 mb-4">
        <div class="d-flex align-center ga-2 mb-1">
            <v-icon size="18" color="primary">{{ isIx ? 'mdi-swap-horizontal-bold' : 'mdi-lan-connect' }}</v-icon>
            <h3 class="text-subtitle-2 font-weight-semibold">{{ directCardTitle }}</h3>
        </div>
        <p class="mb-3 text-caption text-medium-emphasis">{{ directCardSubtitle }}</p>

        <div class="lan-grid">
            <div
                v-for="item in lanItems"
                :key="item.label"
                class="lan-cell"
                :class="{ 'lan-cell--copyable': item.copyable }"
                @click="item.copyable && copyToClipboard(item.value)"
            >
                <span class="lan-label">{{ item.label }}</span>
                <div class="d-flex align-center justify-space-between ga-1">
                    <span class="lan-value font-mono">{{ item.value }}</span>
                    <v-icon v-if="item.copyable" size="13" class="lan-copy">mdi-content-copy</v-icon>
                </div>
            </div>
        </div>

        <p v-if="props.routerInfo?.directLocalIps?.note" class="text-caption text-medium-emphasis mt-3 mb-0">
            {{ props.routerInfo.directLocalIps.note }}
        </p>
    </div>
</template>

<style scoped>
.peer-info-box {
    border-radius: 18px;
    background-color: rgb(var(--v-theme-surface-container-high));
}

.cursor-pointer {
    cursor: pointer;
}

.lan-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 8px;
}

.lan-cell {
    padding: 8px 11px;
    border-radius: 12px;
    background-color: rgb(var(--v-theme-surface-container-low));
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.lan-cell--copyable {
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.lan-cell--copyable:hover {
    background-color: rgb(var(--v-theme-surface-container));
}

.lan-label {
    font-size: 11px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
}

.lan-value {
    font-size: 12.5px;
    font-weight: 600;
    color: rgb(var(--v-theme-primary));
    word-break: break-all;
}

.lan-copy {
    opacity: 0.45;
    flex-shrink: 0;
}

.lan-cell--copyable:hover .lan-copy {
    opacity: 0.9;
}

.desc {
    color: rgb(var(--v-theme-on-surface));
}
.desc:deep(p) {
    margin: 4px 0;
}
.desc:deep(a) {
    color: rgb(var(--v-theme-primary));
    text-decoration: none;
}
.desc:deep(a):hover {
    text-decoration: underline;
}
.desc:deep(code) {
    font-family: var(--md-mono-font);
    background: rgb(var(--v-theme-surface-container-low));
    color: rgb(var(--v-theme-primary));
    padding: 0.15rem 0.4rem;
    font-size: 0.85em;
    border-radius: 6px;
    font-weight: 600;
    cursor: pointer;
}
</style>

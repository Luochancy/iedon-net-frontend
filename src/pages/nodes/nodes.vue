<!--
*******************************************************************
pages/nodes/nodes.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, onMounted, Ref, ref } from 'vue'
import { RouteLocationAsPathGeneric, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { makeRequest, RouterMetadata, RoutersResponse } from '../../common/packetHandler'
import { loggedIn, siteConfig, registerPageTitle, showSnackbar } from '../../common/helper'
import { parseI18nContent } from '../../common/i18nContent'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'
import { getLinkTypeDisplayLabel, isIxLinkType } from '../../common/linkType'

//@ts-ignore
import markdown_it from 'markdown-it'
//@ts-ignore
import mila from 'markdown-it-link-attributes'

const showErrorDialog = ref(false)
const errorDialogTitle = ref('')
const errorDialogContent = ref('')

const showError = (title: string, content: string) => {
    errorDialogTitle.value = title
    errorDialogContent.value = content
    showErrorDialog.value = true
}

const t = useI18n().t
const { locale } = useI18n()
const router = useRouter()

const md = new markdown_it()
md.use(mila, {
    attrs: {
        target: "_blank",
        rel: "noopener noreferrer"
    },
})

const loading = ref(true)
const routers: Ref<RouterMetadata[]> = ref([])
const searchKeywords = ref('')
const selectedRegion = ref<string>('all')

// Region mapping configuration - optimized for performance
const REGION_MAPPING = new Map([
    // Europe
    ['AD', 'Europe'], ['AL', 'Europe'], ['AT', 'Europe'], ['BA', 'Europe'], ['BE', 'Europe'], ['BG', 'Europe'],
    ['BY', 'Europe'], ['CH', 'Europe'], ['CZ', 'Europe'], ['DE', 'Europe'], ['DK', 'Europe'], ['EE', 'Europe'],
    ['ES', 'Europe'], ['FI', 'Europe'], ['FR', 'Europe'], ['GB', 'Europe'], ['GR', 'Europe'], ['HR', 'Europe'],
    ['HU', 'Europe'], ['IE', 'Europe'], ['IS', 'Europe'], ['IT', 'Europe'], ['LI', 'Europe'], ['LT', 'Europe'],
    ['LU', 'Europe'], ['LV', 'Europe'], ['MC', 'Europe'], ['MD', 'Europe'], ['ME', 'Europe'], ['MK', 'Europe'],
    ['MT', 'Europe'], ['NL', 'Europe'], ['NO', 'Europe'], ['PL', 'Europe'], ['PT', 'Europe'], ['RO', 'Europe'],
    ['RS', 'Europe'], ['SE', 'Europe'], ['SI', 'Europe'], ['SK', 'Europe'], ['SM', 'Europe'], ['UA', 'Europe'],
    ['VA', 'Europe'], ['XK', 'Europe'],

    // North America
    ['US', 'North America'], ['CA', 'North America'], ['MX', 'North America'], ['GT', 'North America'],
    ['BZ', 'North America'], ['SV', 'North America'], ['HN', 'North America'], ['NI', 'North America'],
    ['CR', 'North America'], ['PA', 'North America'],

    // South America
    ['AR', 'South America'], ['BO', 'South America'], ['BR', 'South America'], ['CL', 'South America'],
    ['CO', 'South America'], ['EC', 'South America'], ['FK', 'South America'], ['GF', 'South America'],
    ['GY', 'South America'], ['PE', 'South America'], ['PY', 'South America'], ['SR', 'South America'],
    ['UY', 'South America'], ['VE', 'South America'],

    // Africa
    ['DZ', 'Africa'], ['AO', 'Africa'], ['BW', 'Africa'], ['BI', 'Africa'], ['CM', 'Africa'], ['CV', 'Africa'],
    ['CF', 'Africa'], ['TD', 'Africa'], ['KM', 'Africa'], ['YT', 'Africa'], ['CG', 'Africa'], ['CD', 'Africa'],
    ['BJ', 'Africa'], ['GQ', 'Africa'], ['ET', 'Africa'], ['ER', 'Africa'], ['DJ', 'Africa'], ['GA', 'Africa'],
    ['GM', 'Africa'], ['GH', 'Africa'], ['GN', 'Africa'], ['CI', 'Africa'], ['KE', 'Africa'], ['LS', 'Africa'],
    ['LR', 'Africa'], ['LY', 'Africa'], ['MG', 'Africa'], ['MW', 'Africa'], ['ML', 'Africa'], ['MR', 'Africa'],
    ['MU', 'Africa'], ['MA', 'Africa'], ['MZ', 'Africa'], ['NA', 'Africa'], ['NE', 'Africa'], ['NG', 'Africa'],
    ['GW', 'Africa'], ['RE', 'Africa'], ['RW', 'Africa'], ['SH', 'Africa'], ['ST', 'Africa'], ['SN', 'Africa'],
    ['SC', 'Africa'], ['SL', 'Africa'], ['SO', 'Africa'], ['ZA', 'Africa'], ['ZW', 'Africa'], ['SS', 'Africa'],
    ['SD', 'Africa'], ['SZ', 'Africa'], ['TG', 'Africa'], ['TN', 'Africa'], ['UG', 'Africa'], ['EH', 'Africa'],
    ['ZM', 'Africa'], ['TZ', 'Africa'], ['BF', 'Africa'], ['EG', 'Africa'],

    // Asia-S (South Asia)
    ['IN', 'Asia-S'], ['PK', 'Asia-S'], ['BD', 'Asia-S'], ['LK', 'Asia-S'], ['NP', 'Asia-S'], ['BT', 'Asia-S'],
    ['MV', 'Asia-S'],

    // Asia-SE (Southeast Asia)
    ['TH', 'Asia-SE'], ['SG', 'Asia-SE'], ['PH', 'Asia-SE'], ['ID', 'Asia-SE'], ['MY', 'Asia-SE'],
    ['VN', 'Asia-SE'], ['KH', 'Asia-SE'], ['LA', 'Asia-SE'], ['MM', 'Asia-SE'], ['BN', 'Asia-SE'],
    ['TL', 'Asia-SE'],

    // Asia-E (East Asia)
    ['JP', 'Asia-E'], ['CN', 'Asia-E'], ['KR', 'Asia-E'], ['TW', 'Asia-E'], ['HK', 'Asia-E'], ['MO', 'Asia-E'],
    ['KP', 'Asia-E'], ['MN', 'Asia-E'],

    // Pacific & Oceania
    ['AU', 'Pacific&Oceania'], ['NZ', 'Pacific&Oceania'], ['FJ', 'Pacific&Oceania'], ['PG', 'Pacific&Oceania'],
    ['NC', 'Pacific&Oceania'], ['SB', 'Pacific&Oceania'], ['VU', 'Pacific&Oceania'], ['WS', 'Pacific&Oceania'],
    ['KI', 'Pacific&Oceania'], ['NR', 'Pacific&Oceania'], ['PW', 'Pacific&Oceania'], ['FM', 'Pacific&Oceania'],
    ['MH', 'Pacific&Oceania'], ['TO', 'Pacific&Oceania'], ['TV', 'Pacific&Oceania'], ['CK', 'Pacific&Oceania'],
    ['NU', 'Pacific&Oceania'], ['TK', 'Pacific&Oceania'], ['WF', 'Pacific&Oceania'], ['AS', 'Pacific&Oceania'],
    ['GU', 'Pacific&Oceania'], ['MP', 'Pacific&Oceania'], ['UM', 'Pacific&Oceania'], ['PF', 'Pacific&Oceania'],

    // Antarctica
    ['AQ', 'Antarctica'],

    // Asia-N (North Asia)
    ['RU', 'Asia-N'],

    // Asia-W (West Asia)
    ['IR', 'Asia-W'], ['TR', 'Asia-W'], ['AE', 'Asia-W'], ['SA', 'Asia-W'], ['IQ', 'Asia-W'], ['SY', 'Asia-W'],
    ['LB', 'Asia-W'], ['JO', 'Asia-W'], ['IL', 'Asia-W'], ['PS', 'Asia-W'], ['KW', 'Asia-W'], ['QA', 'Asia-W'],
    ['BH', 'Asia-W'], ['OM', 'Asia-W'], ['YE', 'Asia-W'], ['GE', 'Asia-W'], ['AM', 'Asia-W'], ['AZ', 'Asia-W'],
    ['CY', 'Asia-W'],

    // Central Asia
    ['AF', 'Central Asia'], ['UZ', 'Central Asia'], ['KZ', 'Central Asia'], ['KG', 'Central Asia'],
    ['TJ', 'Central Asia'], ['TM', 'Central Asia']
])

// Get router region - optimized for performance
const getRouterRegion = (router: RouterMetadata): string => {
    if (!router.location) return 'Other Region'
    return REGION_MAPPING.get(router.location.toUpperCase()) || 'Other Region'
}

const getRouterRegionLabel = (router: RouterMetadata): string => {
    const regionKey = getRouterRegion(router)
    const translationKey = `pages.nodes.regions.${regionKey}`
    const translated = t(translationKey)
    return translated !== translationKey ? translated : regionKey
}

const fetchRouters = async () => {
    try {
        loading.value = true
        let resp = await makeRequest(t, '/list/routers')
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse
            if (data && Array.isArray(data.routers)) {
                routers.value = data.routers.sort((a, b) => ('' + a.name).localeCompare(b.name))
                localStorage.setItem('routers', JSON.stringify(routers.value))
            }
        }

    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
    }
}

onMounted(async () => {
    registerPageTitle(t('pages.nodes.nodes'))
    await fetchRouters()
})


// Helper function to check if router is offline (last update > 15 minutes ago)
const isRouterOffline = (r: RouterMetadata) => {
    if (!r.metric || !r.metric.timestamp) return true
    const now = (+Date.now()) / 1000 // Convert to seconds
    const routerTimestamp = r.metric.timestamp / 1000 // Convert to seconds
    const fifteenMinutesAgo = now - (15 * 60) // 15 minutes in seconds
    return routerTimestamp < fifteenMinutesAgo
}

// Helper function to check if site is in maintenance mode
const isMaintenanceMode = () => {
    return siteConfig.value.maintenanceText && siteConfig.value.maintenanceText.trim() !== ''
}

const redirectToPeering = (r: RouterMetadata, linkType?: string) => {
    // Check maintenance mode first
    if (isMaintenanceMode()) {
        showError(t('pages.nodes.maintenanceMode'), siteConfig.value.maintenanceText)
        return
    }

    // Check if router is offline
    if (isRouterOffline(r)) {
        showError(t('pages.nodes.routerOffline'), t('pages.nodes.routerOfflineDescription'))
        return
    }

    if (!r.openPeering) {
        showError(r.name, t('pages.nodes.statusClosed'))
        return
    }
    if (r.sessionCount >= r.sessionCapacity) {
        showError(r.name, t('pages.nodes.statusFull'))
        return
    }
    if (!loggedIn.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
        return
    }

    const route: RouteLocationAsPathGeneric = { path: `/nodes/${r.uuid}` }
    if (linkType) {
        route.query = { linkType }
    }
    router.push(route)
}

// Computed properties for filtering
const regionCounts = computed(() => {
    const counts: Record<string, number> = {}
    routers.value.forEach(router => {
        const region = getRouterRegion(router)
        counts[region] = (counts[region] || 0) + 1
    })
    return counts
})

const availableRegions = computed(() => {
    const regions = Object.keys(regionCounts.value)
        .filter(region => region !== 'Unknown')
        .sort()
    return regions
})

const filteredRouters = computed(() => {
    let filtered = routers.value

    // Filter by region
    if (selectedRegion.value !== 'all') {
        filtered = filtered.filter(router => getRouterRegion(router) === selectedRegion.value)
    }

    // Filter by search keywords
    if (searchKeywords.value.length > 0) {
        const keywords = searchKeywords.value.toLowerCase()
        filtered = filtered.filter(router =>
            (router.name?.toLowerCase().includes(keywords)) ||
            (router.ipv4?.includes(searchKeywords.value)) ||
            (router.ipv6?.toLowerCase().includes(keywords)) ||
            (router.ipv6LinkLocal?.toLowerCase().includes(keywords)) ||
            (router.linkTypes?.some(lt =>
                lt.toLowerCase().includes(keywords) ||
                getConnectionTypeLabel(lt, router).toLowerCase().includes(keywords)
            )) ||
            (router.metric?.ixInterfaces?.some(ix =>
                ix.id.toLowerCase().includes(keywords) ||
                ix.name.toLowerCase().includes(keywords) ||
                (ix.ipv4 || '').includes(searchKeywords.value) ||
                (ix.ipv6 || '').toLowerCase().includes(keywords)
            ))
        )
    }

    return filtered
})

// Helper functions for better formatting
const getStatusInfo = (r: RouterMetadata) => {
    if (!r.openPeering) {
        return {
            status: t('pages.nodes.statusClosed'),
            color: 'default',
            icon: 'mdi-stop-circle-outline'
        }
    }
    if (r.sessionCount >= r.sessionCapacity) {
        return {
            status: t('pages.nodes.statusFull'),
            color: 'warning',
            icon: 'mdi-alert-circle-outline'
        }
    }
    if (r.autoPeering) {
        return {
            status: t('pages.nodes.statusOpen'),
            color: 'success',
            icon: 'mdi-check-circle-outline'
        }
    }
    return {
        status: t('pages.nodes.statusOpenManuallyReview'),
        color: 'processing',
        icon: 'mdi-timer-sand'
    }
}

const formatUptime = (uptime: number) => {
    const days = Math.floor(uptime / 86400)
    const hours = Math.floor((uptime % 86400) / 3600)
    return `${days}d ${hours}h`
}

const getRouterInfo = (rs: string) => {
    if (!rs) return 'N/A'
    const lines = rs.split('\n')
    for (const line of lines) {
        if (line.includes('BIRD')) {
            return line.trim()
        }
    }
    return lines[0]?.trim() || 'N/A'
}

const getAgentVersion = (versionString: string) => {
    if (!versionString) return 'N/A'
    // Extract version from strings like "iEdon-PeerAPI-Agent/1.0 (xxx)"
    const match = versionString.match(/\/([0-9.]+)/)
    return match ? match[1] : 'N/A'
}

const getConnectionTypeLabel = (linkType: string, r?: RouterMetadata) => {
    return getLinkTypeDisplayLabel(t, linkType, r)
}

const getConnectionIcon = (linkType: string) => {
    if (isIxLinkType(linkType)) return 'mdi-swap-horizontal-bold'
    const iconMap: { [key: string]: string } = {
        'wireguard': 'mdi-lightning-bolt',
        'openvpn': 'mdi-web',
        'ipsec': 'mdi-database',
        'gre': 'mdi-wifi',
        'ip6gre': 'mdi-wifi',
        'direct': 'mdi-lan-connect'
    }
    return iconMap[linkType] || 'mdi-wifi'
}

const getConnectionBadgeClass = (linkType: string) => {
    if (isIxLinkType(linkType)) return 'ix'
    const classMap: { [key: string]: string } = {
        'wireguard': 'wireguard',
        'openvpn': 'openvpn',
        'ipsec': 'ipsec',
        'gre': 'gre',
        'ip6gre': 'gre',
        'direct': 'direct'
    }
    return classMap[linkType] || 'default'
}

const setRegionFilter = (region: string) => {
    selectedRegion.value = region
    // Clear search when changing region for better UX
    if (region !== 'all' && searchKeywords.value) {
        searchKeywords.value = ''
    }
}

const goToNodeHealth = (uuid: string) => {
  router.push({ path: '/health', query: { node: uuid } })
}
</script>

<template>
    <div class="nodes-page">
        <!-- Header Section -->
        <div class="page-header">
            <h1 class="text-h4 font-weight-bold d-flex align-center justify-center ga-3 mb-1">
                <v-icon size="32" color="primary">mdi-server</v-icon>
                {{ t('pages.nodes.nodes') }}
            </h1>
            <p class="text-body-1 text-medium-emphasis">{{ t('pages.nodes.subTitle') }}</p>
        </div>

        <!-- Search Section (MD3 Search Bar) -->
        <div class="d-flex justify-center align-center flex-wrap ga-3 mb-5">
            <v-text-field v-model="searchKeywords" :placeholder="t('pages.nodes.search')"
                class="search-input" variant="solo-filled" rounded="pill" density="comfortable"
                bg-color="surface-container-high"
                prepend-inner-icon="mdi-magnify"
                :append-inner-icon="searchKeywords ? 'mdi-close' : undefined"
                @click:append-inner="searchKeywords = ''"
                :disabled="loading" hide-details flat />
        </div>

        <!-- Region Filter Section (MD3 Filter Chips) -->
        <div v-if="!loading && routers.length > 0" class="region-filter-bar d-flex justify-center mb-7">
            <div class="d-flex flex-wrap ga-2 justify-center align-center" style="max-width: 920px; width: 100%;">
                <v-chip
                    size="default"
                    rounded="lg"
                    :variant="selectedRegion === 'all' ? 'flat' : 'outlined'"
                    :color="selectedRegion === 'all' ? 'secondary-container' : 'outline'"
                    :class="selectedRegion === 'all' ? 'md3-filter-chip--active' : 'md3-filter-chip'"
                    @click="setRegionFilter('all')"
                >
                    <v-icon v-if="selectedRegion === 'all'" start size="16">mdi-check</v-icon>
                    {{ t('pages.nodes.regions.All') }} ({{ routers.length }})
                </v-chip>
                <v-chip
                    v-for="region in availableRegions"
                    :key="region"
                    size="default"
                    rounded="lg"
                    :variant="selectedRegion === region ? 'flat' : 'outlined'"
                    :color="selectedRegion === region ? 'secondary-container' : 'outline'"
                    :class="selectedRegion === region ? 'md3-filter-chip--active' : 'md3-filter-chip'"
                    @click="setRegionFilter(region)"
                >
                    <v-icon v-if="selectedRegion === region" start size="16">mdi-check</v-icon>
                    {{ t(`pages.nodes.regions.${region}`) }} ({{ regionCounts[region] }})
                </v-chip>
            </div>
        </div>

        <!-- Loading -->
        <div v-if="loading" class="d-flex justify-center align-center py-16">
            <v-progress-circular indeterminate color="primary" size="48" width="4" />
        </div>

        <!-- Routers Grid -->
        <div v-else-if="filteredRouters.length > 0">
            <TransitionGroup name="card-list" tag="div" class="routers-grid">
                <div v-for="r in filteredRouters" :key="r.uuid" class="router-card" @click="redirectToPeering(r)">
                <!-- Card Header -->
                <div class="card-header">
                    <div class="router-info">
                        <router-location-avatar :router="r"
                            :color="isRouterOffline(r) || isMaintenanceMode() ? 'red' : ''" class="router-avatar" />
                        <div class="router-title">
                            <h3 class="router-name">{{ r.name }}</h3>
                            <div class="status-indicator" :class="getStatusInfo(r).color">
                                <v-icon size="12" class="status-icon">{{ getStatusInfo(r).icon }}</v-icon>
                                <span class="status-text">{{ getStatusInfo(r).status }}</span>
                            </div>
                        </div>
                    </div>
                    <div class="card-actions">
                        <v-tooltip :text="t('pages.nodes.connect')">
                            <template #activator="{ props: tooltipProps }">
                                <v-btn v-bind="tooltipProps" variant="text" size="small" icon
                                    @click.stop="redirectToPeering(r)"
                                    :aria-label="t('pages.nodes.connect')">
                                    <v-icon>mdi-link</v-icon>
                                </v-btn>
                            </template>
                        </v-tooltip>
                    </div>
                </div>

                <!-- Capacity Section -->
                <div class="capacity-section">
                    <div class="capacity-info">
                        <v-icon size="16" color="primary" class="capacity-icon">mdi-account-group</v-icon>
                        <span class="capacity-text">
                            {{ r.sessionCount }} / {{ r.sessionCapacity }}
                        </span>
                    </div>
                    <v-progress-linear
                        :model-value="r.sessionCapacity > 0 ? Math.round((r.sessionCount / r.sessionCapacity) * 100) : 0"
                        :color="r.sessionCount >= r.sessionCapacity ? 'error' : 'success'"
                        height="4" rounded />
                </div>
                
                <!-- Connection Options -->
                <div v-if="r.linkTypes && r.linkTypes.length > 0" class="connection-section">
                    <div class="connection-badges">
                        <div v-for="linkType in r.linkTypes" :key="linkType" class="connection-badge"
                            @click.stop="redirectToPeering(r, linkType)"
                            :class="getConnectionBadgeClass(linkType)">
                            <v-icon size="14" class="connection-badge-icon">{{ getConnectionIcon(linkType) }}</v-icon>
                            <span class="connection-badge-text">{{ getConnectionTypeLabel(linkType, r) }}</span>
                        </div>
                    </div>
                </div>

                <!-- System Metrics Entry -->
                <div class="metrics-section">
                <div class="metrics-footer" @click.stop="goToNodeHealth(r.uuid)">
                  <v-icon size="14" color="primary">mdi-chart-line</v-icon>
                  <span>{{ t('pages.nodes.systemMetrics') }}</span>
                  <v-icon size="14" color="primary">mdi-chevron-right</v-icon>
                </div>
                </div>

                <!-- Description Section -->
                <div v-if="r.description" class="description-section">
                    <v-divider class="description-divider" />
                    <div class="description-content" @click.stop v-html="md.render(parseI18nContent(r.description, locale))"></div>
                </div>
                </div>
            </TransitionGroup>
        </div>

        <!-- Empty State -->
        <div v-else class="empty-state">
            <v-empty-state
                :title="searchKeywords ? t('pages.nodes.noRoutersMatch') : t('pages.nodes.noRoutersAvailable')"
                icon="mdi-server-off-outline" />
        </div>

        <v-dialog v-model="showErrorDialog" max-width="400">
            <v-card rounded="xl" class="pa-2">
                <v-card-title class="text-h6">{{ errorDialogTitle }}</v-card-title>
                <v-card-text>{{ errorDialogContent }}</v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn color="primary" rounded="xl" @click="showErrorDialog = false">{{ t('common.ok') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<style scoped>
.nodes-page {
    margin: 0 auto;
    padding: 24px;
    max-width: 1200px;
}
.page-header {
    text-align: center;
    margin: 16px auto 32px;
}

.search-input {
    max-width: 500px;
    width: 100%;
}
.search-input :deep(.v-field) {
    box-shadow: none !important;
}

/* ============================================================
   MD3 Transitions
   ============================================================ */

/* MD3 Filter Chips */
.md3-filter-chip {
    color: rgb(var(--v-theme-on-surface-variant)) !important;
    border-color: rgba(var(--v-theme-outline), 0.5) !important;
    cursor: pointer;
}
.md3-filter-chip--active {
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600;
    cursor: pointer;
}

/* Card grid — MD3 list transitions (no scale, standard easing) */
.card-list-enter-active {
    transition: all 0.28s cubic-bezier(0.05, 0.7, 0.1, 1.0);
}
.card-list-leave-active {
    transition: all 0.18s cubic-bezier(0.3, 0.0, 0.8, 0.15);
    position: absolute;
}
.card-list-enter-from {
    opacity: 0;
    transform: translateY(20px);
}
.card-list-leave-to {
    opacity: 0;
    transform: translateY(-8px);
}
.card-list-move {
    transition: transform 0.28s cubic-bezier(0.2, 0.0, 0.0, 1.0);
}

/* Ensure grid layout works with TransitionGroup */
.routers-grid {
    position: relative;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
    gap: 20px;
    margin-bottom: 40px;
    align-items: stretch;
}

/* Pure MD3 Filled Tonal Card */
.router-card {
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.42);
    border-radius: 24px;
    padding: 22px;
    cursor: pointer;
    transition: background-color 0.2s cubic-bezier(0.2, 0, 0, 1), border-color 0.2s ease;
    position: relative;
}
.router-card:hover {
    background-color: rgb(var(--v-theme-surface-container));
    border-color: rgba(var(--v-theme-primary), 0.5);
}

/* Card Header */
.card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 16px;
}

.router-info {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    flex: 1;
}

.router-avatar {
    flex-shrink: 0;
}

.router-title {
    flex: 1;
    min-width: 0;
}

.router-name {
    margin: 0 0 8px 0;
    font-size: 18px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface));
    line-height: 1.4;
    word-break: break-word;
}

.status-indicator {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    font-weight: 500;
    padding: 2px 0;
    opacity: 0.8;
}

.status-indicator.success {
    color: rgb(var(--v-theme-success));
}

.status-indicator.warning {
    color: rgb(var(--v-theme-warning));
}

.status-indicator.processing {
    color: rgb(var(--v-theme-info));
}

.status-indicator.default {
    color: rgb(var(--v-theme-on-surface-variant));
}

.status-text {
    font-size: 12px;
}

.status-icon {
    font-size: 12px;
}

.card-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
}

/* Capacity Section */
.capacity-section {
    padding: 5px 12px 12px 12px;
    border-radius: 8px;
}

.capacity-info {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
}

.capacity-icon {
    color: rgb(var(--v-theme-primary));
    font-size: 16px;
}

.capacity-text {
    font-weight: 500;
    color: rgb(var(--v-theme-on-surface));
    font-size: 14px;
}


/* Connection Section */
.connection-section {
    margin-bottom: 20px;
}

.connection-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.connection-badge {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0px 12px;
    border-radius: 10px;
    font-size: 12px;
    font-weight: 500;
    transition: background-color 0.2s cubic-bezier(0.2, 0, 0, 1), filter 0.2s ease;
    border: 1px solid transparent;
    min-height: 32px;
}

.connection-badge-icon {
    font-size: 14px;
    flex-shrink: 0;
}

.connection-badge-text {
    white-space: nowrap;
}

/* MD3 Tonal Connection Chips — harmonized with light & dark theme tokens */
.connection-badge.wireguard {
    background-color: rgb(var(--v-theme-success-container));
    color: rgb(var(--v-theme-on-success-container));
}

.connection-badge.openvpn {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}

.connection-badge.ipsec {
    background-color: rgb(var(--v-theme-error-container));
    color: rgb(var(--v-theme-on-error-container));
}

.connection-badge.gre {
    background-color: rgb(var(--v-theme-warning-container));
    color: rgb(var(--v-theme-on-warning-container));
}

.connection-badge.direct {
    background-color: rgb(var(--v-theme-tertiary-container));
    color: rgb(var(--v-theme-on-tertiary-container));
}

.connection-badge.ix {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}

.connection-badge.default {
    background-color: rgb(var(--v-theme-surface-container-high));
    color: rgb(var(--v-theme-on-surface-variant));
}

.connection-badge:hover {
    filter: brightness(0.96);
}

/* Metrics Section */
.metrics-section {
    margin-bottom: 14px;
}

.metrics-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 9999px;
  background: rgb(var(--v-theme-surface-container-high));
  cursor: pointer;
  transition: background-color 0.2s cubic-bezier(0.2, 0, 0, 1), color 0.2s ease;
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface-variant));
}
.metrics-footer:hover {
  background: rgb(var(--v-theme-secondary-container));
  color: rgb(var(--v-theme-on-secondary-container));
}

/* Description Section */
.description-section {
    margin-top: 14px;
}

.description-divider {
    margin: 14px 0 12px 0;
}

.description-content {
    font-size: 13.5px;
    line-height: 1.6;
    color: rgb(var(--v-theme-on-surface-variant));
    background-color: rgb(var(--v-theme-surface-container-high));
    padding: 12px 14px;
    border-radius: 14px;
}

.description-content:deep(p) {
    margin: 0 0 8px 0;
}

.description-content:deep(p:last-child) {
    margin-bottom: 0;
}

.description-content:deep(code) {
    font-family: 'JetBrains Mono', 'Fira Code', 'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
    background-color: rgb(var(--v-theme-surface-variant));
    color: rgb(var(--v-theme-error));
    padding: 0.2rem 0.4rem;
    font-size: 0.85em;
    border-radius: 4px;
    border: 1px solid rgba(var(--v-border-color), 0.12);
    font-weight: 500;
    word-break: break-word;
}

/* Empty State */
.empty-state {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 200px;
    margin: 60px 0;
}

/* Responsive Design */
@media (max-width: 1200px) {
    .routers-grid {
        grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
        gap: 20px;
    }
}

@media (max-width: 768px) {
    .nodes-page {
        padding: 12px 16px;
    }

    .page-title {
        font-size: 28px;
    }

    .stats-grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 12px;
    }

    .region-filter-section {
        margin-bottom: 24px;
    }

    .region-filters {
        gap: 6px;
        padding: 0 8px;
    }

    .region-filter-btn {
        font-size: 11px;
        height: 28px;
        padding: 0 8px;
    }

    .routers-grid {
        grid-template-columns: 1fr;
        gap: 16px;
    }

    .router-card {
        padding: 16px;
    }

    .card-header {
        flex-direction: column;
        gap: 12px;
    }

    .card-actions {
        align-self: flex-end;
    }

    .connection-badges {
        justify-content: center;
    }
}

@media (max-width: 480px) {
    .nodes-page {
        padding: 8px 12px;
    }

    .stats-grid {
        grid-template-columns: 1fr;
        gap: 10px;
    }

    .region-filters {
        gap: 4px;
        padding: 0 4px;
    }

    .region-filter-btn {
        font-size: 10px;
        height: 24px;
        padding: 0 6px;
        border-radius: 12px;
    }

    .router-info {
        flex-direction: column;
        gap: 8px;
    }

    .router-title {
        text-align: center;
    }

    .routers-grid {
        grid-template-columns: 1fr;
        gap: 12px;
    }

    .router-card {
        padding: 14px;
    }

    .connection-badges {
        flex-direction: column;
        align-items: stretch;
    }

    .connection-badge {
        justify-content: center;
    }
}
</style>
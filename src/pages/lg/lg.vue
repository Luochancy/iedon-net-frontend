<!--
*******************************************************************
pages/lg/lg.vue

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See LICENSE in the project root.
*******************************************************************
-->
<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IPV4_REGEX, IPV6_REGEX, loggedIn, registerPageTitle, showSnackbar } from '../../common/helper'
import { makeRequest } from '../../common/packetHandler'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'

const t = useI18n().t
const vueRouter = useRouter()

// Types
interface BgpProtocol {
    name: string
    proto: string
    state: string
    since: string
    info: string
}

interface RouterProtocols {
    routerUuid: string
    routerName: string
    protocols: BgpProtocol[]
}

interface RouterInfo {
    uuid: string
    name: string
    location: string
    ipv4: string
    sessionCount: number
    callback_url?: string
}

type ToolType = 'ping' | 'traceroute' | 'route'
type StateFilter = 'all' | 'up' | 'down'

interface ToolOption {
    title: string
    value: ToolType
    icon: string
    placeholder: string
}

const toolOptions: ToolOption[] = [
    { title: 'Ping', value: 'ping', icon: 'mdi-pulse', placeholder: '172.20.0.53 / fd42::1' },
    { title: 'Traceroute', value: 'traceroute', icon: 'mdi-map-marker-path', placeholder: '172.20.0.53 / fd42::1' },
]

// State
const activeTab = ref<string>('protocols')
const routersLoading = ref(false)
const protocolsLoading = ref(false)

const routersList = ref<RouterInfo[]>([])
const selectedRouterUuid = ref<string | null>(null)
const routerData = ref<RouterProtocols[]>([])
const globalSearch = ref('')
const stateFilter = ref<StateFilter>('all')

// Tools
const toolType = ref<ToolType>('ping')
const toolTarget = ref('')
const toolLoading = ref(false)
const toolResult = ref<any>(null)
const toolError = ref('')

// Computed
const selectedRouter = computed<RouterInfo | undefined>(() =>
    routersList.value.find(r => r.uuid === selectedRouterUuid.value)
)
const selectedRouterProtocols = computed<BgpProtocol[]>(() => {
    if (!selectedRouterUuid.value) return []
    return routerData.value.find(r => r.routerUuid === selectedRouterUuid.value)?.protocols || []
})
const hasLgData = computed(() => selectedRouterProtocols.value.length > 0)
const hasAuth = computed(() => loggedIn.value)
const toolPlaceholder = computed(() =>
    toolOptions.find(o => o.value === toolType.value)?.placeholder || ''
)

const isProtocolUp = (state?: string) => {
    const s = (state || '').toLowerCase()
    return s === 'up' || s === 'established'
}

const upProtocolsCount = computed(() =>
    selectedRouterProtocols.value.filter(p => isProtocolUp(p.state)).length
)
const downProtocolsCount = computed(() =>
    selectedRouterProtocols.value.length - upProtocolsCount.value
)

// Filter protocols by state + search query
const filteredProtocols = computed(() => {
    let list = selectedRouterProtocols.value
    if (stateFilter.value === 'up') {
        list = list.filter(p => isProtocolUp(p.state))
    } else if (stateFilter.value === 'down') {
        list = list.filter(p => !isProtocolUp(p.state))
    }
    if (!globalSearch.value.trim()) return list
    const search = globalSearch.value.trim().replace(/^AS/i, '').toLowerCase()
    return list.filter(p =>
        p.name.toLowerCase().includes(search) ||
        p.info?.toLowerCase().includes(search)
    )
})

const protocolHeaders = computed(() => [
    { title: t('pages.lg.name'), key: 'name', sortable: true },
    { title: t('pages.lg.protocol'), key: 'proto', sortable: true },
    { title: t('pages.lg.state'), key: 'state', sortable: true },
    { title: t('pages.lg.since'), key: 'since', sortable: true },
    { title: t('pages.lg.info'), key: 'info', sortable: false },
])

const routeHeaders = [
    { title: 'Prefix', key: 'prefix', sortable: true },
    { title: 'Interface', key: 'interface', sortable: true },
    { title: 'Type', key: 'type', sortable: true },
    { title: 'From', key: 'from', sortable: false },
    { title: 'Metric', key: 'metric', sortable: true },
    { title: 'Since', key: 'since', sortable: false },
]

const openProtocolDetail = (name: string) => {
    if (!selectedRouterUuid.value || !name) return
    vueRouter.push(`/lg/${selectedRouterUuid.value}/${encodeURIComponent(name)}`)
}

const copyToolOutput = async () => {
    if (!toolResult.value) return
    let text = ''
    if (toolType.value === 'ping') {
        const r = toolResult.value
        text = `Ping ${r.target} from ${selectedRouter.value?.name || ''}\nSent: ${r.packets_tx}, Received: ${r.packets_rx}, Loss: ${r.loss_pct}%`
        if (r.avg_rtt_ms != null) {
            text += `\nRTT min/avg/max: ${r.min_rtt_ms?.toFixed(2) ?? '-'} / ${r.avg_rtt_ms?.toFixed(2)} / ${r.max_rtt_ms?.toFixed(2) ?? '-'} ms`
        }
    } else if (toolType.value === 'traceroute') {
        const r = toolResult.value
        const lines = (r.hops || []).map((h: any) =>
            `${String(h.hop).padStart(2, ' ')}  ${h.ip || '*'}  ${h.loss || h.rtt_ms == null ? '*' : `${h.rtt_ms.toFixed(2)} ms`}`
        )
        text = `Traceroute to ${r.target} from ${selectedRouter.value?.name || ''}\n${lines.join('\n')}`
    } else {
        text = JSON.stringify(toolResult.value, null, 2)
    }
    try {
        await navigator.clipboard.writeText(text)
        showSnackbar(t('pages.nodes.copied'), 'info')
    } catch { /* ignore */ }
}

const fetchRouters = async () => {
    routersLoading.value = true
    try {
        const resp = await makeRequest(t, '/list/routers', undefined, true)
        if (resp.success && resp.response) {
            const data = resp.response as { routers: RouterInfo[] }
            if (data.routers && Array.isArray(data.routers)) {
                routersList.value = data.routers
                if (!selectedRouterUuid.value && data.routers.length > 0)
                    selectedRouterUuid.value = data.routers[0].uuid
            }
        }
    } catch {
        showSnackbar('Failed to load routers', 'error')
    } finally {
        routersLoading.value = false
    }
}

const fetchProtocols = async () => {
    protocolsLoading.value = true
    try {
        const resp = await makeRequest(t, '/lg/protocols', undefined, true)
        if (resp.success && resp.response) {
            const data = resp.response as unknown as { routers: RouterProtocols[] }
            if (data.routers && Array.isArray(data.routers)) routerData.value = data.routers
            else routerData.value = []
        }
    } catch {
        showSnackbar(t('pages.lg.loadProtocolsFailed'), 'error')
    } finally {
        protocolsLoading.value = false
    }
}

let toolRequestSeq = 0

const runTool = async () => {
    if (!selectedRouterUuid.value || !toolTarget.value.trim()) return
    if (!hasAuth.value) {
        showSnackbar(t('pages.lg.authRequiredWarning'), 'warning')
        return
    }

    // Strict IP validation (rejects out-of-range IPv4 octets and malformed IPv6)
    const target = toolTarget.value.trim()
    const isIpv4 = IPV4_REGEX.test(target)
    const isIpv6 = IPV6_REGEX.test(target)
    if (!isIpv4 && !isIpv6) {
        toolError.value = 'Invalid IP address format'
        return
    }

    // DN42 address validation for ping/traceroute: 172.20.0.0/14 or fd00::/8
    if (toolType.value === 'ping' || toolType.value === 'traceroute') {
        const isDn42Ipv4 = isIpv4 && /^172\.2[0-3]\./.test(target)
        const isDn42Ipv6 = isIpv6 && /^fd[0-9a-f]{2}:/i.test(target)
        if (!isDn42Ipv4 && !isDn42Ipv6) {
            toolError.value = t('pages.lg.dn42AddressRequired')
            return
        }
    }

    const requestId = ++toolRequestSeq
    toolLoading.value = true
    toolError.value = ''
    toolResult.value = null
    const router = selectedRouterUuid.value
    try {
        let endpoint: string
        switch (toolType.value) {
            case 'ping':
                endpoint = `/lg/ping?target=${encodeURIComponent(target)}&router=${encodeURIComponent(router)}`
                break
            case 'traceroute':
                endpoint = `/lg/traceroute?target=${encodeURIComponent(target)}&router=${encodeURIComponent(router)}`
                break
            case 'route':
                endpoint = `/lg/routes/${encodeURIComponent(target)}?router=${encodeURIComponent(router)}`
                break
        }
        const resp = await makeRequest(t, endpoint)
        if (requestId !== toolRequestSeq) return
        if (resp.success && resp.response) toolResult.value = resp.response
        else if (resp.status === 403) toolError.value = t('pages.lg.dn42AddressRequired')
        else if (resp.status === 429) toolError.value = (typeof resp.response === 'string' && resp.response) || 'Rate limit exceeded. Please try again later.'
        else toolError.value = (typeof resp.response === 'string' && resp.response) || 'Query failed'
    } catch (e: any) {
        if (requestId !== toolRequestSeq) return
        toolError.value = e?.message || 'Query error'
    } finally {
        if (requestId === toolRequestSeq) toolLoading.value = false
    }
}

watch(selectedRouterUuid, (nv, ov) => {
    if (nv && nv !== ov) {
        stateFilter.value = 'all'
        if (activeTab.value === 'tools' && toolResult.value !== null) runTool()
    }
})

watch(toolType, () => {
    toolResult.value = null
    toolError.value = ''
})

const getStateColor = (state: string): string => {
    const s = state?.toLowerCase() || ''
    if (s === 'up' || s === 'established') return 'success'
    if (s === 'down') return 'error'
    if (s.includes('start') || s.includes('idle') || s.includes('connect') || s.includes('active')) return 'warning'
    return 'default'
}

const getHopRttClass = (rtt?: number | null): string => {
    if (rtt == null) return 'text-medium-emphasis'
    if (rtt < 60) return 'text-success'
    if (rtt < 160) return 'text-warning'
    return 'text-error'
}

onMounted(() => {
    registerPageTitle(t('pages.lg.title'))
    fetchRouters()
    fetchProtocols()
})
</script>

<template>
    <div class="lg-page">
        <div class="page-header">
            <h1 class="text-h4 font-weight-bold d-flex align-center justify-center ga-3 mb-1">
                <v-icon size="32" color="primary">mdi-magnify</v-icon>
                {{ t('pages.lg.title') }}
            </h1>
            <p class="text-body-1 text-medium-emphasis">{{ t('pages.lg.subtitle') }}</p>
        </div>

        <v-container style="max-width: 1200px">
            <v-card rounded="xl" elevation="0" color="surface-container-low" class="lg-shell-card">
                <!-- Router Selection -->
                <div class="pa-5 pb-4">
                    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3">
                        <span class="text-overline text-medium-emphasis font-weight-semibold">
                            {{ t('pages.lg.selectNode') }}
                        </span>
                        <v-chip
                            v-if="selectedRouter && hasLgData"
                            size="x-small"
                            variant="tonal"
                            color="success"
                            rounded="pill"
                            class="font-weight-medium"
                        >
                            {{ upProtocolsCount }} / {{ selectedRouterProtocols.length }} {{ t('pages.lg.stateUp') }}
                        </v-chip>
                    </div>

                    <div v-if="routersLoading" class="d-flex justify-center pa-4">
                        <v-progress-circular indeterminate color="primary" size="24" />
                    </div>
                    <div v-else class="router-grid">
                        <button
                            v-for="router in routersList"
                            :key="router.uuid"
                            type="button"
                            class="router-chip"
                            :class="{ 'router-chip--selected': selectedRouterUuid === router.uuid }"
                            @click="selectedRouterUuid = router.uuid"
                        >
                            <router-location-avatar
                                :router="(router as any)"
                                size="small"
                                :hide-peering-dot="true"
                            />
                            <div class="router-chip-text">
                                <div class="router-chip-name">{{ router.name }}</div>
                                <div class="router-chip-meta">
                                    {{ router.sessionCount }} {{ t('pages.lg.sessions') }}
                                </div>
                            </div>
                            <v-icon
                                v-if="selectedRouterUuid === router.uuid"
                                size="16"
                                color="primary"
                                class="flex-shrink-0"
                            >mdi-check-circle</v-icon>
                        </button>
                    </div>
                </div>

                <v-divider />

                <!-- No router -->
                <div v-if="!selectedRouterUuid" class="text-center pa-10 text-medium-emphasis">
                    <v-icon size="48" class="mb-2">mdi-router-network</v-icon>
                    <p>{{ t('pages.lg.selectNodeFirst') }}</p>
                </div>

                <template v-else>
                    <!-- Tabs — MD3 Primary Tabs -->
                    <v-tabs
                        v-model="activeTab"
                        color="primary"
                        slider-color="primary"
                        align-tabs="center"
                    >
                        <v-tab value="protocols">
                            <v-icon start size="18">mdi-lan</v-icon>
                            {{ t('pages.lg.protocols') }}
                            <v-chip
                                v-if="hasLgData"
                                size="x-small"
                                variant="tonal"
                                color="primary"
                                rounded="pill"
                                class="ml-2"
                            >{{ selectedRouterProtocols.length }}</v-chip>
                        </v-tab>
                        <v-tab value="tools">
                            <v-icon start size="18">mdi-console-network-outline</v-icon>
                            {{ t('pages.lg.tools') }}
                        </v-tab>
                    </v-tabs>

                    <v-divider />

                    <v-window v-model="activeTab">
                        <!-- ============ PROTOCOLS ============ -->
                        <v-window-item value="protocols">
                            <v-card-text class="pa-5">
                                <div class="protocols-toolbar mb-4">
                                    <div v-if="hasLgData" class="d-flex flex-wrap align-center ga-2">
                                        <v-chip
                                            rounded="pill"
                                            size="small"
                                            :variant="stateFilter === 'all' ? 'flat' : 'outlined'"
                                            :color="stateFilter === 'all' ? 'secondary-container' : 'outline'"
                                            :class="stateFilter === 'all' ? 'filter-chip--active' : 'filter-chip'"
                                            @click="stateFilter = 'all'"
                                        >
                                            <v-icon v-if="stateFilter === 'all'" start size="14">mdi-check</v-icon>
                                            {{ t('pages.lg.filterAll') }} ({{ selectedRouterProtocols.length }})
                                        </v-chip>
                                        <v-chip
                                            rounded="pill"
                                            size="small"
                                            :variant="stateFilter === 'up' ? 'flat' : 'outlined'"
                                            :color="stateFilter === 'up' ? 'success-container' : 'outline'"
                                            :class="stateFilter === 'up' ? 'filter-chip--success' : 'filter-chip'"
                                            @click="stateFilter = 'up'"
                                        >
                                            <v-icon v-if="stateFilter === 'up'" start size="14">mdi-check</v-icon>
                                            {{ t('pages.lg.stateUp') }} ({{ upProtocolsCount }})
                                        </v-chip>
                                        <v-chip
                                            rounded="pill"
                                            size="small"
                                            :variant="stateFilter === 'down' ? 'flat' : 'outlined'"
                                            :color="stateFilter === 'down' ? 'error-container' : 'outline'"
                                            :class="stateFilter === 'down' ? 'filter-chip--error' : 'filter-chip'"
                                            @click="stateFilter = 'down'"
                                        >
                                            <v-icon v-if="stateFilter === 'down'" start size="14">mdi-check</v-icon>
                                            {{ t('pages.lg.stateDown') }} ({{ downProtocolsCount }})
                                        </v-chip>
                                    </div>

                                    <div class="d-flex align-center ga-2 ml-auto search-controls">
                                        <v-text-field
                                            v-model="globalSearch"
                                            :placeholder="t('pages.lg.searchPlaceholder')"
                                            variant="solo-filled"
                                            rounded="pill"
                                            density="compact"
                                            bg-color="surface-container-high"
                                            flat
                                            hide-details
                                            class="protocol-search"
                                            prepend-inner-icon="mdi-magnify"
                                            :append-inner-icon="globalSearch ? 'mdi-close' : undefined"
                                            @click:append-inner="globalSearch = ''"
                                        />
                                        <v-btn
                                            variant="tonal"
                                            color="primary"
                                            rounded="pill"
                                            size="small"
                                            prepend-icon="mdi-refresh"
                                            :loading="protocolsLoading && hasLgData"
                                            @click="fetchProtocols"
                                        >
                                            {{ t('pages.lg.refresh') }}
                                        </v-btn>
                                    </div>
                                </div>

                                <div v-if="protocolsLoading && !hasLgData" class="d-flex justify-center align-center" style="min-height: 220px">
                                    <v-progress-circular indeterminate color="primary" size="36" width="3" />
                                </div>

                                <v-data-table
                                    v-else-if="hasLgData"
                                    :headers="protocolHeaders"
                                    :items="filteredProtocols"
                                    hover
                                    density="comfortable"
                                    :items-per-page="15"
                                    :sort-by="[{ key: 'name', order: 'asc' }]"
                                    class="lg-table"
                                    @click:row="(_e: any, { item }: any) => openProtocolDetail(item.name)"
                                >
                                    <template #item.name="{ item }">
                                        <router-link
                                            :to="`/lg/${selectedRouterUuid}/${encodeURIComponent(item.name)}`"
                                            class="protocol-link font-mono"
                                            @click.stop
                                        >
                                            {{ item.name }}
                                            <v-icon size="13" class="protocol-link-arrow">mdi-chevron-right</v-icon>
                                        </router-link>
                                    </template>
                                    <template #item.proto="{ item }">
                                        <span class="text-caption font-weight-medium text-medium-emphasis">{{ item.proto }}</span>
                                    </template>
                                    <template #item.state="{ item }">
                                        <v-chip
                                            :color="getStateColor(item.state)"
                                            size="x-small"
                                            variant="tonal"
                                            rounded="pill"
                                            class="font-weight-semibold"
                                        >
                                            <span class="state-dot" :class="`state-dot--${getStateColor(item.state)}`" />
                                            {{ item.state }}
                                        </v-chip>
                                    </template>
                                    <template #item.since="{ item }">
                                        <span class="font-mono text-caption text-medium-emphasis">{{ item.since }}</span>
                                    </template>
                                    <template #item.info="{ item }">
                                        <span class="text-body-2">{{ item.info || '—' }}</span>
                                    </template>
                                    <template #no-data>
                                        <div class="text-center pa-6 text-medium-emphasis">
                                            <v-icon size="32" class="mb-1">mdi-lan-disconnect</v-icon>
                                            <p class="text-caption">{{ t('pages.lg.noProtocols') }}</p>
                                        </div>
                                    </template>
                                </v-data-table>

                                <div v-else class="text-center pa-10 text-medium-emphasis">
                                    <v-icon size="48" class="mb-2" color="warning">mdi-alert-circle-outline</v-icon>
                                    <p class="text-body-1 font-weight-medium">{{ t('pages.lg.lgUnavailable') }}</p>
                                    <p class="text-caption mt-1">{{ selectedRouter?.name }}</p>
                                </div>
                            </v-card-text>
                        </v-window-item>

                        <!-- ============ TOOLS ============ -->
                        <v-window-item value="tools">
                            <v-card-text class="pa-5">
                                <!-- Not logged in -->
                                <div v-if="!hasAuth" class="text-center pa-8">
                                    <v-avatar size="56" color="warning-container" class="mb-3">
                                        <v-icon size="28" color="warning">mdi-lock-outline</v-icon>
                                    </v-avatar>
                                    <p class="text-body-1 font-weight-medium mb-1">{{ t('pages.lg.authRequiredWarning') }}</p>
                                    <p class="text-caption text-medium-emphasis mb-4">
                                        {{ t('pages.lg.authRequiredToolsHint') }}
                                    </p>
                                    <v-btn
                                        color="primary"
                                        variant="tonal"
                                        rounded="pill"
                                        prepend-icon="mdi-login"
                                        to="/signin"
                                    >
                                        {{ t('header.signIn') }}
                                    </v-btn>
                                </div>

                                <template v-else>
                                    <!-- Segmented tool selector + target input -->
                                    <div class="tool-bar mb-6">
                                        <div class="tool-switcher">
                                            <button
                                                v-for="opt in toolOptions"
                                                :key="opt.value"
                                                type="button"
                                                class="tool-switch-btn"
                                                :class="{ 'tool-switch-btn--active': toolType === opt.value }"
                                                @click="toolType = opt.value"
                                            >
                                                <v-icon size="16">{{ opt.icon }}</v-icon>
                                                <span>{{ opt.title }}</span>
                                            </button>
                                        </div>

                                        <v-text-field
                                            v-model="toolTarget"
                                            :placeholder="toolPlaceholder"
                                            variant="solo-filled"
                                            rounded="pill"
                                            density="comfortable"
                                            bg-color="surface-container-high"
                                            flat
                                            class="tool-input font-mono"
                                            hide-details
                                            prepend-inner-icon="mdi-ip-network-outline"
                                            :append-inner-icon="toolTarget ? 'mdi-close' : undefined"
                                            @click:append-inner="toolTarget = ''"
                                            @keyup.enter="runTool"
                                        />

                                        <v-btn
                                            color="primary"
                                            variant="flat"
                                            rounded="pill"
                                            height="44"
                                            class="px-6"
                                            prepend-icon="mdi-play"
                                            :loading="toolLoading"
                                            :disabled="!toolTarget.trim()"
                                            @click="runTool"
                                        >
                                            {{ t('pages.lg.query') }}
                                        </v-btn>
                                    </div>

                                    <!-- Loading -->
                                    <div v-if="toolLoading" class="d-flex justify-center pa-10">
                                        <v-progress-circular
                                            indeterminate
                                            color="primary"
                                            size="44"
                                            width="4"
                                        />
                                    </div>

                                    <template v-else>
                                        <!-- Error -->
                                        <v-alert v-if="toolError" type="error" variant="tonal" density="comfortable"
                                            class="mb-4" rounded="xl">
                                            {{ toolError }}
                                        </v-alert>

                                        <!-- Ping result -->
                                        <v-card v-else-if="toolResult && toolType === 'ping'" rounded="xl" elevation="0"
                                            color="surface-container" class="tool-result-card mb-4">
                                            <v-card-text class="pa-5">
                                                <div class="d-flex align-center flex-wrap ga-2 mb-4">
                                                    <v-icon color="primary">mdi-pulse</v-icon>
                                                    <span class="text-body-1 font-weight-semibold font-mono">
                                                        Ping {{ toolResult.target }}
                                                    </span>
                                                    <v-chip v-if="selectedRouter" size="x-small" variant="tonal" color="secondary" rounded="pill">
                                                        {{ selectedRouter.name }}
                                                    </v-chip>
                                                    <v-spacer />
                                                    <v-btn
                                                        size="x-small"
                                                        variant="tonal"
                                                        rounded="pill"
                                                        prepend-icon="mdi-content-copy"
                                                        @click="copyToolOutput"
                                                    >
                                                        {{ t('pages.lg.copyResult') }}
                                                    </v-btn>
                                                </div>

                                                <div class="ping-metrics-grid">
                                                    <div class="ping-tile">
                                                        <div class="ping-tile-label">{{ t('pages.lg.traceSent') }}</div>
                                                        <div class="ping-tile-value">{{ toolResult.packets_tx }}</div>
                                                    </div>
                                                    <div class="ping-tile">
                                                        <div class="ping-tile-label">{{ t('pages.lg.traceReceived') }}</div>
                                                        <div class="ping-tile-value">{{ toolResult.packets_rx }}</div>
                                                    </div>
                                                    <div class="ping-tile">
                                                        <div class="ping-tile-label">{{ t('pages.lg.traceLoss') }}</div>
                                                        <div
                                                            class="ping-tile-value"
                                                            :class="toolResult.loss_pct > 0 ? 'text-error' : 'text-success'"
                                                        >
                                                            {{ toolResult.loss_pct }}%
                                                        </div>
                                                    </div>
                                                    <div class="ping-tile" v-if="toolResult.avg_rtt_ms != null">
                                                        <div class="ping-tile-label">{{ t('pages.lg.traceAvgRtt') }}</div>
                                                        <div class="ping-tile-value text-primary">
                                                            {{ toolResult.avg_rtt_ms?.toFixed(2) }} <span class="ping-unit">ms</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div v-if="toolResult.min_rtt_ms != null" class="d-flex flex-wrap ga-2 mt-4">
                                                    <v-chip size="small" variant="tonal" rounded="pill" class="font-mono">
                                                        Min: {{ toolResult.min_rtt_ms?.toFixed(2) }} ms
                                                    </v-chip>
                                                    <v-chip size="small" variant="tonal" rounded="pill" class="font-mono">
                                                        Max: {{ toolResult.max_rtt_ms?.toFixed(2) }} ms
                                                    </v-chip>
                                                </div>
                                            </v-card-text>
                                        </v-card>

                                        <!-- Traceroute result -->
                                        <v-card v-else-if="toolResult && toolType === 'traceroute'" rounded="xl"
                                            elevation="0" color="surface-container" class="tool-result-card mb-4">
                                            <v-card-text class="pa-5">
                                                <div class="d-flex align-center flex-wrap ga-2 mb-4">
                                                    <v-icon color="primary">mdi-map-marker-path</v-icon>
                                                    <span class="text-body-1 font-weight-semibold font-mono">
                                                        Traceroute → {{ toolResult.target }}
                                                    </span>
                                                    <v-chip v-if="selectedRouter" size="x-small" variant="tonal" color="secondary" rounded="pill">
                                                        {{ selectedRouter.name }}
                                                    </v-chip>
                                                    <v-spacer />
                                                    <v-btn
                                                        size="x-small"
                                                        variant="tonal"
                                                        rounded="pill"
                                                        prepend-icon="mdi-content-copy"
                                                        @click="copyToolOutput"
                                                    >
                                                        {{ t('pages.lg.copyResult') }}
                                                    </v-btn>
                                                </div>
                                                <div class="trace-table font-mono">
                                                    <div class="trace-row trace-header">
                                                        <span class="trace-hop">{{ t('pages.lg.traceHop') }}</span>
                                                        <span class="trace-ip">IP</span>
                                                        <span class="trace-rtt text-right">{{ t('pages.lg.traceRtt') }}</span>
                                                    </div>
                                                    <div
                                                        v-for="hop in toolResult.hops"
                                                        :key="hop.hop"
                                                        class="trace-row trace-body-row"
                                                        :class="{ 'trace-loss': hop.loss }"
                                                    >
                                                        <span class="trace-hop">
                                                            <span class="hop-badge">{{ hop.hop }}</span>
                                                        </span>
                                                        <span class="trace-ip">{{ hop.ip || '*' }}</span>
                                                        <span class="trace-rtt text-right" :class="!hop.loss ? getHopRttClass(hop.rtt_ms) : ''">
                                                            <template v-if="hop.loss || hop.rtt_ms == null">—</template>
                                                            <template v-else>{{ hop.rtt_ms?.toFixed(2) }} ms</template>
                                                        </span>
                                                    </div>
                                                </div>
                                            </v-card-text>
                                        </v-card>

                                        <!-- Route result -->
                                        <v-card v-else-if="toolResult && toolType === 'route'" rounded="xl" elevation="0"
                                            color="surface-container" class="tool-result-card">
                                            <v-card-text class="pa-5">
                                                <div class="d-flex align-center flex-wrap ga-2 mb-4">
                                                    <v-icon color="primary">mdi-table-network</v-icon>
                                                    <span class="text-body-1 font-weight-semibold font-mono">
                                                        {{ toolResult.prefix || toolResult.target || 'Routes' }}
                                                    </span>
                                                    <v-chip size="x-small" variant="tonal" color="primary" rounded="pill">
                                                        {{ toolResult.total || (toolResult.routes?.length || 0) }} entries
                                                    </v-chip>
                                                </div>
                                                <v-data-table
                                                    v-if="toolResult.routes && toolResult.routes.length > 0"
                                                    :headers="routeHeaders"
                                                    :items="toolResult.routes"
                                                    hover
                                                    density="compact"
                                                    :items-per-page="-1"
                                                    :hide-default-footer="true"
                                                    :sort-by="[{ key: 'prefix', order: 'asc' }]"
                                                    class="lg-table"
                                                >
                                                    <template #item.prefix="{ item }">
                                                        <code class="font-mono text-body-2">{{ (item as any).prefix }}</code>
                                                    </template>
                                                    <template #item.interface="{ item }">
                                                        <v-chip v-if="(item as any).interface" size="x-small" variant="tonal" color="primary" rounded="pill">
                                                            {{ (item as any).interface }}
                                                        </v-chip>
                                                        <span v-else class="text-medium-emphasis">—</span>
                                                    </template>
                                                    <template #item.type="{ item }">
                                                        <span class="text-body-2">{{ (item as any).type || '—' }}</span>
                                                    </template>
                                                    <template #no-data>
                                                        <div class="text-center pa-4 text-medium-emphasis">
                                                            <p class="text-caption">{{ t('pages.lg.noRoutes') || 'No routes found' }}</p>
                                                        </div>
                                                    </template>
                                                </v-data-table>
                                                <div v-else class="text-center pa-6 text-medium-emphasis">
                                                    <p class="text-caption">{{ t('pages.lg.noRoutes') || 'No routes found' }}</p>
                                                </div>
                                            </v-card-text>
                                        </v-card>

                                        <!-- Empty state -->
                                        <div v-else class="text-center pa-10 text-medium-emphasis">
                                            <v-icon size="48" class="mb-2 opacity-60">mdi-console-line</v-icon>
                                            <p class="text-body-2">{{ t('pages.lg.enterTargetPrefix') }}</p>
                                        </div>
                                    </template>
                                </template>
                            </v-card-text>
                        </v-window-item>
                    </v-window>
                </template>
            </v-card>
        </v-container>
    </div>
</template>

<style scoped>
.lg-page {
    min-height: 100vh;
}

.page-header {
    text-align: center;
    padding: 2rem 1rem 1rem;
}

.lg-shell-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
    overflow: hidden;
}

/* Router Selector Grid */
.router-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
}

.router-chip {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    min-width: 178px;
    border-radius: 16px;
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
    background-color: rgb(var(--v-theme-surface-container));
    color: rgb(var(--v-theme-on-surface));
    text-align: left;
    cursor: pointer;
    transition:
        background-color var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        border-color var(--md-duration-short, 180ms) ease,
        transform var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1));
}

.router-chip:hover {
    border-color: rgba(var(--v-theme-primary), 0.55);
    background-color: rgb(var(--v-theme-surface-container-high));
}

.router-chip:active {
    transform: scale(0.98);
}

.router-chip--selected {
    background-color: rgb(var(--v-theme-primary-container)) !important;
    border-color: rgb(var(--v-theme-primary)) !important;
    color: rgb(var(--v-theme-on-primary-container)) !important;
}

.router-chip-text {
    flex: 1;
    min-width: 0;
}

.router-chip-name {
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.router-chip-meta {
    font-size: 11.5px;
    opacity: 0.78;
    line-height: 1.3;
    margin-top: 1px;
}

/* Protocols Toolbar */
.protocols-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.search-controls {
    flex: 1 1 280px;
    justify-content: flex-end;
}

.protocol-search {
    max-width: 300px;
}

.filter-chip {
    color: rgb(var(--v-theme-on-surface-variant)) !important;
    border-color: rgba(var(--v-theme-outline), 0.45) !important;
    cursor: pointer;
}

.filter-chip--active {
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600;
    cursor: pointer;
}

.filter-chip--success {
    color: rgb(var(--v-theme-on-success-container)) !important;
    font-weight: 600;
    cursor: pointer;
}

.filter-chip--error {
    color: rgb(var(--v-theme-on-error-container)) !important;
    font-weight: 600;
    cursor: pointer;
}

/* Table */
.lg-table {
    background: transparent !important;
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
    border-radius: 16px;
    overflow: hidden;
}

.lg-table :deep(thead) {
    background-color: rgb(var(--v-theme-surface-container-high));
}

.lg-table :deep(th) {
    font-size: 12px !important;
    font-weight: 600 !important;
    color: rgb(var(--v-theme-on-surface-variant)) !important;
}

.lg-table :deep(.v-data-table__tr) {
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.lg-table :deep(.v-data-table__td) {
    padding: 8px 14px !important;
}

.lg-table :deep(.v-data-table-footer) {
    padding: 8px 16px;
}

.protocol-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: rgb(var(--v-theme-primary));
    font-weight: 600;
    text-decoration: none;
}

.protocol-link-arrow {
    opacity: 0;
    transform: translateX(-3px);
    transition: opacity 0.15s ease, transform 0.15s ease;
}

.lg-table :deep(.v-data-table__tr:hover) .protocol-link-arrow {
    opacity: 0.85;
    transform: translateX(0);
}

.state-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    margin-right: 5px;
    background-color: currentColor;
    display: inline-block;
}

.font-mono {
    font-family: var(--md-mono-font, 'Roboto Mono', 'SF Mono', 'Fira Code', monospace);
    font-size: 0.9em;
}

/* Tools Bar */
.tool-bar {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px;
    max-width: 760px;
    margin: 0 auto;
}

.tool-switcher {
    display: inline-flex;
    padding: 4px;
    border-radius: 9999px;
    background: rgb(var(--v-theme-surface-container-high));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
    gap: 4px;
}

.tool-switch-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 14px;
    height: 36px;
    border-radius: 9999px;
    border: none;
    background: transparent;
    color: rgb(var(--v-theme-on-surface-variant));
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition:
        background-color var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        color var(--md-duration-short, 180ms) ease;
}

.tool-switch-btn:hover {
    color: rgb(var(--v-theme-on-surface));
}

.tool-switch-btn--active {
    background: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container)) !important;
    font-weight: 600;
}

.tool-input {
    max-width: 440px;
    min-width: 220px;
    flex: 1 1 240px;
}

.tool-input :deep(.v-field) {
    box-shadow: none !important;
}

.tool-result-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.42);
}

/* Ping Metrics Tiles */
.ping-metrics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 12px;
}

.ping-tile {
    padding: 14px 16px;
    border-radius: 16px;
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
}

.ping-tile-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: rgb(var(--v-theme-on-surface-variant));
    margin-bottom: 4px;
}

.ping-tile-value {
    font-size: 1.35rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
}

.ping-unit {
    font-size: 0.7em;
    font-weight: 500;
    opacity: 0.75;
}

/* Traceroute table */
.trace-table {
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.trace-row {
    display: grid;
    grid-template-columns: 60px 1fr 100px;
    align-items: center;
    gap: 8px;
    padding: 7px 12px;
    border-radius: 10px;
    font-size: 13px;
}

.trace-header {
    font-weight: 600;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: rgb(var(--v-theme-on-surface-variant));
    background: rgb(var(--v-theme-surface-container-high));
}

.trace-body-row {
    background: rgb(var(--v-theme-surface-container-low));
    transition: background-color 0.15s ease;
}

.trace-body-row:hover {
    background: rgb(var(--v-theme-surface-container-high));
}

.hop-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 22px;
    padding: 0 6px;
    border-radius: 8px;
    background: rgb(var(--v-theme-surface-container-high));
    font-size: 12px;
    font-weight: 600;
}

.trace-loss {
    color: rgb(var(--v-theme-error));
}

.trace-hop,
.trace-ip,
.trace-rtt {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

@media (max-width: 600px) {
    .router-chip {
        flex: 1 1 calc(50% - 6px);
        min-width: 145px;
    }

    .search-controls {
        width: 100%;
    }

    .protocol-search {
        max-width: none;
    }
}
</style>

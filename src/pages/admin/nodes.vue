<!--
*******************************************************************
pages/admin/nodes.vue — Admin Node Management List

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { onMounted, onUnmounted, Ref, ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { loggedIn, isAdmin, nullOrEmpty, registerPageTitle, showSnackbar } from '../../common/helper'
import {
    makeRequest, RouterMetadata, RoutersResponse, RoutingPolicy,
    AgentReleaseInfo, NodeUpdateStatus, CheckAgentUpdatesResponse
} from '../../common/packetHandler'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'
import IxLinkTypesSelector from '../../components/IxLinkTypesSelector.vue'
import ManageShell from '../../components/ManageShell.vue'
import { getLinkTypeShortLabel, isIxLinkType } from '../../common/linkType'

const t = useI18n().t
const router = useRouter()

// ============================================================
// State
// ============================================================
const loading = ref(false)
const routers: Ref<RouterMetadata[]> = ref([])
const updateCheckLoading = ref(false)
const updateEnabled = ref(true)
const latestRelease: Ref<AgentReleaseInfo | null> = ref(null)
const nodeUpdateMap: Ref<Record<string, NodeUpdateStatus>> = ref({})
const defaultDownloadMode = ref<'direct' | 'relay'>('direct')

// Remote update dialog state (single node or batch)
const updateDialogVisible = ref(false)
const updateDownloadMode = ref<'direct' | 'relay'>('direct')
const updateTargetNode: Ref<RouterMetadata | null> = ref(null)
const updateBatchMode = ref(false)
const updatingRunning = ref(false)
const updatingNodeUuid = ref<string | null>(null)
const batchProgress = ref({ done: 0, total: 0 })

// Filter & responsive state
type NodeFilterBucket = 'all' | 'online' | 'outdated'
const nodeSearch = ref('')
const nodeFilter = ref<NodeFilterBucket>('all')
const isMobile = ref(window.innerWidth < 960)
const handleResize = () => {
    isMobile.value = window.innerWidth < 960
}

onUnmounted(() => {
    window.removeEventListener('resize', handleResize)
})

const onlineNodesCount = computed(() => routers.value.filter(r => isAgentOnline(r)).length)
const totalSessionsCount = computed(() => routers.value.reduce((acc, r) => acc + (r.sessionCount || 0), 0))
const totalCapacityCount = computed(() => routers.value.reduce((acc, r) => acc + (r.sessionCapacity || 0), 0))
const outdatedNodesCount = computed(() =>
    routers.value.filter(r => getNodeUpdate(r.uuid)?.updateAvailable).length
)

const filteredRouters = computed(() => {
    let list = routers.value
    if (nodeFilter.value === 'online') {
        list = list.filter(r => isAgentOnline(r))
    } else if (nodeFilter.value === 'outdated') {
        list = list.filter(r => !!getNodeUpdate(r.uuid)?.updateAvailable)
    }
    const q = nodeSearch.value.trim().toLowerCase()
    if (!q) return list
    return list.filter(r =>
        (r.name || '').toLowerCase().includes(q) ||
        (r.location || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        (r.ipv4 || '').toLowerCase().includes(q) ||
        (r.ipv6 || '').toLowerCase().includes(q) ||
        r.linkTypes.some(lt => lt.toLowerCase().includes(q) || getLinkTypeShortLabel(lt, r).toLowerCase().includes(q))
    )
})

const toggleNodeFilter = (bucket: NodeFilterBucket) => {
    nodeFilter.value = nodeFilter.value === bucket && bucket !== 'all' ? 'all' : bucket
}

// ============================================================
// Auth guard
// ============================================================
onMounted(async () => {
    if (!loggedIn.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
        return
    }
    if (!isAdmin.value) {
        showSnackbar(t('packetHandler.err_UNAUTHORIZED'), 'error')
        router.replace({ path: '/manage' })
        return
    }
    window.addEventListener('resize', handleResize)
    registerPageTitle(t('pages.manage.manageNodes'))
    await fetchRouters()
    checkAgentUpdates(false)
})

// ============================================================
// Fetch
// ============================================================
const fetchRouters = async () => {
    try {
        loading.value = true
        const resp = await makeRequest(t, '/admin', { action: 'enumRouters' })
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse
            if (data && Array.isArray(data.routers)) {
                routers.value = data.routers
            }
        }
    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
    }
}

const checkAgentUpdates = async (force = false) => {
    try {
        updateCheckLoading.value = true
        const resp = await makeRequest(t, '/admin', { action: 'checkAgentUpdates', force }, !force)
        if (resp.success && resp.response) {
            const data = resp.response as CheckAgentUpdatesResponse
            updateEnabled.value = data.enabled !== false
            latestRelease.value = data.latest || null
            nodeUpdateMap.value = data.nodes || {}
            if (data.defaultDownloadMode === 'relay' || data.defaultDownloadMode === 'direct') {
                defaultDownloadMode.value = data.defaultDownloadMode
                updateDownloadMode.value = data.defaultDownloadMode
            }
        } else if (force) {
            showSnackbar(t('pages.manage.nodes.update.checkFailed'), 'error')
        }
    } catch (error) {
        console.error(error)
        if (force) showSnackbar(t('pages.manage.nodes.update.checkFailed'), 'error')
    } finally {
        updateCheckLoading.value = false
    }
}

const getNodeUpdate = (uuid: string): NodeUpdateStatus | null => {
    return nodeUpdateMap.value[uuid] || null
}

const canRemoteUpdateNode = (item: RouterMetadata): boolean => {
    const info = getNodeUpdate(item.uuid)
    if (!info) return false
    return isAgentOnline(item) && info.updateAvailable && info.remoteUpdateSupported && info.remoteUpdateEnabled && info.assetAvailable
}

const getUpdateBlockReason = (item: RouterMetadata): string => {
    const info = getNodeUpdate(item.uuid)
    if (!info || !info.updateAvailable) return ''
    if (!info.remoteUpdateSupported) return t('pages.manage.nodes.update.legacyAgentHint')
    if (!info.remoteUpdateEnabled) return t('pages.manage.nodes.update.remoteDisabledHint')
    if (!info.assetAvailable) return t('pages.manage.nodes.update.noAssetHint')
    return ''
}

const formatAgentShortVersion = (item: RouterMetadata): string => {
    const info = getNodeUpdate(item.uuid)
    if (info?.currentVersion) {
        return info.currentCommit && info.currentCommit !== 'unknown'
            ? `${info.currentVersion} (${info.currentCommit.slice(0, 7)})`
            : info.currentVersion
    }
    const ver = item.metric?.version || ''
    const m = ver.match(/\/([0-9.]+)/)
    return m ? m[1] : '—'
}

const latestReleaseLabel = computed(() => {
    const rel = latestRelease.value
    if (!rel) return ''
    const parts: string[] = []
    if (rel.version) parts.push(`v${rel.version}`)
    if (rel.commit) parts.push(rel.commit.slice(0, 7))
    return parts.length ? parts.join(' · ') : rel.tag
})

const upgradableNodes = computed(() => routers.value.filter(r => canRemoteUpdateNode(r)))

const openSingleUpdateDialog = (item: RouterMetadata) => {
    updateBatchMode.value = false
    updateTargetNode.value = item
    updateDownloadMode.value = defaultDownloadMode.value
    updateDialogVisible.value = true
}

const openBatchUpdateDialog = () => {
    updateBatchMode.value = true
    updateTargetNode.value = null
    updateDownloadMode.value = defaultDownloadMode.value
    updateDialogVisible.value = true
}

const runRemoteUpdate = async () => {
    const targets = updateBatchMode.value
        ? [...upgradableNodes.value]
        : (updateTargetNode.value ? [updateTargetNode.value] : [])
    if (targets.length === 0) {
        updateDialogVisible.value = false
        return
    }

    updatingRunning.value = true
    batchProgress.value = { done: 0, total: targets.length }
    let okCount = 0
    let failCount = 0

    try {
        for (const target of targets) {
            updatingNodeUuid.value = target.uuid
            const resp = await makeRequest(t, '/admin', {
                action: 'updateAgent',
                router: target.uuid,
                mode: updateDownloadMode.value,
                tag: latestRelease.value?.tag || undefined,
            }, true)

            if (resp.success) {
                okCount++
                if (!updateBatchMode.value) {
                    showSnackbar(t('pages.manage.nodes.update.updateStarted', { name: target.name }), 'success')
                }
            } else {
                failCount++
                const reason = typeof resp.response === 'string' && resp.response ? resp.response : 'Error'
                showSnackbar(t('pages.manage.nodes.update.updateFailed', { name: target.name, reason }), 'error')
            }
            batchProgress.value.done++
        }

        if (updateBatchMode.value) {
            showSnackbar(
                t('pages.manage.nodes.update.batchCompleted', { ok: okCount, failed: failCount }),
                failCount === 0 ? 'success' : 'warning'
            )
        }
        updateDialogVisible.value = false
        setTimeout(() => {
            fetchRouters().then(() => checkAgentUpdates(false))
        }, 4000)
    } finally {
        updatingRunning.value = false
        updatingNodeUuid.value = null
    }
}

// ============================================================
// Helpers
// ============================================================
const sessionCapacityColor = (count: number, capacity: number) => {
    if (capacity <= 0) return 'default'
    const ratio = count / capacity
    if (ratio >= 1) return 'error'
    if (ratio >= 0.8) return 'warning'
    return 'default'
}

const AGENT_ONLINE_THRESHOLD_MS = 15 * 60 * 1000

const isAgentOnline = (item: RouterMetadata) => {
    const m = item.metric as any
    if (!m || typeof m.uptime !== 'number' || m.uptime <= 0) return false
    if (typeof m.timestamp === 'number' && m.timestamp > 0) {
        return Date.now() - m.timestamp < AGENT_ONLINE_THRESHOLD_MS
    }
    return true
}

const getAgentUptime = (item: RouterMetadata): string => {
    if (!isAgentOnline(item)) return 'Offline'
    const m = item.metric as any
    return formatUptime(m.uptime)
}

const formatUptime = (seconds: number | undefined) => {
    if (!seconds || seconds <= 0) return '—'
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const mins = Math.floor((seconds % 3600) / 60)
    if (days > 0) return `${days}d ${hours}h`
    if (hours > 0) return `${hours}h ${mins}m`
    return `${mins}m`
}

const linkTypeLabels: Record<string, string> = {
    wireguard: 'WG', openvpn: 'OVPN', ipsec: 'IPSec',
    gre: 'GRE', ip6gre: 'GRE6', direct: 'Direct',
}

const getNodeStatus = (item: RouterMetadata): { label: string; color: string } => {
    const online = isAgentOnline(item)
    const full = item.sessionCount >= item.sessionCapacity
    const closed = !item.public || !item.openPeering

    if (!online) return { label: 'Offline', color: 'error' }
    if (closed) return { label: 'Closed', color: 'warning' }
    if (full) return { label: 'Full', color: 'warning' }
    return { label: 'Online', color: 'success' }
}

// ============================================================
// Table headers
// ============================================================
const headers = computed(() => [
    { title: t('pages.manage.nodes.name'), key: 'name', sortable: true },
    { title: t('pages.manage.nodes.status') || '状态', key: 'status', sortable: false },
    { title: t('pages.manage.nodes.agentVersion'), key: 'agentVersion', sortable: false },
    { title: t('pages.manage.nodes.sessionCount'), key: 'sessionCount', sortable: true },
    { title: t('pages.manage.nodes.linkTypes'), key: 'linkTypes', sortable: false },
    { title: t('pages.manage.session.action'), key: 'action', sortable: false },
])

// ============================================================
// Delete
// ============================================================
const confirmDeleteVisible = ref(false)
const recordToDelete: Ref<RouterMetadata | null> = ref(null)

const confirmRemove = (record: RouterMetadata) => {
    recordToDelete.value = record
    confirmDeleteVisible.value = true
}

const doRemove = async () => {
    if (!recordToDelete.value) return
    try {
        loading.value = true
        const resp = await makeRequest(t, '/admin', {
            action: 'deleteRouter',
            router: recordToDelete.value.uuid
        })
        if (resp.success) {
            showSnackbar(t('pages.manage.session.remove'), 'success')
            confirmDeleteVisible.value = false
            recordToDelete.value = null
            await fetchRouters()
        }
    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
    }
}

// ============================================================
// Quick actions
// ============================================================
const quickActionLoading = ref<string | null>(null)

const doQuickAction = async (action: string, routerUuid: string, label: string) => {
    try {
        quickActionLoading.value = `${action}-${routerUuid}`
        const resp = await makeRequest(t, '/admin', { action, router: routerUuid })
        if (resp.success) {
            showSnackbar(`${label} success`, 'success')
        }
    } catch (error) {
        console.error(error)
    } finally {
        quickActionLoading.value = null
    }
}

// ============================================================
// Add / Edit
// ============================================================
const modalVisible = ref(false)
const modalLoading = ref(false)
const isEditing = computed(() => modalForm.value.uuid !== '')

const modalForm = ref({
    name: '',
    description: '',
    location: '',
    public: true,
    openPeering: true,
    autoPeering: true,
    sessionCapacity: 30,
    callbackUrl: '',
    agentSecret: '',
    rotateSecret: false,
    ipv4: '',
    ipv6: '',
    ipv6LinkLocal: '',
    linkTypes: ['wireguard'] as string[],
    extensions: ['mp-bgp', 'extended-nexthop'] as string[],
    allowedPolicies: [
        RoutingPolicy.FULL,
        RoutingPolicy.TRANSIT,
        RoutingPolicy.PEER,
        RoutingPolicy.DOWNSTREAM,
        RoutingPolicy.UPSTREAM
    ] as RoutingPolicy[],
    uuid: ''
})

const editingRouter = computed(() => {
    if (!modalForm.value.uuid) return null
    return routers.value.find(r => r.uuid === modalForm.value.uuid) || null
})

const resetForm = () => {
    modalForm.value = {
        name: '', description: '', location: '',
        public: true, openPeering: true, autoPeering: true,
        sessionCapacity: 30, callbackUrl: '', agentSecret: '',
        rotateSecret: false,
        ipv4: '', ipv6: '', ipv6LinkLocal: '',
        linkTypes: ['wireguard'],
        extensions: ['mp-bgp', 'extended-nexthop'],
        allowedPolicies: [
            RoutingPolicy.FULL, RoutingPolicy.TRANSIT, RoutingPolicy.PEER,
            RoutingPolicy.DOWNSTREAM, RoutingPolicy.UPSTREAM
        ],
        uuid: ''
    }
}

const showAddOrEdit = (record?: RouterMetadata) => {
    modalVisible.value = true
    if (!record) {
        resetForm()
    } else {
        const f = modalForm.value
        f.name = record.name
        f.description = record.description || ''
        f.location = record.location || ''
        f.public = record.public || false
        f.openPeering = record.openPeering
        f.autoPeering = record.autoPeering
        f.sessionCapacity = record.sessionCapacity
        f.callbackUrl = record.callbackUrl || ''
        f.agentSecret = ''
        f.rotateSecret = false
        f.ipv4 = record.ipv4 || ''
        f.ipv6 = record.ipv6 || ''
        f.ipv6LinkLocal = record.ipv6LinkLocal || ''
        f.linkTypes = [...record.linkTypes]
        f.extensions = [...record.extensions]
        f.allowedPolicies = [...record.allowedPolicies]
        f.uuid = record.uuid
    }
}

const addOrEdit = async () => {
    const f = modalForm.value
    if (nullOrEmpty(f.name) ||
        nullOrEmpty(f.sessionCapacity) ||
        isNaN(Number(f.sessionCapacity)) ||
        Number(f.sessionCapacity) < 0 ||
        nullOrEmpty(f.callbackUrl) ||
        !Array.isArray(f.linkTypes) ||
        f.linkTypes.length < 1 ||
        !Array.isArray(f.allowedPolicies) ||
        f.allowedPolicies.length < 1) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }

    if (!isEditing.value && nullOrEmpty(f.agentSecret)) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }

    if (isEditing.value && f.rotateSecret && nullOrEmpty(f.agentSecret)) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }

    try {
        loading.value = true
        modalLoading.value = true
        const data: any = {
            action: 'setRouter',
            type: isEditing.value ? 'update' : 'add',
            name: f.name,
            description: f.description || null,
            location: f.location || null,
            public: !!f.public,
            openPeering: !!f.openPeering,
            autoPeering: !!f.autoPeering,
            sessionCapacity: Number(f.sessionCapacity),
            callbackUrl: f.callbackUrl,
            ipv4: f.ipv4 || null,
            ipv6: f.ipv6 || null,
            ipv6LinkLocal: f.ipv6LinkLocal || null,
            linkTypes: f.linkTypes,
            extensions: f.extensions,
            allowedPolicies: f.allowedPolicies,
        }

        if (!isEditing.value) {
            data.agentSecret = f.agentSecret
        } else if (f.rotateSecret && !nullOrEmpty(f.agentSecret)) {
            data.agentSecret = f.agentSecret
        }

        if (isEditing.value) {
            data.router = f.uuid
        }

        const resp = await makeRequest(t, '/admin', data)
        if (resp.success) {
            modalVisible.value = false
            await fetchRouters()
        }
    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
        modalLoading.value = false
    }
}
</script>

<template>
    <manage-shell active-section="nodes" :subtitle="t('pages.manage.nodes.subtitle')">
        <!-- 4 Compact MD3 KPI Cards -->
        <v-row dense class="mb-6">
            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="nodeFilter === 'all' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': nodeFilter === 'all' }"
                    @click="nodeFilter = 'all'"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--primary">
                            <v-icon size="20">mdi-server-network</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ routers.length }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.nodes.totalRouters') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="nodeFilter === 'online' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': nodeFilter === 'online' }"
                    @click="toggleNodeFilter('online')"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--success">
                            <v-icon size="20">mdi-check-network-outline</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ onlineNodesCount }}/{{ routers.length }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.nodes.kpiOnline') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <v-col cols="6" md="3">
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="kpi-card kpi-card--static pa-4">
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--tertiary">
                            <v-icon size="20">mdi-account-group-outline</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ totalSessionsCount }}/{{ totalCapacityCount }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.nodes.kpiCapacity') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="nodeFilter === 'outdated' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': nodeFilter === 'outdated' }"
                    @click="toggleNodeFilter('outdated')"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon" :class="outdatedNodesCount > 0 ? 'kpi-icon--warning' : 'kpi-icon--success'">
                            <v-icon size="20">{{ outdatedNodesCount > 0 ? 'mdi-arrow-up-circle-outline' : 'mdi-check-decagram-outline' }}</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ outdatedNodesCount }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.nodes.kpiOutdated') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>
        </v-row>

        <!-- Toolbar -->
        <div class="d-flex align-center flex-wrap ga-2 mb-5">
            <v-btn color="primary" variant="flat" rounded="pill" prepend-icon="mdi-plus" @click="showAddOrEdit()">
                {{ t('pages.manage.nodes.add') }}
            </v-btn>
            <v-btn
                v-if="updateEnabled && upgradableNodes.length > 0"
                color="warning"
                variant="tonal"
                rounded="pill"
                prepend-icon="mdi-cloud-download-outline"
                :loading="updatingRunning"
                @click="openBatchUpdateDialog"
            >
                {{ t('pages.manage.nodes.update.updateAllOutdated', { count: upgradableNodes.length }) }}
            </v-btn>
            <v-btn
                v-if="updateEnabled"
                variant="tonal"
                rounded="pill"
                prepend-icon="mdi-update"
                :loading="updateCheckLoading"
                @click="checkAgentUpdates(true)"
            >
                {{ t('pages.manage.nodes.update.checkUpdates') }}
            </v-btn>
            <v-btn
                variant="tonal"
                rounded="pill"
                prepend-icon="mdi-refresh"
                :loading="loading && routers.length > 0"
                :disabled="loading && routers.length === 0"
                @click="fetchRouters"
            >
                {{ t('pages.metrics.refresh') }}
            </v-btn>
            <v-chip
                v-if="latestRelease"
                :href="latestRelease.htmlUrl || undefined"
                target="_blank"
                rel="noopener noreferrer"
                size="small"
                variant="tonal"
                color="info"
                rounded="pill"
                prepend-icon="mdi-tag-outline"
                class="font-mono"
            >
                {{ latestReleaseLabel }}
            </v-chip>

            <v-spacer class="d-none d-lg-block" />

            <v-text-field
                v-model="nodeSearch"
                :placeholder="t('pages.nodes.search')"
                class="node-search-input"
                variant="solo-filled"
                rounded="pill"
                density="comfortable"
                bg-color="surface-container-high"
                prepend-inner-icon="mdi-magnify"
                :append-inner-icon="nodeSearch ? 'mdi-close' : undefined"
                @click:append-inner="nodeSearch = ''"
                hide-details
                flat
            />
        </div>

        <!-- Loading -->
        <div v-if="loading && routers.length === 0" class="d-flex justify-center pa-12">
            <v-progress-circular indeterminate color="primary" size="40" />
        </div>

        <!-- Desktop Data Table -->
        <div v-else-if="!isMobile" class="nodes-table-shell">
            <v-data-table
                :headers="headers"
                :items="filteredRouters"
                :loading="false"
                density="comfortable"
                hover
                :items-per-page="-1"
                hide-default-footer
                class="admin-nodes-table"
                @click:row="(_e: any, { item }: any) => router.push(`/admin/nodes/${item.uuid}`)"
            >
                <template #item.name="{ item }">
                    <div class="d-flex align-center ga-3 py-1">
                        <router-location-avatar :router="item" :hide-peering-dot="true" />
                        <div class="min-width-0">
                            <div class="text-body-2 font-weight-semibold" style="color: rgb(var(--v-theme-on-surface))">
                                {{ item.name }}
                            </div>
                            <div v-if="item.description" class="text-caption text-medium-emphasis text-truncate" style="max-width: 220px">
                                {{ item.description }}
                            </div>
                        </div>
                    </div>
                </template>
                <template #item.status="{ item }">
                    <div class="d-flex align-center ga-2">
                        <span class="agent-dot" :class="isAgentOnline(item) ? 'agent-dot--online' : 'agent-dot--offline'" />
                        <v-chip
                            :color="getNodeStatus(item).color"
                            size="x-small"
                            variant="tonal"
                            rounded="lg"
                            class="font-weight-medium"
                        >
                            {{ getNodeStatus(item).label }}
                        </v-chip>
                    </div>
                </template>
                <template #item.agentVersion="{ item }">
                    <div class="d-flex align-center flex-wrap ga-1">
                        <span class="text-caption font-mono">{{ formatAgentShortVersion(item) }}</span>
                        <template v-if="getNodeUpdate(item.uuid)?.updateAvailable">
                            <v-tooltip v-if="getUpdateBlockReason(item)" :text="getUpdateBlockReason(item)">
                                <template #activator="{ props: tp }">
                                    <v-chip v-bind="tp" size="x-small" color="warning" variant="tonal" rounded="lg" prepend-icon="mdi-alert-circle-outline">
                                        {{ t('pages.manage.nodes.update.updateAvailable') }}
                                    </v-chip>
                                </template>
                            </v-tooltip>
                            <v-chip v-else size="x-small" color="warning" variant="tonal" rounded="lg" prepend-icon="mdi-arrow-up-circle-outline">
                                {{ t('pages.manage.nodes.update.updateAvailable') }}
                            </v-chip>
                        </template>
                        <v-chip
                            v-else-if="latestRelease && isAgentOnline(item) && getNodeUpdate(item.uuid)"
                            size="x-small"
                            color="success"
                            variant="tonal"
                            rounded="lg"
                        >
                            {{ t('pages.manage.nodes.update.upToDate') }}
                        </v-chip>
                    </div>
                </template>
                <template #item.sessionCount="{ item }">
                    <v-chip
                        :color="sessionCapacityColor(item.sessionCount, item.sessionCapacity)"
                        size="x-small"
                        variant="tonal"
                        rounded="lg"
                        class="font-mono font-weight-medium"
                    >
                        {{ item.sessionCount }}/{{ item.sessionCapacity }}
                    </v-chip>
                </template>
                <template #item.linkTypes="{ item }">
                    <div class="d-flex flex-wrap ga-1">
                        <v-chip
                            v-for="lt in item.linkTypes"
                            :key="lt"
                            size="x-small"
                            rounded="lg"
                            :variant="isIxLinkType(lt) ? 'tonal' : 'outlined'"
                            :color="isIxLinkType(lt) ? 'primary' : 'default'"
                        >
                            {{ getLinkTypeShortLabel(lt, item) }}
                        </v-chip>
                    </div>
                </template>
                <template #item.action="{ item }">
                    <div class="d-flex align-center justify-end ga-1" @click.stop>
                        <v-tooltip v-if="canRemoteUpdateNode(item)" :text="t('pages.manage.nodes.update.updateNode')">
                            <template #activator="{ props: tp }">
                                <v-btn
                                    v-bind="tp"
                                    icon
                                    size="small"
                                    variant="tonal"
                                    color="warning"
                                    rounded="pill"
                                    class="row-action-btn"
                                    :loading="updatingNodeUuid === item.uuid"
                                    @click.stop="openSingleUpdateDialog(item)"
                                >
                                    <v-icon size="16">mdi-cloud-download-outline</v-icon>
                                </v-btn>
                            </template>
                        </v-tooltip>
                        <v-tooltip :text="t('pages.manage.nodes.view')">
                            <template #activator="{ props: tp }">
                                <v-btn
                                    v-bind="tp"
                                    icon
                                    size="small"
                                    variant="tonal"
                                    color="primary"
                                    rounded="pill"
                                    class="row-action-btn"
                                    @click.stop="router.push(`/admin/nodes/${item.uuid}`)"
                                >
                                    <v-icon size="16">mdi-eye-outline</v-icon>
                                </v-btn>
                            </template>
                        </v-tooltip>
                        <v-tooltip :text="t('pages.manage.posts.edit')">
                            <template #activator="{ props: tp }">
                                <v-btn
                                    v-bind="tp"
                                    icon
                                    size="small"
                                    variant="tonal"
                                    rounded="pill"
                                    class="row-action-btn"
                                    @click.stop="showAddOrEdit(item)"
                                >
                                    <v-icon size="16">mdi-pencil-outline</v-icon>
                                </v-btn>
                            </template>
                        </v-tooltip>
                        <v-tooltip :text="t('pages.manage.session.remove')">
                            <template #activator="{ props: tp }">
                                <v-btn
                                    v-bind="tp"
                                    icon
                                    size="small"
                                    variant="tonal"
                                    color="error"
                                    rounded="pill"
                                    class="row-action-btn"
                                    @click.stop="confirmRemove(item)"
                                >
                                    <v-icon size="16">mdi-delete-outline</v-icon>
                                </v-btn>
                            </template>
                        </v-tooltip>
                    </div>
                </template>
            </v-data-table>
        </div>

        <!-- Mobile MD3 Node Cards -->
        <div v-else class="d-flex flex-column ga-3">
            <v-card
                v-for="item in filteredRouters"
                :key="item.uuid"
                rounded="xl"
                elevation="0"
                color="surface-container-low"
                class="mobile-node-card pa-4"
                @click="router.push(`/admin/nodes/${item.uuid}`)"
            >
                <div class="d-flex align-start justify-space-between ga-2 mb-3">
                    <div class="d-flex align-center ga-3 min-width-0">
                        <router-location-avatar :router="item" :hide-peering-dot="true" />
                        <div class="min-width-0">
                            <div class="text-subtitle-2 font-weight-semibold text-truncate">{{ item.name }}</div>
                            <div class="d-flex align-center ga-2 mt-1">
                                <span class="agent-dot" :class="isAgentOnline(item) ? 'agent-dot--online' : 'agent-dot--offline'" />
                                <v-chip :color="getNodeStatus(item).color" size="x-small" variant="tonal" rounded="lg">
                                    {{ getNodeStatus(item).label }}
                                </v-chip>
                                <span class="text-caption font-mono text-medium-emphasis">{{ formatAgentShortVersion(item) }}</span>
                            </div>
                        </div>
                    </div>
                    <v-chip :color="sessionCapacityColor(item.sessionCount, item.sessionCapacity)" size="x-small" variant="tonal" rounded="lg" class="font-mono">
                        {{ item.sessionCount }}/{{ item.sessionCapacity }}
                    </v-chip>
                </div>

                <div class="d-flex flex-wrap ga-1 mb-3">
                    <v-chip
                        v-for="lt in item.linkTypes"
                        :key="lt"
                        size="x-small"
                        rounded="lg"
                        :variant="isIxLinkType(lt) ? 'tonal' : 'outlined'"
                        :color="isIxLinkType(lt) ? 'primary' : 'default'"
                    >
                        {{ getLinkTypeShortLabel(lt, item) }}
                    </v-chip>
                </div>

                <div class="d-flex align-center justify-end ga-2" @click.stop>
                    <v-btn
                        v-if="canRemoteUpdateNode(item)"
                        size="small" variant="tonal" color="warning" rounded="pill" prepend-icon="mdi-cloud-download-outline"
                        :loading="updatingNodeUuid === item.uuid"
                        @click.stop="openSingleUpdateDialog(item)"
                    >
                        {{ t('pages.manage.nodes.update.updateNode') }}
                    </v-btn>
                    <v-btn size="small" variant="tonal" color="primary" rounded="pill" @click.stop="router.push(`/admin/nodes/${item.uuid}`)">
                        {{ t('pages.manage.nodes.view') }}
                    </v-btn>
                    <v-btn size="small" variant="tonal" icon rounded="pill" @click.stop="showAddOrEdit(item)">
                        <v-icon size="16">mdi-pencil-outline</v-icon>
                    </v-btn>
                    <v-btn size="small" variant="tonal" color="error" icon rounded="pill" @click.stop="confirmRemove(item)">
                        <v-icon size="16">mdi-delete-outline</v-icon>
                    </v-btn>
                </div>
            </v-card>
        </div>

        <!-- Add / Edit Dialog -->
        <v-dialog v-model="modalVisible" max-width="800" scrollable>
            <v-card rounded="xl" color="surface-container-low">
                <v-card-title class="text-h6 pa-6 pb-2">
                    {{ isEditing ? t('pages.manage.posts.edit') : t('pages.manage.nodes.add') }}
                </v-card-title>
                <v-progress-linear v-if="modalLoading" indeterminate color="primary" />
                <v-card-text class="pa-6 pt-2">
                    <v-form>
                        <v-text-field variant="outlined" rounded="lg" density="comfortable"
                            v-model="modalForm.name"
                            :label="t('pages.manage.nodes.name')"
                        />
                        <v-textarea variant="outlined" rounded="lg" density="comfortable"
                            :rows="2"
                            v-model="modalForm.description"
                            :label="t('pages.manage.nodes.description')"
                        />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable"
                            v-model="modalForm.location"
                            :label="t('pages.manage.nodes.location')"
                            placeholder="e.g. US, DE, JP"
                        />

                        <div class="d-flex flex-wrap ga-4 mb-3">
                            <v-switch v-model="modalForm.public" :label="t('pages.manage.nodes.public')" color="primary" hide-details density="compact" />
                            <v-switch v-model="modalForm.openPeering" :label="t('pages.manage.nodes.openPeering')" color="primary" hide-details density="compact" />
                            <v-switch v-model="modalForm.autoPeering" :label="t('pages.manage.nodes.autoPeering')" color="primary" hide-details density="compact" />
                        </div>

                        <v-text-field variant="outlined" rounded="lg" density="comfortable"
                            v-model="modalForm.sessionCapacity"
                            type="number"
                            :label="t('pages.manage.nodes.sessionCapacity')"
                        />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable"
                            v-model="modalForm.callbackUrl"
                            :label="t('pages.manage.nodes.callbackUrl')"
                            placeholder="https://api.example.com/agent/:router/:action"
                        />
                        <!-- Agent Secret -->
                        <div class="mb-2 mt-1">
                            <div class="d-flex align-center ga-2 mb-1">
                                <span class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.agentSecret') }}</span>
                                <v-chip v-if="isEditing" size="x-small" color="success" variant="tonal">
                                    {{ t('pages.manage.nodes.secretSet') }}
                                </v-chip>
                            </div>
                            <template v-if="!isEditing">
                                <v-text-field variant="outlined" rounded="lg" density="comfortable"
                                    v-model="modalForm.agentSecret"
                                    :label="t('pages.manage.nodes.agentSecret')"
                                />
                            </template>
                            <template v-else>
                                <v-switch v-model="modalForm.rotateSecret"
                                    @update:model-value="(val: any) => { if (!val) modalForm.agentSecret = '' }"
                                    :label="t('pages.manage.nodes.rotateSecret')"
                                    color="warning" density="compact" hide-details class="mb-2" />
                                <v-text-field v-if="modalForm.rotateSecret"
                                    variant="outlined" rounded="lg" density="comfortable"
                                    v-model="modalForm.agentSecret"
                                    :label="t('pages.manage.nodes.agentSecret')"
                                    :placeholder="t('pages.manage.nodes.resetSecretHint')"
                                />
                            </template>
                        </div>

                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="modalForm.ipv4" :label="t('pages.metrics.interfaceIPv4')" placeholder="172.23.x.x" />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="modalForm.ipv6" :label="t('pages.metrics.interfaceIPv6')" placeholder="fd42:xxxx::x" />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="modalForm.ipv6LinkLocal" :label="t('pages.metrics.interfaceIPv6LinkLocal')" placeholder="fe80::xxxx" />

                        <div class="mb-2 font-weight-medium">{{ t('pages.manage.nodes.linkTypes') }}</div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="modalForm.linkTypes" value="wireguard" :label="t('pages.peering[\'wireguard\']')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.linkTypes" value="openvpn" :label="t('pages.peering[\'openvpn\']')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.linkTypes" value="ipsec" :label="t('pages.peering[\'ipsec\']')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.linkTypes" value="gre" :label="t('pages.peering[\'gre\']')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.linkTypes" value="ip6gre" :label="t('pages.peering[\'ip6gre\']')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.linkTypes" value="direct" :label="t('pages.peering[\'direct\']')" density="compact" hide-details />
                        </div>
                        <ix-link-types-selector
                            v-model="modalForm.linkTypes"
                            :reported-ix="editingRouter?.metric?.ixInterfaces"
                        />

                        <div class="mb-2 mt-4 font-weight-medium">{{ t('pages.peering.bgpExtensions') }}</div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="modalForm.extensions" value="mp-bgp" :label="t('pages.peering[\'mp-bgp\']')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.extensions" value="extended-nexthop" :label="t('pages.peering[\'extended-nexthop\']')" density="compact" hide-details />
                        </div>

                        <div class="mb-2 mt-4 font-weight-medium">{{ t('pages.manage.nodes.allowedPolicies') }}</div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="modalForm.allowedPolicies" :value="RoutingPolicy.FULL" :label="t('pages.peering.routingPolicyTypes.FULL')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.allowedPolicies" :value="RoutingPolicy.TRANSIT" :label="t('pages.peering.routingPolicyTypes.TRANSIT')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.allowedPolicies" :value="RoutingPolicy.PEER" :label="t('pages.peering.routingPolicyTypes.PEER')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.allowedPolicies" :value="RoutingPolicy.DOWNSTREAM" :label="t('pages.peering.routingPolicyTypes.DOWNSTREAM')" density="compact" hide-details />
                            <v-checkbox v-model="modalForm.allowedPolicies" :value="RoutingPolicy.UPSTREAM" :label="t('pages.peering.routingPolicyTypes.UPSTREAM')" density="compact" hide-details />
                        </div>
                    </v-form>
                </v-card-text>
                <v-card-actions class="px-6 pb-5">
                    <v-spacer />
                    <v-btn @click="modalVisible = false" rounded="pill" variant="text">{{ t('pages.manage.posts.close') }}</v-btn>
                    <v-btn color="primary" @click="addOrEdit()" :loading="modalLoading" rounded="pill" variant="flat" class="px-6">{{ t('pages.manage.config.save') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <!-- Confirm Delete Dialog -->
        <v-dialog v-model="confirmDeleteVisible" max-width="420">
            <v-card rounded="xl" color="surface-container-low" class="pa-2">
                <v-card-title class="d-flex align-center ga-2 text-h6 pt-4 px-5">
                    <v-icon color="error">mdi-delete-outline</v-icon>
                    {{ t('pages.manage.nodes.deleteNodeConfirm') }}
                </v-card-title>
                <v-card-text class="text-body-2 text-medium-emphasis px-5">
                    {{ t('pages.manage.session.areYouSure') }}
                    <strong v-if="recordToDelete" class="d-block mt-2" style="color: rgb(var(--v-theme-on-surface))">
                        {{ recordToDelete.name }}
                    </strong>
                </v-card-text>
                <v-card-actions class="px-5 pb-4">
                    <v-spacer />
                    <v-btn @click="confirmDeleteVisible = false" rounded="pill" variant="text">{{ t('common.cancel') }}</v-btn>
                    <v-btn color="error" @click="doRemove()" rounded="pill" variant="flat" class="px-5">{{ t('pages.manage.session.remove') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <!-- Remote Agent Update Dialog -->
        <v-dialog v-model="updateDialogVisible" max-width="500" :persistent="updatingRunning">
            <v-card rounded="xl" color="surface-container-low" class="pa-2">
                <v-card-title class="text-h6 d-flex align-center ga-2 pt-4 px-5">
                    <v-icon color="warning">mdi-cloud-download-outline</v-icon>
                    {{ t('pages.manage.nodes.update.confirmTitle') }}
                </v-card-title>
                <v-progress-linear v-if="updatingRunning" indeterminate color="warning" />
                <v-card-text class="px-5">
                    <p class="text-body-2 mb-4">
                        <template v-if="updateBatchMode">
                            {{ t('pages.manage.nodes.update.confirmBatchDesc', { count: upgradableNodes.length, target: latestReleaseLabel }) }}
                        </template>
                        <template v-else-if="updateTargetNode">
                            {{ t('pages.manage.nodes.update.confirmDesc', { name: updateTargetNode.name, target: latestReleaseLabel }) }}
                        </template>
                    </p>
                    <v-radio-group v-model="updateDownloadMode" :disabled="updatingRunning" :label="t('pages.manage.nodes.update.downloadMode')" density="comfortable">
                        <v-radio value="direct" color="primary">
                            <template #label>
                                <div>
                                    <div class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.update.modeDirect') }}</div>
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.update.modeDirectHint') }}</div>
                                </div>
                            </template>
                        </v-radio>
                        <v-radio value="relay" color="primary" class="mt-2">
                            <template #label>
                                <div>
                                    <div class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.update.modeRelay') }}</div>
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.update.modeRelayHint') }}</div>
                                </div>
                            </template>
                        </v-radio>
                    </v-radio-group>
                    <div v-if="updatingRunning && updateBatchMode" class="text-caption text-medium-emphasis mt-2">
                        {{ t('pages.manage.nodes.update.updating') }} ({{ batchProgress.done }} / {{ batchProgress.total }})
                    </div>
                </v-card-text>
                <v-card-actions class="px-5 pb-4">
                    <v-spacer />
                    <v-btn :disabled="updatingRunning" @click="updateDialogVisible = false" rounded="pill" variant="text">{{ t('common.cancel') }}</v-btn>
                    <v-btn color="warning" :loading="updatingRunning" @click="runRemoteUpdate" rounded="pill" variant="flat" class="px-5">{{ t('pages.manage.nodes.update.remoteUpdate') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </manage-shell>
</template>

<style scoped>
.min-width-0 {
    min-width: 0;
}

.kpi-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.4);
    cursor: pointer;
    transition: background-color 0.2s cubic-bezier(0.2, 0, 0, 1), border-color 0.2s ease;
}
.kpi-card--static {
    cursor: default;
}
.kpi-card:not(.kpi-card--static):hover {
    background-color: rgb(var(--v-theme-surface-container)) !important;
    border-color: rgba(var(--v-theme-outline-variant), 0.75);
}
.kpi-card--active {
    border-color: rgba(var(--v-theme-primary), 0.55);
}

.kpi-icon {
    width: 42px;
    height: 42px;
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}
.kpi-icon--primary {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}
.kpi-icon--success {
    background-color: rgb(var(--v-theme-success-container));
    color: rgb(var(--v-theme-on-success-container));
}
.kpi-icon--tertiary {
    background-color: rgb(var(--v-theme-tertiary-container));
    color: rgb(var(--v-theme-on-tertiary-container));
}
.kpi-icon--warning {
    background-color: rgb(var(--v-theme-warning-container));
    color: rgb(var(--v-theme-on-warning-container));
}

.kpi-value {
    color: rgb(var(--v-theme-on-surface));
    line-height: 1.15;
}

.node-search-input {
    max-width: 340px;
    min-width: 200px;
    width: 100%;
}
.node-search-input :deep(.v-field) {
    box-shadow: none !important;
}

.nodes-table-shell {
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
    border-radius: 24px;
    overflow: hidden;
}

.admin-nodes-table {
    background-color: transparent !important;
}
.admin-nodes-table :deep(thead) {
    background-color: rgb(var(--v-theme-surface-container-high));
}
.admin-nodes-table :deep(thead th) {
    white-space: nowrap;
    font-weight: 600 !important;
    font-size: 12px !important;
    color: rgb(var(--v-theme-on-surface-variant)) !important;
}
.admin-nodes-table :deep(tbody tr) {
    cursor: pointer;
}

.row-action-btn {
    width: 30px !important;
    height: 30px !important;
}

.mobile-node-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}

.agent-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
}
.agent-dot--online {
    background-color: rgb(var(--v-theme-success));
}
.agent-dot--offline {
    background-color: rgb(var(--v-theme-on-surface-variant));
    opacity: 0.4;
}

@media (max-width: 768px) {
    .node-search-input {
        max-width: 100%;
        min-width: 0;
    }
}
</style>

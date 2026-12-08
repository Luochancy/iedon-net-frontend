<!--
*******************************************************************
pages/admin/nodeDetail.vue — Admin Node Detail Page

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { onMounted, onUnmounted, Ref, ref, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
    loggedIn, isAdmin, nullOrEmpty, registerPageTitle, showSnackbar, formatBytes
} from '../../common/helper'
import {
    makeRequest, RouterMetadata, RoutersResponse, SessionMetadata, SessionsResponse, RoutingPolicy,
    AgentReleaseInfo, NodeUpdateStatus, CheckAgentUpdatesResponse
} from '../../common/packetHandler'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'
import IxLinkTypesSelector from '../../components/IxLinkTypesSelector.vue'
import { extractIxId, getLinkTypeShortLabel, isIxLinkType, IX_ID_REGEX, IX_LINK_TYPE_PREFIX } from '../../common/linkType'

const t = useI18n().t
const router = useRouter()
const route = useRoute()

const nodeUuid = route.params.uuid as string

// ============================================================
// State
// ============================================================
const loading = ref(true)
const node: Ref<RouterMetadata | null> = ref(null)
const sessions: Ref<SessionMetadata[]> = ref([])

// Update check & remote update state
const updateEnabled = ref(true)
const updateCheckLoading = ref(false)
const latestRelease: Ref<AgentReleaseInfo | null> = ref(null)
const nodeUpdateStatus: Ref<NodeUpdateStatus | null> = ref(null)
const updateDialogVisible = ref(false)
const updateDownloadMode = ref<'direct' | 'relay'>('direct')
const updatingRunning = ref(false)
const waitingRestart = ref(false)
let restartPollTimer: ReturnType<typeof setInterval> | null = null

const stopRestartPolling = () => {
    if (restartPollTimer) {
        clearInterval(restartPollTimer)
        restartPollTimer = null
    }
    waitingRestart.value = false
}

onUnmounted(() => {
    stopRestartPolling()
})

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
    registerPageTitle(`Node Detail`)
    await fetchNode()
    checkUpdates(false)
})

const checkUpdates = async (force = false) => {
    try {
        updateCheckLoading.value = true
        const resp = await makeRequest(t, '/admin', { action: 'checkAgentUpdates', force }, !force)
        if (resp.success && resp.response) {
            const data = resp.response as CheckAgentUpdatesResponse
            updateEnabled.value = data.enabled !== false
            latestRelease.value = data.latest || null
            nodeUpdateStatus.value = data.nodes?.[nodeUuid] || null
            if (data.defaultDownloadMode === 'relay' || data.defaultDownloadMode === 'direct') {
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

const latestReleaseLabel = computed(() => {
    const rel = latestRelease.value
    if (!rel) return ''
    const parts: string[] = []
    if (rel.version) parts.push(`v${rel.version}`)
    if (rel.commit) parts.push(rel.commit.slice(0, 7))
    return parts.length ? parts.join(' · ') : rel.tag
})

const canRemoteUpdate = computed(() => {
    const info = nodeUpdateStatus.value
    return Boolean(
        updateEnabled.value &&
        isAgentOnline.value &&
        info &&
        info.updateAvailable &&
        info.remoteUpdateSupported &&
        info.remoteUpdateEnabled &&
        info.assetAvailable
    )
})

const updateBlockReason = computed(() => {
    const info = nodeUpdateStatus.value
    if (!info || !info.updateAvailable) return ''
    if (!info.remoteUpdateSupported) return t('pages.manage.nodes.update.legacyAgentHint')
    if (!info.remoteUpdateEnabled) return t('pages.manage.nodes.update.remoteDisabledHint')
    if (!info.assetAvailable) return t('pages.manage.nodes.update.noAssetHint')
    return ''
})

const triggerRemoteUpdate = async () => {
    if (!node.value || !latestRelease.value) return
    updatingRunning.value = true
    const targetCommit = (latestRelease.value.commit || '').slice(0, 7).toLowerCase()
    const targetLabel = latestReleaseLabel.value
    const nodeName = node.value.name
    try {
        const resp = await makeRequest(t, '/admin', {
            action: 'updateAgent',
            router: node.value.uuid,
            mode: updateDownloadMode.value,
            tag: latestRelease.value.tag,
        }, true)
        if (!resp.success) {
            const reason = typeof resp.response === 'string' && resp.response ? resp.response : 'Error'
            showSnackbar(t('pages.manage.nodes.update.updateFailed', { name: nodeName, reason }), 'error')
            return
        }
        updateDialogVisible.value = false
        showSnackbar(t('pages.manage.nodes.update.updateStarted', { name: nodeName }), 'success')

        // Poll heartbeat until the agent reports the updated commit (max 60s)
        stopRestartPolling()
        waitingRestart.value = true
        let attempts = 0
        restartPollTimer = setInterval(async () => {
            attempts++
            await fetchNode()
            await checkUpdates(false)
            const curCommit = (nodeUpdateStatus.value?.currentCommit || '').slice(0, 7).toLowerCase()
            if ((targetCommit && curCommit === targetCommit) || nodeUpdateStatus.value?.updateAvailable === false) {
                stopRestartPolling()
                showSnackbar(t('pages.manage.nodes.update.updateCompleted', { name: nodeName, target: targetLabel }), 'success')
            } else if (attempts >= 12) {
                stopRestartPolling()
                showSnackbar(t('pages.manage.nodes.update.updateTimeout', { name: nodeName }), 'info')
            }
        }, 5000)
    } finally {
        updatingRunning.value = false
    }
}

// ============================================================
// Fetch
// ============================================================
const fetchNode = async () => {
    try {
        loading.value = true
        const resp = await makeRequest(t, '/admin', { action: 'enumRouters' })
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse
            if (data && Array.isArray(data.routers)) {
                node.value = data.routers.find(r => r.uuid === nodeUuid) || null
            }
        }
    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
    }
}

// ============================================================
// Helpers
// ============================================================
const AGENT_ONLINE_THRESHOLD_MS = 15 * 60 * 1000

const isAgentOnline = computed(() => {
    if (!node.value) return false
    const m = node.value.metric as any
    if (!m || typeof m.uptime !== 'number' || m.uptime <= 0) return false
    if (typeof m.timestamp === 'number' && m.timestamp > 0) {
        return Date.now() - m.timestamp < AGENT_ONLINE_THRESHOLD_MS
    }
    return true
})

const formatUptime = (seconds: number) => {
    if (!seconds || seconds <= 0) return '—'
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const mins = Math.floor((seconds % 3600) / 60)
    if (days > 0) return `${days}d ${hours}h ${mins}m`
    if (hours > 0) return `${hours}h ${mins}m`
    return `${mins}m`
}

const policyLabels = computed(() => ({
    [RoutingPolicy.FULL]: t('pages.peering.routingPolicyTypes.FULL'),
    [RoutingPolicy.TRANSIT]: t('pages.peering.routingPolicyTypes.TRANSIT'),
    [RoutingPolicy.PEER]: t('pages.peering.routingPolicyTypes.PEER'),
    [RoutingPolicy.DOWNSTREAM]: t('pages.peering.routingPolicyTypes.DOWNSTREAM'),
    [RoutingPolicy.UPSTREAM]: t('pages.peering.routingPolicyTypes.UPSTREAM'),
}))

const metric = computed(() => {
    if (!node.value?.metric) return null
    return node.value.metric as any
})

const sessionCount = computed(() => node.value?.sessionCount || 0)
const sessionCapacity = computed(() => node.value?.sessionCapacity || 0)
const capacityRatio = computed(() => {
    if (sessionCapacity.value <= 0) return 0
    return sessionCount.value / sessionCapacity.value
})
const reportedIxList = computed(() => node.value?.metric?.ixInterfaces || [])
const reportedIxIdSet = computed(() => new Set(reportedIxList.value.map((ix) => ix.id)))
const extraEnabledIxIds = computed(() =>
    (node.value?.linkTypes || [])
        .map((lt) => extractIxId(lt))
        .filter((id): id is string => !!id && !reportedIxIdSet.value.has(id))
)

const customIxId = ref('')
const ixSaving = ref(false)

const copyValue = async (val: string) => {
    if (!val) return
    try {
        await navigator.clipboard.writeText(val)
        showSnackbar(t('pages.nodes.copied'), 'info')
    } catch {
        // ignore
    }
}

const isIxEnabledOnNode = (id: string) => {
    return !!node.value?.linkTypes?.includes(`${IX_LINK_TYPE_PREFIX}${id}` as any)
}

const persistNodeLinkTypes = async (nextLinkTypes: string[]) => {
    if (!node.value) return
    if (nextLinkTypes.length === 0) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }
    try {
        ixSaving.value = true
        const n = node.value
        const resp = await makeRequest(t, '/admin', {
            action: 'setRouter',
            type: 'update',
            router: n.uuid,
            name: n.name,
            description: n.description || null,
            location: n.location || null,
            public: !!n.public,
            openPeering: !!n.openPeering,
            autoPeering: !!n.autoPeering,
            sessionCapacity: Number(n.sessionCapacity),
            callbackUrl: n.callbackUrl || '',
            ipv4: n.ipv4 || null,
            ipv6: n.ipv6 || null,
            ipv6LinkLocal: n.ipv6LinkLocal || null,
            linkTypes: nextLinkTypes,
            extensions: n.extensions || [],
            allowedPolicies: n.allowedPolicies || [],
        })
        if (resp.success) {
            await fetchNode()
        }
    } catch (error) {
        console.error(error)
    } finally {
        ixSaving.value = false
    }
}

const toggleIxOnNode = async (id: string, enabled: boolean | null) => {
    if (!node.value || ixSaving.value) return
    const key = `${IX_LINK_TYPE_PREFIX}${id}`
    const next = new Set<string>(node.value.linkTypes || [])
    if (enabled) next.add(key)
    else next.delete(key)
    await persistNodeLinkTypes(Array.from(next))
}

const addCustomIxOnNode = async () => {
    if (!node.value || ixSaving.value) return
    const raw = customIxId.value.trim().replace(/^ix:/i, '')
    if (!raw) return
    if (!IX_ID_REGEX.test(raw)) {
        showSnackbar(t('pages.manage.nodes.ix.invalidId'), 'error')
        return
    }
    const key = `${IX_LINK_TYPE_PREFIX}${raw}`
    const next = new Set<string>(node.value.linkTypes || [])
    next.add(key)
    customIxId.value = ''
    await persistNodeLinkTypes(Array.from(next))
}

const viewNodeSessions = () => {
    if (!node.value) return
    router.push({ path: '/manage', query: { router: node.value.uuid } })
}

// ============================================================
// Delete
// ============================================================
const deleteLoading = ref(false)
const confirmDeleteVisible = ref(false)

const doDelete = async () => {
    if (!node.value) return
    try {
        deleteLoading.value = true
        const resp = await makeRequest(t, '/admin', { action: 'deleteRouter', router: node.value.uuid })
        if (resp.success) {
            showSnackbar(t('pages.manage.session.remove'), 'success')
            confirmDeleteVisible.value = false
            router.push('/admin/nodes')
        }
    } catch (error) {
        console.error(error)
    } finally {
        deleteLoading.value = false
    }
}

// ============================================================
// Edit
// ============================================================
const editModalVisible = ref(false)
const editModalLoading = ref(false)

const editForm = ref({
    name: '', description: '', location: '',
    public: true, openPeering: true, autoPeering: true,
    sessionCapacity: 30, callbackUrl: '', agentSecret: '',
    rotateSecret: false,
    ipv4: '', ipv6: '', ipv6LinkLocal: '',
    linkTypes: [] as string[],
    extensions: [] as string[],
    allowedPolicies: [] as RoutingPolicy[],
})

const openEdit = () => {
    if (!node.value) return
    const f = editForm.value
    f.name = node.value.name
    f.description = node.value.description || ''
    f.location = node.value.location || ''
    f.public = node.value.public || false
    f.openPeering = node.value.openPeering
    f.autoPeering = node.value.autoPeering
    f.sessionCapacity = node.value.sessionCapacity
    f.callbackUrl = node.value.callbackUrl || ''
    f.agentSecret = ''
    f.rotateSecret = false
    f.ipv4 = node.value.ipv4 || ''
    f.ipv6 = node.value.ipv6 || ''
    f.ipv6LinkLocal = node.value.ipv6LinkLocal || ''
    f.linkTypes = [...node.value.linkTypes]
    f.extensions = [...node.value.extensions]
    f.allowedPolicies = [...node.value.allowedPolicies]
    editModalVisible.value = true
}

const saveEdit = async () => {
    if (!node.value) return
    const f = editForm.value
    if (nullOrEmpty(f.name) || nullOrEmpty(f.sessionCapacity) ||
        isNaN(Number(f.sessionCapacity)) || Number(f.sessionCapacity) < 0 ||
        nullOrEmpty(f.callbackUrl) ||
        !f.linkTypes.length || !f.allowedPolicies.length) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }
    if (f.rotateSecret && nullOrEmpty(f.agentSecret)) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }
    try {
        editModalLoading.value = true
        const data: any = {
            action: 'setRouter', type: 'update',
            router: node.value.uuid,
            name: f.name, description: f.description || null, location: f.location || null,
            public: !!f.public, openPeering: !!f.openPeering, autoPeering: !!f.autoPeering,
            sessionCapacity: Number(f.sessionCapacity), callbackUrl: f.callbackUrl,
            ipv4: f.ipv4 || null, ipv6: f.ipv6 || null, ipv6LinkLocal: f.ipv6LinkLocal || null,
            linkTypes: f.linkTypes, extensions: f.extensions, allowedPolicies: f.allowedPolicies,
        }
        if (f.rotateSecret && !nullOrEmpty(f.agentSecret)) data.agentSecret = f.agentSecret
        const resp = await makeRequest(t, '/admin', data)
        if (resp.success) {
            editModalVisible.value = false
            await fetchNode()
        }
    } catch (error) {
        console.error(error)
    } finally {
        editModalLoading.value = false
    }
}
</script>

<template>
    <div class="admin-node-detail-page">
        <!-- Loading -->
        <div v-if="loading && !node" class="d-flex justify-center align-center pa-12">
            <v-progress-circular indeterminate color="primary" size="40" />
        </div>

        <!-- Not found -->
        <div v-else-if="!node" class="text-center pa-12 text-medium-emphasis">
            <v-icon size="64" color="warning" class="mb-4">mdi-alert-circle-outline</v-icon>
            <h2 class="text-h6 mb-2">{{ t('pages.manage.nodes.nodeNotFound') }}</h2>
            <v-btn color="primary" rounded="pill" @click="router.push('/admin/nodes')">{{ t('pages.manage.nodes.backToNodes') }}</v-btn>
        </div>

        <template v-else>
            <div class="detail-container">
                <!-- Unified Top Bar & Identity Header -->
                <div class="d-flex align-center justify-space-between flex-wrap ga-3 mb-5">
                    <v-btn variant="tonal" rounded="pill" size="small" prepend-icon="mdi-arrow-left" @click="router.push('/admin/nodes')">
                        {{ t('pages.manage.nodes.backToNodes') }}
                    </v-btn>
                    <div class="d-flex align-center flex-wrap ga-2">
                        <v-btn size="small" variant="tonal" rounded="pill" prepend-icon="mdi-transit-connection-variant" @click="viewNodeSessions">
                            {{ t('pages.manage.nodes.viewNodeSessions') }} ({{ sessionCount }})
                        </v-btn>
                        <v-btn size="small" color="primary" variant="flat" rounded="pill" prepend-icon="mdi-pencil-outline" @click="openEdit">
                            {{ t('pages.manage.posts.edit') }}
                        </v-btn>
                    </div>
                </div>

                <!-- Node Hero Summary Card -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card pa-6 mb-6">
                    <div class="d-flex align-center justify-space-between flex-wrap ga-4">
                        <div class="d-flex align-center ga-4 min-width-0">
                            <router-location-avatar :router="node" :hide-peering-dot="true" size="large" />
                            <div class="min-width-0">
                                <div class="d-flex align-center flex-wrap ga-2">
                                    <h1 class="text-h5 font-weight-bold">{{ node.name }}</h1>
                                    <v-chip
                                        :color="isAgentOnline ? 'success' : 'error'"
                                        size="small"
                                        variant="tonal"
                                        rounded="pill"
                                        class="font-weight-medium"
                                    >
                                        <span class="agent-dot" :class="isAgentOnline ? 'agent-dot--online' : 'agent-dot--offline'" />
                                        {{ isAgentOnline ? 'Online' : 'Offline' }}
                                    </v-chip>
                                    <v-chip size="small" variant="tonal" rounded="pill" class="font-mono">
                                        {{ sessionCount }} / {{ sessionCapacity }}
                                    </v-chip>
                                </div>
                                <p v-if="node.description" class="text-body-2 text-medium-emphasis mt-1 mb-0">{{ node.description }}</p>
                            </div>
                        </div>
                        <v-chip
                            size="small"
                            variant="tonal"
                            rounded="lg"
                            class="font-mono cursor-pointer"
                            @click="copyValue(node.uuid)"
                        >
                            {{ node.uuid }}
                            <v-icon end size="13">mdi-content-copy</v-icon>
                        </v-chip>
                    </div>
                </v-card>

                <!-- 1. Basic Configuration -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-6">
                    <v-card-title class="d-flex align-center ga-2 pa-5 pb-2">
                        <v-icon color="primary">mdi-cog-outline</v-icon>
                        <span class="text-subtitle-1 font-weight-semibold">{{ t('pages.manage.nodes.basicConfiguration') }}</span>
                    </v-card-title>
                    <v-card-text class="pa-5 pt-2">
                        <v-row>
                            <v-col cols="12" sm="6" md="3">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.location') }}</div>
                                <div class="text-body-2 mt-1 font-weight-medium">{{ node.location || '—' }}</div>
                            </v-col>
                            <v-col cols="12" sm="6" md="3">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.publicLabel') }}</div>
                                <v-chip :color="node.public ? 'success' : 'default'" size="x-small" variant="tonal" rounded="lg" class="mt-1">
                                    {{ node.public ? 'Yes' : 'No' }}
                                </v-chip>
                            </v-col>
                            <v-col cols="12" sm="6" md="3">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.openPeeringLabel') }}</div>
                                <v-chip :color="node.openPeering ? 'success' : 'default'" size="x-small" variant="tonal" rounded="lg" class="mt-1">
                                    {{ node.openPeering ? 'Yes' : 'No' }}
                                </v-chip>
                            </v-col>
                            <v-col cols="12" sm="6" md="3">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.autoPeeringLabel') }}</div>
                                <v-chip :color="node.autoPeering ? 'success' : 'default'" size="x-small" variant="tonal" rounded="lg" class="mt-1">
                                    {{ node.autoPeering ? 'Yes' : 'No' }}
                                </v-chip>
                            </v-col>
                            <v-col cols="12" sm="6" md="4">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.metrics.interfaceIPv4') }}</div>
                                <div class="text-body-2 mt-1 font-mono" :class="{ 'cursor-pointer': !!node.ipv4 }" @click="node.ipv4 && copyValue(node.ipv4)">
                                    {{ node.ipv4 || '—' }}
                                </div>
                            </v-col>
                            <v-col cols="12" sm="6" md="4">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.metrics.interfaceIPv6') }}</div>
                                <div class="text-body-2 mt-1 font-mono" :class="{ 'cursor-pointer': !!node.ipv6 }" @click="node.ipv6 && copyValue(node.ipv6)">
                                    {{ node.ipv6 || '—' }}
                                </div>
                            </v-col>
                            <v-col cols="12" sm="6" md="4">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.metrics.interfaceIPv6LinkLocal') }}</div>
                                <div class="text-body-2 mt-1 font-mono" :class="{ 'cursor-pointer': !!node.ipv6LinkLocal }" @click="node.ipv6LinkLocal && copyValue(node.ipv6LinkLocal)">
                                    {{ node.ipv6LinkLocal || '—' }}
                                </div>
                            </v-col>
                            <v-col cols="12" sm="8">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.callbackUrlLabel') }}</div>
                                <div class="text-body-2 mt-1 font-mono text-truncate" :class="{ 'cursor-pointer': !!node.callbackUrl }" @click="node.callbackUrl && copyValue(node.callbackUrl)">
                                    {{ node.callbackUrl || '—' }}
                                </div>
                            </v-col>
                            <v-col cols="12" sm="4">
                                <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.agentSecret') }}</div>
                                <v-chip
                                    :color="(node.hasAgentSecret || !!node.agentSecret) ? 'success' : 'default'"
                                    size="x-small"
                                    variant="tonal"
                                    rounded="lg"
                                    class="mt-1"
                                >
                                    {{ (node.hasAgentSecret || !!node.agentSecret) ? t('pages.manage.nodes.secretSet') : t('pages.manage.nodes.secretNotSet') }}
                                </v-chip>
                            </v-col>
                        </v-row>
                    </v-card-text>
                </v-card>

                <!-- 2. Peering Capabilities -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-6">
                    <v-card-title class="d-flex align-center ga-2 pa-5 pb-2">
                        <v-icon color="primary">mdi-link-variant</v-icon>
                        <span class="text-subtitle-1 font-weight-semibold">{{ t('pages.manage.nodes.peeringCapabilities') }}</span>
                    </v-card-title>
                    <v-card-text class="pa-5 pt-2">
                        <v-row>
                            <v-col cols="12" sm="6">
                                <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.manage.nodes.sessionCapacityLabel') }}</div>
                                <div class="d-flex align-center ga-3">
                                    <v-progress-linear
                                        :model-value="capacityRatio * 100"
                                        :color="capacityRatio >= 1 ? 'error' : capacityRatio >= 0.8 ? 'warning' : 'primary'"
                                        height="8"
                                        rounded
                                        style="max-width: 220px"
                                    />
                                    <span class="text-body-2 font-mono font-weight-medium">{{ sessionCount }}/{{ sessionCapacity }}</span>
                                </div>
                            </v-col>
                            <v-col cols="12" sm="6">
                                <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.manage.nodes.bgpExtensions') }}</div>
                                <div class="d-flex flex-wrap ga-1">
                                    <v-chip v-for="ext in node.extensions" :key="ext" size="small" variant="tonal" rounded="lg">
                                        {{ ext }}
                                    </v-chip>
                                    <span v-if="!node.extensions.length" class="text-medium-emphasis">—</span>
                                </div>
                            </v-col>
                            <v-col cols="12" sm="6">
                                <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.manage.nodes.linkTypesLabel') }}</div>
                                <div class="d-flex flex-wrap ga-1">
                                    <v-chip
                                        v-for="lt in node.linkTypes"
                                        :key="lt"
                                        size="small"
                                        rounded="lg"
                                        :variant="isIxLinkType(lt) ? 'tonal' : 'outlined'"
                                        :color="isIxLinkType(lt) ? 'primary' : 'default'"
                                    >
                                        <v-icon v-if="isIxLinkType(lt)" start size="14">mdi-swap-horizontal-bold</v-icon>
                                        {{ getLinkTypeShortLabel(lt, node) }}
                                    </v-chip>
                                    <span v-if="!node.linkTypes.length" class="text-medium-emphasis">—</span>
                                </div>
                            </v-col>
                            <v-col cols="12" sm="6">
                                <div class="text-caption text-medium-emphasis mb-2">{{ t('pages.manage.nodes.allowedPoliciesLabel') }}</div>
                                <div class="d-flex flex-wrap ga-1">
                                    <v-chip v-for="p in node.allowedPolicies" :key="p" size="small" variant="tonal" color="info" rounded="lg">
                                        {{ policyLabels[p] || p }}
                                    </v-chip>
                                </div>
                            </v-col>
                        </v-row>
                    </v-card-text>
                </v-card>

                <!-- 3. Agent Status & Remote Update -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-6">
                    <v-card-title class="d-flex align-center flex-wrap ga-2 pa-5 pb-2">
                        <v-icon :color="isAgentOnline ? 'success' : 'error'">mdi-server-network</v-icon>
                        <span class="text-subtitle-1 font-weight-semibold">{{ t('pages.manage.nodes.agentStatusLabel') }}</span>
                        <v-spacer />
                        <v-btn
                            v-if="updateEnabled"
                            size="small"
                            variant="tonal"
                            rounded="pill"
                            prepend-icon="mdi-update"
                            :loading="updateCheckLoading"
                            @click="checkUpdates(true)"
                        >
                            {{ t('pages.manage.nodes.update.checkUpdates') }}
                        </v-btn>
                        <v-btn
                            v-if="canRemoteUpdate"
                            size="small"
                            color="warning"
                            variant="flat"
                            rounded="pill"
                            prepend-icon="mdi-cloud-download-outline"
                            :loading="updatingRunning || waitingRestart"
                            @click="updateDialogVisible = true"
                        >
                            {{ waitingRestart ? t('pages.manage.nodes.update.waitingRestart') : t('pages.manage.nodes.update.remoteUpdate') }}
                        </v-btn>
                    </v-card-title>
                    <v-card-text class="pa-5 pt-2">
                        <template v-if="metric">
                            <v-row>
                                <v-col cols="12" sm="6" md="3">
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.statusLabel') }}</div>
                                    <v-chip :color="isAgentOnline ? 'success' : 'error'" size="small" variant="tonal" rounded="lg" class="mt-1 font-weight-medium">
                                        {{ isAgentOnline ? 'Online' : 'Offline' }}
                                    </v-chip>
                                </v-col>
                                <v-col cols="12" sm="6" md="3">
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.uptime') }}</div>
                                    <div class="text-body-2 mt-1 font-mono font-weight-medium">{{ formatUptime(metric.uptime) }}</div>
                                </v-col>
                                <v-col cols="12" sm="6" md="3">
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.loadAverage') }}</div>
                                    <div class="text-body-2 mt-1 font-mono">{{ metric.loadAvg || '—' }}</div>
                                </v-col>
                                <v-col cols="12" sm="6" md="3">
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.bandwidth') }}</div>
                                    <div class="text-body-2 mt-1 font-mono">
                                        ↑ {{ formatBytes(metric.tx || 0) }} / ↓ {{ formatBytes(metric.rx || 0) }}
                                    </div>
                                </v-col>
                                <v-col cols="12" sm="6">
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.agentVersion') }}</div>
                                    <div class="d-flex align-center flex-wrap ga-2 mt-1">
                                        <span class="text-body-2 font-mono">{{ metric.version || '—' }}</span>
                                        <v-chip
                                            v-if="nodeUpdateStatus?.updateAvailable"
                                            size="x-small"
                                            color="warning"
                                            variant="tonal"
                                            rounded="lg"
                                        >
                                            {{ t('pages.manage.nodes.update.updateAvailable') }}
                                        </v-chip>
                                        <v-chip
                                            v-else-if="latestRelease && nodeUpdateStatus"
                                            size="x-small"
                                            color="success"
                                            variant="tonal"
                                            rounded="lg"
                                        >
                                            {{ t('pages.manage.nodes.update.upToDate') }}
                                        </v-chip>
                                    </div>
                                    <div v-if="latestRelease" class="text-caption text-medium-emphasis mt-1">
                                        {{ t('pages.manage.nodes.update.latestRelease') }}:
                                        <a
                                            v-if="latestRelease.htmlUrl"
                                            :href="latestRelease.htmlUrl"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            class="font-mono text-primary"
                                        >{{ latestReleaseLabel }}</a>
                                        <span v-else class="font-mono">{{ latestReleaseLabel }}</span>
                                        <span v-if="nodeUpdateStatus?.os && nodeUpdateStatus?.arch" class="ml-2">
                                            ({{ nodeUpdateStatus.os }}/{{ nodeUpdateStatus.arch }})
                                        </span>
                                    </div>
                                    <div v-if="updateBlockReason" class="text-caption text-warning mt-1">
                                        {{ updateBlockReason }}
                                    </div>
                                </v-col>
                                <v-col cols="12" sm="6">
                                    <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.kernel') }}</div>
                                    <div class="text-body-2 mt-1 font-mono">{{ metric.kernel || '—' }}</div>
                                </v-col>
                            </v-row>
                        </template>
                        <div v-else class="text-center pa-6 text-medium-emphasis">
                            <v-icon size="40" class="mb-2">mdi-server-network-off</v-icon>
                            <p class="text-body-2 mb-0">{{ t('pages.manage.nodes.agentNotReporting') }}</p>
                        </div>
                    </v-card-text>
                </v-card>

                <!-- 4. Reported & Custom IX Interfaces + Node Sessions Shortcut -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-6">
                    <v-card-title class="d-flex align-center flex-wrap ga-2 pa-5 pb-2">
                        <v-icon color="primary">mdi-swap-horizontal-bold</v-icon>
                        <span class="text-subtitle-1 font-weight-semibold">{{ t('pages.manage.nodes.ix.title') }}</span>
                        <v-chip size="x-small" variant="tonal" color="secondary" class="font-mono">[[ix]]</v-chip>
                        <v-spacer />
                        <v-btn size="small" variant="tonal" color="primary" rounded="pill" prepend-icon="mdi-transit-connection-variant" @click="viewNodeSessions">
                            {{ t('pages.manage.nodes.viewNodeSessions') }} ({{ sessionCount }})
                        </v-btn>
                    </v-card-title>
                    <v-card-text class="pa-5 pt-2">
                        <!-- Agent-reported IX interfaces with direct enable/disable toggle -->
                        <v-row v-if="reportedIxList.length > 0" dense class="mb-3">
                            <v-col v-for="ix in reportedIxList" :key="ix.id" cols="12" md="6">
                                <div class="ix-summary-tile pa-4 rounded-xl">
                                    <div class="d-flex align-center justify-space-between ga-2 mb-2">
                                        <div class="d-flex align-center ga-2 min-width-0">
                                            <span class="text-subtitle-2 font-weight-semibold text-truncate">{{ ix.name }}</span>
                                            <code class="text-caption ix-id-badge">ix:{{ ix.id }}</code>
                                        </div>
                                        <div class="d-flex align-center ga-2 flex-shrink-0">
                                            <v-chip
                                                size="x-small"
                                                variant="tonal"
                                                rounded="pill"
                                                :color="isIxEnabledOnNode(ix.id) ? 'success' : 'default'"
                                            >
                                                {{ isIxEnabledOnNode(ix.id) ? t('pages.manage.nodes.ixEnabled') : t('pages.manage.nodes.ixDisabled') }}
                                            </v-chip>
                                            <v-switch
                                                :model-value="isIxEnabledOnNode(ix.id)"
                                                :disabled="ixSaving"
                                                color="primary"
                                                density="compact"
                                                hide-details
                                                inset
                                                @update:model-value="(val: boolean | null) => toggleIxOnNode(ix.id, val)"
                                            />
                                        </div>
                                    </div>
                                    <div class="text-caption font-mono text-medium-emphasis d-flex flex-column ga-1">
                                        <div>Interface: {{ ix.interface }} · MTU {{ ix.defaultMTU }}</div>
                                        <div v-if="ix.ipv4">IPv4: {{ ix.ipv4 }} <span v-if="ix.subnet4">({{ ix.subnet4 }})</span></div>
                                        <div v-if="ix.ipv6">IPv6: {{ ix.ipv6 }} <span v-if="ix.subnet6">({{ ix.subnet6 }})</span></div>
                                        <div v-if="ix.ipv6LinkLocal">Link-Local: {{ ix.ipv6LinkLocal }}</div>
                                    </div>
                                    <div v-if="ix.note" class="text-caption text-medium-emphasis mt-2">
                                        {{ ix.note }}
                                    </div>
                                </div>
                            </v-col>
                        </v-row>
                        <div v-else class="text-body-2 text-medium-emphasis mb-3">
                            {{ t('pages.manage.nodes.ix.noneReported') }}
                        </div>

                        <!-- Manually configured / offline IX entries already enabled on this node -->
                        <div v-if="extraEnabledIxIds.length > 0" class="d-flex flex-wrap align-center ga-2 mb-3">
                            <v-tooltip
                                v-for="id in extraEnabledIxIds"
                                :key="id"
                                :text="t('pages.manage.nodes.ix.notReportedHint')"
                                location="top"
                            >
                                <template #activator="{ props: tp }">
                                    <v-chip
                                        v-bind="tp"
                                        size="small"
                                        variant="tonal"
                                        color="warning"
                                        rounded="pill"
                                        closable
                                        :disabled="ixSaving"
                                        class="font-mono"
                                        prepend-icon="mdi-alert-outline"
                                        @click:close="toggleIxOnNode(id, false)"
                                    >
                                        ix:{{ id }} · {{ t('pages.manage.nodes.ix.notReportedBadge') }}
                                    </v-chip>
                                </template>
                            </v-tooltip>
                        </div>

                        <!-- Inline manual add IX ID -->
                        <div class="d-flex align-center flex-wrap ga-2 mt-2">
                            <v-text-field
                                v-model="customIxId"
                                variant="outlined"
                                rounded="lg"
                                density="compact"
                                hide-details
                                :disabled="ixSaving"
                                :placeholder="t('pages.manage.nodes.ix.customPlaceholder')"
                                style="max-width: 280px"
                                @keyup.enter="addCustomIxOnNode"
                            >
                                <template #prepend-inner>
                                    <span class="ix-input-prefix font-mono">ix:</span>
                                </template>
                            </v-text-field>
                            <v-btn
                                size="small"
                                variant="tonal"
                                color="primary"
                                rounded="pill"
                                prepend-icon="mdi-plus"
                                :loading="ixSaving"
                                :disabled="!customIxId.trim()"
                                @click="addCustomIxOnNode"
                            >
                                {{ t('pages.manage.nodes.ix.add') }}
                            </v-btn>
                        </div>
                    </v-card-text>
                </v-card>

                <!-- 5. Danger Zone -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="danger-zone-card mb-6">
                    <v-card-title class="d-flex align-center ga-2 pa-5 pb-2">
                        <v-icon color="error">mdi-alert-outline</v-icon>
                        <span class="text-subtitle-1 font-weight-semibold text-error">{{ t('pages.manage.nodes.dangerZone') }}</span>
                    </v-card-title>
                    <v-card-text class="pa-5 pt-2 d-flex align-center justify-space-between flex-wrap ga-3">
                        <span class="text-body-2 text-medium-emphasis">
                            {{ t('pages.manage.nodes.deleteNodeDesc') }} <strong>{{ node.name }}</strong> {{ t('pages.manage.nodes.deleteNodeWarning') }}
                        </span>
                        <v-btn
                            variant="outlined"
                            color="error"
                            rounded="pill"
                            prepend-icon="mdi-delete-outline"
                            :loading="deleteLoading"
                            @click="confirmDeleteVisible = true"
                        >
                            {{ t('pages.manage.nodes.deleteNode') }}
                        </v-btn>
                    </v-card-text>
                </v-card>
            </div>
        </template>

        <!-- Confirm Delete Dialog -->
        <v-dialog v-model="confirmDeleteVisible" max-width="420">
            <v-card rounded="xl" color="surface-container-low" class="pa-2">
                <v-card-title class="d-flex align-center ga-2 text-h6 pt-4 px-5">
                    <v-icon color="error">mdi-delete-outline</v-icon>
                    {{ t('pages.manage.nodes.deleteNodeConfirm') }}
                </v-card-title>
                <v-card-text class="text-body-2 text-medium-emphasis px-5">
                    {{ t('pages.manage.nodes.deleteNodeDesc') }} <strong>{{ node?.name }}</strong> {{ t('pages.manage.nodes.deleteNodeWarning') }}
                </v-card-text>
                <v-card-actions class="px-5 pb-4">
                    <v-spacer />
                    <v-btn @click="confirmDeleteVisible = false" rounded="pill" variant="text">{{ t('common.cancel') }}</v-btn>
                    <v-btn color="error" @click="doDelete()" :loading="deleteLoading" rounded="pill" variant="flat" class="px-5">{{ t('pages.manage.nodes.deleteNode') }}</v-btn>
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
                    <p class="text-body-2 mb-4" v-if="node">
                        {{ t('pages.manage.nodes.update.confirmDesc', { name: node.name, target: latestReleaseLabel }) }}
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
                </v-card-text>
                <v-card-actions class="px-5 pb-4">
                    <v-spacer />
                    <v-btn :disabled="updatingRunning" @click="updateDialogVisible = false" rounded="pill" variant="text">{{ t('common.cancel') }}</v-btn>
                    <v-btn color="warning" :loading="updatingRunning" @click="triggerRemoteUpdate" rounded="pill" variant="flat" class="px-5">{{ t('pages.manage.nodes.update.remoteUpdate') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <!-- Edit Dialog -->
        <v-dialog v-model="editModalVisible" max-width="800" scrollable>
            <v-card rounded="xl" color="surface-container-low">
                <v-card-title class="text-h6 pa-6 pb-2">{{ t('pages.manage.posts.edit') }}</v-card-title>
                <v-progress-linear v-if="editModalLoading" indeterminate color="primary" />
                <v-card-text class="pa-6 pt-2">
                    <v-form>
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.name" :label="t('pages.manage.nodes.name')" />
                        <v-textarea variant="outlined" rounded="lg" density="comfortable" :rows="2" v-model="editForm.description" :label="t('pages.manage.nodes.description')" />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.location" :label="t('pages.manage.nodes.location')" />
                        <v-switch v-model="editForm.public" :label="t('pages.manage.nodes.publicLabel')" color="primary" hide-details />
                        <v-switch v-model="editForm.openPeering" :label="t('pages.manage.nodes.openPeeringLabel')" color="primary" hide-details />
                        <v-switch v-model="editForm.autoPeering" :label="t('pages.manage.nodes.autoPeeringLabel')" color="primary" hide-details />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.sessionCapacity" type="number" :label="t('pages.manage.nodes.sessionCapacityLabel')" />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.callbackUrl" :label="t('pages.manage.nodes.callbackUrlLabel')" />
                        <!-- Agent Secret -->
                        <div class="mb-1 mt-2">
                            <div class="d-flex align-center ga-2 mb-1">
                                <span class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.agentSecret') }}</span>
                                <v-chip size="x-small" color="success" variant="tonal">
                                    {{ t('pages.manage.nodes.secretSet') }}
                                </v-chip>
                            </div>
                            <v-switch v-model="editForm.rotateSecret"
                                @update:model-value="(val: any) => { if (!val) editForm.agentSecret = '' }"
                                :label="t('pages.manage.nodes.rotateSecret')"
                                color="warning" density="compact" hide-details class="mb-2" />
                            <v-text-field v-if="editForm.rotateSecret"
                                variant="outlined" rounded="lg" density="comfortable"
                                v-model="editForm.agentSecret"
                                :label="t('pages.manage.nodes.agentSecret')"
                                :placeholder="t('pages.manage.nodes.resetSecretHint')"
                            />
                        </div>
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.ipv4" :label="t('pages.metrics.interfaceIPv4')" />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.ipv6" :label="t('pages.metrics.interfaceIPv6')" />
                        <v-text-field variant="outlined" rounded="lg" density="comfortable" v-model="editForm.ipv6LinkLocal" :label="t('pages.metrics.interfaceIPv6LinkLocal')" />
                        <div class="mb-2 font-weight-medium">{{ t('pages.manage.nodes.linkTypesLabel') }}</div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="editForm.linkTypes" value="wireguard" :label="t('pages.peering[\'wireguard\']')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.linkTypes" value="openvpn" :label="t('pages.peering[\'openvpn\']')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.linkTypes" value="ipsec" :label="t('pages.peering[\'ipsec\']')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.linkTypes" value="gre" :label="t('pages.peering[\'gre\']')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.linkTypes" value="ip6gre" :label="t('pages.peering[\'ip6gre\']')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.linkTypes" value="direct" :label="t('pages.peering[\'direct\']')" density="compact" hide-details />
                        </div>
                        <ix-link-types-selector
                            v-model="editForm.linkTypes"
                            :reported-ix="node?.metric?.ixInterfaces"
                        />
                        <div class="mb-2 mt-4 font-weight-medium">{{ t('pages.peering.bgpExtensions') }}</div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="editForm.extensions" value="mp-bgp" :label="t('pages.peering[\'mp-bgp\']')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.extensions" value="extended-nexthop" :label="t('pages.peering[\'extended-nexthop\']')" density="compact" hide-details />
                        </div>
                        <div class="mb-2 mt-4 font-weight-medium">{{ t('pages.manage.nodes.allowedPoliciesLabel') }}</div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="editForm.allowedPolicies" :value="RoutingPolicy.FULL" :label="t('pages.peering.routingPolicyTypes.FULL')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.allowedPolicies" :value="RoutingPolicy.TRANSIT" :label="t('pages.peering.routingPolicyTypes.TRANSIT')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.allowedPolicies" :value="RoutingPolicy.PEER" :label="t('pages.peering.routingPolicyTypes.PEER')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.allowedPolicies" :value="RoutingPolicy.DOWNSTREAM" :label="t('pages.peering.routingPolicyTypes.DOWNSTREAM')" density="compact" hide-details />
                            <v-checkbox v-model="editForm.allowedPolicies" :value="RoutingPolicy.UPSTREAM" :label="t('pages.peering.routingPolicyTypes.UPSTREAM')" density="compact" hide-details />
                        </div>
                    </v-form>
                </v-card-text>
                <v-card-actions class="px-6 pb-5">
                    <v-spacer />
                    <v-btn @click="editModalVisible = false" rounded="pill" variant="text">{{ t('pages.manage.posts.close') }}</v-btn>
                    <v-btn color="primary" @click="saveEdit()" :loading="editModalLoading" rounded="pill" variant="flat" class="px-6">{{ t('pages.manage.config.save') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<style scoped>
.admin-node-detail-page {
    min-height: 100vh;
}
.detail-container {
    max-width: 1120px;
    margin: 0 auto;
    padding: 24px;
}
.detail-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}
.danger-zone-card {
    border: 1px solid rgba(var(--v-theme-error), 0.35);
}
.ix-summary-tile {
    background-color: rgb(var(--v-theme-surface-container-high));
}
.ix-id-badge {
    padding: 1px 6px;
    border-radius: 6px;
    background-color: rgb(var(--v-theme-surface-container-low));
    color: rgb(var(--v-theme-on-surface));
}
.ix-input-prefix {
    padding: 1px 6px;
    margin-right: 4px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    background-color: rgb(var(--v-theme-surface-container-high));
    color: rgb(var(--v-theme-on-surface-variant));
    user-select: none;
}
.min-width-0 {
    min-width: 0;
}
.cursor-pointer {
    cursor: pointer;
}
.agent-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    margin-right: 4px;
}
.agent-dot--online {
    background-color: rgb(var(--v-theme-success));
}
.agent-dot--offline {
    background-color: rgb(var(--v-theme-on-surface-variant));
    opacity: 0.4;
}
.font-mono {
    font-family: 'Roboto Mono', 'SF Mono', 'Fira Code', monospace;
    font-size: 0.9em;
}
@media (max-width: 768px) {
    .detail-container {
        padding: 16px;
    }
}
</style>

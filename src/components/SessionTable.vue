<!--
*******************************************************************
components/SessionTable.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, PropType, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { SessionStatus, RouterMetadata, SessionMetadata } from '../common/packetHandler'
import { formatRelativeTime, deriveProbeStatuses, getProbeStatusWeight, themeName, ProbeStatusKey } from '../common/helper'
import { getLinkTypeDisplayLabel, isIxLinkType } from '../common/linkType'
import RouterLocationAvatar from './RouterLocationAvatar.vue'

const { t } = useI18n()

export interface SessionRow extends SessionMetadata {
    routerJoined?: RouterMetadata
    asn?: string | number
}

const props = defineProps({
    sessions: {
        type: Array as PropType<SessionRow[]>,
        required: true
    },
    loading: {
        type: Boolean,
        default: false
    },
    showAsn: {
        type: Boolean,
        default: false
    },
    showActions: {
        type: Boolean,
        default: true
    },
    isAdminMode: {
        type: Boolean,
        default: false
    },
    searchKeywords: {
        type: String,
        default: ''
    }
})

const emit = defineEmits<{
    viewMetrics: [session: SessionRow, event: MouseEvent]
    enable: [session: SessionRow]
    disable: [session: SessionRow]
    remove: [session: SessionRow]
    approve: [session: SessionRow]
    edit: [session: SessionRow]
}>()

// Responsive switch: table on desktop, MD3 cards on mobile (< 960px)
const isMobile = ref(window.innerWidth < 960)
const handleResize = () => {
    isMobile.value = window.innerWidth < 960
}
onMounted(() => window.addEventListener('resize', handleResize))
onUnmounted(() => window.removeEventListener('resize', handleResize))

// Single shared controlled confirmation dialog (avoids mounting 4 v-dialogs per table row)
type ConfirmActionType = 'disable' | 'enable' | 'approve' | 'remove'
const confirmDialogOpen = ref(false)
const confirmAction = ref<ConfirmActionType>('remove')
const confirmTarget = ref<SessionRow | null>(null)

const openConfirm = (action: ConfirmActionType, session: SessionRow) => {
    confirmAction.value = action
    confirmTarget.value = session
    confirmDialogOpen.value = true
}

const confirmMeta = computed(() => {
    switch (confirmAction.value) {
        case 'disable':
            return {
                title: t('pages.manage.session.disable'),
                icon: 'mdi-pause-circle-outline',
                color: 'warning',
            }
        case 'enable':
            return {
                title: t('pages.manage.session.enable'),
                icon: 'mdi-play-circle-outline',
                color: 'success',
            }
        case 'approve':
            return {
                title: t('pages.manage.session.approve'),
                icon: 'mdi-check-decagram-outline',
                color: 'success',
            }
        case 'remove':
        default:
            return {
                title: t('pages.manage.session.remove'),
                icon: 'mdi-delete-outline',
                color: 'error',
            }
    }
})

const executeConfirmedAction = () => {
    const target = confirmTarget.value
    confirmDialogOpen.value = false
    if (!target) return
    switch (confirmAction.value) {
        case 'disable':
            emit('disable', target)
            break
        case 'enable':
            emit('enable', target)
            break
        case 'approve':
            emit('approve', target)
            break
        case 'remove':
            emit('remove', target)
            break
    }
}

// Computed columns
const columns = computed(() => {
    const baseColumns: any[] = [
        {
            title: t('pages.manage.session.node'),
            dataIndex: 'node',
            key: 'node',
            sorter: (a: SessionRow, b: SessionRow) => ('' + (a.routerJoined?.name || '')).localeCompare((b.routerJoined?.name || ''))
        }
    ]

    if (props.showAsn) {
        baseColumns.push({
            title: t('pages.manage.session.asn'),
            dataIndex: 'asn',
            key: 'asn',
            align: 'center',
            sorter: (a: SessionRow, b: SessionRow) => Number(a.asn || 0) - Number(b.asn || 0)
        })
    }

    baseColumns.push(
        {
            title: t('pages.manage.session.type'),
            dataIndex: 'type',
            key: 'type',
            align: 'center',
            sorter: (a: SessionRow, b: SessionRow) => ('' + a.type).localeCompare(b.type)
        },
        {
            title: t('pages.manage.session.ipAddresses'),
            dataIndex: 'addresses',
            key: 'addresses',
            align: 'start',
            sorter: (a: SessionRow, b: SessionRow) => getAddressSortValue(a).localeCompare(getAddressSortValue(b))
        },
        {
            title: t('pages.metrics.createdAt'),
            dataIndex: 'createdAt',
            key: 'createdAt',
            align: 'center',
            sorter: (a: SessionRow, b: SessionRow) => {
                const aTime = new Date(a.createdAt || 0).getTime()
                const bTime = new Date(b.createdAt || 0).getTime()
                return bTime - aTime
            }
        },
        {
            title: t('pages.manage.session.status'),
            dataIndex: 'status',
            key: 'status',
            align: 'center',
            sorter: (a: SessionRow, b: SessionRow) => getStatusSortValue(b) - getStatusSortValue(a)
        },
        {
            title: t('pages.manage.session.probeStatus'),
            dataIndex: 'probe',
            key: 'probe',
            align: 'center',
            sorter: (a: SessionRow, b: SessionRow) => getProbeSortValue(b) - getProbeSortValue(a)
        }
    )

    if (props.showActions) {
        baseColumns.push({
            title: t('pages.manage.session.action'),
            dataIndex: 'action',
            key: 'action',
            align: 'end',
        })
    }

    return baseColumns
})

// Search filtering
const filteredSessions = computed(() => {
    const q = props.searchKeywords.trim().toLowerCase()
    if (!q) return props.sessions
    return props.sessions.filter((session: SessionRow) => {
        const typeLabel = getLinkTypeDisplayLabel(t, session.type, session.routerJoined, session.data).toLowerCase()
        return (
            (session.asn !== undefined && session.asn !== null && session.asn.toString().toLowerCase().includes(q)) ||
            (session.ipv4 && session.ipv4.toLowerCase().includes(q)) ||
            (session.ipv6 && session.ipv6.toLowerCase().includes(q)) ||
            (session.ipv6LinkLocal && session.ipv6LinkLocal.toLowerCase().includes(q)) ||
            (session.interface && session.interface.toLowerCase().includes(q)) ||
            (session.routerJoined?.name && session.routerJoined.name.toLowerCase().includes(q)) ||
            session.type.toLowerCase().includes(q) ||
            typeLabel.includes(q)
        )
    })
})

const handleViewMetrics = (session: SessionRow, event: MouseEvent) => {
    emit('viewMetrics', session, event)
}

const handleEdit = (session: SessionRow) => {
    emit('edit', session)
}

const canEditSession = (session: SessionRow) =>
    session.status !== SessionStatus.PENDING_APPROVAL &&
    session.status !== SessionStatus.QUEUED_FOR_DELETE &&
    session.status !== SessionStatus.TEARDOWN &&
    session.status !== SessionStatus.QUEUED_FOR_SETUP

const getLinkBadgeClass = (linkType: string) => {
    if (isIxLinkType(linkType)) return 'link-pill--ix'
    const map: Record<string, string> = {
        wireguard: 'link-pill--wireguard',
        openvpn: 'link-pill--openvpn',
        ipsec: 'link-pill--ipsec',
        gre: 'link-pill--gre',
        ip6gre: 'link-pill--gre',
        direct: 'link-pill--direct',
    }
    return map[linkType] || 'link-pill--default'
}

const getLinkBadgeIcon = (linkType: string) => {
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

const getVuetifyStatusColor = (status: SessionStatus): string => {
    switch (status) {
        case SessionStatus.ENABLED:
            return 'success'
        case SessionStatus.DISABLED:
            return 'info'
        case SessionStatus.PENDING_APPROVAL:
            return 'warning'
        case SessionStatus.PROBLEM:
        case SessionStatus.QUEUED_FOR_DELETE:
            return 'error'
        case SessionStatus.QUEUED_FOR_SETUP:
            return 'primary'
        default:
            return 'grey'
    }
}

const KNOWN_BGP_STATES = new Set([
    'Close', 'Established', 'Idle', 'Active', 'Connect',
    'Open', 'OpenSent', 'OpenConfirm', 'Error', 'No', 'Unknown',
])

const getBgpState = (info?: string) => {
    const word = (info || '').trim().split(/\s+/)[0].replace(/[^A-Za-z]+$/, '')
    return KNOWN_BGP_STATES.has(word) ? word : 'Unknown'
}

const getBgpStatusDisplay = (session: SessionRow) => {
    if (session.status !== SessionStatus.ENABLED || !session.bgpStatus || !Array.isArray(session.bgpStatus) || session.bgpStatus.length === 0) {
        return null
    }
    const sortedBgp = [...session.bgpStatus].sort((a, b) => {
        const typeOrder: Record<string, number> = { ipv4: 1, ipv6: 2, mpbgp: 3, '': 4 }
        return (typeOrder[a.type || ''] || 5) - (typeOrder[b.type || ''] || 5)
    })

    return sortedBgp.map((bgp, index) => {
        const firstWord = getBgpState(bgp.info)
        const statusText = t(`pages.metrics.bgpStatus['${firstWord}']`)
        const connected = firstWord === 'Established'
        return {
            text: statusText,
            color: connected ? 'green' : 'red',
            key: `${session.uuid}-bgp-${index}`,
            type: bgp.type === 'ipv4' || bgp.type === 'ipv6' ? bgp.type : undefined,
            connected,
        }
    })
}

const getAddressSortValue = (session: SessionRow) =>
    [session.ipv4 || '', session.ipv6 || '', session.ipv6LinkLocal || ''].join('|')

const getStatusSortValue = (session: SessionRow) => {
    const probeScore = getProbeSortValue(session)
    const bgpDisplay = getBgpStatusDisplay(session)
    if (bgpDisplay) {
        const establishedCount = bgpDisplay.filter(bgp => bgp.connected).length
        return session.status * 1000 + establishedCount * 10 + bgpDisplay.length + probeScore
    }
    return session.status * 1000 + probeScore
}

const PROBE_STATUS_ICONS: Record<ProbeStatusKey, string> = {
    testedOk: 'mdi-check-circle',
    noRouting: 'mdi-close-circle',
    nat: 'mdi-alert-circle',
    notAvailable: 'mdi-clock-outline'
}

const PROBE_STATUS_COLORS: Record<ProbeStatusKey, string> = {
    testedOk: 'green',
    noRouting: 'red',
    nat: 'orange',
    notAvailable: 'default'
}

const getProbeStatusDisplay = (session: SessionRow) => {
    const statuses = deriveProbeStatuses(session.probe || null)
    if (!statuses.length) return []
    return statuses.map(status => ({
        ...status,
        label: t(`pages.metrics.probeStatus.labels.${status.key}`),
        description: t(`pages.metrics.probeStatus.descriptions.${status.key}`),
        color: PROBE_STATUS_COLORS[status.key],
        icon: PROBE_STATUS_ICONS[status.key],
        timestamp: status.timestamp
    }))
}

const getProbeSortValue = (session: SessionRow) => {
    const statuses = deriveProbeStatuses(session.probe || null)
    if (!statuses.length) return 0
    return statuses.reduce((acc, status) => acc + getProbeStatusWeight(status.key), 0)
}
</script>

<template>
    <!-- Desktop: Pure MD3 Filled Tonal Table -->
    <div v-if="!isMobile" class="session-table-wrapper">
        <v-data-table
            class="session-table"
            :class="themeName"
            :headers="columns.map((c: any) => ({ title: c.title, key: c.dataIndex, sortable: !!c.sorter, sortRaw: c.sorter, align: c.align || 'start' }))"
            :items="filteredSessions"
            :loading="loading"
            density="comfortable"
            hover
            :items-per-page="-1"
            hide-default-footer
            @click:row="(_event: any, { item }: any) => handleViewMetrics(item, _event)"
        >
            <!-- Node Column -->
            <template #item.node="{ item }">
                <div class="d-flex align-center ga-3 py-1">
                    <router-location-avatar :router="item.routerJoined" :hide-peering-dot="true" />
                    <div class="min-width-0">
                        <div class="text-body-2 font-weight-semibold text-truncate" style="color: rgb(var(--v-theme-on-surface))">
                            {{ item.routerJoined?.name || '—' }}
                        </div>
                        <div v-if="item.interface" class="text-caption font-mono text-medium-emphasis">
                            {{ item.interface }}
                        </div>
                    </div>
                </div>
            </template>

            <!-- ASN Column -->
            <template #item.asn="{ item }">
                <v-chip size="small" variant="tonal" color="primary" rounded="lg" class="font-mono font-weight-medium">
                    AS{{ item.asn }}
                </v-chip>
            </template>

            <!-- Type Column -->
            <template #item.type="{ item }">
                <span class="link-pill" :class="getLinkBadgeClass(item.type)">
                    <v-icon size="13">{{ getLinkBadgeIcon(item.type) }}</v-icon>
                    <span>{{ getLinkTypeDisplayLabel(t, item.type, item.routerJoined, item.data) }}</span>
                </span>
            </template>

            <!-- IP Addresses Column -->
            <template #item.addresses="{ item }">
                <div class="ip-stack">
                    <div v-if="item.ipv4" class="ip-row">
                        <span class="ip-label">V4</span>
                        <span class="ip-value font-mono">{{ item.ipv4 }}</span>
                    </div>
                    <div v-if="item.ipv6" class="ip-row">
                        <span class="ip-label">V6</span>
                        <span class="ip-value font-mono">{{ item.ipv6 }}</span>
                    </div>
                    <div v-if="item.ipv6LinkLocal" class="ip-row">
                        <span class="ip-label">LL</span>
                        <span class="ip-value font-mono">{{ item.ipv6LinkLocal }}</span>
                    </div>
                    <span v-if="!item.ipv4 && !item.ipv6 && !item.ipv6LinkLocal" class="ip-empty">&mdash;</span>
                </div>
            </template>

            <!-- Created At Column -->
            <template #item.createdAt="{ item }">
                <span v-if="item.createdAt" class="text-caption text-medium-emphasis" :title="new Date(item.createdAt).toLocaleString()">
                    {{ formatRelativeTime(item.createdAt, t) }}
                </span>
                <span v-else class="text-caption text-medium-emphasis">{{ t('pages.metrics.notAvailable') }}</span>
            </template>

            <!-- Status Column -->
            <template #item.status="{ item }">
                <div class="status-stack">
                    <template v-if="getBgpStatusDisplay(item)">
                        <v-chip
                            v-for="bgpStatus in getBgpStatusDisplay(item)"
                            :key="bgpStatus.key"
                            size="x-small"
                            :color="bgpStatus.color === 'green' ? 'success' : 'error'"
                            variant="tonal"
                            rounded="lg"
                            class="status-tag"
                        >
                            <v-icon v-if="!bgpStatus.connected" start size="10" class="spin-icon">mdi-refresh</v-icon>
                            <template v-if="bgpStatus.type">
                                <span>{{ bgpStatus.type === 'ipv4' ? 'V4' : 'V6' }}</span>
                                <span class="divider-vertical" />
                            </template>
                            <span>{{ bgpStatus.text }}</span>
                        </v-chip>
                    </template>
                    <v-chip
                        v-else
                        size="x-small"
                        :color="getVuetifyStatusColor(item.status)"
                        variant="tonal"
                        rounded="lg"
                        class="status-tag"
                    >
                        {{ t(`pages.manage.session.statusCode['${item.status}']`) }}
                    </v-chip>
                </div>
            </template>

            <!-- Probe Status Column -->
            <template #item.probe="{ item }">
                <div v-if="getProbeStatusDisplay(item).length" class="status-stack">
                    <v-tooltip
                        v-for="probeStatus in getProbeStatusDisplay(item)"
                        :key="`${item.uuid}-${probeStatus.version}`"
                        :text="`${probeStatus.description}${probeStatus.timestamp ? ` (${new Date(probeStatus.timestamp * 1000).toLocaleString()})` : ''}`"
                    >
                        <template #activator="{ props: tooltipProps }">
                            <v-chip
                                v-bind="tooltipProps"
                                size="x-small"
                                :color="probeStatus.color === 'green' ? 'success' : probeStatus.color === 'red' ? 'error' : probeStatus.color === 'orange' ? 'warning' : 'default'"
                                variant="tonal"
                                rounded="lg"
                                class="status-tag"
                            >
                                <v-icon v-if="probeStatus.color !== 'default' && probeStatus.color !== 'green'" start size="10">
                                    {{ probeStatus.icon }}
                                </v-icon>
                                <span>{{ probeStatus.version === 'ipv4' ? 'V4' : 'V6' }}</span>
                                <span class="divider-vertical" />
                                <span>{{ probeStatus.label }}</span>
                            </v-chip>
                        </template>
                    </v-tooltip>
                </div>
                <span v-else class="text-caption text-medium-emphasis">
                    {{ t('pages.metrics.probeStatus.labels.notAvailable') }}
                </span>
            </template>

            <!-- Action Column -->
            <template #item.action="{ item }">
                <div class="d-flex align-center justify-end ga-1" @click.stop>
                    <v-tooltip :text="t('pages.manage.session.viewMetrics')">
                        <template #activator="{ props: tp }">
                            <v-btn
                                v-bind="tp"
                                icon
                                size="small"
                                variant="tonal"
                                color="primary"
                                rounded="pill"
                                class="row-action-btn"
                                @click.stop="handleViewMetrics(item, $event)"
                            >
                                <v-icon size="16">mdi-chart-line</v-icon>
                            </v-btn>
                        </template>
                    </v-tooltip>

                    <!-- Approve (Admin only) -->
                    <v-tooltip
                        v-if="isAdminMode && item.status === SessionStatus.PENDING_APPROVAL"
                        :text="t('pages.manage.session.approve')"
                    >
                        <template #activator="{ props: tp }">
                            <v-btn
                                v-bind="tp"
                                icon
                                size="small"
                                variant="tonal"
                                color="success"
                                rounded="pill"
                                class="row-action-btn"
                                @click.stop="openConfirm('approve', item)"
                            >
                                <v-icon size="16">mdi-check</v-icon>
                            </v-btn>
                        </template>
                    </v-tooltip>

                    <!-- Disable -->
                    <v-tooltip
                        v-else-if="item.status === SessionStatus.ENABLED || item.status === SessionStatus.PROBLEM"
                        :text="t('pages.manage.session.disable')"
                    >
                        <template #activator="{ props: tp }">
                            <v-btn
                                v-bind="tp"
                                icon
                                size="small"
                                variant="tonal"
                                color="warning"
                                rounded="pill"
                                class="row-action-btn"
                                @click.stop="openConfirm('disable', item)"
                            >
                                <v-icon size="16">mdi-pause</v-icon>
                            </v-btn>
                        </template>
                    </v-tooltip>

                    <!-- Enable -->
                    <v-tooltip
                        v-else-if="item.status === SessionStatus.DISABLED || (isAdminMode && item.status === SessionStatus.TEARDOWN)"
                        :text="t('pages.manage.session.enable')"
                    >
                        <template #activator="{ props: tp }">
                            <v-btn
                                v-bind="tp"
                                icon
                                size="small"
                                variant="tonal"
                                color="success"
                                rounded="pill"
                                class="row-action-btn"
                                @click.stop="openConfirm('enable', item)"
                            >
                                <v-icon size="16">mdi-play</v-icon>
                            </v-btn>
                        </template>
                    </v-tooltip>

                    <!-- Edit -->
                    <v-tooltip v-if="canEditSession(item)" :text="t('pages.manage.session.edit')">
                        <template #activator="{ props: tp }">
                            <v-btn
                                v-bind="tp"
                                icon
                                size="small"
                                variant="tonal"
                                rounded="pill"
                                class="row-action-btn"
                                @click.stop="handleEdit(item)"
                            >
                                <v-icon size="16">mdi-pencil-outline</v-icon>
                            </v-btn>
                        </template>
                    </v-tooltip>

                    <!-- Remove -->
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
                                @click.stop="openConfirm('remove', item)"
                            >
                                <v-icon size="16">mdi-delete-outline</v-icon>
                            </v-btn>
                        </template>
                    </v-tooltip>
                </div>
            </template>
        </v-data-table>
    </div>

    <!-- Mobile: Pure MD3 Tonal Session Cards -->
    <div v-else class="mobile-session-list">
        <div v-if="loading && filteredSessions.length === 0" class="d-flex justify-center pa-10">
            <v-progress-circular indeterminate color="primary" size="36" />
        </div>
        <div v-else-if="filteredSessions.length === 0" class="mobile-empty-card pa-8 text-center">
            <v-icon size="42" color="medium-emphasis" class="mb-2">mdi-transit-connection-variant</v-icon>
            <div class="text-body-2 text-medium-emphasis">{{ t('pages.manage.session.noSessions') }}</div>
        </div>
        <div v-else class="d-flex flex-column ga-3">
            <v-card
                v-for="item in filteredSessions"
                :key="item.uuid"
                rounded="xl"
                elevation="0"
                color="surface-container-low"
                class="mobile-session-card pa-4"
                @click="handleViewMetrics(item, $event)"
            >
                <!-- Header row -->
                <div class="d-flex align-start justify-space-between ga-2 mb-3">
                    <div class="d-flex align-center ga-3 min-width-0">
                        <router-location-avatar :router="item.routerJoined" :hide-peering-dot="true" />
                        <div class="min-width-0">
                            <div class="text-subtitle-2 font-weight-semibold text-truncate" style="color: rgb(var(--v-theme-on-surface))">
                                {{ item.routerJoined?.name || '—' }}
                            </div>
                            <div class="d-flex align-center flex-wrap ga-1 mt-1">
                                <v-chip v-if="showAsn && item.asn" size="x-small" variant="tonal" color="primary" rounded="lg" class="font-mono">
                                    AS{{ item.asn }}
                                </v-chip>
                                <span class="link-pill link-pill--sm" :class="getLinkBadgeClass(item.type)">
                                    <v-icon size="11">{{ getLinkBadgeIcon(item.type) }}</v-icon>
                                    <span>{{ getLinkTypeDisplayLabel(t, item.type, item.routerJoined, item.data) }}</span>
                                </span>
                            </div>
                        </div>
                    </div>
                    <span v-if="item.createdAt" class="text-caption text-medium-emphasis flex-shrink-0">
                        {{ formatRelativeTime(item.createdAt, t) }}
                    </span>
                </div>

                <!-- Status & Probe Badges -->
                <div class="d-flex flex-wrap ga-1 mb-3">
                    <template v-if="getBgpStatusDisplay(item)">
                        <v-chip
                            v-for="bgpStatus in getBgpStatusDisplay(item)"
                            :key="bgpStatus.key"
                            size="x-small"
                            :color="bgpStatus.color === 'green' ? 'success' : 'error'"
                            variant="tonal"
                            rounded="lg"
                        >
                            <v-icon v-if="!bgpStatus.connected" start size="10" class="spin-icon">mdi-refresh</v-icon>
                            <template v-if="bgpStatus.type">
                                <span>{{ bgpStatus.type === 'ipv4' ? 'V4' : 'V6' }}</span>
                                <span class="divider-vertical" />
                            </template>
                            <span>{{ bgpStatus.text }}</span>
                        </v-chip>
                    </template>
                    <v-chip v-else size="x-small" :color="getVuetifyStatusColor(item.status)" variant="tonal" rounded="lg">
                        {{ t(`pages.manage.session.statusCode['${item.status}']`) }}
                    </v-chip>

                    <v-chip
                        v-for="probeStatus in getProbeStatusDisplay(item)"
                        :key="`${item.uuid}-m-${probeStatus.version}`"
                        size="x-small"
                        :color="probeStatus.color === 'green' ? 'success' : probeStatus.color === 'red' ? 'error' : probeStatus.color === 'orange' ? 'warning' : 'default'"
                        variant="tonal"
                        rounded="lg"
                    >
                        <span>{{ probeStatus.version === 'ipv4' ? 'Probe V4' : 'Probe V6' }}</span>
                        <span class="divider-vertical" />
                        <span>{{ probeStatus.label }}</span>
                    </v-chip>
                </div>

                <!-- IP Addresses Box -->
                <div v-if="item.ipv4 || item.ipv6 || item.ipv6LinkLocal" class="mobile-ip-box pa-3 mb-3">
                    <div v-if="item.ipv4" class="d-flex align-center justify-space-between ga-2 text-caption">
                        <span class="ip-label">IPv4</span>
                        <span class="font-mono">{{ item.ipv4 }}</span>
                    </div>
                    <div v-if="item.ipv6" class="d-flex align-center justify-space-between ga-2 text-caption">
                        <span class="ip-label">IPv6</span>
                        <span class="font-mono text-truncate">{{ item.ipv6 }}</span>
                    </div>
                    <div v-if="item.ipv6LinkLocal" class="d-flex align-center justify-space-between ga-2 text-caption">
                        <span class="ip-label">Link-Local</span>
                        <span class="font-mono text-truncate">{{ item.ipv6LinkLocal }}</span>
                    </div>
                </div>

                <!-- Actions -->
                <div v-if="showActions" class="d-flex align-center justify-end flex-wrap ga-2" @click.stop>
                    <v-btn size="small" variant="tonal" color="primary" rounded="pill" prepend-icon="mdi-chart-line" @click.stop="handleViewMetrics(item, $event)">
                        {{ t('pages.manage.session.viewMetrics') }}
                    </v-btn>
                    <v-btn
                        v-if="isAdminMode && item.status === SessionStatus.PENDING_APPROVAL"
                        size="small" variant="tonal" color="success" rounded="pill" prepend-icon="mdi-check"
                        @click.stop="openConfirm('approve', item)"
                    >
                        {{ t('pages.manage.session.approve') }}
                    </v-btn>
                    <v-btn
                        v-else-if="item.status === SessionStatus.ENABLED || item.status === SessionStatus.PROBLEM"
                        size="small" variant="tonal" color="warning" icon rounded="pill"
                        @click.stop="openConfirm('disable', item)"
                    >
                        <v-icon size="16">mdi-pause</v-icon>
                    </v-btn>
                    <v-btn
                        v-else-if="item.status === SessionStatus.DISABLED || (isAdminMode && item.status === SessionStatus.TEARDOWN)"
                        size="small" variant="tonal" color="success" icon rounded="pill"
                        @click.stop="openConfirm('enable', item)"
                    >
                        <v-icon size="16">mdi-play</v-icon>
                    </v-btn>
                    <v-btn
                        v-if="canEditSession(item)"
                        size="small" variant="tonal" icon rounded="pill"
                        @click.stop="handleEdit(item)"
                    >
                        <v-icon size="16">mdi-pencil-outline</v-icon>
                    </v-btn>
                    <v-btn
                        size="small" variant="tonal" color="error" icon rounded="pill"
                        @click.stop="openConfirm('remove', item)"
                    >
                        <v-icon size="16">mdi-delete-outline</v-icon>
                    </v-btn>
                </div>
            </v-card>
        </div>
    </div>

    <!-- Single Shared MD3 Confirmation Dialog -->
    <v-dialog v-model="confirmDialogOpen" max-width="420">
        <v-card rounded="xl" color="surface-container-low" class="pa-2">
            <v-card-title class="d-flex align-center ga-2 text-h6 pt-4 px-5">
                <v-icon :color="confirmMeta.color">{{ confirmMeta.icon }}</v-icon>
                {{ confirmMeta.title }}
            </v-card-title>
            <v-card-text class="px-5 pt-2 pb-3">
                <p class="text-body-2 text-medium-emphasis mb-3">{{ t('pages.manage.session.areYouSure') }}</p>
                <div v-if="confirmTarget" class="confirm-summary pa-3 rounded-lg">
                    <div class="text-body-2 font-weight-semibold">
                        {{ confirmTarget.routerJoined?.name || confirmTarget.router }}
                    </div>
                    <div class="text-caption text-medium-emphasis font-mono mt-1">
                        <span v-if="confirmTarget.asn">AS{{ confirmTarget.asn }} · </span>
                        <span>{{ getLinkTypeDisplayLabel(t, confirmTarget.type, confirmTarget.routerJoined, confirmTarget.data) }}</span>
                        <span v-if="confirmTarget.interface"> · {{ confirmTarget.interface }}</span>
                    </div>
                </div>
            </v-card-text>
            <v-card-actions class="px-5 pb-4">
                <v-spacer />
                <v-btn variant="text" rounded="pill" @click="confirmDialogOpen = false">{{ t('common.cancel') }}</v-btn>
                <v-btn :color="confirmMeta.color" variant="flat" rounded="pill" class="px-5" @click="executeConfirmedAction">
                    {{ t('common.ok') }}
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<style scoped>
.session-table-wrapper {
    position: relative;
    width: 100%;
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
    border-radius: 24px;
    overflow: hidden;
}

.session-table {
    width: 100%;
    background-color: transparent !important;
}

.session-table :deep(thead) {
    background-color: rgb(var(--v-theme-surface-container-high));
}

.session-table :deep(thead th) {
    white-space: nowrap;
    font-weight: 600 !important;
    font-size: 12px !important;
    color: rgb(var(--v-theme-on-surface-variant)) !important;
}

.session-table :deep(tbody tr) {
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.session-table :deep(tbody td) {
    padding-top: 12px !important;
    padding-bottom: 12px !important;
}

.min-width-0 {
    min-width: 0;
}

/* MD3 Tonal Link Type Pills — unified with /nodes */
.link-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 9999px;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
}

.link-pill--sm {
    padding: 2px 8px;
    font-size: 11px;
}

.link-pill--wireguard {
    background-color: rgb(var(--v-theme-success-container));
    color: rgb(var(--v-theme-on-success-container));
}
.link-pill--openvpn,
.link-pill--ix {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}
.link-pill--ipsec {
    background-color: rgb(var(--v-theme-error-container));
    color: rgb(var(--v-theme-on-error-container));
}
.link-pill--gre {
    background-color: rgb(var(--v-theme-warning-container));
    color: rgb(var(--v-theme-on-warning-container));
}
.link-pill--direct {
    background-color: rgb(var(--v-theme-tertiary-container));
    color: rgb(var(--v-theme-on-tertiary-container));
}
.link-pill--default {
    background-color: rgb(var(--v-theme-surface-container-high));
    color: rgb(var(--v-theme-on-surface-variant));
}

.ip-stack {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 2px 8px;
}

.ip-row {
    display: contents;
}

.ip-label {
    font-weight: 600;
    text-transform: uppercase;
    color: rgb(var(--v-theme-on-surface-variant));
    font-size: 10px;
    white-space: nowrap;
}

.ip-value {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: rgb(var(--v-theme-on-surface));
}

.ip-empty {
    color: rgb(var(--v-theme-outline));
    font-size: 12px;
}

.status-stack {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
}

.status-tag {
    font-weight: 500;
}

.divider-vertical {
    display: inline-block;
    width: 1px;
    height: 10px;
    margin: 0 5px;
    background-color: currentColor;
    opacity: 0.3;
    vertical-align: middle;
}

.row-action-btn {
    width: 30px !important;
    height: 30px !important;
}

.mobile-session-card,
.mobile-empty-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
    border-radius: 24px;
    background-color: rgb(var(--v-theme-surface-container-low));
}

.mobile-ip-box {
    border-radius: 14px;
    background-color: rgb(var(--v-theme-surface-container-high));
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.confirm-summary {
    background-color: rgb(var(--v-theme-surface-container-high));
}

.spin-icon {
    animation: spin-animation 1s linear infinite;
}

@keyframes spin-animation {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
}
</style>

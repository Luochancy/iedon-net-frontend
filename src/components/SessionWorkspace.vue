<!--
*******************************************************************
components/SessionWorkspace.vue

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { RouterMetadata, SessionStatus } from '../common/packetHandler'
import SessionTable, { type SessionRow } from './SessionTable.vue'

type StatusBucket = 'all' | 'active' | 'pending' | 'attention'

const props = defineProps<{
    sessions: SessionRow[]
    routers: RouterMetadata[]
    loading: boolean
    isAdminMode: boolean
    searchKeywords: string
}>()

const emit = defineEmits<{
    'update:searchKeywords': [value: string]
    refresh: []
    newSession: []
    viewMetrics: [session: SessionRow, event: MouseEvent]
    enable: [session: SessionRow]
    disable: [session: SessionRow]
    remove: [session: SessionRow]
    approve: [session: SessionRow]
    edit: [session: SessionRow]
}>()

const { t } = useI18n()
const route = useRoute()

const statusFilter = ref<StatusBucket>('all')
const routerFilter = ref<string>('all')

// Sync router filter from ?router=<uuid> query (e.g. jump from admin/nodeDetail)
watch(
    () => route.query.router,
    (val) => {
        if (typeof val === 'string' && val.trim()) {
            routerFilter.value = val.trim()
        }
    },
    { immediate: true }
)

const isPendingStatus = (s: SessionStatus) =>
    s === SessionStatus.PENDING_APPROVAL ||
    s === SessionStatus.QUEUED_FOR_SETUP ||
    s === SessionStatus.QUEUED_FOR_DELETE

const isAttentionStatus = (s: SessionStatus) =>
    s === SessionStatus.PROBLEM ||
    s === SessionStatus.DISABLED ||
    s === SessionStatus.TEARDOWN

// KPI counts (scoped to current router filter if selected, or all sessions)
const routerScopedSessions = computed(() => {
    if (routerFilter.value === 'all') return props.sessions
    return props.sessions.filter((s) => s.router === routerFilter.value)
})

const counts = computed(() => {
    const list = routerScopedSessions.value
    let active = 0
    let pending = 0
    let attention = 0
    for (const s of list) {
        if (s.status === SessionStatus.ENABLED) active++
        else if (isPendingStatus(s.status)) pending++
        else if (isAttentionStatus(s.status)) attention++
    }
    return { total: list.length, active, pending, attention }
})

const filteredSessions = computed(() => {
    const list = routerScopedSessions.value
    switch (statusFilter.value) {
        case 'active':
            return list.filter((s) => s.status === SessionStatus.ENABLED)
        case 'pending':
            return list.filter((s) => isPendingStatus(s.status))
        case 'attention':
            return list.filter((s) => isAttentionStatus(s.status))
        case 'all':
        default:
            return list
    }
})

// Routers that actually have sessions (or all routers in admin mode)
const availableRouterOptions = computed(() => {
    const countsByRouter = new Map<string, number>()
    for (const s of props.sessions) {
        countsByRouter.set(s.router, (countsByRouter.get(s.router) || 0) + 1)
    }
    return props.routers
        .filter((r) => props.isAdminMode || countsByRouter.has(r.uuid))
        .map((r) => ({
            uuid: r.uuid,
            name: r.name,
            count: countsByRouter.get(r.uuid) || 0,
        }))
})

const toggleBucket = (bucket: StatusBucket) => {
    statusFilter.value = statusFilter.value === bucket && bucket !== 'all' ? 'all' : bucket
}
</script>

<template>
    <div class="session-workspace">
        <!-- 4 Compact MD3 KPI Stat Cards (matches landing.vue tonal stat cards) -->
        <v-row dense class="mb-6">
            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="statusFilter === 'all' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': statusFilter === 'all' }"
                    @click="statusFilter = 'all'"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--primary">
                            <v-icon size="20">mdi-transit-connection-variant</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ counts.total }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.session.kpiTotal') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="statusFilter === 'active' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': statusFilter === 'active' }"
                    @click="toggleBucket('active')"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--success">
                            <v-icon size="20">mdi-check-circle-outline</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ counts.active }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.session.kpiActive') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="statusFilter === 'pending' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': statusFilter === 'pending' }"
                    @click="toggleBucket('pending')"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--warning">
                            <v-icon size="20">mdi-clock-outline</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ counts.pending }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.session.kpiPending') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>

            <v-col cols="6" md="3">
                <v-card
                    rounded="xl"
                    elevation="0"
                    :color="statusFilter === 'attention' ? 'surface-container' : 'surface-container-low'"
                    class="kpi-card pa-4"
                    :class="{ 'kpi-card--active': statusFilter === 'attention' }"
                    @click="toggleBucket('attention')"
                >
                    <div class="d-flex align-center ga-3">
                        <div class="kpi-icon kpi-icon--error">
                            <v-icon size="20">mdi-alert-circle-outline</v-icon>
                        </div>
                        <div class="min-width-0">
                            <div class="kpi-value text-h5 font-weight-bold font-mono">{{ counts.attention }}</div>
                            <div class="text-caption text-medium-emphasis text-truncate">{{ t('pages.manage.session.kpiAttention') }}</div>
                        </div>
                    </div>
                </v-card>
            </v-col>
        </v-row>

        <!-- Unified Toolbar -->
        <div class="workspace-toolbar d-flex align-center flex-wrap ga-3 mb-4">
            <div class="d-flex align-center ga-2 flex-wrap">
                <v-btn
                    color="primary"
                    variant="flat"
                    rounded="pill"
                    prepend-icon="mdi-plus"
                    @click="emit('newSession')"
                >
                    {{ t('pages.manage.session.newPeeringSession') }}
                </v-btn>
                <v-btn
                    variant="tonal"
                    rounded="pill"
                    prepend-icon="mdi-refresh"
                    :loading="loading && sessions.length > 0"
                    :disabled="loading && sessions.length === 0"
                    @click="emit('refresh')"
                >
                    {{ t('pages.metrics.refresh') }}
                </v-btn>
            </div>

            <v-spacer class="d-none d-md-block" />

            <v-text-field
                :model-value="searchKeywords"
                @update:model-value="(val: string) => emit('update:searchKeywords', val)"
                :placeholder="t('pages.manage.session.search')"
                class="search-input"
                variant="solo-filled"
                rounded="pill"
                density="comfortable"
                bg-color="surface-container-high"
                prepend-inner-icon="mdi-magnify"
                :append-inner-icon="searchKeywords ? 'mdi-close' : undefined"
                @click:append-inner="emit('update:searchKeywords', '')"
                hide-details
                flat
            />
        </div>

        <!-- Node Filter Chips (when multiple routers exist) -->
        <div v-if="availableRouterOptions.length > 1 && (!loading || sessions.length > 0)" class="d-flex flex-wrap ga-2 align-center mb-5">
            <v-chip
                size="small"
                rounded="lg"
                :variant="routerFilter === 'all' ? 'flat' : 'outlined'"
                :color="routerFilter === 'all' ? 'secondary-container' : undefined"
                :class="routerFilter === 'all' ? 'md3-filter-chip--active' : 'md3-filter-chip'"
                @click="routerFilter = 'all'"
            >
                <v-icon v-if="routerFilter === 'all'" start size="14">mdi-check</v-icon>
                {{ t('pages.nodes.regions.All') }} ({{ sessions.length }})
            </v-chip>
            <v-chip
                v-for="r in availableRouterOptions"
                :key="r.uuid"
                size="small"
                rounded="lg"
                :variant="routerFilter === r.uuid ? 'flat' : 'outlined'"
                :color="routerFilter === r.uuid ? 'secondary-container' : undefined"
                :class="routerFilter === r.uuid ? 'md3-filter-chip--active' : 'md3-filter-chip'"
                @click="routerFilter = routerFilter === r.uuid ? 'all' : r.uuid"
            >
                <v-icon v-if="routerFilter === r.uuid" start size="14">mdi-check</v-icon>
                {{ r.name }} ({{ r.count }})
            </v-chip>
        </div>

        <!-- Sessions Table / Mobile Cards -->
        <session-table
            :sessions="filteredSessions"
            :loading="loading && sessions.length === 0"
            :show-asn="isAdminMode"
            :show-actions="true"
            :is-admin-mode="isAdminMode"
            :search-keywords="searchKeywords"
            @view-metrics="(s, e) => emit('viewMetrics', s, e)"
            @enable="(s) => emit('enable', s)"
            @disable="(s) => emit('disable', s)"
            @remove="(s) => emit('remove', s)"
            @approve="(s) => emit('approve', s)"
            @edit="(s) => emit('edit', s)"
        />
    </div>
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

.kpi-card:hover {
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
.kpi-icon--warning {
    background-color: rgb(var(--v-theme-warning-container));
    color: rgb(var(--v-theme-on-warning-container));
}
.kpi-icon--error {
    background-color: rgb(var(--v-theme-error-container));
    color: rgb(var(--v-theme-on-error-container));
}

.kpi-value {
    color: rgb(var(--v-theme-on-surface));
    line-height: 1.15;
}

.search-input {
    max-width: 380px;
    min-width: 220px;
    width: 100%;
}
.search-input :deep(.v-field) {
    box-shadow: none !important;
}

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

@media (max-width: 768px) {
    .search-input {
        max-width: 100%;
        min-width: 0;
    }
}
</style>

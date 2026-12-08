<!--
*******************************************************************
pages/nodes/health.vue — Service Health Dashboard

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { makeRequest, RouterMetadata, RoutersResponse } from '../../common/packetHandler'
import { loggedIn, isAdmin, registerPageTitle, showSnackbar, formatBytes } from '../../common/helper'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'

const t = useI18n().t
const router = useRouter()
const route = useRoute()

// ============================================================
// State
// ============================================================
const loading = ref(true)
const routers = ref<RouterMetadata[]>([])
const expandedUuid = ref<string | null>(null)
const statusFilter = ref<'all' | 'online' | 'offline'>('all')
const highlightNodeUuid = ref<string | null>(null)

// ============================================================
// Region mapping (same as nodes.vue)
// ============================================================
const REGION_MAPPING = new Map([
  ['AD', 'Europe'], ['AL', 'Europe'], ['AT', 'Europe'], ['BA', 'Europe'], ['BE', 'Europe'], ['BG', 'Europe'],
  ['BY', 'Europe'], ['CH', 'Europe'], ['CZ', 'Europe'], ['DE', 'Europe'], ['DK', 'Europe'], ['EE', 'Europe'],
  ['ES', 'Europe'], ['FI', 'Europe'], ['FR', 'Europe'], ['GB', 'Europe'], ['GR', 'Europe'], ['HR', 'Europe'],
  ['HU', 'Europe'], ['IE', 'Europe'], ['IS', 'Europe'], ['IT', 'Europe'], ['LI', 'Europe'], ['LT', 'Europe'],
  ['LU', 'Europe'], ['LV', 'Europe'], ['MC', 'Europe'], ['MD', 'Europe'], ['ME', 'Europe'], ['MK', 'Europe'],
  ['MT', 'Europe'], ['NL', 'Europe'], ['NO', 'Europe'], ['PL', 'Europe'], ['PT', 'Europe'], ['RO', 'Europe'],
  ['RS', 'Europe'], ['SE', 'Europe'], ['SI', 'Europe'], ['SK', 'Europe'], ['SM', 'Europe'], ['UA', 'Europe'],
  ['VA', 'Europe'], ['XK', 'Europe'],
  ['US', 'North America'], ['CA', 'North America'], ['MX', 'North America'], ['GT', 'North America'],
  ['BZ', 'North America'], ['SV', 'North America'], ['HN', 'North America'], ['NI', 'North America'],
  ['CR', 'North America'], ['PA', 'North America'],
  ['AR', 'South America'], ['BO', 'South America'], ['BR', 'South America'], ['CL', 'South America'],
  ['CO', 'South America'], ['EC', 'South America'], ['FK', 'South America'], ['GF', 'South America'],
  ['GY', 'South America'], ['PE', 'South America'], ['PY', 'South America'], ['SR', 'South America'],
  ['UY', 'South America'], ['VE', 'South America'],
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
  ['IN', 'Asia-S'], ['PK', 'Asia-S'], ['BD', 'Asia-S'], ['LK', 'Asia-S'], ['NP', 'Asia-S'], ['BT', 'Asia-S'], ['MV', 'Asia-S'],
  ['TH', 'Asia-SE'], ['SG', 'Asia-SE'], ['PH', 'Asia-SE'], ['ID', 'Asia-SE'], ['MY', 'Asia-SE'],
  ['VN', 'Asia-SE'], ['KH', 'Asia-SE'], ['LA', 'Asia-SE'], ['MM', 'Asia-SE'], ['BN', 'Asia-SE'], ['TL', 'Asia-SE'],
  ['JP', 'Asia-E'], ['CN', 'Asia-E'], ['KR', 'Asia-E'], ['TW', 'Asia-E'], ['HK', 'Asia-E'], ['MO', 'Asia-E'],
  ['KP', 'Asia-E'], ['MN', 'Asia-E'],
  ['AU', 'Pacific&Oceania'], ['NZ', 'Pacific&Oceania'], ['FJ', 'Pacific&Oceania'], ['PG', 'Pacific&Oceania'],
  ['NC', 'Pacific&Oceania'], ['SB', 'Pacific&Oceania'], ['VU', 'Pacific&Oceania'], ['WS', 'Pacific&Oceania'],
  ['KI', 'Pacific&Oceania'], ['NR', 'Pacific&Oceania'], ['PW', 'Pacific&Oceania'], ['FM', 'Pacific&Oceania'],
  ['MH', 'Pacific&Oceania'], ['TO', 'Pacific&Oceania'], ['TV', 'Pacific&Oceania'], ['CK', 'Pacific&Oceania'],
  ['NU', 'Pacific&Oceania'], ['TK', 'Pacific&Oceania'], ['WF', 'Pacific&Oceania'], ['AS', 'Pacific&Oceania'],
  ['GU', 'Pacific&Oceania'], ['MP', 'Pacific&Oceania'], ['UM', 'Pacific&Oceania'], ['PF', 'Pacific&Oceania'],
  ['AQ', 'Antarctica'],
  ['RU', 'Asia-N'],
  ['IR', 'Asia-W'], ['TR', 'Asia-W'], ['AE', 'Asia-W'], ['SA', 'Asia-W'], ['IQ', 'Asia-W'], ['SY', 'Asia-W'],
  ['LB', 'Asia-W'], ['JO', 'Asia-W'], ['IL', 'Asia-W'], ['PS', 'Asia-W'], ['KW', 'Asia-W'], ['QA', 'Asia-W'],
  ['BH', 'Asia-W'], ['OM', 'Asia-W'], ['YE', 'Asia-W'], ['GE', 'Asia-W'], ['AM', 'Asia-W'], ['AZ', 'Asia-W'],
  ['CY', 'Asia-W'],
  ['AF', 'Central Asia'], ['UZ', 'Central Asia'], ['KZ', 'Central Asia'], ['KG', 'Central Asia'],
  ['TJ', 'Central Asia'], ['TM', 'Central Asia']
])

const getRegionLabel = (location?: string): string => {
  if (!location) return t('pages.nodes.regions.Other Region')
  const key = REGION_MAPPING.get(location.toUpperCase()) ?? 'Other Region'
  const translated = t(`pages.nodes.regions.${key}`)
  return translated !== `pages.nodes.regions.${key}` ? translated : key
}

// ============================================================
// Helpers
// ============================================================
const isOffline = (r: RouterMetadata): boolean => {
  if (!r.metric?.timestamp) return true
  return r.metric.timestamp / 1000 < Date.now() / 1000 - 15 * 60
}

const formatUptime = (s: number): string => {
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  return `${d}d ${h}h`
}

const formatHeartbeat = (ts: number): string => {
  const delta = Math.max(0, Math.floor(Date.now() / 1000 - ts / 1000))
  if (delta < 60) return `${delta}${t('pages.health.timeAgo.seconds')}`
  if (delta < 3600) return `${Math.floor(delta / 60)}${t('pages.health.timeAgo.minutes')}`
  if (delta < 86400) return `${Math.floor(delta / 3600)}${t('pages.health.timeAgo.hours')}`
  return `${Math.floor(delta / 86400)}${t('pages.health.timeAgo.days')}`
}

const parseLoadAvg = (avg?: string): string[] => {
  if (!avg) return ['-', '-', '-']
  const parts = avg.trim().split(/\s+/)
  return [parts[0] || '-', parts[1] || '-', parts[2] || '-']
}

const getBirdInfo = (rs?: string): string => {
  if (!rs) return t('pages.health.na')
  const lines = rs.split('\n')
  for (const l of lines) if (l.includes('BIRD')) return l.trim()
  return lines[0]?.trim() || t('pages.health.na')
}

const getAgentVer = (v?: string): string => {
  if (!v) return t('pages.health.na')
  const m = v.match(/\/([0-9.]+)/)
  return m ? m[1] : t('pages.health.na')
}

// ============================================================
// Load avg color / progress helpers
// ============================================================
const loadAvgColor = (val: string): string => {
  const n = parseFloat(val)
  if (isNaN(n)) return 'medium-emphasis'
  if (n >= 4) return 'error'
  if (n >= 1) return 'warning'
  return 'success'
}

// ============================================================
// Data
// ============================================================
const fetchRouters = async () => {
  loading.value = true
  try {
    const resp = await makeRequest(t, '/list/routers')
    if (resp.success && resp.response) {
      const data = resp.response as RoutersResponse
      if (data?.routers) {
        routers.value = data.routers.sort((a, b) => ('' + a.name).localeCompare(b.name))
      }
    }
  } catch (e) {
    console.error(e)
    showSnackbar(t('pages.health.loadFailed'), 'error')
  } finally {
    loading.value = false
  }
}

// ============================================================
// Summary
// ============================================================
const totalNodes = computed(() => routers.value.length)
const onlineCount = computed(() => routers.value.filter(r => !isOffline(r)).length)
const offlineCount = computed(() => totalNodes.value - onlineCount.value)
const totalTx = computed(() => routers.value.reduce((acc, r) => acc + (r.metric?.tx || 0), 0))
const totalRx = computed(() => routers.value.reduce((acc, r) => acc + (r.metric?.rx || 0), 0))

const filteredRouters = computed(() => {
  let result = routers.value
  if (statusFilter.value === 'online') {
    result = result.filter(r => !isOffline(r))
  } else if (statusFilter.value === 'offline') {
    result = result.filter(r => isOffline(r))
  }
  if (highlightNodeUuid.value) {
    result = result.filter(r => r.uuid === highlightNodeUuid.value)
  }
  return result
})

const clearNodeHighlight = () => {
  highlightNodeUuid.value = null
  router.replace({ path: '/health' })
}

// ============================================================
// Auth-gated expand
// ============================================================
const handleCardClick = (uuid: string) => {
  if (!loggedIn.value) {
    showSnackbar(t('pages.health.signInToView'), 'info')
    return
  }
  if (!isAdmin.value) {
    showSnackbar(t('pages.health.adminRequired'), 'warning')
    return
  }
  expandedUuid.value = expandedUuid.value === uuid ? null : uuid
}

watch(
  () => route.query.node,
  (node) => {
    highlightNodeUuid.value = (typeof node === 'string' && node) ? node : null
  }
)

onMounted(() => {
  registerPageTitle(t('pages.health.pageTitle'))
  highlightNodeUuid.value = (typeof route.query.node === 'string' && route.query.node) ? route.query.node : null
  fetchRouters()
})
</script>

<template>
  <div class="health-page">
    <!-- Header -->
    <div class="page-header">
      <h1 class="text-h4 font-weight-bold d-flex align-center justify-center ga-3 mb-1">
        <v-icon size="32" color="primary">mdi-heart-pulse</v-icon>
        {{ t('pages.health.title') }}
      </h1>
      <p class="text-body-1 text-medium-emphasis">{{ t('pages.health.subtitle') }}</p>
    </div>

    <!-- Overview KPI Strip -->
    <div v-if="!loading || routers.length > 0" class="health-kpi-grid mb-6">
      <div class="health-kpi-card">
        <div class="kpi-icon kpi-icon--primary">
          <v-icon size="20" color="primary">mdi-server-network</v-icon>
        </div>
        <div class="kpi-body">
          <div class="kpi-label">{{ t('pages.nodes.totalRouters') }}</div>
          <div class="kpi-value">{{ totalNodes }}</div>
        </div>
      </div>
      <div class="health-kpi-card">
        <div class="kpi-icon kpi-icon--success">
          <v-icon size="20" color="success">mdi-check-circle-outline</v-icon>
        </div>
        <div class="kpi-body">
          <div class="kpi-label">{{ t('pages.health.online') }}</div>
          <div class="kpi-value text-success">{{ onlineCount }}</div>
        </div>
      </div>
      <div class="health-kpi-card">
        <div class="kpi-icon" :class="offlineCount > 0 ? 'kpi-icon--error' : 'kpi-icon--neutral'">
          <v-icon size="20" :color="offlineCount > 0 ? 'error' : 'medium-emphasis'">mdi-alert-circle-outline</v-icon>
        </div>
        <div class="kpi-body">
          <div class="kpi-label">{{ t('pages.health.offline') }}</div>
          <div class="kpi-value" :class="{ 'text-error': offlineCount > 0 }">{{ offlineCount }}</div>
        </div>
      </div>
      <div class="health-kpi-card">
        <div class="kpi-icon kpi-icon--secondary">
          <v-icon size="20" color="secondary">mdi-swap-vertical</v-icon>
        </div>
        <div class="kpi-body">
          <div class="kpi-label">{{ t('pages.health.totalBandwidth') }}</div>
          <div class="kpi-value kpi-value--bw font-mono">
            <span>↑ {{ formatBytes(totalTx) }}</span>
            <span class="kpi-bw-rx">↓ {{ formatBytes(totalRx) }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- MD3 Status Filter Bar & Refresh -->
    <div class="health-toolbar mb-6" v-if="!loading || routers.length > 0">
      <div class="status-filter-bar">
        <v-chip
          rounded="pill"
          :variant="statusFilter === 'all' ? 'flat' : 'outlined'"
          :color="statusFilter === 'all' ? 'secondary-container' : 'outline'"
          :class="statusFilter === 'all' ? 'md3-filter-chip--active' : 'md3-filter-chip'"
          @click="statusFilter = 'all'"
        >
          <v-icon v-if="statusFilter === 'all'" start size="15">mdi-check</v-icon>
          {{ t('pages.health.all') }} ({{ totalNodes }})
        </v-chip>
        <v-chip
          rounded="pill"
          :variant="statusFilter === 'online' ? 'flat' : 'outlined'"
          :color="statusFilter === 'online' ? 'success-container' : 'outline'"
          :class="statusFilter === 'online' ? 'md3-filter-chip--success' : 'md3-filter-chip'"
          @click="statusFilter = 'online'"
        >
          <v-icon v-if="statusFilter === 'online'" start size="15">mdi-check</v-icon>
          {{ t('pages.health.online') }} ({{ onlineCount }})
        </v-chip>
        <v-chip
          rounded="pill"
          :variant="statusFilter === 'offline' ? 'flat' : 'outlined'"
          :color="statusFilter === 'offline' ? 'error-container' : 'outline'"
          :class="statusFilter === 'offline' ? 'md3-filter-chip--error' : 'md3-filter-chip'"
          @click="statusFilter = 'offline'"
        >
          <v-icon v-if="statusFilter === 'offline'" start size="15">mdi-check</v-icon>
          {{ t('pages.health.offline') }} ({{ offlineCount }})
        </v-chip>
      </div>

      <v-btn
        variant="tonal"
        color="primary"
        rounded="pill"
        size="small"
        prepend-icon="mdi-refresh"
        :loading="loading && routers.length > 0"
        @click="fetchRouters"
      >
        {{ t('pages.lg.refresh') }}
      </v-btn>
    </div>

    <!-- Highlight clear hint -->
    <div v-if="highlightNodeUuid" class="d-flex justify-center align-center ga-2 mb-4">
      <v-chip size="small" variant="tonal" color="primary" rounded="pill" closable @click:close="clearNodeHighlight()">
        {{ t('pages.health.viewingSpecificNode') }}
      </v-chip>
    </div>

    <!-- Loading -->
    <div v-if="loading && routers.length === 0" class="d-flex justify-center align-center py-16">
      <v-progress-circular indeterminate color="primary" size="44" width="4" />
    </div>

    <!-- Empty -->
    <div v-else-if="filteredRouters.length === 0" class="empty-state">
      <v-icon size="64" class="mb-4" :color="statusFilter !== 'all' ? 'warning' : 'medium-emphasis'">
        {{ statusFilter !== 'all' ? 'mdi-filter-remove' : 'mdi-lan-disconnect' }}
      </v-icon>
      <p class="text-h6 text-medium-emphasis">
        {{ statusFilter === 'online' ? t('pages.health.noOnlineNodes') : statusFilter === 'offline' ? t('pages.health.noOfflineNodes') : t('pages.health.noNodesAvailable') }}
      </p>
    </div>

    <!-- Card grid with transition -->
    <TransitionGroup v-else name="card-list" tag="div" class="health-grid">
      <div
        v-for="r in filteredRouters"
        :key="r.uuid"
        class="health-card"
        :class="{ 'card-offline': isOffline(r) }"
      >
        <!-- Card Header -->
        <div class="card-header" @click="handleCardClick(r.uuid)">
          <div class="node-info">
            <RouterLocationAvatar
              :router="r"
              :hide-peering-dot="true"
              class="node-avatar"
            />
            <div class="node-title">
              <h3 class="node-name">{{ r.name }}</h3>
              <div class="status-indicator" :class="isOffline(r) ? 'error' : 'success'">
                <span class="pulse-dot" :class="isOffline(r) ? 'pulse-dot--error' : 'pulse-dot--success'" />
                <span class="status-text">{{ isOffline(r) ? t('pages.health.statusOffline') : t('pages.health.statusOnline') }}</span>
                <span class="status-sep">·</span>
                <span class="status-uptime">{{ r.metric ? formatUptime(r.metric.uptime) : '-' }}</span>
              </div>
            </div>
          </div>
          <v-chip size="x-small" variant="tonal" color="secondary" rounded="pill" class="flex-shrink-0">
            {{ getRegionLabel(r.location) }}
          </v-chip>
        </div>

        <!-- Recessed Metric Tiles (replaces 3 harsh dividers) -->
        <div class="metric-tiles" @click="handleCardClick(r.uuid)">
          <div class="metric-tile">
            <div class="metric-tile-label">
              <v-icon size="13" class="mr-1">mdi-pulse</v-icon>
              {{ t('pages.health.heartbeat') }}
            </div>
            <div
              class="metric-tile-value font-mono"
              :class="isOffline(r) || !r.metric ? 'text-error' : ''"
            >
              {{ r.metric ? formatHeartbeat(r.metric.timestamp) : '-' }}
            </div>
          </div>

          <div class="metric-tile">
            <div class="metric-tile-label">
              <v-icon size="13" class="mr-1">mdi-gauge</v-icon>
              {{ t('pages.health.load') }}
            </div>
            <div class="metric-tile-value load-inline">
              <template v-for="(val, idx) in parseLoadAvg(r.metric?.loadAvg)" :key="idx">
                <span class="load-val" :class="`text-${loadAvgColor(val)}`">{{ val }}</span>
                <span v-if="idx < 2" class="load-sep">/</span>
              </template>
            </div>
          </div>

          <div class="metric-tile metric-tile--full">
            <div class="metric-tile-label">
              <v-icon size="13" class="mr-1">mdi-swap-vertical</v-icon>
              {{ t('pages.health.network') }}
            </div>
            <div class="net-inline">
              <span class="net-dir">
                <v-icon size="14" color="primary">mdi-arrow-up</v-icon>
                <span class="net-val font-mono">{{ r.metric ? formatBytes(r.metric.tx) : '-' }}</span>
              </span>
              <span class="net-dir">
                <v-icon size="14" color="secondary">mdi-arrow-down</v-icon>
                <span class="net-val font-mono">{{ r.metric ? formatBytes(r.metric.rx) : '-' }}</span>
              </span>
            </div>
          </div>
        </div>

        <!-- Diagnostics toggle -->
        <div class="diagnostics-toggle" @click="handleCardClick(r.uuid)">
          <span class="diag-toggle-text">
            {{ expandedUuid === r.uuid ? t('pages.health.hideDiagnostics') : t('pages.health.diagnostics') }}
          </span>
          <v-icon
            size="16"
            class="diag-toggle-icon"
            :class="{ expanded: expandedUuid === r.uuid }"
          >mdi-chevron-down</v-icon>
        </div>

        <!-- Expanded Diagnostics Panel -->
        <v-expand-transition>
          <div v-if="expandedUuid === r.uuid && r.metric">
            <div class="diagnostics-panel">
              <div class="diag-grid">
                <div class="diag-item">
                  <div class="diag-label">{{ t('pages.health.kernel') }}</div>
                  <div class="diag-value font-mono">{{ r.metric.kernel }}</div>
                </div>
                <div class="diag-item">
                  <div class="diag-label">{{ t('pages.health.bird') }}</div>
                  <div class="diag-value font-mono">{{ getBirdInfo(r.metric.rs) }}</div>
                </div>
                <div class="diag-item">
                  <div class="diag-label">{{ t('pages.health.agent') }}</div>
                  <div class="diag-value font-mono">{{ getAgentVer(r.metric.version) }}</div>
                </div>
                <div class="diag-item">
                  <div class="diag-label">{{ t('pages.health.tcpUdp') }}</div>
                  <div class="diag-value font-mono">{{ r.metric.tcp }} / {{ r.metric.udp }}</div>
                </div>
                <div class="diag-item diag-full">
                  <div class="diag-label">{{ t('pages.health.version') }}</div>
                  <div class="diag-value font-mono">{{ r.metric.version }}</div>
                </div>
              </div>
            </div>
          </div>
        </v-expand-transition>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
/* ============================================================
   Page Layout
   ============================================================ */
.health-page {
  margin: 0 auto;
  padding: 24px;
  max-width: 1200px;
}

.page-header {
  text-align: center;
  margin: 16px auto 32px;
}

/* ============================================================
   Overview KPI Strip
   ============================================================ */
.health-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.health-kpi-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  border-radius: 20px;
  background-color: rgb(var(--v-theme-surface-container-low));
  border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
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

.kpi-icon--primary { background-color: rgb(var(--v-theme-primary-container)); }
.kpi-icon--success { background-color: rgb(var(--v-theme-success-container)); }
.kpi-icon--error { background-color: rgb(var(--v-theme-error-container)); }
.kpi-icon--secondary { background-color: rgb(var(--v-theme-secondary-container)); }
.kpi-icon--neutral { background-color: rgb(var(--v-theme-surface-container-high)); }

.kpi-body {
  min-width: 0;
  flex: 1;
}

.kpi-label {
  font-size: 11.5px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface-variant));
  line-height: 1.3;
}

.kpi-value {
  font-size: 1.45rem;
  font-weight: 700;
  line-height: 1.2;
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
  color: rgb(var(--v-theme-on-surface));
}

.kpi-value--bw {
  display: flex;
  flex-direction: column;
  font-size: 0.86rem;
  font-weight: 600;
  line-height: 1.35;
}

.kpi-bw-rx {
  color: rgb(var(--v-theme-on-surface-variant));
}

/* ============================================================
   Toolbar & Card Grid
   ============================================================ */
.health-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.status-filter-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.health-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
  gap: 18px;
  margin-bottom: 40px;
  align-items: start;
}

/* Card grid — MD3 list transitions */
.card-list-enter-active {
  transition: all 0.28s var(--md-ease-decelerate, cubic-bezier(0.05, 0.7, 0.1, 1.0));
}

.card-list-leave-active {
  transition: all 0.18s var(--md-ease-accelerate, cubic-bezier(0.3, 0, 0.8, 0.15));
  position: absolute;
}

.card-list-enter-from {
  opacity: 0;
  transform: translateY(20px);
}

.card-list-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.card-list-move {
  transition: transform 0.28s var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1));
}

.md3-filter-chip {
  color: rgb(var(--v-theme-on-surface-variant)) !important;
  border-color: rgba(var(--v-theme-outline), 0.45) !important;
  cursor: pointer;
}
.md3-filter-chip--active {
  color: rgb(var(--v-theme-on-secondary-container)) !important;
  font-weight: 600;
  cursor: pointer;
}
.md3-filter-chip--success {
  color: rgb(var(--v-theme-on-success-container)) !important;
  font-weight: 600;
  cursor: pointer;
}
.md3-filter-chip--error {
  color: rgb(var(--v-theme-on-error-container)) !important;
  font-weight: 600;
  cursor: pointer;
}

/* ============================================================
   Pure MD3 Tonal Card
   ============================================================ */
.health-card {
  background-color: rgb(var(--v-theme-surface-container-low));
  border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
  border-radius: 24px;
  padding: 20px;
  transition:
    background-color var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
    border-color var(--md-duration-short, 180ms) ease,
    transform var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1));
  position: relative;
}

.health-card:hover {
  border-color: rgba(var(--v-theme-primary), 0.52);
  transform: translateY(-2px);
}

.card-offline {
  background-color: rgba(var(--v-theme-error-container), 0.18);
  border-color: rgba(var(--v-theme-error), 0.36);
}

.card-offline:hover {
  background-color: rgba(var(--v-theme-error-container), 0.26);
  border-color: rgba(var(--v-theme-error), 0.65);
}

/* ============================================================
   Card Header & Live Pulsing Dot
   ============================================================ */
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
  margin-bottom: 16px;
}

.node-info {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1;
  min-width: 0;
}

.node-avatar {
  flex-shrink: 0;
}

.node-title {
  flex: 1;
  min-width: 0;
}

.node-name {
  margin: 0 0 4px 0;
  font-size: 16.5px;
  font-weight: 650;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.3;
  word-break: break-word;
}

.status-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
}

.status-indicator.success { color: rgb(var(--v-theme-success)); }
.status-indicator.error   { color: rgb(var(--v-theme-error)); }

.pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  position: relative;
}

.pulse-dot--success {
  background-color: rgb(var(--v-theme-success));
  box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0.55);
  animation: healthPulse 2.4s ease-out infinite;
}

.pulse-dot--error {
  background-color: rgb(var(--v-theme-error));
}

@keyframes healthPulse {
  0% { box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0.5); }
  70% { box-shadow: 0 0 0 6px rgba(var(--v-theme-success), 0); }
  100% { box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0); }
}

.status-text {
  font-weight: 600;
}

.status-sep {
  opacity: 0.4;
}

.status-uptime {
  color: rgb(var(--v-theme-on-surface-variant));
  font-weight: 400;
}

/* ============================================================
   Recessed Metric Tiles
   ============================================================ */
.metric-tiles {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  cursor: pointer;
}

.metric-tile {
  padding: 11px 13px;
  border-radius: 14px;
  background-color: rgb(var(--v-theme-surface-container));
  min-width: 0;
}

.metric-tile--full {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.metric-tile-label {
  display: flex;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface-variant));
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 4px;
}

.metric-tile--full .metric-tile-label {
  margin-bottom: 0;
}

.metric-tile-value {
  font-size: 13.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.load-inline {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.load-val {
  font-size: 13.5px;
  font-weight: 650;
  font-family: var(--md-mono-font, 'Roboto Mono', monospace);
}

.load-val.text-success            { color: rgb(var(--v-theme-success)); }
.load-val.text-warning            { color: rgb(var(--v-theme-warning)); }
.load-val.text-error              { color: rgb(var(--v-theme-error)); }
.load-val.text-medium-emphasis    { color: rgb(var(--v-theme-on-surface-variant)); }

.load-sep {
  color: rgb(var(--v-theme-on-surface-variant));
  opacity: 0.35;
}

.net-inline {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.net-dir {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.net-val {
  font-size: 13px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

/* ============================================================
   Diagnostics Toggle & Panel
   ============================================================ */
.diagnostics-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 14px;
  margin-top: 12px;
  border-radius: 9999px;
  background-color: rgb(var(--v-theme-surface-container-high));
  cursor: pointer;
  transition: background-color 0.2s cubic-bezier(0.2, 0, 0, 1);
  user-select: none;
}

.diagnostics-toggle:hover {
  background-color: rgb(var(--v-theme-secondary-container));
}

.diag-toggle-text {
  font-size: 12px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface-variant));
}

.diag-toggle-icon {
  color: rgb(var(--v-theme-on-surface-variant));
  transition: transform 0.24s var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1));
}

.diag-toggle-icon.expanded {
  transform: rotate(180deg);
}

.diagnostics-panel {
  margin-top: 10px;
  padding: 14px 16px;
  border-radius: 16px;
  background: rgb(var(--v-theme-surface-container-high));
}

.diag-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.diag-item {
  min-width: 0;
}

.diag-item.diag-full {
  grid-column: 1 / -1;
}

.diag-label {
  font-size: 10px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface-variant));
  text-transform: uppercase;
  letter-spacing: 0.03em;
  margin-bottom: 3px;
}

.diag-value {
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface));
  word-break: break-all;
}

/* ============================================================
   Utils & Responsive
   ============================================================ */
.font-mono {
  font-family: var(--md-mono-font, 'Roboto Mono', 'SF Mono', 'Fira Code', monospace);
  font-size: 0.88em;
}

.empty-state {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-height: 200px;
  margin: 60px 0;
}

@media (max-width: 960px) {
  .health-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 768px) {
  .health-page {
    padding: 12px 16px;
  }

  .health-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .health-card {
    padding: 16px;
  }
}

@media (max-width: 480px) {
  .health-page {
    padding: 8px 12px;
  }

  .health-kpi-grid {
    grid-template-columns: 1fr;
  }

  .diag-grid {
    grid-template-columns: 1fr;
  }
}
</style>

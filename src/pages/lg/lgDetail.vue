<!--
*******************************************************************
pages/lg/lgDetail.vue

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See LICENSE in the project root.
*******************************************************************
-->
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { registerPageTitle, showSnackbar } from '../../common/helper'
import { makeRequest, RouterMetadata } from '../../common/packetHandler'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'

const router = useRouter()
const route = useRoute()
const t = useI18n().t

const routerUuid = route.params.routerUuid as string
const protocolName = route.params.protocolName as string

// State
const initialLoading = ref(true)
const refreshing = ref(false)
const detail = ref<any>(null)
const routerInfo = ref<RouterMetadata | null>(null)
const routerName = ref('')

// Types
interface RichField {
  label: string
  value: string
  color?: string
  mono?: boolean
  copy?: boolean
}

interface RCSCounters {
  received: number
  rejected: number
  filtered: number
  ignored: number
  accepted: number
}

interface RouteChangeStats {
  import_updates?: RCSCounters
  import_withdraws?: RCSCounters
  export_updates?: RCSCounters
  export_withdraws?: RCSCounters
}

interface ChannelDisplay {
  name: string
  state: string
  stateColor: string
  imported: number
  exported: number
  preferred?: number
  table?: string
  preference?: number
  inputFilter?: string
  outputFilter?: string
  importLimit?: number
  bgpNextHop?: string
  routeChangeStats?: RouteChangeStats | null
}

const copyValue = async (val?: string) => {
  if (!val) return
  try {
    await navigator.clipboard.writeText(val)
    showSnackbar(t('pages.nodes.copied'), 'info')
  } catch { /* ignore */ }
}

// Fetch protocol detail
const fetchDetail = async (isInitial = false) => {
  if (!isInitial) refreshing.value = true
  try {
    const resp = await makeRequest(
      t,
      `/lg/protocols/${encodeURIComponent(protocolName)}?router=${encodeURIComponent(routerUuid)}`,
      undefined,
      true,
    )
    if (resp.success && resp.response) {
      detail.value = resp.response
    } else {
      showSnackbar(t('pages.lg.loadDetailFailed'), 'error')
    }
  } catch (e) {
    console.error(e)
    showSnackbar(t('pages.lg.loadDetailFailed'), 'error')
  } finally {
    if (!isInitial) refreshing.value = false
  }
}

// Fetch router metadata
const fetchRouterInfo = async () => {
  try {
    const resp = await makeRequest(t, '/list/routers', undefined, true)
    if (resp.success && resp.response) {
      const data = resp.response as { routers: RouterMetadata[] }
      const r = data.routers?.find((r) => r.uuid === routerUuid)
      if (r) {
        routerInfo.value = r
        routerName.value = r.name
      }
    }
  } catch (_) { /* ignore */ }
}

// State color
const getStateColor = (state: string): string => {
  const s = state?.toLowerCase() || ''
  if (s === 'up' || s === 'established') return 'success'
  if (s === 'down' || s === 'error') return 'error'
  if (s.includes('start') || s.includes('idle') || s.includes('connect') || s.includes('active')) return 'warning'
  return 'default'
}

const displayDetail = computed(() => {
  const data = detail.value
  const bgp = data?.bgp
  const asn = String(bgp?.neighbor_as ?? '')
  if (!data || !bgp || (data.name || protocolName).trim().toLowerCase() !== 'cowix_rs' || !/^\d*8964$/.test(asn)) return data

  const masked = asn.slice(0, -4) + '****'
  const asnReference = new RegExp('(?<!\\d)' + asn + '(?!\\d)', 'g')
  return {
    ...data,
    since: data.since?.replace(asnReference, masked),
    info: data.info?.replace(asnReference, masked),
    bgp: { ...bgp, neighbor_as: masked, last_error: bgp.last_error?.replace(asnReference, masked) },
  }
})
const detailJson = computed(() => JSON.stringify(displayDetail.value, null, 2))

// Format BGP-level info
const bgpFields = computed<RichField[]>(() => {
  const d = displayDetail.value
  if (!d) return []
  const bgp = d.bgp
  const fields: RichField[] = []

  if (d.name) fields.push({ label: t('pages.lg.name'), value: d.name, mono: true, copy: true })
  if (d.proto) fields.push({ label: t('pages.lg.protocol'), value: d.proto })
  if (d.state) fields.push({ label: t('pages.lg.state'), value: d.state, color: getStateColor(d.state) })
  if (d.since) fields.push({ label: t('pages.lg.since'), value: d.since, mono: true })
  if (d.info) fields.push({ label: t('pages.lg.info'), value: d.info })

  if (!bgp) return fields

  if (bgp.state) fields.push({ label: 'BGP State', value: bgp.state, color: getStateColor(bgp.state) })
  if (bgp.neighbor_address) fields.push({ label: 'Neighbor', value: bgp.neighbor_address, mono: true, copy: true })
  if (bgp.neighbor_as) fields.push({ label: 'Neighbor AS', value: `AS${bgp.neighbor_as}`, mono: true, copy: true })
  if (bgp.local_as) fields.push({ label: 'Local AS', value: `AS${bgp.local_as}`, mono: true })
  if (bgp.neighbor_id) fields.push({ label: 'Neighbor ID', value: bgp.neighbor_id, mono: true, copy: true })
  if (bgp.session) fields.push({ label: 'Session', value: bgp.session })
  if (bgp.source_address) fields.push({ label: 'Source', value: bgp.source_address, mono: true, copy: true })
  if (bgp.hold_timer) fields.push({ label: 'Hold Timer', value: bgp.hold_timer })
  if (bgp.keepalive_timer) fields.push({ label: 'Keepalive Timer', value: bgp.keepalive_timer })
  if (bgp.connect_delay) fields.push({ label: 'Connect Delay', value: bgp.connect_delay })
  if (bgp.last_error) fields.push({ label: 'Last Error', value: bgp.last_error, color: 'error' })
  if (bgp.hostname) fields.push({ label: 'Hostname', value: bgp.hostname, mono: true })

  return fields
})

// Channels
const channels = computed<ChannelDisplay[]>(() => {
  if (!detail.value?.channels) return []
  return detail.value.channels.map((ch: any) => ({
    name: ch.name?.toUpperCase() || '',
    state: ch.state || '',
    stateColor: getStateColor(ch.state || ''),
    imported: ch.imported || 0,
    exported: ch.exported || 0,
    preferred: ch.preferred,
    table: ch.table,
    preference: ch.preference,
    inputFilter: ch.input_filter,
    outputFilter: ch.output_filter,
    importLimit: ch.import_limit,
    bgpNextHop: ch.bgp_next_hop,
    routeChangeStats: ch.route_change_stats || null,
  }))
})

const goBack = () => {
  router.push('/lg')
}

onMounted(async () => {
  const token = localStorage.getItem('token')
  if (!token) {
    showSnackbar(t('pages.lg.authRequiredWarning'), 'warning')
    router.replace({ path: '/signin' })
    return
  }

  registerPageTitle(`${t('pages.lg.protocolDetail')} - ${protocolName}`)
  initialLoading.value = true
  try {
    await Promise.allSettled([fetchRouterInfo(), fetchDetail(true)])
  } finally {
    initialLoading.value = false
  }
})
</script>

<template>
  <div class="lg-detail-page">
    <v-container style="max-width: 980px" class="py-6">
      <!-- Top Action Bar -->
      <div class="d-flex align-center flex-wrap ga-2 mb-5">
        <v-btn variant="tonal" rounded="pill" size="small" prepend-icon="mdi-arrow-left" @click="goBack">
          {{ t('pages.lg.back') }}
        </v-btn>
        <v-spacer />
        <v-btn
          variant="tonal"
          color="primary"
          rounded="pill"
          size="small"
          prepend-icon="mdi-refresh"
          :loading="refreshing"
          :disabled="initialLoading"
          @click="fetchDetail(false)"
        >
          {{ t('pages.lg.refresh') }}
        </v-btn>
      </div>

      <!-- Loading -->
      <div v-if="initialLoading" class="d-flex justify-center align-center py-16">
        <v-progress-circular indeterminate color="primary" size="42" width="4" />
      </div>

      <div v-else-if="detail" class="md3-fade-up">
        <!-- Hero Card -->
        <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-5">
          <v-card-text class="pa-5 d-flex align-center flex-wrap ga-4">
            <router-location-avatar
              v-if="routerInfo"
              :router="routerInfo"
              size="large"
              :hide-peering-dot="true"
            />
            <v-avatar v-else size="48" color="primary-container">
              <v-icon color="primary">mdi-lan</v-icon>
            </v-avatar>
            <div class="flex-grow-1 min-w-0">
              <div class="d-flex align-center flex-wrap ga-2">
                <h1
                  class="text-h5 font-weight-bold font-mono copy-inline"
                  @click="copyValue(protocolName)"
                >
                  {{ protocolName }}
                  <v-icon size="15" class="copy-inline-icon">mdi-content-copy</v-icon>
                </h1>
                <v-chip
                  v-if="detail?.state"
                  :color="getStateColor(detail.state)"
                  size="small"
                  variant="tonal"
                  rounded="pill"
                  class="font-weight-semibold"
                >
                  {{ detail.state }}
                </v-chip>
              </div>
              <div class="text-body-2 text-medium-emphasis mt-1">
                {{ routerName || routerUuid }} · {{ t('pages.lg.protocolDetail') }}
              </div>
            </div>
          </v-card-text>
        </v-card>

        <!-- BGP Info Card -->
        <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-5">
          <v-card-title class="d-flex align-center ga-2 pa-5 pb-3">
            <v-icon color="primary">mdi-information-outline</v-icon>
            <span class="text-body-1 font-weight-semibold">BGP {{ t('pages.lg.protocolDetail') }}</span>
          </v-card-title>
          <v-card-text class="pa-5 pt-2">
            <div class="field-grid">
              <div
                v-for="field in bgpFields"
                :key="field.label"
                class="field-cell"
                :class="{ 'field-cell--copyable': field.copy }"
                @click="field.copy && copyValue(field.value)"
              >
                <div class="field-label">{{ field.label }}</div>
                <div v-if="field.color" class="mt-1">
                  <v-chip :color="field.color" size="small" variant="tonal" rounded="pill" class="font-weight-medium">
                    {{ field.value }}
                  </v-chip>
                </div>
                <div v-else class="field-value mt-1" :class="{ 'font-mono': field.mono }">
                  <span>{{ field.value }}</span>
                  <v-icon v-if="field.copy" size="13" class="copy-hint ml-1">mdi-content-copy</v-icon>
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>

        <!-- Channel Cards -->
        <v-card v-for="ch in channels" :key="ch.name" rounded="xl" elevation="0" color="surface-container-low" class="detail-card mb-5">
          <v-card-title class="d-flex align-center flex-wrap ga-2 pa-5 pb-3">
            <v-icon :color="ch.state?.toLowerCase() === 'up' ? 'success' : 'error'">
              {{ ch.state?.toLowerCase() === 'up' ? 'mdi-check-circle' : 'mdi-close-circle' }}
            </v-icon>
            <span class="text-body-1 font-weight-semibold">Channel {{ ch.name }}</span>
            <v-chip :color="ch.stateColor" size="x-small" variant="tonal" rounded="pill" class="font-weight-semibold">
              {{ ch.state }}
            </v-chip>
            <v-spacer />
            <div class="d-flex flex-wrap ga-2">
              <v-chip v-if="ch.preference != null" size="x-small" variant="tonal" rounded="pill">
                {{ t('pages.lg.detailPreference') }}: {{ ch.preference }}
              </v-chip>
              <v-chip v-if="ch.importLimit != null" size="x-small" variant="tonal" rounded="pill">
                {{ t('pages.lg.detailImportLimit') }}: {{ ch.importLimit.toLocaleString() }}
              </v-chip>
            </div>
          </v-card-title>
          <v-card-text class="pa-5 pt-2">
            <!-- Route Counters -->
            <div class="channel-kpi-grid mb-4">
              <div class="channel-kpi">
                <div class="field-label">{{ t('pages.lg.detailImported') }}</div>
                <div class="channel-kpi-val text-success">{{ ch.imported.toLocaleString() }}</div>
              </div>
              <div class="channel-kpi">
                <div class="field-label">{{ t('pages.lg.detailExported') }}</div>
                <div class="channel-kpi-val text-primary">{{ ch.exported.toLocaleString() }}</div>
              </div>
              <div class="channel-kpi">
                <div class="field-label">{{ t('pages.lg.detailPreferred') }}</div>
                <div class="channel-kpi-val">{{ ch.preferred?.toLocaleString() ?? '-' }}</div>
              </div>
            </div>

            <!-- Filters & Next Hop -->
            <div class="field-grid mb-4">
              <div class="field-cell">
                <div class="field-label">{{ t('pages.lg.detailTable') }}</div>
                <div class="field-value font-mono mt-1">{{ ch.table || '-' }}</div>
              </div>
              <div class="field-cell">
                <div class="field-label">{{ t('pages.lg.detailInputFilter') }}</div>
                <div class="field-value font-mono mt-1">{{ ch.inputFilter || '-' }}</div>
              </div>
              <div class="field-cell">
                <div class="field-label">{{ t('pages.lg.detailOutputFilter') }}</div>
                <div class="field-value font-mono mt-1">{{ ch.outputFilter || '-' }}</div>
              </div>
              <div
                v-if="ch.bgpNextHop"
                class="field-cell field-cell--copyable"
                @click="copyValue(ch.bgpNextHop)"
              >
                <div class="field-label">{{ t('pages.lg.bgpNextHop') }}</div>
                <div class="field-value font-mono mt-1">
                  <span>{{ ch.bgpNextHop }}</span>
                  <v-icon size="13" class="copy-hint ml-1">mdi-content-copy</v-icon>
                </div>
              </div>
            </div>

            <!-- Route Change Stats -->
            <div v-if="ch.routeChangeStats" class="mt-2">
              <div class="field-label mb-2">{{ t('pages.lg.routeChangeStats') }}</div>
              <div class="rcs-table font-mono">
                <div class="rcs-row rcs-header">
                  <span class="rcs-cell rcs-label"></span>
                  <span class="rcs-cell">{{ t('pages.lg.detailReceived') }}</span>
                  <span class="rcs-cell">{{ t('pages.lg.detailRejected') }}</span>
                  <span class="rcs-cell">{{ t('pages.lg.detailFiltered') }}</span>
                  <span class="rcs-cell">{{ t('pages.lg.detailIgnored') }}</span>
                  <span class="rcs-cell">{{ t('pages.lg.detailAccepted') }}</span>
                </div>
                <div v-for="dir in ['Import', 'Export']" :key="dir">
                  <template v-for="act in ['updates', 'withdraws']" :key="`${dir}-${act}`">
                    <div
                      v-if="ch.routeChangeStats?.[`${dir.toLowerCase()}_${act}` as keyof RouteChangeStats]"
                      class="rcs-row rcs-body-row"
                    >
                      <span class="rcs-cell rcs-label">{{ dir }} {{ act }}</span>
                      <span v-for="col in ['received','rejected','filtered','ignored','accepted']" :key="col" class="rcs-cell">
                        {{ (ch.routeChangeStats![`${dir.toLowerCase()}_${act}` as keyof RouteChangeStats] as any)?.[col] ?? '-' }}
                      </span>
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>

        <!-- Raw Data -->
        <v-card rounded="xl" elevation="0" color="surface-container-low" class="detail-card">
          <v-card-title class="d-flex align-center ga-2 pa-5 pb-3">
            <v-icon color="primary">mdi-code-json</v-icon>
            <span class="text-body-1 font-weight-semibold">{{ t(displayDetail === detail ? 'pages.lg.rawData' : 'pages.lg.maskedData') }}</span>
            <v-spacer />
            <v-btn
              size="x-small"
              variant="tonal"
              rounded="pill"
              prepend-icon="mdi-content-copy"
              @click="copyValue(detailJson)"
            >
              {{ t('pages.lg.copyJson') }}
            </v-btn>
          </v-card-title>
          <v-card-text class="pa-5 pt-2">
            <pre class="detail-pre">{{ detailJson }}</pre>
          </v-card-text>
        </v-card>
      </div>

      <!-- No data -->
      <v-card v-else rounded="xl" elevation="0" color="surface-container-low" class="detail-card text-center pa-12 text-medium-emphasis">
        <v-icon size="56" class="mb-3 opacity-60">mdi-lan-disconnect</v-icon>
        <p class="text-h6">{{ t('pages.lg.noDetail') }}</p>
      </v-card>
    </v-container>
  </div>
</template>

<style scoped>
.lg-detail-page {
  min-height: 100vh;
}

.detail-card {
  border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
}

.min-w-0 {
  min-width: 0;
}

.copy-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.copy-inline-icon {
  opacity: 0.45;
  transition: opacity 0.15s ease;
}

.copy-inline:hover .copy-inline-icon {
  opacity: 0.9;
}

/* Field Grid */
.field-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}

.field-cell {
  padding: 10px 14px;
  border-radius: 14px;
  background: rgb(var(--v-theme-surface-container));
  min-width: 0;
}

.field-cell--copyable {
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.field-cell--copyable:hover {
  background: rgb(var(--v-theme-surface-container-high));
}

.field-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: rgb(var(--v-theme-on-surface-variant));
}

.field-value {
  font-size: 13.5px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
  word-break: break-all;
  display: flex;
  align-items: center;
}

.copy-hint {
  opacity: 0.35;
  transition: opacity 0.15s ease;
  flex-shrink: 0;
}

.field-cell--copyable:hover .copy-hint {
  opacity: 0.85;
}

/* Channel KPIs */
.channel-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.channel-kpi {
  padding: 14px 16px;
  border-radius: 16px;
  background: rgb(var(--v-theme-surface-container-high));
}

.channel-kpi-val {
  font-size: 1.4rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  margin-top: 4px;
}

.detail-pre {
  background: rgb(var(--v-theme-surface-container));
  border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
  border-radius: 16px;
  padding: 16px;
  font-size: 12.5px;
  line-height: 1.55;
  max-height: 460px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--md-mono-font, 'Roboto Mono', monospace);
}

.font-mono {
  font-family: var(--md-mono-font, 'Roboto Mono', monospace);
  font-size: 0.9em;
}

.rcs-table {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-x: auto;
}

.rcs-row {
  display: grid;
  grid-template-columns: 1.3fr repeat(5, 1fr);
  gap: 6px;
  padding: 7px 12px;
  border-radius: 10px;
}

.rcs-header {
  background: rgb(var(--v-theme-surface-container-high));
  font-weight: 600;
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.rcs-body-row {
  background: rgb(var(--v-theme-surface-container));
}

.rcs-cell {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 1.4;
}

.rcs-label {
  font-weight: 600;
}

@media (max-width: 600px) {
  .channel-kpi-grid {
    grid-template-columns: 1fr;
  }
}
</style>

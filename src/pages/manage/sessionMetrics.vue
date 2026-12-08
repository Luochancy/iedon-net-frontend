<!--
*******************************************************************
pages/manage/sessionMetrics.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-12.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { onMounted, onUnmounted, Ref, ref, computed, nextTick, watchEffect } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { VChart } from '../../components/EChartsLoader'
import { parseI18nContent } from '../../common/i18nContent'

import {
    loggedIn, formatDate, formatRelativeTime, themeName, isAdmin, formatBytes,
    registerPageTitle, deriveProbeStatuses, showSnackbar
} from '../../common/helper'
import type { ProbeStatusKey } from '../../common/helper'
import {
    makeRequest, SessionMetric, RouterMetadata, RoutersResponse, CurrentSessionMetadata,
    GetCurrentSessionResponse, RoutingPolicy, SessionStatus, BGPMetric
} from '../../common/packetHandler'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'
import { getLinkTypeDisplayLabel, resolveSessionLocalIps } from '../../common/linkType'
import config from '../../config'

//@ts-ignore
import markdown_it from 'markdown-it'
//@ts-ignore
import mila from 'markdown-it-link-attributes'

// Raw HTML passthrough stays off: the rendered result is fed to v-html and the
// project ships no sanitiser.
const md = new markdown_it()
md.use(mila, { attrs: { target: '_blank', rel: 'noopener noreferrer' } })

const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()

// =============================================================================
// STATE
// =============================================================================
type WorkbenchTab = 'charts' | 'config' | 'tables'

const loading = ref(true)
const refreshing = ref(false)
const sessionId = route.params.sessionId as string
const routerId = route.params.routerId as string

const sessionMetrics: Ref<SessionMetric | null> = ref(null)
const routerInfo: Ref<RouterMetadata | null> = ref(null)
const sessionMetadata: Ref<CurrentSessionMetadata | null> = ref(null)

const activeSectionTab = ref<WorkbenchTab>('charts')
const hasAutoSelectedTab = ref(false)

const cardRef = ref<HTMLElement>()
const rttChartSection = ref<HTMLElement>()
const bgpChartsSection = ref<HTMLElement>()
const interfaceChartSection = ref<HTMLElement>()

const countdownSeconds = ref(0)
let countdownInterval: number | null = null

const codeClickHandlers = new Map<HTMLElement, () => void>()

// Single dialog drives every destructive action instead of one dialog each.
const confirmOpen = ref(false)
const confirmAction = ref<(() => void) | null>(null)
const askConfirm = (action: () => void) => {
    confirmAction.value = action
    confirmOpen.value = true
}
const runConfirm = () => {
    confirmAction.value?.()
    confirmOpen.value = false
}

// =============================================================================
// DERIVED DATA
// =============================================================================
const isDark = computed(() => themeName.value === 'dark')

const BGP_TYPE_MATCHES = (type: string | undefined, family: 'ipv4' | 'ipv6') =>
    type === 'mpbgp' || type === family || type === ''

const getLatestMetrics = computed(() => {
    if (!sessionMetrics.value) return null

    let bgpData = null
    const sessions = sessionMetrics.value.bgp
    if (sessions && sessions.length > 0) {
        const pick = (family: 'ipv4' | 'ipv6') => sessions.find(s =>
            BGP_TYPE_MATCHES(s.type, family) &&
            ((s.routes?.[family]?.imported?.current ?? 0) > 0 || (s.routes?.[family]?.exported?.current ?? 0) > 0)
        )
        const v4 = pick('ipv4')
        const v6 = pick('ipv6')
        bgpData = {
            routes: {
                ipv4: {
                    imported: { current: v4?.routes?.ipv4?.imported?.current || 0 },
                    exported: { current: v4?.routes?.ipv4?.exported?.current || 0 },
                },
                ipv6: {
                    imported: { current: v6?.routes?.ipv6?.imported?.current || 0 },
                    exported: { current: v6?.routes?.ipv6?.exported?.current || 0 },
                },
            },
        }
    }

    return {
        bgp: bgpData,
        interface: sessionMetrics.value.interface || null,
        rtt: sessionMetrics.value.rtt || null,
    }
})

const rttDisplayValue = computed(() => {
    const v = getLatestMetrics.value?.rtt?.current
    if (v === undefined || v === null) return '—'
    if (v === -1) return t('pages.metrics.timeout')
    return String(v)
})

const rttIsTimeout = computed(() => rttDisplayValue.value === t('pages.metrics.timeout'))
const rttHasNumericValue = computed(() => !rttIsTimeout.value && rttDisplayValue.value !== '—')

const rttLossDisplayValue = computed(() => {
    const loss = getLatestMetrics.value?.rtt?.loss
    if (loss === undefined || loss === null) return '0.0'
    return (loss * 100).toFixed(1)
})

const countdownDisplay = computed(() => {
    const total = countdownSeconds.value
    if (total <= 0) return '00:00:00'
    const pad = (n: number) => n.toString().padStart(2, '0')
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
})

const sessionInfo = computed(() => {
    const data = sessionMetrics.value?.data
    if (!data || typeof data === 'string') return null
    const raw = data.info
    if (!raw) return null
    return { raw, parsed: md.render(raw) }
})

const hasData = (field: string, data: any) => {
    if (!data) return false
    const value = data[field]
    return value !== null && value !== undefined && value !== '' && value !== 0
}

const hasAnyInterfaceData = computed(() => {
    const iface = getLatestMetrics.value?.interface
    if (!iface) return false
    const basic = ['ipv4', 'ipv6', 'ipv6LinkLocal', 'mtu', 'status'].some(f => hasData(f, iface))
    const traffic = !!iface.traffic?.current && (iface.traffic.current[0] > 0 || iface.traffic.current[1] > 0)
    return basic || traffic
})

const hasAnyBgpData = computed(() => !!sessionMetrics.value?.bgp?.length)

const PROBE_STATUS_META: Record<ProbeStatusKey, { color: string; icon: string }> = {
    testedOk: { color: 'success', icon: 'mdi-check-circle-outline' },
    noRouting: { color: 'error', icon: 'mdi-close-circle-outline' },
    nat: { color: 'warning', icon: 'mdi-alert-outline' },
    notAvailable: { color: 'default', icon: 'mdi-help-circle-outline' },
}

const probeStatusDisplay = computed(() => {
    if (!sessionMetadata.value) return []
    return deriveProbeStatuses(sessionMetadata.value.probe || null).map(status => ({
        ...status,
        label: t(`pages.metrics.probeStatus.labels.${status.key}`),
        description: t(`pages.metrics.probeStatus.descriptions.${status.key}`),
        color: PROBE_STATUS_META[status.key].color,
        icon: PROBE_STATUS_META[status.key].icon,
    }))
})

const KNOWN_BGP_STATES = new Set([
    'Close', 'Established', 'Idle', 'Active', 'Connect',
    'Open', 'OpenSent', 'OpenConfirm', 'Error', 'No', 'Unknown',
])

const bgpStateOf = (info?: string) => {
    const word = (info || '').trim().split(/\s+/)[0].replace(/[^A-Za-z]+$/, '')
    return KNOWN_BGP_STATES.has(word) ? word : 'Unknown'
}

const bgpSummaryList = computed(() => {
    return (sessionMetrics.value?.bgp || []).map((s, idx) => {
        const name = s.name?.toLowerCase() || ''
        const family = name.includes('v4') ? 'IPv4' : name.includes('v6') ? 'IPv6' : s.name ? 'MP-BGP' : 'BGP'
        const established = !!s.info?.includes('Established')
        const stateKey = bgpStateOf(s.info)
        return {
            key: `${idx}-${s.name}`,
            name: s.name,
            family,
            established,
            label: t(`pages.metrics.bgpStatus['${stateKey}']`),
            tone: established ? 'success' : (s.info && s.info !== 'Unknown' ? 'error' : 'warning'),
        }
    })
})

const allBgpEstablished = computed(() =>
    bgpSummaryList.value.length > 0 && bgpSummaryList.value.every(s => s.established)
)

const anyBgpError = computed(() =>
    bgpSummaryList.value.some(s => !s.established)
)

// =============================================================================
// INFO FIELDS & PEER ADDRESSES
// =============================================================================
interface InfoField {
    label: string
    value: string
    copy?: string
    title?: string
    mono?: boolean
    full?: boolean
}

interface IpPairField {
    key: string
    label: string
    server: string
    user: string
}

const getRoutingPolicyName = (policy: RoutingPolicy) => ({
    [RoutingPolicy.FULL]: t('pages.peering.routingPolicyTypes.FULL'),
    [RoutingPolicy.TRANSIT]: t('pages.peering.routingPolicyTypes.TRANSIT'),
    [RoutingPolicy.PEER]: t('pages.peering.routingPolicyTypes.PEER'),
    [RoutingPolicy.DOWNSTREAM]: t('pages.peering.routingPolicyTypes.DOWNSTREAM'),
    [RoutingPolicy.UPSTREAM]: t('pages.peering.routingPolicyTypes.UPSTREAM'),
}[policy] || t('pages.metrics.unknown'))

const formatBgpExtensions = (extensions: string[]) => {
    if (!extensions || extensions.length === 0) return t('pages.metrics.none')
    return extensions.map(ext => {
        const key = `pages.peering.${ext}`
        const translated = t(key)
        return translated !== key ? translated : ext
    }).join(', ')
}

const sessionFields = computed<InfoField[]>(() => {
    const meta = sessionMetadata.value
    if (!meta) return []

    const metricsTimestamp = sessionMetrics.value?.timestamp
        ? new Date(sessionMetrics.value.timestamp * 1000).toISOString()
        : null

    const fields: InfoField[] = [
        { label: t('pages.metrics.sessionId'), value: sessionId, copy: sessionId, mono: true, full: true },
        { label: t('pages.manage.session.asn'), value: `AS${meta.asn}`, copy: `AS${meta.asn}`, mono: true },
        { label: t('pages.metrics.interaceType'), value: getLinkTypeDisplayLabel(t, meta.type, routerInfo.value, meta.data) },
        {
            label: t('pages.metrics.interfaceName'),
            value: meta.interface || t('pages.metrics.notAvailable'),
            copy: meta.interface || '',
            mono: true,
        },
    ]

    if (meta.mtu) fields.push({ label: t('pages.metrics.mtu'), value: String(meta.mtu), mono: true })
    fields.push({ label: t('pages.metrics.routingPolicy'), value: getRoutingPolicyName(meta.policy) })
    if (meta.extensions) {
        fields.push({ label: t('pages.metrics.bgpExtensions'), value: formatBgpExtensions(meta.extensions), full: true })
    }

    fields.push(
        {
            label: t('pages.metrics.createdAt'),
            value: formatRelativeTime(meta.createdAt, t),
            title: formatDate(meta.createdAt),
        },
        {
            label: t('pages.metrics.updatedAt'),
            value: formatRelativeTime(meta.updatedAt, t),
            title: formatDate(meta.updatedAt),
        },
        {
            label: t('pages.metrics.lastUpdated'),
            value: metricsTimestamp ? formatRelativeTime(metricsTimestamp, t) : t('pages.metrics.noData'),
            title: metricsTimestamp ? formatDate(metricsTimestamp) : '',
        },
    )

    return fields
})

const networkPairs = computed<IpPairField[]>(() => {
    const r = routerInfo.value
    const m = sessionMetadata.value
    const localIps = resolveSessionLocalIps(r, m?.type, m?.data)
    const pairs: IpPairField[] = []
    if (localIps.ipv4 || m?.ipv4) {
        pairs.push({ key: 'ipv4', label: t('pages.metrics.ipv4Address'), server: localIps.ipv4, user: m?.ipv4 || '' })
    }
    if (localIps.ipv6 || m?.ipv6) {
        pairs.push({ key: 'ipv6', label: t('pages.metrics.ipv6Address'), server: localIps.ipv6, user: m?.ipv6 || '' })
    }
    if (localIps.ipv6LinkLocal || m?.ipv6LinkLocal) {
        pairs.push({ key: 'ipv6ll', label: t('pages.metrics.ipv6LinkLocal'), server: localIps.ipv6LinkLocal, user: m?.ipv6LinkLocal || '' })
    }
    return pairs
})

const metricsUpdatedAgo = computed(() => {
    if (!sessionMetrics.value?.timestamp) return ''
    return formatRelativeTime(new Date(sessionMetrics.value.timestamp * 1000).toISOString(), t)
})

// =============================================================================
// CHARTS — Pure MD3 Harmonized Dual-Series ECharts
// =============================================================================
const chartInk = computed(() => (isDark.value ? '#b6c5ce' : '#4a565d'))
const chartSplitLine = computed(() => (isDark.value ? 'rgba(182, 197, 206, 0.12)' : 'rgba(65, 76, 82, 0.1)'))
const chartTooltipTheme = computed(() => ({
    backgroundColor: isDark.value ? '#1b262d' : '#ffffff',
    borderColor: isDark.value ? 'rgba(182, 197, 206, 0.22)' : 'rgba(65, 76, 82, 0.16)',
    borderWidth: 1,
    padding: [10, 14],
    textStyle: { color: isDark.value ? '#e2eef4' : '#181c1e', fontSize: 12 },
}))

const formatShortTimeAxis = (timestampsMs: number[]) => {
    if (timestampsMs.length === 0) return []
    const spanHours = (timestampsMs[timestampsMs.length - 1] - timestampsMs[0]) / 3600_000
    const pad = (n: number) => String(n).padStart(2, '0')
    return timestampsMs.map(ms => {
        const d = new Date(ms)
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
        if (spanHours > 24) return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${hm}`
        return hm
    })
}

const gradient = (from: string, to: string) => ({
    type: 'linear',
    x: 0, y: 0, x2: 0, y2: 1,
    colorStops: [{ offset: 0, color: from }, { offset: 1, color: to }],
})

const chartBase = computed(() => ({
    backgroundColor: 'transparent',
    textStyle: { color: chartInk.value },
    grid: { left: 10, right: 14, bottom: 8, top: 18, containLabel: true },
}))

// Combined dual-series BGP route charts (one per address family: IPv4 / IPv6)
const bgpFamilyCharts = computed(() => {
    const sessions = sessionMetrics.value?.bgp
    if (!sessions?.length) return []

    const families: Array<{
        family: 'ipv4' | 'ipv6'
        title: string
        inColor: string
        outColor: string
        inFade: string
        outFade: string
    }> = [
        {
            family: 'ipv4',
            title: t('pages.metrics.routesIPv4'),
            inColor: isDark.value ? '#6dd58c' : '#1b7a3d',
            outColor: isDark.value ? '#6cd2fa' : '#1a94bc',
            inFade: isDark.value ? 'rgba(109, 213, 140, 0.03)' : 'rgba(27, 122, 61, 0.03)',
            outFade: isDark.value ? 'rgba(108, 210, 250, 0.03)' : 'rgba(26, 148, 188, 0.03)',
        },
        {
            family: 'ipv6',
            title: t('pages.metrics.routesIPv6'),
            inColor: isDark.value ? '#f5c156' : '#c47f17',
            outColor: isDark.value ? '#ffb2b9' : '#c0616b',
            inFade: isDark.value ? 'rgba(245, 193, 86, 0.03)' : 'rgba(196, 127, 23, 0.03)',
            outFade: isDark.value ? 'rgba(255, 178, 185, 0.03)' : 'rgba(192, 97, 107, 0.03)',
        },
    ]

    return families.flatMap(spec => {
        const inSession = sessions.find(s =>
            BGP_TYPE_MATCHES(s.type, spec.family) && (s.routes?.[spec.family]?.imported?.metric?.length ?? 0) > 0
        )
        const outSession = sessions.find(s =>
            BGP_TYPE_MATCHES(s.type, spec.family) && (s.routes?.[spec.family]?.exported?.metric?.length ?? 0) > 0
        )
        const inMetric = inSession?.routes?.[spec.family]?.imported?.metric || []
        const outMetric = outSession?.routes?.[spec.family]?.exported?.metric || []
        if (!inMetric.length && !outMetric.length) return []

        // Merge timestamps cleanly into a sorted timeline
        const tsSet = new Set<number>()
        inMetric.forEach(([ts]: [number, number]) => tsSet.add(ts))
        outMetric.forEach(([ts]: [number, number]) => tsSet.add(ts))
        const sortedTs = Array.from(tsSet).sort((a, b) => a - b)

        const inMap = new Map(inMetric.map(([ts, v]: [number, number]) => [ts, v]))
        const outMap = new Map(outMetric.map(([ts, v]: [number, number]) => [ts, v]))
        const fullLabels = sortedTs.map(ts => new Date(ts * 1000).toLocaleString())
        const shortLabels = formatShortTimeAxis(sortedTs.map(ts => ts * 1000))

        const series: any[] = []
        if (inMetric.length) {
            series.push({
                name: t('pages.metrics.received'),
                type: 'line',
                smooth: true,
                showSymbol: false,
                connectNulls: true,
                lineStyle: { width: 2.4 },
                areaStyle: { opacity: 0.22, color: gradient(spec.inColor, spec.inFade) },
                itemStyle: { color: spec.inColor },
                data: sortedTs.map(ts => inMap.get(ts) ?? null),
            })
        }
        if (outMetric.length) {
            series.push({
                name: t('pages.metrics.advertised'),
                type: 'line',
                smooth: true,
                showSymbol: false,
                connectNulls: true,
                lineStyle: { width: 2.4 },
                areaStyle: { opacity: 0.16, color: gradient(spec.outColor, spec.outFade) },
                itemStyle: { color: spec.outColor },
                data: sortedTs.map(ts => outMap.get(ts) ?? null),
            })
        }

        const currentIn = inSession?.routes?.[spec.family]?.imported?.current ?? (inMetric.length ? inMetric[inMetric.length - 1][1] : 0)
        const currentOut = outSession?.routes?.[spec.family]?.exported?.current ?? (outMetric.length ? outMetric[outMetric.length - 1][1] : 0)

        return [{
            key: spec.family,
            title: spec.title,
            inColor: spec.inColor,
            outColor: spec.outColor,
            currentIn,
            currentOut,
            hasIn: inMetric.length > 0,
            hasOut: outMetric.length > 0,
            option: {
                ...chartBase.value,
                tooltip: {
                    trigger: 'axis',
                    axisPointer: { type: 'line' },
                    ...chartTooltipTheme.value,
                    formatter: (params: any) => {
                        if (!Array.isArray(params) || !params.length) return ''
                        const idx = params[0].dataIndex
                        let html = `<div style="font-weight:600;margin-bottom:4px;">${fullLabels[idx] || params[0].axisValue}</div>`
                        params.forEach((p: any) => {
                            const val = p.value == null ? '—' : new Intl.NumberFormat().format(p.value)
                            html += `<div style="margin-top:3px;">${p.marker} ${p.seriesName}: <strong>${val}</strong></div>`
                        })
                        return html
                    },
                },
                xAxis: {
                    type: 'category',
                    boundaryGap: false,
                    data: shortLabels,
                    axisLine: { lineStyle: { color: chartSplitLine.value } },
                    axisTick: { show: false },
                    axisLabel: { color: chartInk.value, fontSize: 11 },
                },
                yAxis: {
                    type: 'value',
                    scale: true,
                    splitNumber: 4,
                    axisLabel: { color: chartInk.value, fontSize: 11 },
                    splitLine: { lineStyle: { color: chartSplitLine.value, type: 'dashed' } },
                },
                series,
            },
        }]
    })
})

const hasInterfaceChart = computed(() => !!sessionMetrics.value?.interface?.traffic?.metric?.length)
const hasRttChart = computed(() => !!sessionMetrics.value?.rtt?.metric?.length)
const hasAnyCharts = computed(() => hasInterfaceChart.value || hasRttChart.value || bgpFamilyCharts.value.length > 0)

const rttStats = computed(() => {
    const metric = sessionMetrics.value?.rtt?.metric
    if (!metric?.length) return null
    const valid = metric.map(([, v]: [number, number]) => v).filter(v => v >= 0)
    if (!valid.length) return null
    const min = Math.min(...valid)
    const max = Math.max(...valid)
    const avg = valid.reduce((a, b) => a + b, 0) / valid.length
    return { min, avg, max }
})

const interfaceMetricsOption = computed(() => {
    const traffic = sessionMetrics.value?.interface?.traffic
    if (!traffic?.metric?.length) return {}

    const tsMs: number[] = []
    const fullLabels: string[] = []
    const txBytes: number[] = []
    const rxBytes: number[] = []
    traffic.metric.forEach(([ts, tx, rx]: [number, number, number]) => {
        tsMs.push(ts * 1000)
        fullLabels.push(new Date(ts * 1000).toLocaleString())
        txBytes.push(tx)
        rxBytes.push(-rx)
    })

    const txColor = isDark.value ? '#6cd2fa' : '#1a94bc'
    const rxColor = isDark.value ? '#ffb2b9' : '#c0616b'

    return {
        ...chartBase.value,
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'line' },
            ...chartTooltipTheme.value,
            formatter: (params: any) => {
                if (!Array.isArray(params) || !params.length) return ''
                const idx = params[0].dataIndex
                let html = `<div style="font-weight:600;margin-bottom:4px;">${fullLabels[idx] || params[0].axisValue}</div>`
                params.forEach((p: any) => {
                    html += `<div style="margin-top:3px;">${p.marker} ${p.seriesName}: <strong>${formatBytes(Math.abs(p.value))}/s</strong></div>`
                })
                return html
            },
        },
        xAxis: {
            type: 'category',
            boundaryGap: false,
            data: formatShortTimeAxis(tsMs),
            axisLine: { lineStyle: { color: chartSplitLine.value } },
            axisTick: { show: false },
            axisLabel: { color: chartInk.value, fontSize: 11 },
        },
        yAxis: {
            type: 'value',
            splitNumber: 5,
            axisLabel: {
                color: chartInk.value,
                fontSize: 11,
                formatter: (value: number) => {
                    const v = Math.abs(value)
                    if (v === 0) return '0'
                    if (v < 1024) return `${v.toFixed(0)}B/s`
                    if (v < 1024 ** 2) return `${(v / 1024).toFixed(0)}KB/s`
                    if (v < 1024 ** 3) return `${(v / 1024 ** 2).toFixed(1)}MB/s`
                    return `${(v / 1024 ** 3).toFixed(2)}GB/s`
                },
            },
            splitLine: { lineStyle: { color: chartSplitLine.value, type: 'dashed' } },
        },
        series: [
            {
                name: 'TX', type: 'line', smooth: true, showSymbol: false,
                lineStyle: { width: 2.2 },
                areaStyle: { opacity: 0.28, color: gradient(txColor, 'rgba(26, 148, 188, 0.02)') },
                data: txBytes,
                itemStyle: { color: txColor },
            },
            {
                name: 'RX', type: 'line', smooth: true, showSymbol: false,
                lineStyle: { width: 2.2 },
                areaStyle: { opacity: 0.28, color: gradient('rgba(192, 97, 107, 0.02)', rxColor) },
                data: rxBytes,
                itemStyle: { color: rxColor },
            },
        ],
    }
})

const rttMetricsOption = computed(() => {
    const metric = sessionMetrics.value?.rtt?.metric
    if (!metric?.length) return {}

    const tsMs = metric.map(([ts]: [number, number]) => ts * 1000)
    const fullLabels = tsMs.map(ms => new Date(ms).toLocaleString())
    // Map -1 timeouts to null so the line breaks cleanly instead of dipping negative
    const values = metric.map(([, v]: [number, number]) => (v < 0 ? null : v))
    const rttColor = isDark.value ? '#6cd2fa' : '#1a94bc'

    return {
        ...chartBase.value,
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'line' },
            ...chartTooltipTheme.value,
            formatter: (params: any) => {
                if (!Array.isArray(params) || !params.length) return ''
                const idx = params[0].dataIndex
                let html = `<div style="font-weight:600;margin-bottom:4px;">${fullLabels[idx] || params[0].axisValue}</div>`
                params.forEach((item: any) => {
                    const shown = item.value == null ? t('pages.metrics.timeout') : `${item.value} ms`
                    html += `<div style="margin-top:3px;">${item.marker} ${item.seriesName}: <strong>${shown}</strong></div>`
                })
                return html
            },
        },
        xAxis: {
            type: 'category',
            boundaryGap: false,
            data: formatShortTimeAxis(tsMs),
            axisLine: { lineStyle: { color: chartSplitLine.value } },
            axisTick: { show: false },
            axisLabel: { color: chartInk.value, fontSize: 11 },
        },
        yAxis: {
            type: 'value',
            scale: true,
            splitNumber: 4,
            axisLabel: {
                color: chartInk.value,
                fontSize: 11,
                formatter: (v: number) => `${v}ms`,
            },
            splitLine: { lineStyle: { color: chartSplitLine.value, type: 'dashed' } },
        },
        series: [{
            name: t('pages.metrics.rtt'),
            type: 'line',
            smooth: true,
            showSymbol: false,
            connectNulls: false,
            lineStyle: { width: 2.4 },
            areaStyle: { opacity: 0.24, color: gradient(rttColor, 'rgba(26, 148, 188, 0.02)') },
            data: values,
            itemStyle: { color: rttColor },
        }],
    }
})

// =============================================================================
// TABLES
// =============================================================================
const interfaceHeaders = computed(() => {
    const all = [
        { title: t('pages.metrics.interfaceIPv4'), key: 'ipv4' },
        { title: t('pages.metrics.interfaceIPv6'), key: 'ipv6' },
        { title: t('pages.metrics.interfaceIPv6LinkLocal'), key: 'ipv6LinkLocal' },
        { title: t('pages.metrics.interfaceMTU'), key: 'mtu' },
        { title: t('pages.metrics.interfaceStatus'), key: 'status' },
        { title: t('pages.metrics.currentRates'), key: 'currentRates', sortable: false },
    ]
    const iface = getLatestMetrics.value?.interface
    if (!iface) return all
    return all.filter(h => h.key === 'currentRates' || hasData(h.key, iface))
})

const bgpHeaders = computed(() => [
    { title: t('pages.metrics.bgpPeerName'), key: 'name' },
    { title: t('pages.metrics.bgpState'), key: 'state' },
    { title: t('pages.metrics.bgpSince'), key: 'since' },
    { title: t('pages.metrics.bgpSession'), key: 'info' },
    { title: t('pages.metrics.routesReceivedIPv4'), key: 'routes.ipv4.imported.current', sortable: false },
    { title: t('pages.metrics.routesAdvertisedIPv4'), key: 'routes.ipv4.exported.current', sortable: false },
    { title: t('pages.metrics.routesReceivedIPv6'), key: 'routes.ipv6.imported.current', sortable: false },
    { title: t('pages.metrics.routesAdvertisedIPv6'), key: 'routes.ipv6.exported.current', sortable: false },
])

const formatNumber = (num: number) => new Intl.NumberFormat().format(num)

// =============================================================================
// NAVIGATION & ACTIONS
// =============================================================================
type ChartTarget = 'rtt' | 'bgp' | 'interface'

const jumpTo = (tab: WorkbenchTab, target?: ChartTarget) => {
    activeSectionTab.value = tab
    if (target) {
        nextTick(() => {
            const el = target === 'rtt' ? rttChartSection.value
                : target === 'bgp' ? bgpChartsSection.value
                : interfaceChartSection.value
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        })
    }
}

const copyToClipboard = async (value: string, label = '') => {
    if (!value) return
    try {
        await navigator.clipboard.writeText(value)
        showSnackbar(t('pages.nodes.copied'), 'info')
    } catch (error) {
        console.error(`Failed to copy ${label}:`, error)
    }
}

const goBack = () => router.back()

const getStatusColor = (status: SessionStatus) => ({
    [SessionStatus.ENABLED]: 'success',
    [SessionStatus.DISABLED]: 'info',
    [SessionStatus.PENDING_APPROVAL]: 'warning',
    [SessionStatus.PROBLEM]: 'error',
    [SessionStatus.QUEUED_FOR_SETUP]: 'primary',
    [SessionStatus.QUEUED_FOR_DELETE]: 'error',
    [SessionStatus.TEARDOWN]: 'grey',
    [SessionStatus.DELETED]: 'default',
}[status] || 'default')

const openLookingGlassPage = (item: BGPMetric) => {
    if (item?.name) router.push(`/lg/${routerId}/${encodeURIComponent(item.name)}`)
}

const canToggleOff = computed(() =>
    sessionMetadata.value?.status === SessionStatus.ENABLED ||
    sessionMetadata.value?.status === SessionStatus.PROBLEM)

const canToggleOn = computed(() =>
    sessionMetadata.value?.status === SessionStatus.DISABLED ||
    (isAdmin.value && sessionMetadata.value?.status === SessionStatus.TEARDOWN))

const canEdit = computed(() => {
    const s = sessionMetadata.value?.status
    return s !== undefined &&
        s !== SessionStatus.PENDING_APPROVAL &&
        s !== SessionStatus.QUEUED_FOR_DELETE &&
        s !== SessionStatus.TEARDOWN &&
        s !== SessionStatus.QUEUED_FOR_SETUP
})

// =============================================================================
// DATA FETCHING
// =============================================================================
const fetchSessionMetrics = async () => {
    try {
        const resp = await makeRequest(t, isAdmin.value ? '/admin' : '/session', {
            action: isAdmin.value ? 'querySession' : 'query',
            session: sessionId,
            router: routerId,
        })
        if (resp.success && resp.response) {
            sessionMetrics.value = resp.response as unknown as SessionMetric
        }
    } catch (error) {
        console.error(error)
        showSnackbar(t('pages.metrics.fetchError'), 'error')
    }
}

const fetchRouterInfo = async () => {
    try {
        const resp = isAdmin.value
            ? await makeRequest(t, '/admin', { action: 'enumRouters' })
            : await makeRequest(t, '/list/routers')
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse
            if (Array.isArray(data?.routers)) {
                routerInfo.value = data.routers.find(r => r.uuid === routerId) || null
            }
        }
    } catch (error) {
        console.error(error)
    }
}

const fetchSessionMetadata = async () => {
    try {
        const resp = await makeRequest(t, '/session', { action: 'get', session: sessionId })
        if (resp.success && resp.response) {
            const data = resp.response as unknown as GetCurrentSessionResponse
            if (data?.session) sessionMetadata.value = data.session
        }
    } catch (error) {
        console.error(error)
    }
}

const fetchAll = () => Promise.allSettled([fetchSessionMetrics(), fetchRouterInfo(), fetchSessionMetadata()])

const canRefreshData = () => {
    if (!sessionMetadata.value) return true
    switch (sessionMetadata.value.status) {
        case SessionStatus.DISABLED:
        case SessionStatus.PENDING_APPROVAL:
        case SessionStatus.QUEUED_FOR_DELETE:
        case SessionStatus.QUEUED_FOR_SETUP:
        case SessionStatus.TEARDOWN:
        case SessionStatus.DELETED:
            return false
        default:
            return true
    }
}

const refreshData = async (silent = false) => {
    try {
        if (!silent) {
            if (sessionMetrics.value && routerInfo.value) refreshing.value = true
            else loading.value = true
        }
        await fetchAll()
    } catch (error) {
        console.error(error)
    } finally {
        if (!silent) {
            refreshing.value = false
            loading.value = false
        }
    }
    if (canRefreshData()) startCountdownTimer()
}

const stopCountdownTimer = () => {
    if (countdownInterval) {
        clearInterval(countdownInterval)
        countdownInterval = null
    }
}

const MIN_STALE_RETRY_SECONDS = 60

const startCountdownTimer = () => {
    if (!canRefreshData() || !sessionMetrics.value?.timestamp) return

    const nextUpdate = sessionMetrics.value.timestamp * 1000 + config.metricPageRefreshInterval
    const remaining = Math.floor((nextUpdate - Date.now()) / 1000)
    countdownSeconds.value = remaining > 0 ? remaining : MIN_STALE_RETRY_SECONDS

    stopCountdownTimer()
    countdownInterval = setInterval(() => {
        if (countdownSeconds.value > 0) {
            countdownSeconds.value--
        } else {
            stopCountdownTimer()
            refreshData(true)
        }
    }, 1000)
}

const simpleActionHandler = async (baseAction: 'delete' | 'enable' | 'disable') => {
    if (!sessionMetadata.value) return
    try {
        refreshing.value = true
        if (isAdmin.value) {
            const adminAction = baseAction === 'delete' ? 'deleteSession'
                : baseAction === 'enable' ? 'enableSession' : 'disableSession'
            await makeRequest(t, '/admin', { action: adminAction, router: routerId, session: sessionId })
        } else {
            await makeRequest(t, '/session', { action: baseAction, router: routerId, session: sessionId })
        }
        await fetchSessionMetadata()
        if (baseAction === 'delete') router.back()
    } catch (error) {
        console.error(error)
    } finally {
        refreshing.value = false
    }
}

const handleEnable = () => simpleActionHandler('enable')
const handleDisable = () => simpleActionHandler('disable')
const handleRemove = () => simpleActionHandler('delete')
const handleEdit = () => {
    if (sessionMetadata.value) router.push({ path: `/nodes/${routerId}/edit/${sessionId}` })
}

// =============================================================================
// MARKDOWN CODE-BLOCK COPY
// =============================================================================
const cleanupCodeListeners = () => {
    codeClickHandlers.forEach((handler, element) => element.removeEventListener('click', handler))
    codeClickHandlers.clear()
}

const setupCodeListeners = () => {
    if (!cardRef.value) return
    cardRef.value.querySelectorAll('code').forEach(code => {
        const handler = () => copyToClipboard(code.textContent || '', 'code block')
        code.addEventListener('click', handler)
        ;(code as HTMLElement).style.cursor = 'pointer'
        codeClickHandlers.set(code as HTMLElement, handler)
    })
}

const codeBlockWatcher = watchEffect(() => {
    const el = cardRef.value
    const parsed = sessionInfo.value?.parsed
    const tab = activeSectionTab.value
    if (el && parsed && tab === 'config' && !loading.value) {
        cleanupCodeListeners()
        nextTick(setupCodeListeners)
    }
})

// =============================================================================
// LIFECYCLE
// =============================================================================
onMounted(async () => {
    if (!loggedIn.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
        return
    }
    if (!sessionId || !routerId) {
        showSnackbar(t('pages.metrics.invalidSession'), 'error')
        router.back()
        return
    }

    registerPageTitle(`${t('pages.metrics.sessionMetrics')} - ${sessionId}`)

    loading.value = true
    try {
        await fetchAll()
        // If session has no chart history yet (e.g. pending/new), open Config tab first
        if (!hasAutoSelectedTab.value) {
            hasAutoSelectedTab.value = true
            if (!hasAnyCharts.value) activeSectionTab.value = 'config'
        }
    } finally {
        loading.value = false
    }

    startCountdownTimer()
})

onUnmounted(() => {
    stopCountdownTimer()
    cleanupCodeListeners()
    codeBlockWatcher()
})
</script>

<template>
    <div class="metrics-page">
        <v-container class="page-container py-6">
            <!-- Top Action Bar -->
            <div class="d-flex align-center flex-wrap ga-2 mb-5">
                <v-btn variant="tonal" rounded="pill" size="small" prepend-icon="mdi-arrow-left" @click="goBack">
                    {{ t('pages.metrics.back') }}
                </v-btn>
                <v-spacer />
                <template v-if="sessionMetadata && !loading">
                    <v-btn
                        v-if="canToggleOff"
                        variant="tonal"
                        color="warning"
                        rounded="pill"
                        size="small"
                        prepend-icon="mdi-pause"
                        @click="askConfirm(handleDisable)"
                    >
                        {{ t('pages.manage.session.disable') }}
                    </v-btn>
                    <v-btn
                        v-else-if="canToggleOn"
                        variant="tonal"
                        color="success"
                        rounded="pill"
                        size="small"
                        prepend-icon="mdi-play"
                        @click="askConfirm(handleEnable)"
                    >
                        {{ t('pages.manage.session.enable') }}
                    </v-btn>
                    <v-btn
                        v-if="canEdit"
                        variant="tonal"
                        rounded="pill"
                        size="small"
                        prepend-icon="mdi-pencil-outline"
                        @click="handleEdit"
                    >
                        {{ t('pages.manage.session.edit') }}
                    </v-btn>
                    <v-btn
                        color="error"
                        variant="tonal"
                        rounded="pill"
                        size="small"
                        prepend-icon="mdi-delete-outline"
                        @click="askConfirm(handleRemove)"
                    >
                        {{ t('pages.manage.session.remove') }}
                    </v-btn>
                </template>
                <v-btn
                    color="primary"
                    variant="flat"
                    rounded="pill"
                    size="small"
                    prepend-icon="mdi-refresh"
                    :loading="refreshing"
                    @click="refreshData(false)"
                >
                    {{ t('pages.metrics.refresh') }}
                </v-btn>
            </div>

            <!-- Initial Loading -->
            <div v-if="loading" class="d-flex justify-center align-center py-16">
                <v-progress-circular indeterminate color="primary" size="44" width="4" />
            </div>

            <!-- Not Found / Error -->
            <v-card v-else-if="!sessionMetrics || !routerInfo" rounded="xl" elevation="0" color="surface-container-low" class="metrics-card empty-card my-8">
                <v-icon size="56" color="warning" class="mb-3">mdi-alert-circle-outline</v-icon>
                <h2 class="text-h6 font-weight-semibold mb-1">{{ t('pages.metrics.noMetricsFound') }}</h2>
                <p class="text-body-2 text-medium-emphasis mb-5">{{ t('pages.metrics.noMetricsFoundDesc') }}</p>
                <v-btn color="primary" variant="flat" rounded="pill" @click="goBack">{{ t('pages.metrics.goBack') }}</v-btn>
            </v-card>

            <template v-else>
                <!-- =========================================================
                     1. IDENTITY HERO CARD
                     ========================================================= -->
                <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card mb-5">
                    <v-card-text class="pa-5">
                        <div class="hero-row">
                            <router-location-avatar :router="routerInfo" size="large" :hide-peering-dot="true" />
                            <div class="hero-main">
                                <div class="d-flex align-center flex-wrap ga-2">
                                    <h1 class="text-h5 font-weight-bold">{{ routerInfo.name }}</h1>
                                    <v-chip
                                        v-if="sessionMetadata"
                                        :color="getStatusColor(sessionMetadata.status)"
                                        size="small"
                                        variant="tonal"
                                        rounded="pill"
                                        class="font-weight-semibold"
                                    >
                                        <span
                                            v-if="sessionMetadata.status === SessionStatus.ENABLED"
                                            class="live-dot mr-2"
                                        />
                                        {{ t(`pages.manage.session.statusCode['${sessionMetadata.status}']`) }}
                                    </v-chip>

                                    <v-tooltip
                                        v-for="status in probeStatusDisplay"
                                        :key="`hero-probe-${status.version}`"
                                        :text="status.description"
                                    >
                                        <template #activator="{ props: tooltipProps }">
                                            <v-chip
                                                v-bind="tooltipProps"
                                                size="x-small"
                                                variant="tonal"
                                                :color="status.color"
                                                rounded="pill"
                                                :prepend-icon="status.icon"
                                                class="font-weight-medium"
                                            >
                                                {{ status.version === 'ipv4' ? 'V4' : 'V6' }} · {{ status.label }}
                                            </v-chip>
                                        </template>
                                    </v-tooltip>
                                </div>

                                <div v-if="sessionMetadata" class="d-flex align-center flex-wrap ga-2 mt-2">
                                    <v-chip
                                        size="x-small"
                                        variant="tonal"
                                        color="primary"
                                        rounded="pill"
                                        class="font-mono font-weight-semibold copyable"
                                        @click="copyToClipboard(`AS${sessionMetadata.asn}`, 'ASN')"
                                    >
                                        AS{{ sessionMetadata.asn }}
                                    </v-chip>
                                    <v-chip size="x-small" variant="tonal" color="secondary" rounded="pill">
                                        {{ getLinkTypeDisplayLabel(t, sessionMetadata.type, routerInfo, sessionMetadata.data) }}
                                    </v-chip>
                                    <v-chip
                                        v-if="sessionMetadata.interface"
                                        size="x-small"
                                        variant="tonal"
                                        rounded="pill"
                                        class="font-mono copyable"
                                        prepend-icon="mdi-lan-connect"
                                        @click="copyToClipboard(sessionMetadata.interface, t('pages.metrics.interfaceName'))"
                                    >
                                        {{ sessionMetadata.interface }}
                                    </v-chip>
                                    <v-chip
                                        v-if="sessionMetadata.mtu"
                                        size="x-small"
                                        variant="tonal"
                                        rounded="pill"
                                        class="font-mono"
                                    >
                                        MTU {{ sessionMetadata.mtu }}
                                    </v-chip>
                                    <v-chip size="x-small" variant="tonal" rounded="pill">
                                        {{ getRoutingPolicyName(sessionMetadata.policy) }}
                                    </v-chip>
                                </div>

                                <div
                                    v-if="routerInfo.description"
                                    class="text-body-2 text-medium-emphasis markdown-inline mt-2"
                                    v-html="md.render(parseI18nContent(routerInfo.description, locale))"
                                />
                            </div>

                            <div class="hero-aside">
                                <v-chip
                                    v-if="countdownSeconds > 0"
                                    size="small"
                                    variant="tonal"
                                    color="primary"
                                    rounded="pill"
                                    prepend-icon="mdi-timer-outline"
                                    class="font-mono font-weight-medium"
                                >
                                    {{ countdownDisplay }}
                                </v-chip>
                                <span v-if="metricsUpdatedAgo" class="text-caption text-medium-emphasis">
                                    {{ t('pages.metrics.lastUpdated') }}: {{ metricsUpdatedAgo }}
                                </span>
                            </div>
                        </div>

                        <!-- Inline error alert only when an error actually exists -->
                        <v-alert
                            v-if="sessionMetadata?.lastError"
                            type="error"
                            variant="tonal"
                            density="compact"
                            rounded="xl"
                            class="mt-4 mb-0"
                        >
                            <strong>{{ t('pages.metrics.lastError') }}:</strong> {{ sessionMetadata.lastError }}
                        </v-alert>
                    </v-card-text>
                </v-card>

                <!-- =========================================================
                     2. 4-CARD LIVE TELEMETRY KPI STRIP
                     ========================================================= -->
                <div class="kpi-grid mb-6">
                    <!-- KPI 1: BGP State -->
                    <button
                        type="button"
                        class="kpi-card"
                        @click="jumpTo('tables')"
                    >
                        <div
                            class="kpi-icon"
                            :class="allBgpEstablished ? 'kpi-icon--success' : anyBgpError ? 'kpi-icon--error' : 'kpi-icon--neutral'"
                        >
                            <v-icon
                                size="20"
                                :color="allBgpEstablished ? 'success' : anyBgpError ? 'error' : 'medium-emphasis'"
                            >
                                {{ allBgpEstablished ? 'mdi-lan-check' : 'mdi-lan-disconnect' }}
                            </v-icon>
                        </div>
                        <div class="kpi-body">
                            <div class="kpi-label">{{ t('pages.metrics.bgpSession') }}</div>
                            <div v-if="bgpSummaryList.length" class="kpi-chips mt-1">
                                <v-chip
                                    v-for="b in bgpSummaryList"
                                    :key="b.key"
                                    size="x-small"
                                    variant="tonal"
                                    :color="b.tone"
                                    rounded="pill"
                                    class="font-weight-semibold"
                                >
                                    {{ b.family }} · {{ b.label }}
                                </v-chip>
                            </div>
                            <div v-else class="kpi-value text-medium-emphasis">—</div>
                        </div>
                    </button>

                    <!-- KPI 2: RTT & Packet Loss -->
                    <button
                        type="button"
                        class="kpi-card"
                        @click="jumpTo('charts', 'rtt')"
                    >
                        <div
                            class="kpi-icon"
                            :class="rttIsTimeout || Number(rttLossDisplayValue) > 0 ? 'kpi-icon--error' : 'kpi-icon--primary'"
                        >
                            <v-icon
                                size="20"
                                :color="rttIsTimeout || Number(rttLossDisplayValue) > 0 ? 'error' : 'primary'"
                            >mdi-pulse</v-icon>
                        </div>
                        <div class="kpi-body">
                            <div class="kpi-label">{{ t('pages.metrics.currentRtt') }}</div>
                            <div class="kpi-value" :class="{ 'text-error': rttIsTimeout }">
                                {{ rttDisplayValue }}<span v-if="rttHasNumericValue" class="kpi-unit">ms</span>
                            </div>
                            <div
                                class="kpi-sub"
                                :class="Number(rttLossDisplayValue) > 0 ? 'text-error font-weight-semibold' : ''"
                            >
                                {{ t('pages.metrics.packetLoss') }}: {{ rttLossDisplayValue }}%
                            </div>
                        </div>
                    </button>

                    <!-- KPI 3: Active Routes (V4 & V6) -->
                    <button
                        type="button"
                        class="kpi-card"
                        @click="jumpTo('charts', 'bgp')"
                    >
                        <div class="kpi-icon kpi-icon--secondary">
                            <v-icon size="20" color="secondary">mdi-routes</v-icon>
                        </div>
                        <div class="kpi-body">
                            <div class="kpi-label">{{ t('pages.metrics.routes') }} (↓ {{ t('pages.metrics.received') }} / ↑ {{ t('pages.metrics.advertised') }})</div>
                            <div class="kpi-dual-rows font-mono">
                                <div>
                                    <span class="kpi-tag">V4</span>
                                    <strong>{{ formatNumber(getLatestMetrics?.bgp?.routes?.ipv4?.imported?.current || 0) }}</strong>
                                    <span class="kpi-sep">/</span>
                                    <span>{{ formatNumber(getLatestMetrics?.bgp?.routes?.ipv4?.exported?.current || 0) }}</span>
                                </div>
                                <div>
                                    <span class="kpi-tag">V6</span>
                                    <strong>{{ formatNumber(getLatestMetrics?.bgp?.routes?.ipv6?.imported?.current || 0) }}</strong>
                                    <span class="kpi-sep">/</span>
                                    <span>{{ formatNumber(getLatestMetrics?.bgp?.routes?.ipv6?.exported?.current || 0) }}</span>
                                </div>
                            </div>
                        </div>
                    </button>

                    <!-- KPI 4: Throughput & Total Traffic -->
                    <button
                        type="button"
                        class="kpi-card"
                        @click="jumpTo('charts', 'interface')"
                    >
                        <div class="kpi-icon kpi-icon--primary">
                            <v-icon size="20" color="primary">mdi-swap-vertical</v-icon>
                        </div>
                        <div class="kpi-body">
                            <div class="kpi-label">{{ t('pages.metrics.currentRates') }}</div>
                            <div class="kpi-dual-rows font-mono">
                                <div>
                                    <span class="text-primary">↑ {{ formatBytes(getLatestMetrics?.interface?.traffic?.current?.[0] || 0) }}/s</span>
                                    <span class="kpi-sep">·</span>
                                    <span>↓ {{ formatBytes(getLatestMetrics?.interface?.traffic?.current?.[1] || 0) }}/s</span>
                                </div>
                                <div class="kpi-sub">
                                    {{ t('pages.metrics.trafficTotal') }}:
                                    ↑ {{ formatBytes(getLatestMetrics?.interface?.traffic?.total?.[0] || 0) }}
                                    / ↓ {{ formatBytes(getLatestMetrics?.interface?.traffic?.total?.[1] || 0) }}
                                </div>
                            </div>
                        </div>
                    </button>
                </div>

                <!-- =========================================================
                     3. MD3 SEGMENTED WORKBENCH TABS
                     ========================================================= -->
                <div class="d-flex justify-center mb-6">
                    <div class="workbench-tray">
                        <button
                            type="button"
                            class="workbench-pill"
                            :class="{ 'workbench-pill--active': activeSectionTab === 'charts' }"
                            @click="activeSectionTab = 'charts'"
                        >
                            <v-icon size="17">mdi-chart-areaspline</v-icon>
                            <span>{{ t('pages.metrics.tabCharts') }}</span>
                        </button>
                        <button
                            type="button"
                            class="workbench-pill"
                            :class="{ 'workbench-pill--active': activeSectionTab === 'config' }"
                            @click="activeSectionTab = 'config'"
                        >
                            <v-icon size="17">mdi-ip-network-outline</v-icon>
                            <span>{{ t('pages.metrics.tabConfig') }}</span>
                        </button>
                        <button
                            type="button"
                            class="workbench-pill"
                            :class="{ 'workbench-pill--active': activeSectionTab === 'tables' }"
                            @click="activeSectionTab = 'tables'"
                        >
                            <v-icon size="17">mdi-table-eye</v-icon>
                            <span>{{ t('pages.metrics.tabTables') }}</span>
                        </button>
                    </div>
                </div>

                <!-- =========================================================
                     TAB 1: TELEMETRY CHARTS (Compact 2-Column Grid)
                     ========================================================= -->
                <div v-if="activeSectionTab === 'charts'" class="md3-fade-up">
                    <!-- Row 1: Interface Traffic + RTT Latency side-by-side -->
                    <v-row class="mb-2">
                        <v-col cols="12" lg="6">
                            <div ref="interfaceChartSection" class="h-100">
                                <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card pa-5 h-100">
                                    <div class="chart-card-head mb-3">
                                        <div class="d-flex align-center ga-2">
                                            <v-icon size="19" color="primary">mdi-swap-vertical</v-icon>
                                            <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.interfaceMetrics') }}</span>
                                        </div>
                                    </div>
                                    <v-chart
                                        v-if="hasInterfaceChart"
                                        :option="interfaceMetricsOption"
                                        :style="{ height: '280px', width: '100%' }"
                                        :autoresize="true"
                                    />
                                    <div v-else class="empty-card py-10">
                                        <v-icon size="38" class="mb-2 text-medium-emphasis opacity-60">mdi-access-point-network</v-icon>
                                        <div class="text-body-2 text-medium-emphasis">{{ t('pages.metrics.noData') }}</div>
                                    </div>
                                </v-card>
                            </div>
                        </v-col>

                        <v-col cols="12" lg="6">
                            <div ref="rttChartSection" class="h-100">
                                <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card pa-5 h-100">
                                    <div class="chart-card-head mb-3">
                                        <div class="d-flex align-center ga-2">
                                            <v-icon size="19" color="primary">mdi-pulse</v-icon>
                                            <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.networkMetrics') }}</span>
                                        </div>
                                        <div v-if="rttStats" class="d-flex flex-wrap ga-2">
                                            <v-chip size="x-small" variant="tonal" rounded="pill" class="font-mono">
                                                Min {{ rttStats.min.toFixed(1) }}ms
                                            </v-chip>
                                            <v-chip size="x-small" variant="tonal" color="primary" rounded="pill" class="font-mono">
                                                Avg {{ rttStats.avg.toFixed(1) }}ms
                                            </v-chip>
                                            <v-chip size="x-small" variant="tonal" rounded="pill" class="font-mono">
                                                Max {{ rttStats.max.toFixed(1) }}ms
                                            </v-chip>
                                        </div>
                                    </div>
                                    <v-chart
                                        v-if="hasRttChart"
                                        :option="rttMetricsOption"
                                        :style="{ height: '280px', width: '100%' }"
                                        :autoresize="true"
                                    />
                                    <div v-else class="empty-card py-10">
                                        <v-icon size="38" class="mb-2 text-medium-emphasis opacity-60">mdi-earth</v-icon>
                                        <div class="text-body-2 text-medium-emphasis">{{ t('pages.metrics.noData') }}</div>
                                    </div>
                                </v-card>
                            </div>
                        </v-col>
                    </v-row>

                    <!-- Row 2: Combined Dual-Series BGP Route Charts (IPv4 + IPv6 side-by-side) -->
                    <div ref="bgpChartsSection" class="mt-2">
                        <v-row v-if="bgpFamilyCharts.length">
                            <v-col
                                v-for="chart in bgpFamilyCharts"
                                :key="chart.key"
                                cols="12"
                                :lg="bgpFamilyCharts.length === 1 ? 12 : 6"
                            >
                                <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card pa-5">
                                    <div class="chart-card-head mb-3">
                                        <div class="d-flex align-center ga-2">
                                            <v-icon size="19" color="primary">mdi-chart-timeline-variant</v-icon>
                                            <span class="text-body-1 font-weight-semibold">{{ chart.title }}</span>
                                        </div>
                                        <div class="d-flex flex-wrap ga-2">
                                            <span v-if="chart.hasIn" class="legend-pill font-mono">
                                                <span class="legend-dot" :style="{ backgroundColor: chart.inColor }" />
                                                {{ t('pages.metrics.received') }} {{ formatNumber(chart.currentIn) }}
                                            </span>
                                            <span v-if="chart.hasOut" class="legend-pill font-mono">
                                                <span class="legend-dot" :style="{ backgroundColor: chart.outColor }" />
                                                {{ t('pages.metrics.advertised') }} {{ formatNumber(chart.currentOut) }}
                                            </span>
                                        </div>
                                    </div>
                                    <v-chart
                                        :option="chart.option"
                                        :style="{ height: '270px', width: '100%' }"
                                        :autoresize="true"
                                    />
                                </v-card>
                            </v-col>
                        </v-row>
                        <v-card v-else rounded="xl" elevation="0" color="surface-container-low" class="metrics-card empty-card py-10 mt-2">
                            <v-icon size="38" class="mb-2 text-medium-emphasis opacity-60">mdi-chart-line</v-icon>
                            <div class="text-body-2 text-medium-emphasis">{{ t('pages.metrics.bgpMetrics') }} · {{ t('pages.metrics.noData') }}</div>
                        </v-card>
                    </div>
                </div>

                <!-- =========================================================
                     TAB 2: CONNECTION & CONFIG (Peer IPs, Attributes & Guide)
                     ========================================================= -->
                <div v-else-if="activeSectionTab === 'config'" class="md3-fade-up">
                    <v-row>
                        <!-- Left: Peering IP Pairs & Probe Diagnostics -->
                        <v-col cols="12" lg="6">
                            <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card h-100">
                                <v-card-title class="d-flex align-center ga-2 pa-5 pb-3">
                                    <v-icon color="primary">mdi-ip-network-outline</v-icon>
                                    <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.networkInfo') }}</span>
                                </v-card-title>
                                <v-card-text class="pa-5 pt-1">
                                    <div v-if="networkPairs.length" class="pair-list mb-5">
                                        <div v-for="pair in networkPairs" :key="pair.key" class="pair-card">
                                            <div class="pair-title">{{ pair.label }}</div>
                                            <div class="pair-endpoints">
                                                <div
                                                    v-if="pair.server"
                                                    class="endpoint-box copyable"
                                                    :title="t('pages.metrics.clickToCopy')"
                                                    @click="copyToClipboard(pair.server, pair.label)"
                                                >
                                                    <div class="endpoint-role">{{ t('pages.metrics.localAddress') }}</div>
                                                    <div class="endpoint-ip font-mono">
                                                        <span>{{ pair.server }}</span>
                                                        <v-icon size="13" class="copy-hint">mdi-content-copy</v-icon>
                                                    </div>
                                                </div>
                                                <v-icon
                                                    v-if="pair.server && pair.user"
                                                    size="18"
                                                    class="pair-arrow text-medium-emphasis"
                                                >mdi-swap-horizontal</v-icon>
                                                <div
                                                    v-if="pair.user"
                                                    class="endpoint-box copyable"
                                                    :title="t('pages.metrics.clickToCopy')"
                                                    @click="copyToClipboard(pair.user, pair.label)"
                                                >
                                                    <div class="endpoint-role">{{ t('pages.metrics.peerAddress') }}</div>
                                                    <div class="endpoint-ip font-mono">
                                                        <span>{{ pair.user }}</span>
                                                        <v-icon size="13" class="copy-hint">mdi-content-copy</v-icon>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <!-- Probe Status Details -->
                                    <div v-if="probeStatusDisplay.length">
                                        <div class="section-overline mb-2">{{ t('pages.metrics.probeStatus.title') }}</div>
                                        <div class="probe-grid">
                                            <div v-for="p in probeStatusDisplay" :key="`detail-probe-${p.version}`" class="probe-tile">
                                                <div class="d-flex align-center justify-space-between ga-2 mb-1">
                                                    <span class="text-caption font-weight-bold text-uppercase">{{ p.version }}</span>
                                                    <v-chip
                                                        size="x-small"
                                                        variant="tonal"
                                                        :color="p.color"
                                                        rounded="pill"
                                                        :prepend-icon="p.icon"
                                                        class="font-weight-semibold"
                                                    >
                                                        {{ p.label }}
                                                    </v-chip>
                                                </div>
                                                <div class="text-caption text-medium-emphasis">{{ p.description }}</div>
                                            </div>
                                        </div>
                                    </div>
                                </v-card-text>
                            </v-card>
                        </v-col>

                        <!-- Right: Session Attributes Recessed Grid -->
                        <v-col cols="12" lg="6">
                            <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card h-100">
                                <v-card-title class="d-flex align-center ga-2 pa-5 pb-3">
                                    <v-icon color="primary">mdi-tune-variant</v-icon>
                                    <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.sessionDetails') }}</span>
                                </v-card-title>
                                <v-card-text class="pa-5 pt-1">
                                    <div class="attr-grid">
                                        <div
                                            v-for="field in sessionFields"
                                            :key="field.label"
                                            class="attr-cell"
                                            :class="{
                                                'attr-cell--full': field.full,
                                                'attr-cell--copyable': !!field.copy,
                                            }"
                                            :title="field.copy ? t('pages.metrics.clickToCopy') : field.title"
                                            @click="field.copy && copyToClipboard(field.copy, field.label)"
                                        >
                                            <div class="attr-label">{{ field.label }}</div>
                                            <div class="attr-value" :class="{ 'font-mono': field.mono }">
                                                <span class="text-truncate">{{ field.value }}</span>
                                                <v-icon v-if="field.copy" size="13" class="copy-hint ml-1">mdi-content-copy</v-icon>
                                            </div>
                                        </div>
                                    </div>
                                </v-card-text>
                            </v-card>
                        </v-col>

                        <!-- Full-width: Connection Guide / Session Info Markdown -->
                        <v-col v-if="sessionInfo" cols="12">
                            <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card">
                                <v-card-title class="d-flex align-center ga-2 pa-5 pb-3">
                                    <v-icon color="primary">mdi-script-text-outline</v-icon>
                                    <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.connectionGuide') }}</span>
                                    <v-spacer />
                                    <span class="text-caption text-medium-emphasis">{{ t('pages.metrics.clickToCopy') }}</span>
                                </v-card-title>
                                <v-card-text class="pa-5 pt-1">
                                    <div ref="cardRef" class="markdown-body text-body-2" v-html="sessionInfo.parsed" />
                                </v-card-text>
                            </v-card>
                        </v-col>
                    </v-row>
                </div>

                <!-- =========================================================
                     TAB 3: LIVE BGP & INTERFACE TABLES
                     ========================================================= -->
                <div v-else class="md3-fade-up d-flex flex-column ga-5">
                    <!-- BGP Protocols Table -->
                    <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card overflow-hidden">
                        <v-card-title class="d-flex align-center flex-wrap ga-2 pa-5 pb-3">
                            <v-icon color="primary">mdi-lan</v-icon>
                            <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.bgpDetails') }}</span>
                            <v-spacer />
                            <span class="text-caption text-medium-emphasis">{{ t('pages.metrics.openInLg') }}</span>
                        </v-card-title>
                        <v-data-table
                            v-if="hasAnyBgpData"
                            :items="sessionMetrics!.bgp"
                            :headers="bgpHeaders"
                            :items-per-page="-1"
                            hide-default-footer
                            density="comfortable"
                            hover
                            class="metrics-detail-table metrics-detail-table--clickable elevation-0 bg-transparent"
                            @click:row="(_: any, { item }: any) => openLookingGlassPage(item)"
                        >
                            <template #item.name="{ item }">
                                <span class="font-mono font-weight-semibold text-primary d-inline-flex align-center ga-1">
                                    {{ item.name }}
                                    <v-icon size="14" class="opacity-60">mdi-open-in-new</v-icon>
                                </span>
                            </template>
                            <template #item.state="{ item }">
                                <v-chip
                                    size="x-small"
                                    variant="tonal"
                                    rounded="pill"
                                    :color="item.state?.toLowerCase() === 'up' ? 'success' : 'warning'"
                                    class="font-weight-semibold"
                                >
                                    {{ item.state }}
                                </v-chip>
                            </template>
                            <template #item.since="{ item }">
                                <span class="font-mono text-caption text-medium-emphasis">{{ item.since }}</span>
                            </template>
                            <template #item.info="{ item }">
                                <v-chip
                                    size="x-small"
                                    variant="tonal"
                                    rounded="pill"
                                    :color="item.info?.includes('Established') ? 'success' : 'error'"
                                    class="font-weight-medium"
                                >
                                    {{ item.info || '—' }}
                                </v-chip>
                            </template>
                            <template #item.routes.ipv4.imported.current="{ item }">
                                <span class="font-mono">{{ formatNumber(item.routes?.ipv4?.imported?.current || 0) }}</span>
                            </template>
                            <template #item.routes.ipv4.exported.current="{ item }">
                                <span class="font-mono">{{ formatNumber(item.routes?.ipv4?.exported?.current || 0) }}</span>
                            </template>
                            <template #item.routes.ipv6.imported.current="{ item }">
                                <span class="font-mono">{{ formatNumber(item.routes?.ipv6?.imported?.current || 0) }}</span>
                            </template>
                            <template #item.routes.ipv6.exported.current="{ item }">
                                <span class="font-mono">{{ formatNumber(item.routes?.ipv6?.exported?.current || 0) }}</span>
                            </template>
                        </v-data-table>
                        <div v-else class="empty-card py-10">
                            <v-icon size="38" class="mb-2 text-medium-emphasis opacity-60">mdi-lan-disconnect</v-icon>
                            <div class="text-body-2 text-medium-emphasis">{{ t('pages.metrics.noData') }}</div>
                        </div>
                    </v-card>

                    <!-- Interface Live Snapshot Table -->
                    <v-card rounded="xl" elevation="0" color="surface-container-low" class="metrics-card overflow-hidden">
                        <v-card-title class="d-flex align-center ga-2 pa-5 pb-3">
                            <v-icon color="primary">mdi-network-outline</v-icon>
                            <span class="text-body-1 font-weight-semibold">{{ t('pages.metrics.interfaceDetails') }}</span>
                        </v-card-title>
                        <v-data-table
                            v-if="hasAnyInterfaceData"
                            :items="[getLatestMetrics!.interface]"
                            :headers="interfaceHeaders"
                            :items-per-page="-1"
                            hide-default-footer
                            density="comfortable"
                            hover
                            class="metrics-detail-table elevation-0 bg-transparent"
                        >
                            <template #item.ipv4="{ item }">
                                <span class="font-mono">{{ item.ipv4 }}</span>
                            </template>
                            <template #item.ipv6="{ item }">
                                <span class="font-mono">{{ item.ipv6 }}</span>
                            </template>
                            <template #item.ipv6LinkLocal="{ item }">
                                <span class="font-mono">{{ item.ipv6LinkLocal }}</span>
                            </template>
                            <template #item.status="{ item }">
                                <v-chip
                                    size="x-small"
                                    variant="tonal"
                                    rounded="pill"
                                    :color="String(item.status || '').toLowerCase() === 'up' ? 'success' : 'warning'"
                                    class="font-weight-semibold"
                                >
                                    {{ item.status }}
                                </v-chip>
                            </template>
                            <template #item.currentRates="{ item }">
                                <span class="font-mono">
                                    ↑ {{ formatBytes(item.traffic?.current?.[0] || 0) }}/s ·
                                    ↓ {{ formatBytes(item.traffic?.current?.[1] || 0) }}/s
                                </span>
                            </template>
                        </v-data-table>
                        <div v-else class="empty-card py-10">
                            <v-icon size="38" class="mb-2 text-medium-emphasis opacity-60">mdi-table-off</v-icon>
                            <div class="text-body-2 text-medium-emphasis">{{ t('pages.metrics.noData') }}</div>
                        </div>
                    </v-card>
                </div>
            </template>
        </v-container>

        <!-- Single controlled confirmation dialog -->
        <v-dialog v-model="confirmOpen" max-width="400">
            <v-card rounded="xl" color="surface-container-low" class="pa-2">
                <v-card-title class="text-h6 pt-4 px-5">{{ t('pages.manage.session.areYouSure') }}</v-card-title>
                <v-card-actions class="px-5 pb-4 pt-2">
                    <v-spacer />
                    <v-btn variant="text" rounded="pill" @click="confirmOpen = false">{{ t('common.cancel') }}</v-btn>
                    <v-btn color="primary" variant="flat" rounded="pill" class="px-5" @click="runConfirm">{{ t('common.ok') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<style scoped>
.metrics-page {
    min-height: 100vh;
}

.page-container {
    max-width: 1200px;
}

.metrics-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
}

.font-mono {
    font-family: var(--md-mono-font, 'Roboto Mono', 'SF Mono', 'Fira Code', monospace);
    font-size: 0.9em;
}

/* ---- Hero ---- */
.hero-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 18px;
}

.hero-main {
    flex: 1 1 320px;
    min-width: 0;
}

.hero-aside {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    flex-shrink: 0;
}

.live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background-color: rgb(var(--v-theme-success));
    box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0.5);
    animation: metricsPulse 2.4s ease-out infinite;
    display: inline-block;
}

@keyframes metricsPulse {
    0% { box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0.5); }
    70% { box-shadow: 0 0 0 6px rgba(var(--v-theme-success), 0); }
    100% { box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0); }
}

/* ---- 4-Card KPI Strip ---- */
.kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
}

.kpi-card {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 16px 18px;
    border-radius: 20px;
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
    text-align: left;
    color: inherit;
    cursor: pointer;
    transition:
        background-color var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        border-color var(--md-duration-short, 180ms) ease,
        transform var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1));
}

.kpi-card:hover {
    background-color: rgb(var(--v-theme-surface-container));
    border-color: rgba(var(--v-theme-primary), 0.5);
    transform: translateY(-2px);
}

.kpi-icon {
    width: 40px;
    height: 40px;
    border-radius: 13px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.kpi-icon--primary { background-color: rgb(var(--v-theme-primary-container)); }
.kpi-icon--secondary { background-color: rgb(var(--v-theme-secondary-container)); }
.kpi-icon--success { background-color: rgb(var(--v-theme-success-container)); }
.kpi-icon--error { background-color: rgb(var(--v-theme-error-container)); }
.kpi-icon--neutral { background-color: rgb(var(--v-theme-surface-container-high)); }

.kpi-body {
    flex: 1;
    min-width: 0;
}

.kpi-label {
    font-size: 11px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.kpi-value {
    font-size: 1.4rem;
    font-weight: 700;
    line-height: 1.25;
    margin-top: 2px;
    font-variant-numeric: tabular-nums;
}

.kpi-unit {
    margin-left: 3px;
    font-size: 0.65em;
    font-weight: 500;
    color: rgb(var(--v-theme-on-surface-variant));
}

.kpi-sub {
    font-size: 11.5px;
    color: rgb(var(--v-theme-on-surface-variant));
    margin-top: 2px;
}

.kpi-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}

.kpi-dual-rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 4px;
    font-size: 12.5px;
    line-height: 1.35;
}

.kpi-tag {
    display: inline-block;
    min-width: 22px;
    font-size: 10.5px;
    font-weight: 700;
    color: rgb(var(--v-theme-on-surface-variant));
    margin-right: 4px;
}

.kpi-sep {
    margin: 0 5px;
    opacity: 0.4;
}

/* ---- Segmented Workbench Tray (matches ManageShell) ---- */
.workbench-tray {
    display: inline-flex;
    flex-wrap: wrap;
    justify-content: center;
    padding: 5px;
    gap: 4px;
    border-radius: 9999px;
    background: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
}

.workbench-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 36px;
    padding: 0 18px;
    border: none;
    border-radius: 9999px;
    background: transparent;
    color: rgb(var(--v-theme-on-surface-variant));
    font-size: 13.5px;
    font-weight: 500;
    cursor: pointer;
    transition:
        background-color var(--md-duration-short, 180ms) var(--md-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        color var(--md-duration-short, 180ms) ease;
}

.workbench-pill:hover {
    color: rgb(var(--v-theme-on-surface));
    background: rgba(var(--v-theme-on-surface), 0.05);
}

.workbench-pill--active {
    background: rgb(var(--v-theme-secondary-container)) !important;
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600;
}

/* ---- Charts ---- */
.chart-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
}

.legend-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px;
    border-radius: 9999px;
    font-size: 11.5px;
    font-weight: 600;
    background: rgb(var(--v-theme-surface-container));
    color: rgb(var(--v-theme-on-surface));
}

.legend-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
}

/* ---- Connection & Config Tab ---- */
.pair-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.pair-card {
    padding: 14px;
    border-radius: 16px;
    background: rgb(var(--v-theme-surface-container));
}

.pair-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: rgb(var(--v-theme-on-surface-variant));
    margin-bottom: 10px;
}

.pair-endpoints {
    display: flex;
    align-items: center;
    gap: 10px;
}

.endpoint-box {
    flex: 1 1 0;
    min-width: 0;
    padding: 9px 12px;
    border-radius: 12px;
    background: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
    transition: border-color 0.15s ease, background-color 0.15s ease;
}

.endpoint-box:hover {
    border-color: rgba(var(--v-theme-primary), 0.55);
}

.endpoint-role {
    font-size: 10.5px;
    color: rgb(var(--v-theme-on-surface-variant));
    margin-bottom: 2px;
}

.endpoint-ip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 12.5px;
    font-weight: 600;
    word-break: break-all;
}

.pair-arrow {
    flex-shrink: 0;
}

.section-overline {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: rgb(var(--v-theme-on-surface-variant));
}

.probe-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 10px;
}

.probe-tile {
    padding: 12px 14px;
    border-radius: 14px;
    background: rgb(var(--v-theme-surface-container));
}

.attr-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
}

.attr-cell {
    padding: 11px 14px;
    border-radius: 14px;
    background: rgb(var(--v-theme-surface-container));
    min-width: 0;
}

.attr-cell--full {
    grid-column: 1 / -1;
}

.attr-cell--copyable {
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.attr-cell--copyable:hover {
    background: rgb(var(--v-theme-surface-container-high));
}

.attr-label {
    font-size: 11px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
    margin-bottom: 3px;
}

.attr-value {
    display: flex;
    align-items: center;
    font-size: 13.5px;
    font-weight: 500;
    color: rgb(var(--v-theme-on-surface));
}

.copyable {
    cursor: pointer;
}

.copy-hint {
    opacity: 0.35;
    transition: opacity 0.15s ease;
    flex-shrink: 0;
}

.copyable:hover .copy-hint,
.attr-cell--copyable:hover .copy-hint {
    opacity: 0.85;
}

/* ---- Tables ---- */
.metrics-detail-table :deep(thead) {
    background-color: rgb(var(--v-theme-surface-container-high));
}

.metrics-detail-table :deep(th) {
    font-size: 12px !important;
    font-weight: 600 !important;
    color: rgb(var(--v-theme-on-surface-variant)) !important;
}

.metrics-detail-table--clickable :deep(.v-data-table__tr) {
    cursor: pointer;
}

/* ---- Empty & Markdown ---- */
.empty-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 40px 16px;
    text-align: center;
}

.markdown-inline :deep(p) {
    margin: 0;
}

.markdown-body :deep(p) {
    margin: 0 0 8px;
}

.markdown-body :deep(p:last-child) {
    margin-bottom: 0;
}

.markdown-body :deep(code) {
    padding: 2px 7px;
    border-radius: 6px;
    background: rgb(var(--v-theme-surface-container-high));
    font-family: var(--md-mono-font, 'Roboto Mono', monospace);
    font-size: 0.86em;
}

.markdown-body :deep(pre) {
    padding: 14px 16px;
    border-radius: 14px;
    background: rgb(var(--v-theme-surface-container));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
    overflow-x: auto;
}

.markdown-body :deep(a) {
    color: rgb(var(--v-theme-primary));
}

/* ---- Responsive ---- */
@media (max-width: 1024px) {
    .kpi-grid {
        grid-template-columns: repeat(2, 1fr);
    }
}

@media (max-width: 640px) {
    .kpi-grid {
        grid-template-columns: 1fr;
    }

    .hero-aside {
        width: 100%;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
    }

    .pair-endpoints {
        flex-direction: column;
        align-items: stretch;
    }

    .pair-arrow {
        align-self: center;
        transform: rotate(90deg);
    }

    .attr-grid {
        grid-template-columns: 1fr;
    }
}
</style>

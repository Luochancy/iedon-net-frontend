/*
*******************************************************************
common/helper.ts

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
*/
import { computed, Ref, ref, VNode } from 'vue'
import config from '../config'
import { makeRequest, PostResponse, ProbeHealthStatus, ProbeSignal, SiteConfigDataResponse, TokenRefreshResponse } from './packetHandler'
import dayjs from 'dayjs'
import { siteInfo } from '../branding'

// Global snackbar state (Vuetify MD3)
export const snackbar = ref({ show: false, text: '', color: 'info' as string, timeout: 5000 })
export const showSnackbar = (text: string, color: string = 'info', timeout: number = 5000) => {
  snackbar.value = { show: true, text, color, timeout }
}

export const splitMessageToVNodes = (message: string) => message.split('\n').map(line => line.trim()).join('\n')

export const openNotification = (_placement: string, type: 'error' | 'info' | 'success' | 'warning', title: string, message: string | VNode, duration?: number) => {
  const text = typeof message === 'string' ? `${title}: ${message}` : `${title}`
  showSnackbar(text, type, (duration || 5) * 1000)
}

export const loggedIn = ref(Boolean(typeof window !== 'undefined' && localStorage.getItem('token') && localStorage.getItem('asn')))
export const currentAsn = ref(typeof window !== 'undefined' ? (localStorage.getItem('asn') || '') : '')

export const setLoggedInSession = (token: string, asn: string | number, person?: string, email?: string) => {
  const normalizedAsn = String(asn).replace(/^AS/i, '').trim()
  localStorage.setItem('token', token)
  localStorage.setItem('asn', normalizedAsn)
  localStorage.setItem('lastAsn', normalizedAsn)
  localStorage.setItem('person', person || '')
  if (email) {
    localStorage.setItem('email', email)
  } else {
    localStorage.removeItem('email')
  }
  currentAsn.value = normalizedAsn
  loggedIn.value = true
}

export const siteConfig: Ref<SiteConfigDataResponse> = ref({
  netAsn: config.configFallback.netAsn,
  netName: config.configFallback.netName,
  netDesc: config.configFallback.netDesc,
  footerText: config.configFallback.footerText,
  maintenanceText: config.configFallback.maintenanceText
})

export const refreshSiteConfig = async (t: (i18n: string) => string): Promise<boolean> => {
  try {
    const resp = await makeRequest(t, '/list/config', undefined, true)
    if (resp.success && resp.response) {
      const { netAsn, netName, netDesc, footerText, maintenanceText } = resp.response as SiteConfigDataResponse
      siteConfig.value = {
        netAsn: netAsn || config.configFallback.netAsn,
        netName: netName || config.configFallback.netName,
        netDesc: netDesc || config.configFallback.netDesc,
        footerText: footerText,
        maintenanceText: maintenanceText || config.configFallback.maintenanceText
      }
      if (pageTitle) {
        document.title = `${pageTitle} - ${siteInfo.title}`
      } else {
        document.title = `${siteInfo.title}`
      }
      if (siteConfig.value.maintenanceText !== '') openNotification("topLeft", "info", t('notification.maintenance'), maintenanceText, 20)
      return true
    }
    return false
  } catch (error) {
    console.error(error)
    siteConfig.value.footerText = config.configFallback.footerText
    return false
  }
}

// Track consecutive heartbeat failures for disconnect detection
let consecutiveFailures = 0
export const serverDisconnected = ref(false)

export const useHeartBeat = (t: (i18n: string) => string) => {
  let isPageVisible = true
  const handleVisibility = () => {
    isPageVisible = !document.hidden
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility)
  }

  const heartBeat = async () => {
    // Skip heartbeat when page is in background (prevents false disconnect on app switch)
    if (!isPageVisible) return
    let serverReachable = false
    try {
      serverReachable = await refreshSiteConfig(t)
    } catch (error) {
      console.error('refreshSiteConfig failed:', error)
    }

    try {
      const token = localStorage.getItem('token')
      const asn = localStorage.getItem('asn')
      if (asn && token) {
        currentAsn.value = asn
        loggedIn.value = true
        const resp = await makeRequest(t, '/token', undefined, true)
        if (resp.success && resp.response) {
          const data = resp.response as TokenRefreshResponse
          if (data && data.token) {
            localStorage.setItem('token', data.token)
            serverReachable = true
          }
        }
      }
    } catch (error) {
      console.error(error)
    }

    // Disconnect detection: track failures and notify user
    if (!serverReachable) {
      consecutiveFailures++
      if (consecutiveFailures >= 2 && !serverDisconnected.value) {
        serverDisconnected.value = true
        showSnackbar(t('notification.disconnected') || 'Connection to server lost. Retrying...', 'error', 8000)
      }
    } else {
      if (serverDisconnected.value) {
        serverDisconnected.value = false
        showSnackbar(t('notification.reconnected') || 'Reconnected to server.', 'success', 4000)
      }
      consecutiveFailures = 0
    }
  }
  const handle = setInterval(heartBeat, config.pingIntervalMs)
  heartBeat()
  return () => {
    clearInterval(handle)
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }
}

let pageTitle = ''
export const registerPageTitle = (title: string) => {
  pageTitle = title
  if (title !== '') {
    document.title = `${title} - ${siteInfo.title}`
  } else {
    document.title = `${siteInfo.title}`
  }
}

export const postCache = new Map<string, PostResponse>()

export const IPV4_REGEX = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}$/
export const IPV6_REGEX = /^(?:(?:[a-fA-F\d]{1,4}:){7}(?:[a-fA-F\d]{1,4}|:)|(?:[a-fA-F\d]{1,4}:){6}(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|:[a-fA-F\d]{1,4}|:)|(?:[a-fA-F\d]{1,4}:){5}(?::(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|(?::[a-fA-F\d]{1,4}){1,2}|:)|(?:[a-fA-F\d]{1,4}:){4}(?:(?::[a-fA-F\d]{1,4}){0,1}:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|(?::[a-fA-F\d]{1,4}){1,3}|:)|(?:[a-fA-F\d]{1,4}:){3}(?:(?::[a-fA-F\d]{1,4}){0,2}:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|(?::[a-fA-F\d]{1,4}){1,4}|:)|(?:[a-fA-F\d]{1,4}:){2}(?:(?::[a-fA-F\d]{1,4}){0,3}:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|(?::[a-fA-F\d]{1,4}){1,5}|:)|(?:[a-fA-F\d]{1,4}:){1}(?:(?::[a-fA-F\d]{1,4}){0,4}:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|(?::[a-fA-F\d]{1,4}){1,6}|:)|(?::(?:(?::[a-fA-F\d]{1,4}){0,5}:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)){3}|(?::[a-fA-F\d]{1,4}){1,7}|:)))$/

export const ASN_MIN = 0
export const ASN_MAX = 4294967295

export const nullOrEmpty = (obj: any) => obj === undefined || obj === null || obj === ''

export const formatDate = (dateString: string) => {
  const parsed = dayjs(dateString)
  return parsed.toString()
}

export const formatRelativeTime = (dateString: string, t: (key: string) => string) => {
  const now = dayjs()
  const target = dayjs(dateString)
  const diffSeconds = Math.max(0, now.diff(target, 'second'))

  if (diffSeconds < 60) {
    return `${diffSeconds} ${t('pages.metrics.timeAgo.seconds')}`
  } else if (diffSeconds < 3600) {
    const minutes = Math.floor(diffSeconds / 60)
    return `${minutes} ${minutes === 1 ? t('pages.metrics.timeAgo.minute') : t('pages.metrics.timeAgo.minutes')}`
  } else if (diffSeconds < 86400) {
    const hours = Math.floor(diffSeconds / 3600)
    return `${hours} ${hours === 1 ? t('pages.metrics.timeAgo.hour') : t('pages.metrics.timeAgo.hours')}`
  } else {
    const days = Math.floor(diffSeconds / 86400)
    return `${days} ${days === 1 ? t('pages.metrics.timeAgo.day') : t('pages.metrics.timeAgo.days')}`
  }
}

export const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'K', 'M', 'G', 'T', 'P', 'E']
  const i = Math.min(Math.max(0, Math.floor(Math.log(bytes) / Math.log(k))), sizes.length - 1)
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

export type ProbeStatusKey = 'testedOk' | 'noRouting' | 'nat' | 'notAvailable'

export type DerivedProbeStatus = {
  version: 'ipv4' | 'ipv6'
  key: ProbeStatusKey,
  timestamp: number | null
}

const PROBE_PRIORITY: Record<ProbeStatusKey, number> = {
  testedOk: 3,
  noRouting: 2,
  nat: 1,
  notAvailable: 0
}

const evaluateSignal = (signal?: ProbeSignal): ProbeStatusKey => {
  if (!signal) return 'notAvailable'
  if (signal.nat) return 'nat'
  if (signal.status === ProbeHealthStatus.TestedOk) return 'testedOk'
  if (signal.status === ProbeHealthStatus.NoRouting) return 'noRouting'
  return 'notAvailable'
}

export const deriveProbeStatuses = (probe?: { ipv4?: ProbeSignal; ipv6?: ProbeSignal } | null): DerivedProbeStatus[] => {
  if (!probe) return []
  return (['ipv4', 'ipv6'] as const).map(version => ({
    version,
    key: evaluateSignal(probe[version]),
    timestamp: probe[version]?.timestamp || null
  }))
}

export const getProbeStatusWeight = (key: ProbeStatusKey) => PROBE_PRIORITY[key]

export const sessionMgmtSearchText = ref('')

export const isAdmin = computed(() => {
  const netAsn = (siteConfig.value.netAsn || '').replace(/^AS/i, '').trim()
  const userAsn = (currentAsn.value || '').replace(/^AS/i, '').trim()
  return loggedIn.value && !!netAsn && !!userAsn && netAsn === userAsn
})

const SUPPORTED_THEMES = ['light', 'dark'] as const
export type ThemeName = typeof SUPPORTED_THEMES[number]

export const THEME_STORAGE_KEY = 'theme'

export const isValidTheme = (candidate: unknown): candidate is ThemeName =>
  typeof candidate === 'string' && SUPPORTED_THEMES.includes(candidate as ThemeName)

export const themeName = ref<ThemeName>('light')

export const applyTheme = (newThemeName?: string, persist = false) => {
  const targetTheme: ThemeName = isValidTheme(newThemeName) ? newThemeName : 'light'
  themeName.value = targetTheme

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, targetTheme)
    } catch (error) {
      console.warn('Failed to persist theme preference', error)
    }
  }
}

applyTheme(undefined, false)

export const VAR_SIZE_LG = 992

export const manageSelectedTab = ref('mySessions')

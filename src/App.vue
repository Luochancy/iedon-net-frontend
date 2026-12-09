<!--
*******************************************************************
App.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { setLocale, SupportedLocale, SupportedLocales, initLocale } from './i18n/i18n'
import LayoutHeader from './components/LayoutHeader.vue'
import LayoutContent from './components/LayoutContent.vue'
import LayoutFooter from './components/LayoutFooter.vue'
import { useHeartBeat, applyTheme, themeName, isValidTheme, THEME_STORAGE_KEY, snackbar } from './common/helper'
import { syncAuthAcrossTabs } from './common/auth'
import type { ThemeName } from './common/helper'
import { resolveAcceptLanguage } from 'resolve-accept-language'
import { siteInfo, openGraph } from './branding'

const { t, locale: i18nLocale } = useI18n()
const vuetifyTheme = useTheme()

const updateMetaTags = () => {
    try {
        const description = siteInfo.description
        const keywords = siteInfo.keywords
        const ogTitle = openGraph.title
        const ogSiteName = openGraph.siteName

        const html = document.querySelector('html')
        html?.setAttribute('lang', i18nLocale.value.replace('_', '-'))

        let metaDesc = document.querySelector('meta[name="description"]')
        if (metaDesc) {
            metaDesc.setAttribute('content', description)
        } else {
            metaDesc = document.createElement('meta')
            metaDesc.setAttribute('name', 'description')
            metaDesc.setAttribute('content', description)
            document.head.appendChild(metaDesc)
        }

        let metaKeywords = document.querySelector('meta[name="keywords"]')
        if (metaKeywords) {
            metaKeywords.setAttribute('content', keywords)
        } else {
            metaKeywords = document.createElement('meta')
            metaKeywords.setAttribute('name', 'keywords')
            metaKeywords.setAttribute('content', keywords)
            document.head.appendChild(metaKeywords)
        }

        let ogTitleMeta = document.querySelector('meta[property="og:title"]')
        if (ogTitleMeta) {
            ogTitleMeta.setAttribute('content', ogTitle)
        } else {
            ogTitleMeta = document.createElement('meta')
            ogTitleMeta.setAttribute('property', 'og:title')
            ogTitleMeta.setAttribute('content', ogTitle)
            document.head.appendChild(ogTitleMeta)
        }

        let ogDescMeta = document.querySelector('meta[property="og:description"]')
        if (ogDescMeta) {
            ogDescMeta.setAttribute('content', description)
        } else {
            ogDescMeta = document.createElement('meta')
            ogDescMeta.setAttribute('property', 'og:description')
            ogDescMeta.setAttribute('content', description)
            document.head.appendChild(ogDescMeta)
        }

        let ogSiteNameMeta = document.querySelector('meta[property="og:site_name"]')
        if (ogSiteNameMeta) {
            ogSiteNameMeta.setAttribute('content', ogSiteName)
        } else {
            ogSiteNameMeta = document.createElement('meta')
            ogSiteNameMeta.setAttribute('property', 'og:site_name')
            ogSiteNameMeta.setAttribute('content', ogSiteName)
            document.head.appendChild(ogSiteNameMeta)
        }

        let ogUrlMeta = document.querySelector('meta[property="og:url"]')
        if (ogUrlMeta && openGraph.url) {
            ogUrlMeta.setAttribute('content', openGraph.url)
        }

        // @ts-ignore
        if (openGraph.image) {
            let ogImageMeta = document.querySelector('meta[property="og:image"]')
            if (ogImageMeta) {
                // @ts-ignore
                ogImageMeta.setAttribute('content', openGraph.image)
            } else {
                ogImageMeta = document.createElement('meta')
                ogImageMeta.setAttribute('property', 'og:image')
                // @ts-ignore
                ogImageMeta.setAttribute('content', openGraph.image)
                document.head.appendChild(ogImageMeta)
            }
        }
    } catch (error) {
        console.error('Failed to update meta tags:', error)
    }
}

let stopHeartBeat: (() => void) | null = null
let stopAuthSync: (() => void) | null = null

onMounted(async () => {
    let resolvedTheme: ThemeName = 'light'
    try {
        const storedTheme = localStorage.getItem(THEME_STORAGE_KEY)
        if (isValidTheme(storedTheme)) {
            resolvedTheme = storedTheme
        } else {
            const media = window.matchMedia('(prefers-color-scheme: dark)')
            resolvedTheme = media.matches ? 'dark' : 'light'
        }
    } catch (error) {
        console.warn('Failed to resolve theme preference, defaulting to light', error)
    }
    applyTheme(resolvedTheme, true)
    vuetifyTheme.global.name.value = resolvedTheme === 'dark' ? 'luocynetDark' : 'luocynetLight'

    const targetLocale = initLocale()
    i18nLocale.value = targetLocale
    setLocale(targetLocale)
    updateMetaTags()
    
    stopHeartBeat = useHeartBeat(t)
    stopAuthSync = syncAuthAcrossTabs(t)
})

onUnmounted(() => {
    if (stopHeartBeat) stopHeartBeat()
    if (stopAuthSync) stopAuthSync()
})
</script>

<template>
    <v-app>
        <layout-header />
        <v-main>
            <layout-content />
        </v-main>
        <layout-footer />

        <!-- MD3 Global Snackbar with disconnect detection -->
        <v-snackbar
            v-model="snackbar.show"
            :timeout="snackbar.timeout"
            :color="snackbar.color === 'info' ? 'inverse-surface' : snackbar.color"
            location="bottom end"
            rounded="xl"
            elevation="3"
        >
            <div class="d-flex align-center">
                <v-icon v-if="snackbar.color === 'error'" start size="20" class="mr-2">mdi-alert-circle-outline</v-icon>
                <v-icon v-else-if="snackbar.color === 'success'" start size="20" class="mr-2">mdi-check-circle-outline</v-icon>
                <v-icon v-else-if="snackbar.color === 'warning'" start size="20" class="mr-2">mdi-alert-outline</v-icon>
                <v-icon v-else start size="20" class="mr-2">mdi-information-outline</v-icon>
                {{ snackbar.text }}
            </div>
            <template #actions>
                <v-btn variant="text" @click="snackbar.show = false" size="small" icon="mdi-close" />
            </template>
        </v-snackbar>
    </v-app>
</template>

<style>
:root {
    --md-easing-emphasized: cubic-bezier(0.2, 0, 0, 1);
    --md-easing-emphasized-decel: cubic-bezier(0.05, 0.7, 0.1, 1);
    --md-easing-emphasized-accel: cubic-bezier(0.3, 0, 0.8, 0.15);
    --md-easing-standard: cubic-bezier(0.2, 0, 0, 1);
    --md-duration-short: 160ms;
    --md-duration-medium: 260ms;
    --md-duration-long: 380ms;
    --md-shape-sm: 8px;
    --md-shape-md: 12px;
    --md-shape-lg: 16px;
    --md-shape-xl: 24px;
    --md-shape-full: 9999px;
    --md-mono-font: 'JetBrains Mono', 'Roboto Mono', 'Fira Code', 'SF Mono', Consolas, monospace;
}

html,
#app {
    width: 100%;
    height: 100%;
}

body {
    margin: 0;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    background-color: rgb(var(--v-theme-background));
    color: rgb(var(--v-theme-on-surface));
}

* {
    box-sizing: border-box;
}

/* MD3 Typography & tactile press feedback */
.v-btn {
    text-transform: none !important;
    letter-spacing: 0.01em !important;
    font-weight: 500;
    transition: transform var(--md-duration-short) var(--md-easing-emphasized),
                background-color var(--md-duration-short) var(--md-easing-standard),
                border-color var(--md-duration-short) ease,
                opacity var(--md-duration-short) ease;
}

.v-btn:not(.v-btn--disabled):active {
    transform: scale(0.97);
}

.v-chip {
    transition: transform var(--md-duration-short) var(--md-easing-emphasized),
                background-color var(--md-duration-short) var(--md-easing-standard),
                border-color var(--md-duration-short) ease;
}

.v-tab {
    text-transform: none !important;
    letter-spacing: 0.01em !important;
    font-weight: 500;
}

/* MD3 Dialog tonal elevation & extra-large container shape (28px) */
.v-dialog > .v-overlay__content {
    transition: transform var(--md-duration-medium) var(--md-easing-emphasized-decel), opacity 0.2s ease;
}

.v-dialog > .v-overlay__content > .v-card {
    background-color: rgb(var(--v-theme-surface-container-low)) !important;
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.55);
    border-radius: 28px !important;
}

/* MD3 Data Table tonal header & clean divider */
.v-data-table {
    background-color: transparent !important;
}

.v-data-table thead th {
    color: rgb(var(--v-theme-on-surface-variant)) !important;
    font-weight: 600 !important;
    font-size: 0.78rem !important;
    letter-spacing: 0.02em;
}

.v-data-table tbody tr {
    transition: background-color 0.16s var(--md-easing-standard);
}

/* MD3 Card subtle hairline border */
.v-card--border {
    border-color: rgba(var(--v-theme-outline-variant), 0.55) !important;
}

/* MD3 Monospace tabular numbers utility */
.font-mono {
    font-family: var(--md-mono-font);
    font-variant-numeric: tabular-nums;
}

/* Skeleton pulse refinement */
.v-skeleton-loader {
    --skeleton-gradient: linear-gradient(90deg, transparent 0%, rgba(var(--v-theme-on-surface), 0.06) 40%, rgba(var(--v-theme-on-surface), 0.06) 60%, transparent 100%);
}

/* Progress linear smoother */
.v-progress-linear {
    transition: opacity 0.35s var(--md-easing-standard);
}

/* Reusable MD3 subtle entrance & smooth collapse utilities */
@keyframes md3-fade-up {
    from {
        opacity: 0;
        transform: translateY(10px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

.md3-fade-up {
    animation: md3-fade-up var(--md-duration-long) var(--md-easing-emphasized-decel) both;
}

@media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
    }
}
</style>

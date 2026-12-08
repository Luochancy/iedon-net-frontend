<!--
*******************************************************************
components/LayoutHeader.vue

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
import { useRouter } from 'vue-router'
import { useTheme } from 'vuetify'
import { setLocale, SupportedLocales, getLocaleName, getLocaleCodeAlias, SupportedLocale } from '../i18n/i18n'
import { currentAsn, loggedIn, themeName, showSnackbar, siteConfig, applyTheme, isAdmin, manageSelectedTab } from '../common/helper'
import config from "../config"
import { logos, logoAlt } from '../branding'

//@ts-ignore
import md5 from 'md5'

const { t, locale } = useI18n()

const selectedKeys = ref<string[]>(['home'])
const drawer = ref(false)

const router = useRouter()
const navigateTo = (path: string) => {
    router.replace({ path })
    window.scrollTo(0, 0)
    drawer.value = false
}

const goHome = () => navigateTo('/')
const openNodesPage = () => navigateTo('/nodes')
const openSigninPage = () => navigateTo('/signin')
const openAboutPage = () => navigateTo('/about')
const openLgPage = () => navigateTo('/lg')
const openBlog = () => {
    window.location.href = 'https://www.luochancy.com'
}

const signOut = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('asn')
    localStorage.removeItem('person')
    localStorage.removeItem('email')
    currentAsn.value = ''
    loggedIn.value = false
    window.location.href = '/'
    window.scrollTo(0, 0)
}

const setHeaderFocus = () => {
    const path = router.currentRoute.value.path
    const key = path.split('/')[1] || path
    switch (key) {
        case 'home': case '/': selectedKeys.value = ['home']; break;
        case 'nodes': selectedKeys.value = ['nodes']; break;
        case 'health': selectedKeys.value = ['health']; break;
        case 'about': selectedKeys.value = ['about']; break;
        default: selectedKeys.value = [key]; break;
    }
}

const stopWatchPagePath = watch(() => router.currentRoute.value.path, () => setHeaderFocus())

const asn = ref('')
const person = ref('')
const gravatarUrl = ref('')
const getGravatar = (_email: string) => `${config.gravatarUrlPrefix}${md5(_email.trim().toLocaleLowerCase())}`

const stopWatchLoggedIn = watch(() => loggedIn.value, (newValue: boolean, oldValue: boolean) => {
    if (newValue) {
        asn.value = localStorage.getItem('asn') || ''
        person.value = localStorage.getItem('person') || ''
        const rawEmail = localStorage.getItem('email') || ''
        gravatarUrl.value = rawEmail.length !== 0 ? getGravatar(rawEmail) : ''
    }
    if (oldValue && !newValue) {
        if (location.pathname.startsWith('/signin') || location.pathname.startsWith('/openAuth')) return
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
    }
})

asn.value = localStorage.getItem('asn') || ''
person.value = localStorage.getItem('person') || ''
const initEmail = localStorage.getItem('email') || ''
gravatarUrl.value = initEmail.length !== 0 ? getGravatar(initEmail) : ''
if (asn.value && localStorage.getItem('token')) {
    currentAsn.value = asn.value
    loggedIn.value = true
}

const logoSrc = computed(() => themeName.value === 'dark' ? logos.dark : logos.light)
const siteName = computed(() => siteConfig.value.netName || 'iEdon')

const isMobile = ref(window.innerWidth < 960)
const isScrolled = ref(false)
const handleResize = () => {
    isMobile.value = window.innerWidth < 960
}
const handleScroll = () => {
    isScrolled.value = window.scrollY > 4
}

// Theme toggle
const vuetifyTheme = useTheme()
const changeTheme = () => {
    const newTheme = themeName.value === 'light' ? 'dark' : 'light'
    applyTheme(newTheme, true)
    vuetifyTheme.global.name.value = newTheme === 'dark' ? 'luocynetDark' : 'luocynetLight'
}

onMounted(() => {
    setHeaderFocus()
    handleScroll()
    window.addEventListener('resize', handleResize)
    window.addEventListener('scroll', handleScroll, { passive: true })
})

onUnmounted(() => {
    stopWatchPagePath()
    stopWatchLoggedIn()
    window.removeEventListener('resize', handleResize)
    window.removeEventListener('scroll', handleScroll)
})

const redirectToManagePage = () => {
    router.replace({ path: '/manage' })
}

const login = () => {
    if (!loggedIn.value) {
        openSigninPage()
        return
    }
    redirectToManagePage()
}

const openHealthPage = () => navigateTo('/health')

const navItems = [
    { key: 'home', icon: 'mdi-home-outline', activeIcon: 'mdi-home', action: goHome },
    { key: 'nodes', icon: 'mdi-web', activeIcon: 'mdi-web', action: openNodesPage },
    { key: 'health', icon: 'mdi-heart-pulse', activeIcon: 'mdi-heart-pulse', action: openHealthPage },
    { key: 'lg', icon: 'mdi-magnify', activeIcon: 'mdi-magnify', action: openLgPage },
    { key: 'about', icon: 'mdi-information-outline', activeIcon: 'mdi-information', action: openAboutPage },
    { key: 'blog', icon: 'mdi-file-document-outline', activeIcon: 'mdi-file-document', action: openBlog },
]

const isOnManagePage = computed(() =>
    router.currentRoute.value.path.startsWith('/manage') ||
    router.currentRoute.value.path.startsWith('/admin')
)

const manageNavItems = computed(() => {
    if (!isAdmin.value) {
        return [
            { key: 'mySessions', icon: 'mdi-transit-connection-variant', label: t('pages.manage.mySessions'), to: { path: '/manage' } },
            { key: 'myAccount', icon: 'mdi-account-outline', label: t('pages.manage.myAccount'), to: { path: '/manage', query: { tab: 'account' } } },
        ]
    }
    return [
        { key: 'manageSessions', icon: 'mdi-transit-connection-variant', label: t('pages.manage.manageSessions'), to: { path: '/manage' } },
        { key: 'manageNodes', icon: 'mdi-earth', label: t('pages.manage.manageNodes'), to: { path: '/admin/nodes' } },
        { key: 'manageConfig', icon: 'mdi-cog-outline', label: t('pages.manage.manageConfig'), to: { path: '/manage', query: { tab: 'config' } } },
        { key: 'myAccount', icon: 'mdi-account-outline', label: t('pages.manage.myAccount'), to: { path: '/manage', query: { tab: 'account' } } },
    ]
})

const isManageNavActive = (key: string) => {
    const path = router.currentRoute.value.path
    const tab = router.currentRoute.value.query.tab
    if (path.startsWith('/admin/nodes')) return key === 'manageNodes'
    if (path === '/manage') {
        if (tab === 'account') return key === 'myAccount'
        if (tab === 'config') return key === 'manageConfig'
        return key === 'manageSessions' || key === 'mySessions'
    }
    return manageSelectedTab.value === key
}

const selectManageTab = (key: string) => {
    const item = manageNavItems.value.find(i => i.key === key)
    manageSelectedTab.value = key
    if (item?.to) {
        router.push(item.to)
    }
    drawer.value = false
    window.scrollTo(0, 0)
}

const getNavLabel = (key: string) => {
    const map: Record<string, string> = {
        home: 'header.home',
        nodes: 'header.nodes',
        health: 'header.health',
        lg: 'header.lg',
        about: 'header.about',
        blog: 'header.blog',
    }
    return t(map[key] || key)
}
</script>

<template>
    <!-- MD3 Modal Navigation Drawer -->
    <v-navigation-drawer
        v-model="drawer"
        temporary
        location="start"
        color="surface-container-low"
        width="300"
        class="md3-nav-drawer"
    >
        <v-list nav density="comfortable" bg-color="transparent" class="pa-3">
            <v-list-item class="mb-2 px-3">
                <v-list-item-title class="text-title-medium font-weight-bold" style="color: rgb(var(--v-theme-on-surface))">
                    {{ siteName }}
                </v-list-item-title>
            </v-list-item>

            <v-divider class="mb-2" />

            <v-list-item
                v-for="item in navItems"
                :key="item.key"
                :active="selectedKeys.includes(item.key)"
                :prepend-icon="selectedKeys.includes(item.key) ? item.activeIcon : item.icon"
                @click="item.action()"
                rounded="pill"
                active-class="md3-drawer-active"
                class="mb-1 px-4"
            >
                <v-list-item-title>{{ getNavLabel(item.key) }}</v-list-item-title>
            </v-list-item>

            <!-- Manage sub-navigation items (shown when on /manage or /admin route) -->
            <template v-if="isOnManagePage && loggedIn">
                <v-divider class="my-3" />
                <v-list-item class="mb-1 px-4">
                    <v-list-item-title class="text-caption font-weight-bold text-medium-emphasis text-uppercase">
                        {{ t('header.manage') }}
                    </v-list-item-title>
                </v-list-item>
                <v-list-item
                    v-for="item in manageNavItems"
                    :key="`manage-${item.key}`"
                    :active="isManageNavActive(item.key)"
                    :prepend-icon="item.icon"
                    @click="selectManageTab(item.key)"
                    rounded="pill"
                    active-class="md3-drawer-active"
                    class="mb-1 px-4"
                >
                    <v-list-item-title>{{ item.label }}</v-list-item-title>
                </v-list-item>
            </template>
        </v-list>
    </v-navigation-drawer>

    <!-- Pure MD3 Tinted Top App Bar -->
    <v-app-bar
        flat
        :color="isScrolled ? 'topbar-scrolled' : 'topbar'"
        elevation="0"
        :height="64"
        class="md3-app-bar"
        :class="{ 'md3-app-bar--scrolled': isScrolled }"
    >
        <div class="header-inner" :class="{ 'header-inner--mobile': isMobile }">
            <!-- Left: Mobile Menu + Logo -->
            <div class="header-left d-flex align-center">
                <v-app-bar-nav-icon v-if="isMobile" @click="drawer = !drawer" variant="text" color="on-surface" />
                <div class="d-flex align-center" :class="{ 'ml-1': isMobile }" style="cursor: pointer" @click="goHome">
                    <img
                        :src="logoSrc"
                        :alt="logoAlt.header"
                        class="header-logo"
                        :class="{ 'header-logo--mobile': isMobile }"
                    />
                </div>
            </div>

            <!-- Center: Desktop Nav Items with MD3 Active Indicator Pill -->
            <div v-if="!isMobile" class="header-nav d-flex align-center justify-center ga-1">
                <v-btn
                    v-for="item in navItems"
                    :key="item.key"
                    :variant="selectedKeys.includes(item.key) ? 'flat' : 'text'"
                    :color="selectedKeys.includes(item.key) ? 'secondary-container' : undefined"
                    :class="selectedKeys.includes(item.key) ? 'md3-nav-pill md3-nav-pill--active' : 'md3-nav-pill'"
                    @click="item.action()"
                    rounded="pill"
                    size="small"
                >
                    <v-icon start size="18">{{ selectedKeys.includes(item.key) ? item.activeIcon : item.icon }}</v-icon>
                    {{ getNavLabel(item.key) }}
                </v-btn>
            </div>

            <!-- Right: Actions -->
            <div class="header-right d-flex align-center justify-end ga-1">
                <!-- Theme Toggle -->
                <v-btn variant="text" icon size="small" rounded="pill" color="on-surface-variant" @click="changeTheme">
                    <v-icon size="20">{{ themeName === 'light' ? 'mdi-weather-night' : 'mdi-white-balance-sunny' }}</v-icon>
                </v-btn>

                <!-- Language Selector (both mobile and desktop) -->
                <v-menu location="bottom end" :offset="10" :close-on-content-click="true" location-strategy="connected">
                    <template #activator="{ props: menuProps }">
                        <v-btn v-bind="menuProps" variant="text" size="small" rounded="pill" class="px-2">
                            <span class="lang-flag-frame">
                                <img :src="`${config.root}flags/${getLocaleCodeAlias(locale as SupportedLocale)}.svg`" class="lang-flag-img" alt="" />
                            </span>
                        </v-btn>
                    </template>
                    <v-list density="compact" rounded="xl" bg-color="surface-container-low" elevation="3" width="210" class="pa-1">
                        <v-list-item
                            v-for="_locale in SupportedLocales"
                            :key="`lang-${_locale}`"
                            @click="locale = _locale as SupportedLocale; setLocale(_locale as SupportedLocale)"
                            :active="_locale === locale"
                            rounded="pill"
                            active-class="md3-drawer-active"
                        >
                            <template #prepend>
                                <span class="lang-flag-frame lang-flag-frame--menu mr-3">
                                    <img :src="`${config.root}flags/${getLocaleCodeAlias(_locale)}.svg`" class="lang-flag-img" alt="" />
                                </span>
                            </template>
                            <v-list-item-title>{{ getLocaleName(_locale) }}</v-list-item-title>
                            <template #append v-if="_locale === locale">
                                <v-icon size="16" color="primary">mdi-check</v-icon>
                            </template>
                        </v-list-item>
                    </v-list>
                </v-menu>

                <!-- Sign In / Profile -->
                <v-btn
                    v-if="!loggedIn"
                    variant="tonal"
                    color="primary"
                    @click="login"
                    rounded="pill"
                    :icon="isMobile"
                    size="small"
                    :class="isMobile ? 'ml-1' : 'px-4 ml-1'"
                    :aria-label="t('header.signIn')"
                >
                    <v-icon :start="!isMobile" size="16">mdi-login</v-icon>
                    <span v-if="!isMobile">{{ t('header.signIn') }}</span>
                </v-btn>
                <template v-else>
                    <v-btn variant="text" @click="redirectToManagePage" icon size="small" rounded="pill" class="ml-1">
                        <v-avatar v-if="gravatarUrl.length !== 0" size="28">
                            <v-img :src="gravatarUrl" />
                        </v-avatar>
                        <v-avatar v-else-if="person.substring(0, 1)" size="28" color="primary-container">
                            <span class="text-caption font-weight-bold" style="color: rgb(var(--v-theme-on-primary-container))">{{ person.substring(0, 1) }}</span>
                        </v-avatar>
                        <v-avatar v-else size="28" color="surface-container-high">
                            <v-icon size="16">mdi-account</v-icon>
                        </v-avatar>
                    </v-btn>
                    <v-dialog max-width="400">
                        <template #activator="{ props: dialogProps }">
                            <v-btn v-bind="dialogProps" variant="text" icon size="small" rounded="pill" color="on-surface-variant">
                                <v-icon size="19">mdi-logout</v-icon>
                            </v-btn>
                        </template>
                        <template #default="{ isActive }">
                            <v-card rounded="xl" class="pa-2">
                                <v-card-title class="text-h6">{{ t('header.signOut') }}</v-card-title>
                                <v-card-text class="text-body-2 pb-2 text-medium-emphasis">{{ t('header.signOutConfirm') }}</v-card-text>
                                <v-card-actions>
                                    <v-spacer />
                                    <v-btn variant="text" @click="isActive.value = false" rounded="pill">{{ t('common.cancel') }}</v-btn>
                                    <v-btn color="error" variant="tonal" @click="signOut(); isActive.value = false" rounded="pill">{{ t('common.ok') }}</v-btn>
                                </v-card-actions>
                            </v-card>
                        </template>
                    </v-dialog>
                </template>
            </div>
        </div>
    </v-app-bar>
</template>

<style scoped>
.md3-app-bar {
    transition: background-color 0.24s var(--md-easing-emphasized), border-color 0.24s ease;
    border-bottom: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}

.md3-app-bar--scrolled {
    border-bottom-color: rgba(var(--v-theme-outline-variant), 0.78);
}

.lang-flag-frame {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 15px;
    border-radius: 4px;
    overflow: hidden;
    border: 1px solid rgba(var(--v-theme-outline), 0.28);
    flex-shrink: 0;
}

.lang-flag-frame--menu {
    width: 24px;
    height: 16px;
}

.lang-flag-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    transform: scale(1.04);
    display: block;
}

.header-inner {
    width: 100%;
    max-width: 1200px;
    margin: 0 auto;
    padding-inline: 24px;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 12px;
}

.header-inner--mobile {
    max-width: none;
    padding-inline: 8px 12px;
    display: flex;
    justify-content: space-between;
}

.header-left {
    justify-self: start;
}

.header-nav {
    justify-self: center;
}

.header-right {
    justify-self: end;
}

.header-logo {
    height: 34px;
    width: auto;
    max-width: 160px;
    display: block;
    object-fit: contain;
}

.header-logo--mobile {
    height: 28px;
    max-width: 120px;
}

.md3-nav-pill {
    padding-inline: 16px !important;
    height: 36px !important;
    color: rgb(var(--v-theme-on-surface-variant)) !important;
    font-weight: 500;
}

.md3-nav-pill--active {
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600 !important;
}

.md3-nav-drawer {
    border-top-right-radius: 24px !important;
    border-bottom-right-radius: 24px !important;
}

:deep(.md3-drawer-active) {
    background-color: rgb(var(--v-theme-secondary-container)) !important;
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600;
}
</style>

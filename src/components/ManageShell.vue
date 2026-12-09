<!--
*******************************************************************
components/ManageShell.vue

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { currentAsn, isAdmin, loggedIn, manageSelectedTab } from '../common/helper'
import { sessionPerson } from '../common/auth'

export type ManageSectionKey = 'sessions' | 'nodes' | 'config' | 'account'

const props = defineProps<{
    activeSection: ManageSectionKey
    subtitle?: string
}>()

const { t } = useI18n()
const router = useRouter()
const route = useRoute()

const asnDisplay = currentAsn
const personName = computed(() => {
    const name = sessionPerson.value.trim()
    return asnDisplay.value && name.replace(/^AS/i, '').trim() === asnDisplay.value ? '' : name
})

interface NavTabItem {
    key: ManageSectionKey
    legacyKey: string
    icon: string
    activeIcon: string
    label: string
    to: { path: string; query?: Record<string, string> }
}

const navTabs = computed<NavTabItem[]>(() => {
    if (!isAdmin.value) {
        const tabs: NavTabItem[] = [
            {
                key: 'sessions',
                legacyKey: 'mySessions',
                icon: 'mdi-transit-connection-variant',
                activeIcon: 'mdi-transit-connection-variant',
                label: t('pages.manage.mySessions'),
                to: { path: '/manage' },
            },
            {
                key: 'account',
                legacyKey: 'myAccount',
                icon: 'mdi-account-outline',
                activeIcon: 'mdi-account',
                label: t('pages.manage.myAccount'),
                to: { path: '/manage', query: { tab: 'account' } },
            },
        ]
        return tabs.filter(tab => loggedIn.value || tab.key === 'account')
    }
    return [
        {
            key: 'sessions',
            legacyKey: 'manageSessions',
            icon: 'mdi-transit-connection-variant',
            activeIcon: 'mdi-transit-connection-variant',
            label: t('pages.manage.manageSessions'),
            to: { path: '/manage' },
        },
        {
            key: 'nodes',
            legacyKey: 'manageNodes',
            icon: 'mdi-earth',
            activeIcon: 'mdi-earth',
            label: t('pages.manage.manageNodes'),
            to: { path: '/admin/nodes' },
        },
        {
            key: 'config',
            legacyKey: 'manageConfig',
            icon: 'mdi-cog-outline',
            activeIcon: 'mdi-cog',
            label: t('pages.manage.manageConfig'),
            to: { path: '/manage', query: { tab: 'config' } },
        },
        {
            key: 'account',
            legacyKey: 'myAccount',
            icon: 'mdi-account-outline',
            activeIcon: 'mdi-account',
            label: t('pages.manage.myAccount'),
            to: { path: '/manage', query: { tab: 'account' } },
        },
    ]
})

const activeTabMeta = computed(() =>
    navTabs.value.find((item) => item.key === props.activeSection) || navTabs.value[0]
)

const goTab = (tab: NavTabItem) => {
    manageSelectedTab.value = tab.legacyKey
    const samePath = route.path === tab.to.path
    const currentTabQuery = typeof route.query.tab === 'string' ? route.query.tab : undefined
    const targetTabQuery = tab.to.query?.tab
    if (samePath && currentTabQuery === targetTabQuery) return
    router.push(tab.to)
}
</script>

<template>
    <div class="manage-shell">
        <!-- Unified Centered Page Header (matches /nodes, /health, /lg) -->
        <div class="page-header">
            <h1 class="text-h4 font-weight-bold d-flex align-center justify-center ga-3 mb-2">
                <v-icon size="32" color="primary">{{ activeTabMeta?.activeIcon || 'mdi-view-dashboard-outline' }}</v-icon>
                {{ activeTabMeta?.label }}
            </h1>
            <div class="d-flex align-center justify-center flex-wrap ga-2">
                <v-chip
                    v-if="asnDisplay"
                    size="small"
                    variant="tonal"
                    color="primary"
                    rounded="pill"
                    prepend-icon="mdi-identifier"
                    class="font-mono font-weight-medium"
                >
                    AS{{ asnDisplay }}
                </v-chip>
                <v-chip
                    v-if="isAdmin"
                    size="small"
                    variant="tonal"
                    color="tertiary"
                    rounded="pill"
                    prepend-icon="mdi-shield-crown-outline"
                    class="font-weight-medium"
                >
                    Admin
                </v-chip>
                <span v-if="subtitle || personName" class="text-body-2 text-medium-emphasis">
                    {{ subtitle || personName }}
                </span>
            </div>
        </div>

        <!-- Unified MD3 Segmented Pill Navigation (visible on both desktop & mobile) -->
        <div class="manage-nav-wrapper d-flex justify-center mb-7">
            <div class="manage-nav-tray">
                <v-btn
                    v-for="tab in navTabs"
                    :key="tab.key"
                    :variant="props.activeSection === tab.key ? 'flat' : 'text'"
                    :color="props.activeSection === tab.key ? 'secondary-container' : undefined"
                    :class="props.activeSection === tab.key ? 'manage-nav-pill manage-nav-pill--active' : 'manage-nav-pill'"
                    rounded="pill"
                    size="small"
                    @click="goTab(tab)"
                >
                    <v-icon start size="18">{{ props.activeSection === tab.key ? tab.activeIcon : tab.icon }}</v-icon>
                    {{ tab.label }}
                </v-btn>
            </div>
        </div>

        <!-- Workspace Body -->
        <div class="manage-shell-body">
            <slot />
        </div>
    </div>
</template>

<style scoped>
.manage-shell {
    max-width: 1200px;
    margin: 0 auto;
    padding: 24px;
    min-height: 75vh;
}

.page-header {
    text-align: center;
    margin: 12px auto 24px;
}

.manage-nav-wrapper {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
}
.manage-nav-wrapper::-webkit-scrollbar {
    display: none;
}

.manage-nav-tray {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px;
    border-radius: 9999px;
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
    white-space: nowrap;
}

.manage-nav-pill {
    padding-inline: 18px !important;
    height: 38px !important;
    color: rgb(var(--v-theme-on-surface-variant)) !important;
    font-weight: 500;
    letter-spacing: 0;
}

.manage-nav-pill--active {
    color: rgb(var(--v-theme-on-secondary-container)) !important;
    font-weight: 600 !important;
}

@media (max-width: 768px) {
    .manage-shell {
        padding: 16px;
    }
    .page-header {
        margin: 8px auto 20px;
    }
    .manage-nav-pill {
        padding-inline: 14px !important;
        height: 36px !important;
    }
}
</style>

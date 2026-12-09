<!--
*******************************************************************
pages/manage/myAccount.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { currentAsn, isAdmin, showSnackbar } from '../../common/helper'
import { authenticated, browserSession, selectSessionAsn, sessionAvatar, sessionEmail, sessionPerson, signingOut, signOut } from '../../common/auth'
import { makeRequest, WhoisResponse } from '../../common/packetHandler'
import config from "../../config"

//@ts-ignore
import md5 from 'md5'

const { t } = useI18n()
const router = useRouter()

const asn = currentAsn
const person = sessionPerson
const whoisData = ref<WhoisResponse | null>(null)
const whoisLoading = ref(false)
const signOutDialogOpen = ref(false)
const brokenAvatar = ref('')
const selectingAsn = ref(false)
const selectedAsn = ref<number | null>(null)
const authorizedAsns = computed(() => browserSession.value?.authorizedAsns ?? [])
const asnOptions = computed(() => authorizedAsns.value.map(value => ({ title: `AS${value}`, value })))

const getGravatar = (_email: string) => `${config.gravatarUrlPrefix}${md5(_email.trim().toLocaleLowerCase())}`
const avatarUrl = computed(() => sessionAvatar.value || (sessionEmail.value ? getGravatar(sessionEmail.value) : ''))

const fetchWhois = async () => {
    const requestedAsn = asn.value
    if (!requestedAsn) return
    try {
        whoisLoading.value = true
        const resp = await makeRequest(t, '/whois')
        if (requestedAsn === asn.value && resp.success && resp.response) {
            whoisData.value = resp.response as WhoisResponse
        }
    } catch (error) {
        console.error(error)
    } finally {
        whoisLoading.value = false
    }
}

const copyValue = async (val: string) => {
    if (!val) return
    try {
        await navigator.clipboard.writeText(val)
        showSnackbar(t('pages.nodes.copied'), 'info')
    } catch {
        // ignore
    }
}

const doSignOut = async () => {
    if (await signOut(t)) window.location.assign('/')
}

async function activateAsn() {
    const target = selectedAsn.value
    if (!target || selectingAsn.value) return
    selectingAsn.value = true
    try {
        if (await selectSessionAsn(t, target)) await router.replace({ name: 'manage' })
    } finally {
        selectingAsn.value = false
    }
}

const toList = (val: string | string[] | undefined): string[] => {
    if (!val) return []
    return Array.isArray(val) ? val : [val]
}

watch(asn, () => {
    whoisData.value = null
    selectedAsn.value = browserSession.value?.activeAsn ?? null
    void fetchWhois()
}, { immediate: true })

onMounted(() => {
    if (!authenticated.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
        return
    }
})
</script>

<template>
    <div class="my-account-page">
        <!-- Identity Hero Card -->
        <v-card rounded="xl" elevation="0" color="surface-container-low" class="account-card pa-6 mb-6">
            <div class="d-flex align-center justify-space-between flex-wrap ga-4">
                <div class="d-flex align-center ga-4 min-width-0">
                    <v-avatar size="60" rounded="xl" v-if="avatarUrl && avatarUrl !== brokenAvatar">
                        <v-img :src="avatarUrl" @error="brokenAvatar = avatarUrl" />
                    </v-avatar>
                    <v-avatar size="60" rounded="xl" color="primary-container" v-else-if="person.substring(0, 1) || asn.slice(-4)">
                        <span class="text-h5 font-weight-bold" style="color: rgb(var(--v-theme-on-primary-container))">
                            {{ person.substring(0, 1) || asn.slice(-2) }}
                        </span>
                    </v-avatar>
                    <v-avatar size="60" rounded="xl" color="surface-container-high" v-else>
                        <v-icon size="28">mdi-account</v-icon>
                    </v-avatar>
                    <div class="min-width-0">
                        <div class="d-flex align-center flex-wrap ga-2">
                            <h2 class="text-h6 font-weight-bold text-truncate" style="color: rgb(var(--v-theme-on-surface))">
                                {{ person || (asn ? `AS${asn}` : t('pages.manage.myAccount')) }}
                            </h2>
                            <v-chip
                                v-if="isAdmin"
                                size="x-small"
                                color="tertiary"
                                variant="tonal"
                                rounded="pill"
                                prepend-icon="mdi-shield-crown-outline"
                            >
                                Admin
                            </v-chip>
                        </div>
                        <div v-if="asn" class="d-flex align-center ga-2 mt-1">
                            <v-chip
                                size="small"
                                variant="tonal"
                                color="primary"
                                rounded="lg"
                                class="font-mono cursor-pointer"
                                @click="copyValue(`AS${asn}`)"
                            >
                                AS{{ asn }}
                                <v-icon end size="13">mdi-content-copy</v-icon>
                            </v-chip>
                            <span v-if="whoisData?.asName" class="text-body-2 text-medium-emphasis font-mono">
                                {{ whoisData.asName }}
                            </span>
                        </div>
                    </div>
                </div>

                <div class="d-flex align-center ga-2">
                    <v-btn
                        v-if="asn"
                        variant="tonal"
                        rounded="pill"
                        size="small"
                        prepend-icon="mdi-refresh"
                        :loading="whoisLoading"
                        @click="fetchWhois"
                    >
                        {{ t('pages.metrics.refresh') }}
                    </v-btn>
                    <v-btn
                        variant="outlined"
                        color="error"
                        rounded="pill"
                        size="small"
                        prepend-icon="mdi-logout"
                        @click="signOutDialogOpen = true"
                    >
                        {{ t('header.signOut') }}
                    </v-btn>
                </div>
            </div>
        </v-card>

        <v-card v-if="asnOptions.length > 1 || (!asn && asnOptions.length)" rounded="xl" elevation="0" color="surface-container-low" class="account-card pa-6 mb-6">
            <div class="d-flex flex-wrap align-center ga-3">
                <v-select v-model="selectedAsn" :items="asnOptions" :label="t('pages.signIn.selectAsn')"
                    variant="outlined" density="compact" hide-details :disabled="selectingAsn" />
                <v-btn color="primary" rounded="pill" :disabled="!selectedAsn || String(selectedAsn) === asn"
                    :loading="selectingAsn" @click="activateAsn">{{ t('pages.signIn.continue') }}</v-btn>
            </div>
        </v-card>
        <v-alert v-else-if="!asn" type="info" variant="tonal" rounded="xl">{{ t('pages.signIn.noNetworkAccess') }}</v-alert>

        <!-- DN42 WHOIS Info -->
        <v-card v-if="asn" rounded="xl" elevation="0" color="surface-container-low" class="account-card pa-6">
            <div class="d-flex align-center justify-space-between ga-2 mb-5">
                <div class="d-flex align-center ga-3">
                    <div class="section-icon section-icon--primary">
                        <v-icon size="20">mdi-database-search-outline</v-icon>
                    </div>
                    <div>
                        <h3 class="text-subtitle-1 font-weight-semibold" style="color: rgb(var(--v-theme-on-surface))">
                            DN42 WHOIS
                        </h3>
                        <div v-if="whoisData?.source" class="text-caption text-medium-emphasis font-mono">
                            {{ whoisData.source }}
                        </div>
                    </div>
                </div>
                <v-chip v-if="whoisData?.status" size="small" color="success" variant="tonal" rounded="pill">
                    {{ whoisData.status }}
                </v-chip>
            </div>

            <v-progress-linear v-if="whoisLoading" indeterminate color="primary" rounded class="mb-4" />

            <template v-else-if="whoisData">
                <v-row>
                    <!-- AS Registration Details -->
                    <v-col cols="12" md="6">
                        <div class="whois-group pa-4 rounded-xl h-100">
                            <div class="group-title mb-3">{{ t('pages.manage.account.registrationInfo') }}</div>
                            <div class="whois-list">
                                <div class="whois-item" v-if="whoisData.asn">
                                    <span class="whois-label">{{ t('pages.manage.account.asn') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(whoisData.asn)">
                                        {{ whoisData.asn }}
                                    </span>
                                </div>
                                <div class="whois-item" v-if="whoisData.asName">
                                    <span class="whois-label">{{ t('pages.manage.account.asName') }}</span>
                                    <span class="whois-value font-mono">{{ whoisData.asName }}</span>
                                </div>
                                <div class="whois-item" v-if="whoisData.descr">
                                    <span class="whois-label">{{ t('pages.manage.account.descr') }}</span>
                                    <span class="whois-value">{{ whoisData.descr }}</span>
                                </div>
                                <div class="whois-item" v-if="whoisData.country">
                                    <span class="whois-label">{{ t('pages.manage.account.country') }}</span>
                                    <span class="whois-value font-mono">{{ whoisData.country.toUpperCase() }}</span>
                                </div>
                                <div class="whois-item" v-if="whoisData.org">
                                    <span class="whois-label">{{ t('pages.manage.account.org') }}</span>
                                    <span class="whois-value font-mono">{{ whoisData.org }}</span>
                                </div>
                            </div>
                        </div>
                    </v-col>

                    <!-- Maintainers & Contacts -->
                    <v-col cols="12" md="6">
                        <div class="whois-group pa-4 rounded-xl h-100">
                            <div class="group-title mb-3">{{ t('pages.manage.account.maintainerInfo') }}</div>
                            <div class="whois-list">
                                <div class="whois-item" v-if="whoisData.adminC">
                                    <span class="whois-label">{{ t('pages.manage.account.adminC') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(whoisData.adminC)">{{ whoisData.adminC }}</span>
                                </div>
                                <div class="whois-item" v-if="whoisData.techC">
                                    <span class="whois-label">{{ t('pages.manage.account.techC') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(whoisData.techC)">{{ whoisData.techC }}</span>
                                </div>
                                <div class="whois-item" v-for="mnt in toList(whoisData.mntBy)" :key="'mnt-' + mnt">
                                    <span class="whois-label">{{ t('pages.manage.account.mntBy') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(mnt)">{{ mnt }}</span>
                                </div>
                                <div class="whois-item" v-for="mnt in toList(whoisData.mntLower)" :key="'mntl-' + mnt">
                                    <span class="whois-label">{{ t('pages.manage.account.mntLower') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(mnt)">{{ mnt }}</span>
                                </div>
                                <div class="whois-item" v-for="mnt in toList(whoisData.mntRoutes)" :key="'mntr-' + mnt">
                                    <span class="whois-label">{{ t('pages.manage.account.mntRoutes') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(mnt)">{{ mnt }}</span>
                                </div>
                                <div class="whois-item" v-if="whoisData.notify">
                                    <span class="whois-label">{{ t('pages.manage.account.notify') }}</span>
                                    <span class="whois-value font-mono cursor-pointer" @click="copyValue(whoisData.notify)">{{ whoisData.notify }}</span>
                                </div>
                            </div>
                        </div>
                    </v-col>
                </v-row>

                <div v-if="whoisData.remarks" class="mt-4">
                    <span class="whois-label d-block mb-2">{{ t('pages.manage.account.remarks') }}</span>
                    <div class="whois-remarks font-mono">
                        <span v-for="line in toList(whoisData.remarks)" :key="line">{{ line }}</span>
                    </div>
                </div>
            </template>

            <v-alert v-else type="info" variant="tonal" rounded="xl">
                {{ t('pages.manage.account.whoisUnavailable') }}
            </v-alert>
        </v-card>

        <!-- Sign out confirmation dialog -->
        <v-dialog v-model="signOutDialogOpen" max-width="400">
            <v-card rounded="xl" color="surface-container-low" class="pa-2">
                <v-card-title class="text-h6 pt-4 px-5">{{ t('header.signOut') }}</v-card-title>
                <v-card-text class="text-body-2 text-medium-emphasis px-5">
                    {{ t('header.signOutConfirm') }}
                </v-card-text>
                <v-card-actions class="px-5 pb-4">
                    <v-spacer />
                    <v-btn variant="text" rounded="pill" @click="signOutDialogOpen = false">{{ t('common.cancel') }}</v-btn>
                    <v-btn color="error" variant="flat" rounded="pill" class="px-5" :loading="signingOut" @click="doSignOut">{{ t('common.ok') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<style scoped>
.my-account-page {
    max-width: 980px;
    margin: 0 auto;
}

.min-width-0 {
    min-width: 0;
}

.account-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}

.section-icon {
    width: 40px;
    height: 40px;
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.section-icon--primary {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}

.whois-group {
    background-color: rgb(var(--v-theme-surface-container-high));
}

.group-title {
    font-size: 12px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface-variant));
    letter-spacing: 0.03em;
}

.whois-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.whois-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.whois-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    color: rgb(var(--v-theme-on-surface-variant));
    letter-spacing: 0.4px;
}

.whois-value {
    font-size: 13px;
    color: rgb(var(--v-theme-on-surface));
    word-break: break-all;
}

.whois-remarks {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: rgb(var(--v-theme-on-surface-variant));
    padding: 14px 16px;
    border-radius: 16px;
    background: rgb(var(--v-theme-surface-container-high));
}

.cursor-pointer {
    cursor: pointer;
}
</style>

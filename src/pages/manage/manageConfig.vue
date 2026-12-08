<!--
*******************************************************************
pages/manage/manageConfig.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ASN_MAX, ASN_MIN, loggedIn, nullOrEmpty, refreshSiteConfig, siteConfig, showSnackbar } from '../../common/helper'
import { makeRequest } from '../../common/packetHandler'

const { t } = useI18n()
const router = useRouter()

const loading = ref(false)
const configForm = ref({ ...siteConfig.value })
const savedSnapshot = ref({ ...siteConfig.value })

const hasChanges = computed(() => {
    const a = configForm.value
    const b = savedSnapshot.value
    return (
        String(a.netAsn ?? '') !== String(b.netAsn ?? '') ||
        (a.netName || '') !== (b.netName || '') ||
        (a.netDesc || '') !== (b.netDesc || '') ||
        (a.footerText || '') !== (b.footerText || '') ||
        (a.maintenanceText || '') !== (b.maintenanceText || '')
    )
})

const resetChanges = () => {
    configForm.value = { ...savedSnapshot.value }
}

onMounted(async () => {
    if (!loggedIn.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
        return
    }
    loading.value = true
    try {
        await refreshSiteConfig(t)
        configForm.value = { ...siteConfig.value }
        savedSnapshot.value = { ...siteConfig.value }
    } finally {
        loading.value = false
    }
})

const saveConfig = async () => {
    const trimmedAsn = String(configForm.value.netAsn ?? '').trim()
    const parsedAsn = Number(trimmedAsn)
    if (nullOrEmpty(trimmedAsn) || !/^\d+$/.test(trimmedAsn) || nullOrEmpty(configForm.value.netName) ||
        !Number.isSafeInteger(parsedAsn) || parsedAsn < ASN_MIN || parsedAsn > ASN_MAX) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }
    try {
        loading.value = true
        const resp = await makeRequest(t, '/admin', {
            action: 'config',
            netAsn: trimmedAsn,
            netName: configForm.value.netName,
            netDesc: configForm.value.netDesc || null,
            footerText: configForm.value.footerText || null,
            maintenanceText: configForm.value.maintenanceText || null
        })
        if (resp.success) {
            showSnackbar(t('notification.success'), 'success')
        }
    } catch (error) {
        console.error(error)
    } finally {
        await refreshSiteConfig(t)
        configForm.value = { ...siteConfig.value }
        savedSnapshot.value = { ...siteConfig.value }
        loading.value = false
    }
}
</script>

<template>
    <div class="manage-config-wrapper">
        <v-progress-linear v-if="loading" indeterminate color="primary" rounded class="mb-4" />

        <v-form @submit.prevent="saveConfig">
            <v-row>
                <!-- Left Column: Network Identity -->
                <v-col cols="12" md="6">
                    <v-card rounded="xl" elevation="0" color="surface-container-low" class="config-section-card pa-6 h-100">
                        <div class="d-flex align-center ga-3 mb-5">
                            <div class="section-icon section-icon--primary">
                                <v-icon size="20">mdi-lan-connect</v-icon>
                            </div>
                            <div>
                                <h2 class="text-subtitle-1 font-weight-semibold" style="color: rgb(var(--v-theme-on-surface))">
                                    {{ t('pages.manage.config.identitySection') }}
                                </h2>
                                <div class="text-caption text-medium-emphasis">
                                    {{ t('pages.manage.config.changeConfig') }}
                                </div>
                            </div>
                        </div>

                        <v-text-field
                            v-model="configForm.netAsn"
                            type="number"
                            prefix="AS"
                            :label="t('pages.manage.config.netAsn')"
                            :placeholder="t('pages.signIn.asnPlaceholder')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            class="mb-2"
                        />
                        <v-text-field
                            v-model="configForm.netName"
                            :label="t('pages.manage.config.netName')"
                            :placeholder="t('pages.manage.config.netName')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            class="mb-2"
                        />
                        <v-textarea
                            auto-grow
                            rows="3"
                            v-model="configForm.netDesc"
                            :label="t('pages.manage.config.netDesc')"
                            :placeholder="t('pages.manage.config.netDesc')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            hide-details
                        />
                    </v-card>
                </v-col>

                <!-- Right Column: Notices & Footer -->
                <v-col cols="12" md="6">
                    <v-card rounded="xl" elevation="0" color="surface-container-low" class="config-section-card pa-6 h-100">
                        <div class="d-flex align-center ga-3 mb-5">
                            <div class="section-icon section-icon--tertiary">
                                <v-icon size="20">mdi-bullhorn-outline</v-icon>
                            </div>
                            <div>
                                <h2 class="text-subtitle-1 font-weight-semibold" style="color: rgb(var(--v-theme-on-surface))">
                                    {{ t('pages.manage.config.noticeSection') }}
                                </h2>
                                <div class="text-caption text-medium-emphasis">
                                    {{ t('pages.manage.config.noticeHint') }}
                                </div>
                            </div>
                        </div>

                        <v-textarea
                            auto-grow
                            rows="3"
                            v-model="configForm.footerText"
                            :label="t('pages.manage.config.footerText')"
                            :placeholder="t('pages.manage.config.footerText')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            class="mb-3"
                        />
                        <v-textarea
                            auto-grow
                            rows="3"
                            v-model="configForm.maintenanceText"
                            :label="t('pages.manage.config.maintenanceText')"
                            :placeholder="t('pages.manage.config.maintenanceText')"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            hide-details
                        />
                    </v-card>
                </v-col>
            </v-row>

            <!-- Action Bar -->
            <div class="config-actions-bar d-flex align-center justify-space-between flex-wrap ga-3 mt-6 pa-4 rounded-xl">
                <div class="d-flex align-center ga-2 text-caption text-medium-emphasis">
                    <v-icon size="16" :color="hasChanges ? 'warning' : 'success'">
                        {{ hasChanges ? 'mdi-circle-edit-outline' : 'mdi-check-circle-outline' }}
                    </v-icon>
                    <span>{{ hasChanges ? t('pages.manage.config.unsavedChanges') : t('pages.manage.config.allSaved') }}</span>
                </div>
                <div class="d-flex align-center ga-2">
                    <v-btn
                        v-if="hasChanges"
                        variant="text"
                        rounded="pill"
                        :disabled="loading"
                        @click="resetChanges"
                    >
                        {{ t('pages.manage.config.reset') }}
                    </v-btn>
                    <v-btn
                        type="submit"
                        color="primary"
                        variant="flat"
                        rounded="pill"
                        size="large"
                        class="px-7"
                        prepend-icon="mdi-content-save-outline"
                        :loading="loading"
                        :disabled="!hasChanges && !loading"
                    >
                        {{ t('pages.manage.config.save') }}
                    </v-btn>
                </div>
            </div>
        </v-form>
    </div>
</template>

<style scoped>
.manage-config-wrapper {
    max-width: 980px;
    margin: 0 auto;
}

.config-section-card {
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

.section-icon--tertiary {
    background-color: rgb(var(--v-theme-tertiary-container));
    color: rgb(var(--v-theme-on-tertiary-container));
}

.config-actions-bar {
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}
</style>

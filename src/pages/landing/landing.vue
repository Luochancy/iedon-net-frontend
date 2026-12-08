<!--
*******************************************************************
pages/landing/landing.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<template>
    <div class="landing-page">
        <!-- Hero Section -->
        <section class="hero-section">
            <v-container style="max-width: 1120px">
                <div class="d-flex flex-column align-center text-center py-10 py-md-16 ga-5">
                    <!-- ASN Assist Chip -->
                    <v-chip
                        v-if="siteConfig?.netAsn"
                        color="primary"
                        variant="tonal"
                        size="large"
                        rounded="pill"
                        prepend-icon="mdi-lan-connect"
                        class="asn-chip font-mono font-weight-semibold px-5"
                    >
                        AS{{ siteConfig.netAsn }}
                    </v-chip>

                    <!-- Display Title -->
                    <h1 class="hero-title text-h3 text-sm-h2 text-md-h1 font-weight-bold">
                        {{ siteConfig?.netName }}
                    </h1>

                    <!-- Subtitle -->
                    <p class="hero-subtitle text-body-1 text-md-h6 font-weight-regular text-medium-emphasis">
                        {{ siteInfo.landingSubtitle }}
                    </p>

                    <!-- MD3 Primary CTA -->
                    <div class="d-flex mt-2 justify-center">
                        <v-btn
                            color="primary"
                            variant="flat"
                            size="x-large"
                            rounded="pill"
                            class="px-8"
                            @click="startPeering"
                        >
                            <v-icon start>mdi-lightning-bolt</v-icon>
                            {{ t('pages.landing.startPeering') }}
                        </v-btn>
                    </div>
                </div>
            </v-container>
        </section>

        <!-- MD3 Tonal Metric Cards -->
        <section class="stats-section">
            <v-container style="max-width: 1120px" class="pt-4 pb-12 pt-md-8 pb-md-16">
                <v-row>
                    <v-col cols="12" md="4">
                        <v-card rounded="xl" elevation="0" color="surface-container-low" class="stat-card pa-6">
                            <div class="d-flex align-center ga-4">
                                <div class="stat-icon stat-icon--primary">
                                    <v-icon size="26">mdi-server-network</v-icon>
                                </div>
                                <div>
                                    <div class="stat-number text-h3 font-weight-bold font-mono">{{ totalRouters }}</div>
                                    <div class="text-body-2 text-medium-emphasis mt-1">{{ t('pages.nodes.totalRouters') }}</div>
                                </div>
                            </div>
                        </v-card>
                    </v-col>
                    <v-col cols="12" md="4">
                        <v-card rounded="xl" elevation="0" color="surface-container-low" class="stat-card pa-6">
                            <div class="d-flex align-center ga-4">
                                <div class="stat-icon stat-icon--success">
                                    <v-icon size="26">mdi-flash-outline</v-icon>
                                </div>
                                <div>
                                    <div class="stat-number text-h3 font-weight-bold font-mono">{{ availableForAuto }}</div>
                                    <div class="text-body-2 text-medium-emphasis mt-1">{{ t('pages.nodes.availableForAuto') }}</div>
                                </div>
                            </div>
                        </v-card>
                    </v-col>
                    <v-col cols="12" md="4">
                        <v-card rounded="xl" elevation="0" color="surface-container-low" class="stat-card pa-6">
                            <div class="d-flex align-center ga-4">
                                <div class="stat-icon stat-icon--tertiary">
                                    <v-icon size="26">mdi-transit-connection-variant</v-icon>
                                </div>
                                <div>
                                    <div class="stat-number text-h3 font-weight-bold font-mono">{{ totalSessions }}</div>
                                    <div class="text-body-2 text-medium-emphasis mt-1">{{ t('pages.nodes.totalSessions') }}</div>
                                </div>
                            </div>
                        </v-card>
                    </v-col>
                </v-row>
            </v-container>
        </section>
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { makeRequest, RouterMetadata, RoutersResponse } from '../../common/packetHandler'
import { registerPageTitle, siteConfig } from '../../common/helper'
import { siteInfo } from '../../branding'

const { t } = useI18n()
const router = useRouter()

const nodes = ref<RouterMetadata[]>([])

const totalRouters = computed(() => nodes.value.length)
const totalSessions = computed(() => nodes.value.reduce((sum, r) => sum + r.sessionCount, 0))
const availableForAuto = computed(() => nodes.value.filter(r => r.openPeering && r.autoPeering && r.sessionCount < r.sessionCapacity).length)

const fetchNodes = async () => {
    try {
        const resp = await makeRequest(t, '/list/routers')
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse
            if (data && Array.isArray(data.routers)) {
                nodes.value = data.routers.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
            }
        }
    } catch (error) {
        console.error('Failed to fetch nodes:', error)
    }
}

const startPeering = () => {
    router.push('/nodes')
}

onMounted(() => {
    registerPageTitle('')
    fetchNodes()
})
</script>

<style scoped>
.landing-page {
    position: relative;
    overflow-x: clip;
}

.hero-section {
    padding-top: 16px;
}

.asn-chip {
    letter-spacing: 0.04em;
}

.hero-title {
    line-height: 1.12 !important;
    letter-spacing: -0.025em !important;
    max-width: 820px;
    word-break: break-word;
    color: rgb(var(--v-theme-on-surface));
}

.hero-subtitle {
    max-width: 620px;
    line-height: 1.65;
}

.stat-card {
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
    transition: background-color 0.2s cubic-bezier(0.2, 0, 0, 1), border-color 0.2s ease;
}

.stat-card:hover {
    background-color: rgb(var(--v-theme-surface-container)) !important;
    border-color: rgba(var(--v-theme-outline-variant), 0.65);
}

.stat-icon {
    width: 56px;
    height: 56px;
    border-radius: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.stat-icon--primary {
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
}

.stat-icon--success {
    background-color: rgb(var(--v-theme-success-container));
    color: rgb(var(--v-theme-on-success-container));
}

.stat-icon--tertiary {
    background-color: rgb(var(--v-theme-tertiary-container));
    color: rgb(var(--v-theme-on-tertiary-container));
}

.stat-number {
    color: rgb(var(--v-theme-on-surface));
    line-height: 1.1;
}
</style>

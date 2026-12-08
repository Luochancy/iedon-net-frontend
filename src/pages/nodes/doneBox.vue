<!--
*******************************************************************
pages/nodes/doneBox.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { RouterMetadata } from '../../common/packetHandler'

const { t } = useI18n()
const router = useRouter()

const props = defineProps<{
    router: RouterMetadata
}>()

const manageSessions = () => { router.replace({ path: '/manage' }) }
const topPage = () => { router.replace({ path: '/' }) }
</script>

<template>
    <div class="done-box text-center py-8 px-4">
        <div class="done-icon-badge mx-auto mb-5">
            <v-icon size="36">mdi-check-decagram-outline</v-icon>
        </div>
        <h2 class="text-h5 font-weight-bold mb-2" style="color: rgb(var(--v-theme-on-surface))">
            {{ t('pages.peering.thankYou') }}
        </h2>
        <p class="text-body-2 text-medium-emphasis mx-auto mb-7" style="max-width: 460px; line-height: 1.6">
            {{ props.router.autoPeering ? t('pages.peering.step4Introduction') : t('pages.peering.step4IntroductionReview') }}
        </p>
        <div class="d-flex justify-center flex-wrap ga-3">
            <v-btn color="primary" variant="flat" rounded="pill" size="large" class="px-7" prepend-icon="mdi-view-dashboard-outline" @click="manageSessions">
                {{ t('pages.signIn.manageSessions') }}
            </v-btn>
            <v-btn variant="tonal" rounded="pill" size="large" class="px-6" prepend-icon="mdi-home-outline" @click="topPage">
                {{ t('pages.signIn.topPage') }}
            </v-btn>
        </div>
    </div>
</template>

<style scoped>
.done-icon-badge {
    width: 72px;
    height: 72px;
    border-radius: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgb(var(--v-theme-success-container));
    color: rgb(var(--v-theme-on-success-container));
    animation: md3-fade-up 0.36s var(--md-easing-emphasized-decel) both;
}
</style>

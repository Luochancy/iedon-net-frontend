<!--
*******************************************************************
pages/nodes/stepsBar.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
    step: 'preference' | 'interface' | 'setup' | 'done'
    loading: boolean
}>()

const { t } = useI18n()

const steps = computed(() => [
    { key: 'preference', num: 1, icon: 'mdi-tune-variant', title: t('pages.peering.step1') },
    { key: 'interface', num: 2, icon: 'mdi-ip-network-outline', title: t('pages.peering.step2') },
    { key: 'setup', num: 3, icon: 'mdi-clipboard-check-outline', title: t('pages.peering.step3') },
    { key: 'done', num: 4, icon: 'mdi-check-decagram-outline', title: t('pages.peering.step4') },
])

const currentStepNumber = computed(() => {
    const found = steps.value.find((s) => s.key === props.step)
    return found ? found.num : 1
})

const getStepState = (num: number): 'done' | 'active' | 'pending' => {
    if (props.step === 'done') return 'done'
    if (num < currentStepNumber.value) return 'done'
    if (num === currentStepNumber.value) return 'active'
    return 'pending'
}
</script>

<template>
    <div class="steps-bar-wrapper">
        <div class="md3-stepper-card">
            <template v-for="(item, idx) in steps" :key="item.key">
                <div class="step-node" :class="`step-node--${getStepState(item.num)}`">
                    <div class="step-circle">
                        <v-icon v-if="getStepState(item.num) === 'done'" size="18">mdi-check</v-icon>
                        <v-icon v-else size="18">{{ item.icon }}</v-icon>
                    </div>
                    <span class="step-label">{{ item.title }}</span>
                </div>
                <div
                    v-if="idx < steps.length - 1"
                    class="step-connector"
                    :class="{ 'step-connector--filled': item.num < currentStepNumber || props.step === 'done' }"
                />
            </template>
        </div>
    </div>
</template>

<style scoped>
.steps-bar-wrapper {
    max-width: 760px;
    margin: 0 auto;
}

.md3-stepper-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 20px;
    border-radius: 24px;
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
}

.step-node {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    min-width: 76px;
}

.step-circle {
    width: 36px;
    height: 36px;
    border-radius: 9999px;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgb(var(--v-theme-surface-container-high));
    color: rgb(var(--v-theme-on-surface-variant));
    transition: background-color 0.25s var(--md-easing-emphasized),
                color 0.25s var(--md-easing-emphasized),
                transform 0.25s var(--md-easing-emphasized);
}

.step-node--active .step-circle {
    background-color: rgb(var(--v-theme-primary));
    color: rgb(var(--v-theme-on-primary));
    transform: scale(1.06);
}

.step-node--done .step-circle {
    background-color: rgb(var(--v-theme-success-container));
    color: rgb(var(--v-theme-on-success-container));
}

.step-label {
    font-size: 12px;
    font-weight: 500;
    color: rgb(var(--v-theme-on-surface-variant));
    text-align: center;
    white-space: nowrap;
    transition: color 0.2s ease;
}

.step-node--active .step-label,
.step-node--done .step-label {
    color: rgb(var(--v-theme-on-surface));
    font-weight: 600;
}

.step-connector {
    flex: 1;
    height: 2px;
    margin: 0 6px 20px;
    border-radius: 9999px;
    background-color: rgba(var(--v-theme-outline-variant), 0.7);
    position: relative;
    overflow: hidden;
}

.step-connector::after {
    content: '';
    position: absolute;
    inset: 0;
    background-color: rgb(var(--v-theme-primary));
    transform: scaleX(0);
    transform-origin: left;
    transition: transform 0.32s var(--md-easing-emphasized);
}

.step-connector--filled::after {
    transform: scaleX(1);
}

@media (max-width: 600px) {
    .md3-stepper-card {
        padding: 12px 12px;
    }
    .step-node {
        min-width: 56px;
    }
    .step-circle {
        width: 32px;
        height: 32px;
    }
    .step-label {
        font-size: 11px;
    }
    .step-connector {
        margin: 0 2px 18px;
    }
}
</style>

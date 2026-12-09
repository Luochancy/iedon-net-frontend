<!--
*******************************************************************
components/RouterLocationAvatar.vue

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
import { iso31661Alpha2ToNumeric } from 'iso-3166'
import { RouterMetadata } from '../common/packetHandler'
import config from "../config"

const props = withDefaults(defineProps<{
    router?: RouterMetadata
    hidePeeringDot?: boolean
    color?: string
    size?: 'small' | 'default' | 'large'
}>(), {
    size: 'default',
})

const locationCode = computed(() => (props.router?.location || '').trim().toUpperCase())
const useGlobe = computed(() => locationCode.value === 'TW')
const flagSrc = computed(() => !useGlobe.value && iso31661Alpha2ToNumeric[locationCode.value] !== undefined
    ? `${config.root}flags/${locationCode.value.toLowerCase()}.svg`
    : '')
const fallbackCode = computed(() => {
    const code = locationCode.value
    return code.length > 3 ? code.substring(0, 3) : code
})
const showDot = computed(() =>
    !props.hidePeeringDot && props.color !== undefined && props.color !== null && props.color !== ''
)
</script>

<template>
    <div v-if="router" class="router-avatar-wrapper md3-avatar" :class="`router-avatar--${props.size}`">
        <v-badge
            v-if="showDot"
            :model-value="true"
            :color="props.color"
            dot
            floating
            offset-x="1"
            offset-y="1"
        >
            <div class="flag-frame" :class="`flag-frame--${props.size}`">
                <span v-if="useGlobe" class="location-globe" role="img" :aria-label="locationCode">
                    <v-icon icon="mdi-earth" aria-hidden="true" />
                </span>
                <img v-else-if="flagSrc" :src="flagSrc" :alt="locationCode" class="country-flag" loading="lazy" />
                <div v-else class="text-badge font-mono">{{ fallbackCode || '—' }}</div>
            </div>
        </v-badge>
        <div v-else class="flag-frame" :class="`flag-frame--${props.size}`">
            <span v-if="useGlobe" class="location-globe" role="img" :aria-label="locationCode">
                <v-icon icon="mdi-earth" aria-hidden="true" />
            </span>
            <img v-else-if="flagSrc" :src="flagSrc" :alt="locationCode" class="country-flag" loading="lazy" />
            <div v-else class="text-badge font-mono">{{ fallbackCode || '—' }}</div>
        </div>
    </div>
</template>

<style scoped>
.router-avatar-wrapper {
    display: inline-flex;
    align-items: center;
    vertical-align: middle;
    flex-shrink: 0;
}

/* public/flags/*.svg draw a 3:2 flag centered vertically inside a 512x512 viewBox
   (y: 88.275..423.724 -> 512:335.45 = 1.526:1). Matching this exact aspect ratio
   with object-fit: cover eliminates all top/bottom transparent letterbox bars. */
.flag-frame {
    position: relative;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background-color: rgb(var(--v-theme-surface-container-high));
    border: 1px solid rgba(var(--v-theme-outline), 0.24);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    flex-shrink: 0;
    transition: transform 0.2s var(--md-easing-emphasized), border-color 0.2s ease;
}

.flag-frame--small {
    width: 36px;
    height: 24px;
    border-radius: 6px;
}

.flag-frame--default {
    width: 44px;
    height: 29px;
    border-radius: 8px;
}

.flag-frame--large {
    width: 54px;
    height: 36px;
    border-radius: 10px;
}

.country-flag {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    transform: scale(1.03);
    display: block;
}

.text-badge {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
    font-weight: 700;
    font-size: 12px;
    letter-spacing: 0.04em;
}

.flag-frame--small .text-badge {
    font-size: 10px;
}

.flag-frame--large .text-badge {
    font-size: 14px;
}

.location-globe {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    background-color: rgb(var(--v-theme-primary-container));
    color: rgb(var(--v-theme-on-primary-container));
    font-size: 21px;
}

.flag-frame--small .location-globe { font-size: 17px; }
.flag-frame--large .location-globe { font-size: 25px; }
</style>

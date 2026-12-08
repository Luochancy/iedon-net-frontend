<!--
*******************************************************************
components/IxLinkTypesSelector.vue

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IxInterfaceMeta } from '../common/packetHandler'
import { extractIxId, IX_ID_REGEX, IX_LINK_TYPE_PREFIX } from '../common/linkType'
import { showSnackbar } from '../common/helper'

const props = defineProps<{
    modelValue: string[]
    reportedIx?: IxInterfaceMeta[]
}>()

const emit = defineEmits<{
    'update:modelValue': [value: string[]]
}>()

const { t } = useI18n()
const customIxId = ref('')

const reportedList = computed(() => props.reportedIx || [])
const reportedIdSet = computed(() => new Set(reportedList.value.map((ix) => ix.id)))

// Any ix:<id> currently enabled on the router that is NOT present in the latest agent heartbeat
const extraEnabledIx = computed(() => {
    return (props.modelValue || [])
        .map((lt) => extractIxId(lt))
        .filter((id): id is string => !!id && !reportedIdSet.value.has(id))
})

const isChecked = (id: string) => props.modelValue.includes(`${IX_LINK_TYPE_PREFIX}${id}`)

const toggleIx = (id: string, checked: boolean | null) => {
    const key = `${IX_LINK_TYPE_PREFIX}${id}`
    const next = new Set(props.modelValue || [])
    if (checked) {
        next.add(key)
    } else {
        next.delete(key)
    }
    emit('update:modelValue', Array.from(next))
}

const addCustomIx = () => {
    const raw = customIxId.value.trim().replace(/^ix:/i, '')
    if (!raw) return
    if (!IX_ID_REGEX.test(raw)) {
        showSnackbar(t('pages.manage.nodes.ix.invalidId'), 'error')
        return
    }
    toggleIx(raw, true)
    customIxId.value = ''
}

const formatIxMetaSummary = (ix: IxInterfaceMeta) => {
    const parts = [ix.interface]
    if (ix.ipv4) parts.push(ix.ipv4)
    if (ix.ipv6) parts.push(ix.ipv6)
    return parts.join(' · ')
}
</script>

<template>
    <div class="ix-selector mt-3 pa-3 rounded-lg">
        <div class="d-flex align-center ga-2 mb-2">
            <v-icon size="16" color="secondary">mdi-swap-horizontal-bold</v-icon>
            <span class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.ix.title') }}</span>
            <v-chip size="x-small" variant="tonal" color="secondary" class="font-mono">[[ix]]</v-chip>
        </div>

        <!-- Agent-reported IX interfaces -->
        <div v-if="reportedList.length > 0" class="d-flex flex-column ga-1 mb-2">
            <div
                v-for="ix in reportedList"
                :key="ix.id"
                class="d-flex align-center flex-wrap ga-2"
            >
                <v-checkbox
                    :model-value="isChecked(ix.id)"
                    @update:model-value="(val: boolean | null) => toggleIx(ix.id, val)"
                    density="compact"
                    hide-details
                    color="secondary"
                >
                    <template #label>
                        <div class="d-flex align-center flex-wrap ga-2">
                            <span class="font-weight-medium">{{ ix.name }}</span>
                            <code class="text-caption ix-code">ix:{{ ix.id }}</code>
                            <span class="text-caption text-medium-emphasis font-mono">{{ formatIxMetaSummary(ix) }}</span>
                        </div>
                    </template>
                </v-checkbox>
            </div>
        </div>
        <div v-else class="text-caption text-medium-emphasis mb-2">
            {{ t('pages.manage.nodes.ix.noneReported') }}
        </div>

        <!-- Manually added or offline IX entries already present in linkTypes -->
        <div v-if="extraEnabledIx.length > 0" class="d-flex flex-wrap align-center ga-2 mb-2">
            <v-tooltip
                v-for="id in extraEnabledIx"
                :key="id"
                :text="t('pages.manage.nodes.ix.notReportedHint')"
                location="top"
            >
                <template #activator="{ props: tp }">
                    <v-chip
                        v-bind="tp"
                        size="small"
                        variant="tonal"
                        color="warning"
                        closable
                        class="font-mono"
                        prepend-icon="mdi-alert-outline"
                        @click:close="toggleIx(id, false)"
                    >
                        ix:{{ id }} · {{ t('pages.manage.nodes.ix.notReportedBadge') }}
                    </v-chip>
                </template>
            </v-tooltip>
        </div>

        <!-- Manual add input (e.g. before first agent heartbeat) -->
        <div class="d-flex align-center flex-wrap ga-2 mt-2">
            <v-text-field
                v-model="customIxId"
                variant="outlined"
                rounded="lg"
                density="compact"
                hide-details
                :placeholder="t('pages.manage.nodes.ix.customPlaceholder')"
                style="max-width: 280px"
                @keyup.enter="addCustomIx"
            >
                <template #prepend-inner>
                    <span class="ix-input-prefix font-mono">ix:</span>
                </template>
            </v-text-field>
            <v-btn
                size="small"
                variant="tonal"
                color="secondary"
                rounded="pill"
                prepend-icon="mdi-plus"
                :disabled="!customIxId.trim()"
                @click="addCustomIx"
            >
                {{ t('pages.manage.nodes.ix.add') }}
            </v-btn>
        </div>
    </div>
</template>

<style scoped>
.ix-selector {
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}
.ix-code {
    padding: 1px 6px;
    border-radius: 6px;
    background-color: rgb(var(--v-theme-surface-container-high));
    color: rgb(var(--v-theme-on-surface));
}
.ix-input-prefix {
    padding: 1px 6px;
    margin-right: 4px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    background-color: rgb(var(--v-theme-surface-container-high));
    color: rgb(var(--v-theme-on-surface-variant));
    user-select: none;
}
</style>

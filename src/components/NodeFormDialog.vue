<!--
*******************************************************************
components/NodeFormDialog.vue — Shared Add / Edit Node Dialog
with 2-step Agent Onboarding & Connectivity Verification

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { nullOrEmpty, showSnackbar } from '../common/helper'
import {
    makeRequest, RouterMetadata, RoutingPolicy, SetRouterResponse, TestRouterResponse
} from '../common/packetHandler'
import config from '../config'
import RouterLocationAvatar from './RouterLocationAvatar.vue'
import IxLinkTypesSelector from './IxLinkTypesSelector.vue'

const props = defineProps<{
    modelValue: boolean
    router?: RouterMetadata | null
}>()

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
    saved: [routerUuid?: string]
}>()

const { t } = useI18n()
const vueRouter = useRouter()

const isEditing = computed(() => Boolean(props.router?.uuid))
const dialogVisible = computed({
    get: () => props.modelValue,
    set: (val: boolean) => emit('update:modelValue', val),
})

const step = ref<'form' | 'connect'>('form')
const saving = ref(false)
const createdUuid = ref('')
const createdSecret = ref('')
const createdName = ref('')
const createdLocation = ref('')
const createdIpv4 = ref('')
const createdIpv6 = ref('')
const createdIpv6LinkLocal = ref('')

// Connectivity test & heartbeat polling state
const testing = ref(false)
const polling = ref(false)
const testResult = ref<TestRouterResponse | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null

const stopPolling = () => {
    if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
    }
    polling.value = false
}

onUnmounted(() => {
    stopPolling()
})

const SECRET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

const generateRandomSecret = (length = 32): string => {
    const bytes = new Uint8Array(length)
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes)
    } else {
        for (let i = 0; i < length; i++) {
            bytes[i] = Math.floor(Math.random() * 256)
        }
    }
    let out = ''
    for (let i = 0; i < length; i++) {
        out += SECRET_ALPHABET[bytes[i] % SECRET_ALPHABET.length]
    }
    return out
}

const form = ref({
    name: '',
    description: '',
    location: '',
    public: true,
    openPeering: true,
    autoPeering: true,
    sessionCapacity: 30,
    callbackUrl: '',
    agentSecret: '',
    rotateSecret: false,
    ipv4: '',
    ipv6: '',
    ipv6LinkLocal: '',
    linkTypes: ['wireguard'] as string[],
    extensions: ['mp-bgp', 'extended-nexthop'] as string[],
    allowedPolicies: [
        RoutingPolicy.FULL,
        RoutingPolicy.TRANSIT,
        RoutingPolicy.PEER,
        RoutingPolicy.DOWNSTREAM,
        RoutingPolicy.UPSTREAM,
    ] as RoutingPolicy[],
})

const resetForAdd = () => {
    form.value = {
        name: '',
        description: '',
        location: '',
        public: true,
        openPeering: true,
        autoPeering: true,
        sessionCapacity: 30,
        callbackUrl: '',
        agentSecret: generateRandomSecret(32),
        rotateSecret: false,
        ipv4: '',
        ipv6: '',
        ipv6LinkLocal: '',
        linkTypes: ['wireguard'],
        extensions: ['mp-bgp', 'extended-nexthop'],
        allowedPolicies: [
            RoutingPolicy.FULL,
            RoutingPolicy.TRANSIT,
            RoutingPolicy.PEER,
            RoutingPolicy.DOWNSTREAM,
            RoutingPolicy.UPSTREAM,
        ],
    }
}

const populateForEdit = (record: RouterMetadata) => {
    form.value = {
        name: record.name || '',
        description: record.description || '',
        location: record.location || '',
        public: Boolean(record.public),
        openPeering: Boolean(record.openPeering),
        autoPeering: Boolean(record.autoPeering),
        sessionCapacity: record.sessionCapacity ?? 30,
        callbackUrl: record.callbackUrl || '',
        agentSecret: '',
        rotateSecret: false,
        ipv4: record.ipv4 || '',
        ipv6: record.ipv6 || '',
        ipv6LinkLocal: record.ipv6LinkLocal || '',
        linkTypes: [...(record.linkTypes || [])],
        extensions: [...(record.extensions || [])],
        allowedPolicies: [...(record.allowedPolicies || [])],
    }
}

watch(
    () => props.modelValue,
    (open) => {
        if (open) {
            stopPolling()
            step.value = 'form'
            testResult.value = null
            createdUuid.value = ''
            createdSecret.value = ''
            if (props.router?.uuid) {
                populateForEdit(props.router)
            } else {
                resetForAdd()
            }
        } else {
            stopPolling()
        }
    }
)

const previewRouter = computed<RouterMetadata>(() => ({
    uuid: props.router?.uuid || createdUuid.value || 'preview',
    name: (step.value === 'connect' ? createdName.value : form.value.name) || 'Node',
    description: form.value.description,
    location: (step.value === 'connect' ? createdLocation.value : form.value.location).trim().toUpperCase(),
    openPeering: form.value.openPeering,
    autoPeering: form.value.autoPeering,
    sessionCapacity: Number(form.value.sessionCapacity) || 0,
    sessionCount: 0,
    ipv4: form.value.ipv4,
    ipv6: form.value.ipv6,
    ipv6LinkLocal: form.value.ipv6LinkLocal,
    linkTypes: [],
    extensions: [],
    allowedPolicies: [],
}))

const handleRotateToggle = (val: boolean | null) => {
    if (val) {
        if (!form.value.agentSecret) {
            form.value.agentSecret = generateRandomSecret(32)
        }
    } else {
        form.value.agentSecret = ''
    }
}

const regenerateSecret = () => {
    form.value.agentSecret = generateRandomSecret(32)
}

const copyText = async (text: string) => {
    if (!text) return
    try {
        await navigator.clipboard.writeText(text)
        showSnackbar(t('pages.nodes.copied'), 'info')
    } catch {
        // ignore clipboard error
    }
}

const escapeTomlString = (val: string) => val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

const generatedConfigSnippet = computed(() => {
    const apiUrl = (config.apiPrefix || window.location.origin).replace(/\/+$/, '')
    const lines = [
        '[ipConfig]',
        `ipv4 = "${escapeTomlString(createdIpv4.value)}"`,
        `ipv6 = "${escapeTomlString(createdIpv6.value)}"`,
        `ipv6LinkLocal = "${escapeTomlString(createdIpv6LinkLocal.value)}"`,
        '',
        '[peerApiCenter]',
        `apiUrl = "${escapeTomlString(apiUrl)}"`,
        'secret = "<your-peerapi-agentApiKey>"',
        `routerUuid = "${escapeTomlString(createdUuid.value)}"`,
        `agentSecret = "${escapeTomlString(createdSecret.value)}"`,
    ]
    return lines.join('\n')
})

const isFullyConnected = computed(() =>
    Boolean(testResult.value?.authenticated && testResult.value?.heartbeatOnline)
)

const runConnectivityTest = async (silent = false) => {
    if (!createdUuid.value || testing.value) return
    testing.value = true
    try {
        const resp = await makeRequest(
            t,
            '/admin',
            { action: 'testRouter', router: createdUuid.value },
            true
        )
        if (resp.success && resp.response) {
            const data = resp.response as TestRouterResponse
            testResult.value = data
            if (data.authenticated && data.heartbeatOnline) {
                if (polling.value) {
                    stopPolling()
                    showSnackbar(t('pages.manage.nodes.wizard.agentOnlineSuccess'), 'success')
                }
                emit('saved', createdUuid.value)
            }
        } else if (!silent) {
            showSnackbar(t('pages.manage.nodes.wizard.testRequestFailed'), 'error')
        }
    } finally {
        testing.value = false
    }
}

const toggleWaitOnline = () => {
    if (polling.value) {
        stopPolling()
        return
    }
    polling.value = true
    runConnectivityTest(true)
    pollTimer = setInterval(() => {
        runConnectivityTest(true)
    }, 5000)
}

const submitForm = async () => {
    const f = form.value
    const trimmedCallback = f.callbackUrl.trim().replace(/\/+$/, '')
    const normalizedLocation = f.location.trim().toUpperCase()

    if (
        nullOrEmpty(f.name.trim()) ||
        nullOrEmpty(f.sessionCapacity) ||
        isNaN(Number(f.sessionCapacity)) ||
        Number(f.sessionCapacity) < 0 ||
        nullOrEmpty(trimmedCallback) ||
        !Array.isArray(f.linkTypes) ||
        f.linkTypes.length < 1 ||
        !Array.isArray(f.allowedPolicies) ||
        f.allowedPolicies.length < 1
    ) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }

    if (!/^https?:\/\/.+/.test(trimmedCallback)) {
        showSnackbar(t('pages.manage.nodes.wizard.invalidCallbackUrl'), 'error')
        return
    }

    if (!isEditing.value && nullOrEmpty(f.agentSecret.trim())) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }

    if (isEditing.value && f.rotateSecret && nullOrEmpty(f.agentSecret.trim())) {
        showSnackbar(t('pages.peering.inputValid'), 'error')
        return
    }

    try {
        saving.value = true
        const payload: any = {
            action: 'setRouter',
            type: isEditing.value ? 'update' : 'add',
            name: f.name.trim(),
            description: f.description.trim() || null,
            location: normalizedLocation || null,
            public: Boolean(f.public),
            openPeering: Boolean(f.openPeering),
            autoPeering: Boolean(f.autoPeering),
            sessionCapacity: Number(f.sessionCapacity),
            callbackUrl: trimmedCallback,
            ipv4: f.ipv4.trim() || null,
            ipv6: f.ipv6.trim() || null,
            ipv6LinkLocal: f.ipv6LinkLocal.trim() || null,
            linkTypes: f.linkTypes,
            extensions: f.extensions,
            allowedPolicies: f.allowedPolicies,
        }

        if (!isEditing.value) {
            payload.agentSecret = f.agentSecret.trim()
        } else if (f.rotateSecret && !nullOrEmpty(f.agentSecret.trim())) {
            payload.agentSecret = f.agentSecret.trim()
        }

        if (isEditing.value && props.router?.uuid) {
            payload.router = props.router.uuid
        }

        const resp = await makeRequest(t, '/admin', payload)
        if (!resp.success) return

        const returnedUuid = (resp.response as SetRouterResponse | undefined)?.router || props.router?.uuid || ''
        emit('saved', returnedUuid || undefined)

        if (!isEditing.value && returnedUuid) {
            createdUuid.value = returnedUuid
            createdSecret.value = f.agentSecret.trim()
            createdName.value = f.name.trim()
            createdLocation.value = normalizedLocation
            createdIpv4.value = f.ipv4.trim()
            createdIpv6.value = f.ipv6.trim()
            createdIpv6LinkLocal.value = f.ipv6LinkLocal.trim()
            step.value = 'connect'
            showSnackbar(t('pages.manage.nodes.wizard.nodeCreated'), 'success')
        } else {
            dialogVisible.value = false
        }
    } catch (error) {
        console.error(error)
    } finally {
        saving.value = false
    }
}

const goToNodeDetail = () => {
    const uuid = createdUuid.value
    stopPolling()
    dialogVisible.value = false
    if (uuid) {
        vueRouter.push(`/admin/nodes/${uuid}`)
    }
}
</script>

<template>
    <v-dialog v-model="dialogVisible" max-width="820" scrollable :persistent="saving">
        <v-card rounded="xl" color="surface-container-low" class="node-form-dialog">
            <!-- Header -->
            <v-card-title class="d-flex align-center justify-space-between flex-wrap ga-3 pa-6 pb-3">
                <div class="d-flex align-center ga-3">
                    <v-icon color="primary" size="22">
                        {{ step === 'connect' ? 'mdi-check-decagram-outline' : (isEditing ? 'mdi-pencil-outline' : 'mdi-server-plus') }}
                    </v-icon>
                    <span class="text-h6 font-weight-semibold">
                        {{
                            step === 'connect'
                                ? t('pages.manage.nodes.wizard.connectTitle')
                                : (isEditing ? t('pages.manage.posts.edit') : t('pages.manage.nodes.add'))
                        }}
                    </span>
                </div>

                <!-- 2-Step Indicator (Add mode only) -->
                <div v-if="!isEditing" class="d-flex align-center ga-2">
                    <v-chip
                        size="small"
                        rounded="pill"
                        :color="step === 'form' ? 'primary' : 'success'"
                        variant="tonal"
                        class="font-weight-medium"
                    >
                        <v-icon start size="14">{{ step === 'connect' ? 'mdi-check' : 'mdi-numeric-1-circle' }}</v-icon>
                        {{ t('pages.manage.nodes.wizard.step1') }}
                    </v-chip>
                    <v-icon size="16" class="text-medium-emphasis">mdi-chevron-right</v-icon>
                    <v-chip
                        size="small"
                        rounded="pill"
                        :color="step === 'connect' ? 'primary' : 'default'"
                        :variant="step === 'connect' ? 'flat' : 'tonal'"
                        class="font-weight-medium"
                    >
                        <v-icon start size="14">mdi-numeric-2-circle</v-icon>
                        {{ t('pages.manage.nodes.wizard.step2') }}
                    </v-chip>
                </div>
            </v-card-title>

            <v-progress-linear v-if="saving || testing" indeterminate color="primary" />

            <!-- STEP 1: Node Form (Add & Edit) -->
            <v-card-text v-if="step === 'form'" class="pa-6 pt-2">
                <v-form @submit.prevent="submitForm">
                    <!-- Section 1: Basic Information -->
                    <div class="form-section mb-4">
                        <div class="section-heading mb-3">
                            <v-icon size="16" color="primary">mdi-information-outline</v-icon>
                            <span>{{ t('pages.manage.nodes.basicConfiguration') }}</span>
                        </div>

                        <v-row dense>
                            <v-col cols="12" sm="7">
                                <v-text-field
                                    v-model="form.name"
                                    variant="outlined"
                                    rounded="lg"
                                    density="comfortable"
                                    :label="t('pages.manage.nodes.name')"
                                    placeholder="e.g. TYO JP1"
                                />
                            </v-col>
                            <v-col cols="12" sm="5">
                                <div class="d-flex align-center ga-2">
                                    <v-text-field
                                        v-model="form.location"
                                        variant="outlined"
                                        rounded="lg"
                                        density="comfortable"
                                        :label="t('pages.manage.nodes.location')"
                                        placeholder="JP / HK / US / DE"
                                        maxlength="8"
                                        class="flex-grow-1"
                                        @update:model-value="(v: string) => { form.location = v.toUpperCase() }"
                                    />
                                    <div class="mb-5 flex-shrink-0">
                                        <router-location-avatar :router="previewRouter" :hide-peering-dot="true" size="default" />
                                    </div>
                                </div>
                            </v-col>
                        </v-row>

                        <v-textarea
                            v-model="form.description"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            :rows="2"
                            auto-grow
                            :label="t('pages.manage.nodes.description')"
                        />

                        <v-row dense align="center">
                            <v-col cols="12" sm="8">
                                <div class="d-flex flex-wrap ga-4">
                                    <v-switch v-model="form.public" :label="t('pages.manage.nodes.public')" color="primary" hide-details density="compact" />
                                    <v-switch v-model="form.openPeering" :label="t('pages.manage.nodes.openPeering')" color="primary" hide-details density="compact" />
                                    <v-switch v-model="form.autoPeering" :label="t('pages.manage.nodes.autoPeering')" color="primary" hide-details density="compact" />
                                </div>
                            </v-col>
                            <v-col cols="12" sm="4">
                                <v-text-field
                                    v-model.number="form.sessionCapacity"
                                    type="number"
                                    :min="0"
                                    variant="outlined"
                                    rounded="lg"
                                    density="compact"
                                    hide-details
                                    :label="t('pages.manage.nodes.sessionCapacity')"
                                />
                            </v-col>
                        </v-row>
                    </div>

                    <!-- Section 2: Agent Connection & Secret -->
                    <div class="form-section mb-4">
                        <div class="section-heading mb-3">
                            <v-icon size="16" color="primary">mdi-key-chain</v-icon>
                            <span>{{ t('pages.manage.nodes.wizard.agentConnectionSection') }}</span>
                        </div>

                        <v-text-field
                            v-model="form.callbackUrl"
                            variant="outlined"
                            rounded="lg"
                            density="comfortable"
                            :label="t('pages.manage.nodes.callbackUrl')"
                            placeholder="https://agent-jp1.example.com"
                            :hint="t('pages.manage.nodes.wizard.callbackUrlHint')"
                            persistent-hint
                            class="mb-4"
                        />

                        <!-- Agent Secret -->
                        <div>
                            <div class="d-flex align-center ga-2 mb-2">
                                <span class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.agentSecret') }}</span>
                                <v-chip v-if="isEditing" size="x-small" color="success" variant="tonal" rounded="lg">
                                    {{ t('pages.manage.nodes.secretSet') }}
                                </v-chip>
                                <v-chip v-else size="x-small" color="primary" variant="tonal" rounded="lg">
                                    {{ t('pages.manage.nodes.wizard.autoGenerated') }}
                                </v-chip>
                            </div>

                            <template v-if="!isEditing">
                                <v-text-field
                                    v-model="form.agentSecret"
                                    variant="outlined"
                                    rounded="lg"
                                    density="comfortable"
                                    class="font-mono"
                                    :hint="t('pages.manage.nodes.wizard.agentSecretHint')"
                                    persistent-hint
                                >
                                    <template #append-inner>
                                        <v-tooltip :text="t('pages.manage.nodes.wizard.regenerateSecret')">
                                            <template #activator="{ props: tp }">
                                                <v-btn v-bind="tp" icon size="small" variant="text" @click="regenerateSecret">
                                                    <v-icon size="18">mdi-refresh</v-icon>
                                                </v-btn>
                                            </template>
                                        </v-tooltip>
                                        <v-tooltip :text="t('pages.manage.nodes.wizard.copySecret')">
                                            <template #activator="{ props: tp }">
                                                <v-btn v-bind="tp" icon size="small" variant="text" @click="copyText(form.agentSecret)">
                                                    <v-icon size="18">mdi-content-copy</v-icon>
                                                </v-btn>
                                            </template>
                                        </v-tooltip>
                                    </template>
                                </v-text-field>
                            </template>

                            <template v-else>
                                <v-switch
                                    v-model="form.rotateSecret"
                                    @update:model-value="handleRotateToggle"
                                    :label="t('pages.manage.nodes.rotateSecret')"
                                    color="warning"
                                    density="compact"
                                    hide-details
                                    class="mb-2"
                                />
                                <v-text-field
                                    v-if="form.rotateSecret"
                                    v-model="form.agentSecret"
                                    variant="outlined"
                                    rounded="lg"
                                    density="comfortable"
                                    class="font-mono"
                                    :label="t('pages.manage.nodes.agentSecret')"
                                    :placeholder="t('pages.manage.nodes.resetSecretHint')"
                                    hide-details
                                >
                                    <template #append-inner>
                                        <v-btn icon size="small" variant="text" @click="regenerateSecret">
                                            <v-icon size="18">mdi-refresh</v-icon>
                                        </v-btn>
                                        <v-btn icon size="small" variant="text" @click="copyText(form.agentSecret)">
                                            <v-icon size="18">mdi-content-copy</v-icon>
                                        </v-btn>
                                    </template>
                                </v-text-field>
                            </template>
                        </div>
                    </div>

                    <!-- Section 3: DN42 IPs & Peering Capabilities -->
                    <div class="form-section">
                        <div class="section-heading mb-3">
                            <v-icon size="16" color="primary">mdi-ip-network-outline</v-icon>
                            <span>{{ t('pages.manage.nodes.peeringCapabilities') }}</span>
                        </div>

                        <v-row dense class="mb-2">
                            <v-col cols="12" sm="4">
                                <v-text-field
                                    v-model="form.ipv4"
                                    variant="outlined"
                                    rounded="lg"
                                    density="comfortable"
                                    :label="t('pages.metrics.interfaceIPv4')"
                                    placeholder="172.23.x.x"
                                    hide-details
                                    class="mb-2"
                                />
                            </v-col>
                            <v-col cols="12" sm="4">
                                <v-text-field
                                    v-model="form.ipv6"
                                    variant="outlined"
                                    rounded="lg"
                                    density="comfortable"
                                    :label="t('pages.metrics.interfaceIPv6')"
                                    placeholder="fd42:xxxx::x"
                                    hide-details
                                    class="mb-2"
                                />
                            </v-col>
                            <v-col cols="12" sm="4">
                                <v-text-field
                                    v-model="form.ipv6LinkLocal"
                                    variant="outlined"
                                    rounded="lg"
                                    density="comfortable"
                                    :label="t('pages.metrics.interfaceIPv6LinkLocal')"
                                    placeholder="fe80::xxxx"
                                    hide-details
                                    class="mb-2"
                                />
                            </v-col>
                        </v-row>

                        <div class="text-caption font-weight-semibold text-medium-emphasis mt-2 mb-1">
                            {{ t('pages.manage.nodes.linkTypes') }}
                        </div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="form.linkTypes" value="wireguard" :label="t('pages.peering[\'wireguard\']')" density="compact" hide-details />
                            <v-checkbox v-model="form.linkTypes" value="direct" :label="t('pages.peering[\'direct\']')" density="compact" hide-details />
                            <v-checkbox v-model="form.linkTypes" value="gre" :label="t('pages.peering[\'gre\']')" density="compact" hide-details />
                            <v-checkbox v-model="form.linkTypes" value="ip6gre" :label="t('pages.peering[\'ip6gre\']')" density="compact" hide-details />
                            <v-checkbox v-model="form.linkTypes" value="openvpn" :label="t('pages.peering[\'openvpn\']')" density="compact" hide-details />
                            <v-checkbox v-model="form.linkTypes" value="ipsec" :label="t('pages.peering[\'ipsec\']')" density="compact" hide-details />
                        </div>

                        <!-- Show IX selector only in edit mode; in add mode show a clean one-line tip -->
                        <ix-link-types-selector
                            v-if="isEditing"
                            v-model="form.linkTypes"
                            :reported-ix="props.router?.metric?.ixInterfaces"
                        />
                        <div v-else class="ix-deferred-tip d-flex align-center ga-2 mt-3 px-3 py-2 rounded-lg text-caption text-medium-emphasis">
                            <v-icon size="15" color="secondary">mdi-swap-horizontal-bold</v-icon>
                            <span>{{ t('pages.manage.nodes.wizard.ixAfterConnectHint') }}</span>
                        </div>

                        <div class="text-caption font-weight-semibold text-medium-emphasis mt-4 mb-1">
                            {{ t('pages.peering.bgpExtensions') }}
                        </div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="form.extensions" value="mp-bgp" :label="t('pages.peering[\'mp-bgp\']')" density="compact" hide-details />
                            <v-checkbox v-model="form.extensions" value="extended-nexthop" :label="t('pages.peering[\'extended-nexthop\']')" density="compact" hide-details />
                        </div>

                        <div class="text-caption font-weight-semibold text-medium-emphasis mt-4 mb-1">
                            {{ t('pages.manage.nodes.allowedPolicies') }}
                        </div>
                        <div class="d-flex flex-wrap ga-2">
                            <v-checkbox v-model="form.allowedPolicies" :value="RoutingPolicy.FULL" :label="t('pages.peering.routingPolicyTypes.FULL')" density="compact" hide-details />
                            <v-checkbox v-model="form.allowedPolicies" :value="RoutingPolicy.TRANSIT" :label="t('pages.peering.routingPolicyTypes.TRANSIT')" density="compact" hide-details />
                            <v-checkbox v-model="form.allowedPolicies" :value="RoutingPolicy.PEER" :label="t('pages.peering.routingPolicyTypes.PEER')" density="compact" hide-details />
                            <v-checkbox v-model="form.allowedPolicies" :value="RoutingPolicy.DOWNSTREAM" :label="t('pages.peering.routingPolicyTypes.DOWNSTREAM')" density="compact" hide-details />
                            <v-checkbox v-model="form.allowedPolicies" :value="RoutingPolicy.UPSTREAM" :label="t('pages.peering.routingPolicyTypes.UPSTREAM')" density="compact" hide-details />
                        </div>
                    </div>
                </v-form>
            </v-card-text>

            <!-- STEP 2: Agent Onboarding & Connectivity Verification -->
            <v-card-text v-else class="pa-6 pt-2">
                <!-- Created Node Summary Banner -->
                <div class="connect-hero d-flex align-center justify-space-between flex-wrap ga-3 pa-4 rounded-xl mb-4">
                    <div class="d-flex align-center ga-3 min-width-0">
                        <router-location-avatar :router="previewRouter" :hide-peering-dot="true" size="default" />
                        <div class="min-width-0">
                            <div class="text-subtitle-1 font-weight-semibold text-truncate">{{ createdName }}</div>
                            <div class="text-caption text-medium-emphasis">{{ t('pages.manage.nodes.wizard.connectSubtitle') }}</div>
                        </div>
                    </div>
                    <v-chip
                        size="small"
                        variant="tonal"
                        color="primary"
                        rounded="lg"
                        class="font-mono cursor-pointer"
                        @click="copyText(createdUuid)"
                    >
                        {{ createdUuid }}
                        <v-icon end size="13">mdi-content-copy</v-icon>
                    </v-chip>
                </div>

                <!-- Ready-to-paste config.toml snippet -->
                <div class="form-section mb-4">
                    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-2">
                        <div class="section-heading">
                            <v-icon size="16" color="primary">mdi-file-code-outline</v-icon>
                            <span>config.toml</span>
                        </div>
                        <v-btn
                            size="small"
                            variant="tonal"
                            color="primary"
                            rounded="pill"
                            prepend-icon="mdi-content-copy"
                            @click="copyText(generatedConfigSnippet)"
                        >
                            {{ t('pages.manage.nodes.wizard.copySnippet') }}
                        </v-btn>
                    </div>
                    <pre class="toml-snippet font-mono">{{ generatedConfigSnippet }}</pre>
                    <p class="text-caption text-medium-emphasis mt-2 mb-0">
                        {{ t('pages.manage.nodes.wizard.snippetNote') }}
                    </p>
                </div>

                <!-- Connectivity & Heartbeat Check Card -->
                <div class="form-section">
                    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3">
                        <div class="section-heading">
                            <v-icon size="16" :color="isFullyConnected ? 'success' : 'primary'">mdi-lan-check</v-icon>
                            <span>{{ t('pages.manage.nodes.wizard.verifySection') }}</span>
                        </div>
                        <div class="d-flex align-center flex-wrap ga-2">
                            <v-btn
                                size="small"
                                variant="tonal"
                                color="primary"
                                rounded="pill"
                                prepend-icon="mdi-connection"
                                :loading="testing"
                                @click="runConnectivityTest(false)"
                            >
                                {{ t('pages.manage.nodes.wizard.testConnection') }}
                            </v-btn>
                            <v-btn
                                size="small"
                                :variant="polling ? 'flat' : 'tonal'"
                                :color="polling ? 'warning' : 'secondary'"
                                rounded="pill"
                                :prepend-icon="polling ? 'mdi-stop-circle-outline' : 'mdi-radar'"
                                @click="toggleWaitOnline"
                            >
                                {{ polling ? t('pages.manage.nodes.wizard.stopWaiting') : t('pages.manage.nodes.wizard.waitOnline') }}
                            </v-btn>
                        </div>
                    </div>

                    <div v-if="testResult" class="d-flex flex-column ga-2">
                        <div class="diag-row d-flex align-center justify-space-between flex-wrap ga-2 px-3 py-2 rounded-lg">
                            <span class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.wizard.apiToAgent') }}</span>
                            <div class="d-flex align-center ga-2">
                                <v-chip
                                    size="x-small"
                                    variant="tonal"
                                    rounded="lg"
                                    :color="testResult.authenticated ? 'success' : 'error'"
                                    :prepend-icon="testResult.authenticated ? 'mdi-check-circle-outline' : 'mdi-alert-circle-outline'"
                                >
                                    {{
                                        testResult.authenticated
                                            ? `${t('pages.manage.nodes.wizard.authOk')} · ${testResult.latencyMs}ms`
                                            : (testResult.httpStatus ? `HTTP ${testResult.httpStatus}` : t('pages.manage.nodes.wizard.unreachable'))
                                    }}
                                </v-chip>
                            </div>
                        </div>

                        <div v-if="!testResult.authenticated && testResult.error" class="text-caption text-error px-1">
                            {{ testResult.error }}
                        </div>

                        <div class="diag-row d-flex align-center justify-space-between flex-wrap ga-2 px-3 py-2 rounded-lg">
                            <span class="text-body-2 font-weight-medium">{{ t('pages.manage.nodes.wizard.agentToApi') }}</span>
                            <v-chip
                                size="x-small"
                                variant="tonal"
                                rounded="lg"
                                :color="testResult.heartbeatOnline ? 'success' : 'warning'"
                                :prepend-icon="testResult.heartbeatOnline ? 'mdi-heart-pulse' : 'mdi-clock-outline'"
                            >
                                {{
                                    testResult.heartbeatOnline
                                        ? `${t('pages.manage.nodes.wizard.heartbeatOk')}${testResult.agentVersion ? ` · ${testResult.agentVersion}` : ''}`
                                        : t('pages.manage.nodes.wizard.heartbeatWaiting')
                                }}
                            </v-chip>
                        </div>

                        <div
                            v-if="testResult.ixInterfaces && testResult.ixInterfaces.length > 0"
                            class="ix-found-banner d-flex align-center ga-2 px-3 py-2 rounded-lg text-caption"
                        >
                            <v-icon size="16" color="primary">mdi-swap-horizontal-bold</v-icon>
                            <span>{{ t('pages.manage.nodes.wizard.ixDiscovered', { count: testResult.ixInterfaces.length }) }}</span>
                        </div>
                    </div>
                    <div v-else class="text-caption text-medium-emphasis">
                        {{ t('pages.manage.nodes.wizard.verifyHint') }}
                    </div>
                </div>
            </v-card-text>

            <!-- Footer Actions -->
            <v-card-actions class="px-6 pb-5 pt-2">
                <v-spacer />
                <template v-if="step === 'form'">
                    <v-btn @click="dialogVisible = false" rounded="pill" variant="text">
                        {{ t('pages.manage.posts.close') }}
                    </v-btn>
                    <v-btn
                        color="primary"
                        @click="submitForm"
                        :loading="saving"
                        rounded="pill"
                        variant="flat"
                        class="px-6"
                    >
                        {{ isEditing ? t('pages.manage.config.save') : t('pages.manage.nodes.wizard.createAndContinue') }}
                    </v-btn>
                </template>
                <template v-else>
                    <v-btn @click="dialogVisible = false" rounded="pill" variant="text">
                        {{ t('pages.manage.nodes.wizard.done') }}
                    </v-btn>
                    <v-btn
                        color="primary"
                        rounded="pill"
                        variant="flat"
                        append-icon="mdi-arrow-right"
                        class="px-6"
                        @click="goToNodeDetail"
                    >
                        {{ t('pages.manage.nodes.wizard.openDetail') }}
                    </v-btn>
                </template>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<style scoped>
.min-width-0 {
    min-width: 0;
}

.cursor-pointer {
    cursor: pointer;
}

.form-section {
    background-color: rgb(var(--v-theme-surface-container));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.35);
    border-radius: 18px;
    padding: 16px 18px;
}

.section-heading {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
    color: rgb(var(--v-theme-on-surface));
}

.ix-deferred-tip {
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px dashed rgba(var(--v-theme-outline-variant), 0.6);
}

.connect-hero {
    background-color: rgba(var(--v-theme-primary), 0.08);
    border: 1px solid rgba(var(--v-theme-primary), 0.22);
}

.toml-snippet {
    margin: 0;
    padding: 14px 16px;
    border-radius: 12px;
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
    color: rgb(var(--v-theme-on-surface));
    font-size: 12.5px;
    line-height: 1.55;
    overflow-x: auto;
    white-space: pre;
}

.diag-row {
    background-color: rgb(var(--v-theme-surface-container-low));
}

.ix-found-banner {
    background-color: rgba(var(--v-theme-primary), 0.1);
    color: rgb(var(--v-theme-primary));
    font-weight: 500;
}
</style>

<!--
*******************************************************************
pages/nodes/peering.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, Ref, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { showSnackbar, ASN_MAX, ASN_MIN, isAdmin, loggedIn, registerPageTitle } from '../../common/helper'
import { CurrentSessionMetadata, GetCurrentSessionResponse, makeRequest, RouterInfoResponse, RouterMetadata, RoutersResponse, RoutingPolicy } from '../../common/packetHandler'
import { findRouterIxMeta, isDirectLikeLinkType, isIxLinkType } from '../../common/linkType'
import RouterLocationAvatar from '../../components/RouterLocationAvatar.vue'
import stepsBar from './stepsBar.vue'
import preferenceBox from './preferenceBox.vue'
import interfaceBox from './interfaceBox.vue'
import setupBox from './setupBox.vue'
import doneBox from './doneBox.vue'

const showErrorDialog = ref(false)
const errorDialogTitle = ref('')
const errorDialogContent = ref('')

const showError = (title: string, content: string) => {
    errorDialogTitle.value = title
    errorDialogContent.value = content
    showErrorDialog.value = true
}

const t = useI18n().t
const router = useRouter()
const loading = ref(false)

const nodeUuid = router.currentRoute.value.params.uuid as string || null
const sessionId = router.currentRoute.value.params.sessionId as string || null
const isEditMode = !!sessionId
const node: Ref<RouterMetadata | null> = ref(null)
const existingSession: Ref<CurrentSessionMetadata | null> = ref(null)
try {
    const nodes = localStorage.getItem('routers')
    if (nodes) node.value = (JSON.parse(nodes) as RouterMetadata[]).find(r => r.uuid === nodeUuid) || null
} catch (error) {
    console.error(error)
}

const currentStep: Ref<'preference' | 'interface' | 'setup' | 'done'> = ref('preference')
const stepDirection = ref<'forward' | 'backward'>('forward')

const stepOrder: Record<string, number> = { preference: 1, interface: 2, setup: 3, done: 4 }

const goToStep = (next: 'preference' | 'interface' | 'setup' | 'done') => {
    stepDirection.value = (stepOrder[next] || 1) >= (stepOrder[currentStep.value] || 1) ? 'forward' : 'backward'
    currentStep.value = next
}

const stepTitle = computed(() => {
    const titles: Record<string, string> = {
        preference: t('pages.peering.step1'),
        interface: t('pages.peering.step2'),
        setup: t('pages.peering.step3'),
        done: t('pages.peering.step4')
    }
    return titles[currentStep.value] || ''
})

const currentStepNumber = computed(() => stepOrder[currentStep.value] || 1)

watch(currentStep, () => nextTick(() => window.scrollTo({ top: 0, behavior: 'smooth' })))

const getDefaultMtuForLinkType = (linkType: string, info?: RouterInfoResponse | null): number => {
    if (linkType === 'wireguard') return 1420
    if (isDirectLikeLinkType(linkType)) {
        return info?.directLocalIps?.defaultMTU || findRouterIxMeta(node.value, linkType)?.defaultMTU || 1500
    }
    if (linkType === 'gre') return 1476
    if (linkType === 'ip6gre') return 1456
    return 1420
}

const fetchRouterByUuid = async (): Promise<RouterMetadata | null> => {
    if (!nodeUuid) return null
    try {
        const resp = isAdmin.value
            ? await makeRequest(t, '/admin', { action: 'enumRouters' })
            : await makeRequest(t, '/list/routers')
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse
            if (data && Array.isArray(data.routers)) {
                if (!isAdmin.value) {
                    localStorage.setItem('routers', JSON.stringify(data.routers))
                }
                return data.routers.find(r => r.uuid === nodeUuid) || null
            }
        }
    } catch (error) {
        console.error(error)
    }
    return null
}

onMounted(async () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    if (!loggedIn.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
        return
    }
    if (!node.value) {
        loading.value = true
        node.value = await fetchRouterByUuid()
        loading.value = false
    } else {
        // Always refresh router metadata in background so newly enabled IX / ixInterfaces are never stale
        fetchRouterByUuid().then((fresh) => {
            if (!fresh) return
            node.value = fresh
            if (!isEditMode && fresh.linkTypes?.length && !(fresh.linkTypes as string[]).includes(preferenceForm.value.linkType)) {
                preferenceForm.value.linkType = fresh.linkTypes[0]
                interfaceForm.value.mtu = getDefaultMtuForLinkType(preferenceForm.value.linkType)
            }
        })
    }
    if (!node.value) {
        showSnackbar(t('pages.peering.couldNotGetData'), 'error')
        router.back()
        return
    }

    if (!preferenceForm.value.linkType && node.value.linkTypes?.length) {
        preferenceForm.value.linkType = node.value.linkTypes[0]
        preferenceForm.value.bgpExtensions = [...(node.value.extensions || [])]
        interfaceForm.value.mtu = getDefaultMtuForLinkType(preferenceForm.value.linkType)
    }

    registerPageTitle(`${node.value?.name} ${t('header.nodes')}`)

    // Load existing session data if in edit mode
    if (isEditMode) {
        await loadExistingSession()
    }
})

let closeWatchLinkTypeChange: (() => void) | null = null

onUnmounted(() => {
    closeWatchLinkTypeChange?.()
})

const preferenceForm = ref({
    asn: '424242',
    linkType: node.value?.linkTypes[0] || '',
    bgpExtensions: node.value?.extensions || [],
    routingPolicy: RoutingPolicy.FULL, // Default to FULL
})

const routerInfo: Ref<RouterInfoResponse | null> = ref(null)
const reuseExistingConfig = ref(false)
const oldRouterInfo: Ref<RouterInfoResponse | null> = ref(null)

// Watch for link type changes to reset reuse config and update default MTU when user switches linkType
let isPopulatingExistingSession = false
closeWatchLinkTypeChange = watch(() => preferenceForm.value.linkType, (newLinkType, oldLinkType) => {
    if (isPopulatingExistingSession) return
    if (newLinkType && newLinkType !== oldLinkType) {
        interfaceForm.value.mtu = getDefaultMtuForLinkType(newLinkType, routerInfo.value)
        if (isDirectLikeLinkType(newLinkType)) {
            interfaceForm.value.endpoint = ''
            interfaceForm.value.credential = ''
        } else if (newLinkType === 'gre' || newLinkType === 'ip6gre') {
            interfaceForm.value.credential = ''
        }
    }
    if (isEditMode && existingSession.value) {
        if (existingSession.value.type === newLinkType && oldRouterInfo.value) {
            // Same link type and we have old router info, default to reuse
            reuseExistingConfig.value = true
        } else {
            // Different link type or no old router info, don't reuse
            reuseExistingConfig.value = false
        }
    }
})

const getRouterInfo = async () => {
    if (isAdmin.value) {
        if (preferenceForm.value.asn === '' || isNaN(Number(preferenceForm.value.asn)) || Number(preferenceForm.value.asn) < ASN_MIN || Number(preferenceForm.value.asn) > ASN_MAX) {
            showError(t('pages.peering.adminPeering'), `${t('pages.signIn.pleaseInput')} ${t('pages.peering.asn')}`)
            return
        }
    }

    try {
        loading.value = true

        // If user chose to reuse existing config (tunnel port/endpoint) and we have old router info, use it.
        // For Direct/IX there is no port allocation, so always fetch fresh LAN IPs / subnet / MTU from agent.
        if (isEditMode && reuseExistingConfig.value && oldRouterInfo.value && !isDirectLikeLinkType(preferenceForm.value.linkType)) {
            routerInfo.value = oldRouterInfo.value
        } else {
            // Get new router info from server
            routerInfo.value = null
            const requestData: any = {
                action: 'info',
                router: node.value?.uuid,
                data: {
                    linkType: preferenceForm.value.linkType,
                    bgpExtensions: preferenceForm.value.bgpExtensions
                }
            }
            // Pass ASN when admin is creating peer for another user
            if (isAdmin.value) {
                requestData.asn = Number(preferenceForm.value.asn)
            }
            const resp = await makeRequest(t, '/session', requestData)
            if (resp.success && resp.response) {
                const data = resp.response as RouterInfoResponse
                if (data) {
                    routerInfo.value = data
                    if (isDirectLikeLinkType(preferenceForm.value.linkType) && data.directLocalIps) {
                        const ips = data.directLocalIps
                        if (ips.defaultMTU) {
                            interfaceForm.value.mtu = ips.defaultMTU
                        }
                        if (isIxLinkType(preferenceForm.value.linkType) && !ips.managePeerIP) {
                            const hasV4 = Boolean(ips.ipv4)
                            const hasV6 = Boolean(ips.ipv6)
                            const hasV6LL = Boolean(ips.ipv6LinkLocal)
                            if (!isEditMode) {
                                interfaceForm.value.useIpv4 = hasV4
                                interfaceForm.value.useIpv6 = hasV6
                                interfaceForm.value.useIpv6LinkLocal = hasV6LL
                            } else {
                                if (!hasV4) interfaceForm.value.useIpv4 = false
                                if (!hasV6) interfaceForm.value.useIpv6 = false
                                if (!hasV6LL) interfaceForm.value.useIpv6LinkLocal = false
                            }
                            if (!hasV4) interfaceForm.value.ipv4 = ''
                            if (!hasV6) interfaceForm.value.ipv6 = ''
                            if (!hasV6LL) interfaceForm.value.ipv6LinkLocal = ''
                        }
                    }
                }
            }
        }

        // Only advance to Step 2 when routerInfo was actually retrieved
        if (!routerInfo.value) {
            return
        }

        goToStep('interface')
    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
    }
}

const interfaceForm = ref({
    useIpv4: true,
    ipv4: '',
    useIpv6: true,
    ipv6: '',
    useIpv6LinkLocal: true,
    ipv6LinkLocal: '',
    endpoint: '',
    credential: '',
    mtu: getDefaultMtuForLinkType(node.value?.linkTypes[0] || '')
})

const startPeering = async () => {
    try {
        loading.value = true
        const isDirect = isDirectLikeLinkType(preferenceForm.value.linkType)
        const isGre = preferenceForm.value.linkType === 'gre' || preferenceForm.value.linkType === 'ip6gre'
        const options = {
            action: isEditMode ? 'modify' : 'add',
            router: node.value?.uuid,
            ipv4: interfaceForm.value.useIpv4 ? interfaceForm.value.ipv4.trim() : '',
            ipv6: interfaceForm.value.useIpv6 ? interfaceForm.value.ipv6.trim() : '',
            ipv6LinkLocal: interfaceForm.value.useIpv6LinkLocal ? interfaceForm.value.ipv6LinkLocal.trim() : '',
            type: preferenceForm.value.linkType,
            extensions: preferenceForm.value.bgpExtensions,
            policy: preferenceForm.value.routingPolicy,
            mtu: interfaceForm.value.mtu,
            endpoint: isDirect ? '' : interfaceForm.value.endpoint.trim(),
            credential: (isDirect || isGre) ? '' : interfaceForm.value.credential.trim(),
            data: routerInfo.value
        }

        // Add session ID for modify action
        if (isEditMode && sessionId) {
            Object.assign(options, { session: sessionId })
        }

        if (isAdmin.value) Object.assign(options, { asn: Number(preferenceForm.value.asn) })

        if ((await makeRequest(t, '/session', options)).success) {
            goToStep('done')
            return
        }

        showError(t('pages.peering.step3'), t('pages.signIn.errorOccurred'))

    } catch (error) {
        console.error(error)
    } finally {
        loading.value = false
    }
}

const loadExistingSession = async () => {
    if (!isEditMode || !sessionId) return

    try {
        loading.value = true
        const resp = await makeRequest(t, '/session', {
            action: 'get',
            session: sessionId
        })
        if (resp.success && resp.response) {
            const exist = (resp.response as unknown as GetCurrentSessionResponse).session
            existingSession.value = exist
            // Pre-populate the forms with existing session data
            if (existingSession.value) {
                isPopulatingExistingSession = true
                preferenceForm.value.asn = existingSession.value.asn.toString()
                preferenceForm.value.linkType = existingSession.value.type
                preferenceForm.value.bgpExtensions = existingSession.value.extensions
                preferenceForm.value.routingPolicy = existingSession.value.policy

                interfaceForm.value.ipv4 = existingSession.value.ipv4 || ""
                interfaceForm.value.ipv6 = existingSession.value.ipv6 || ""
                interfaceForm.value.ipv6LinkLocal = existingSession.value.ipv6LinkLocal || ""
                interfaceForm.value.endpoint = existingSession.value.endpoint || ""
                interfaceForm.value.credential = existingSession.value.credential || ""
                interfaceForm.value.mtu = existingSession.value.mtu || 1280

                // Set IPv4/IPv6 usage flags based on data
                interfaceForm.value.useIpv4 = !!existingSession.value.ipv4
                interfaceForm.value.useIpv6 = !!existingSession.value.ipv6
                interfaceForm.value.useIpv6LinkLocal = !!existingSession.value.ipv6LinkLocal

                // Store old router info if available (direct Ethernet returns passthrough + directLocalIps without info)
                if (existingSession.value.data && typeof existingSession.value.data === 'object' && 'passthrough' in existingSession.value.data) {
                    oldRouterInfo.value = { ...existingSession.value.data } as RouterInfoResponse
                    // Default to reusing existing config in edit mode
                    reuseExistingConfig.value = true
                }
                nextTick(() => {
                    isPopulatingExistingSession = false
                })
            }
        }
    } catch (error) {
        console.error('Failed to load existing session:', error)
        showSnackbar(t('pages.peering.couldNotGetData'), 'error')
        router.back()
    } finally {
        loading.value = false
    }
}

</script>

<template>
    <section class="peering-page">
        <div class="peering-top-bar" v-if="node">
            <v-btn variant="tonal" rounded="pill" size="small" prepend-icon="mdi-arrow-left" @click="router.back()">
                {{ t('pages.peering.backTop') }}
            </v-btn>
        </div>

        <div class="page-header" v-if="node">
            <router-location-avatar :router="node" size="large" class="mr-3" />
            <div class="d-flex align-center flex-wrap ga-2 justify-center">
                <h1 class="page-title">{{ node?.name }}</h1>
                <v-chip v-if="isEditMode" size="small" color="warning" variant="tonal" rounded="pill">
                    {{ t('pages.manage.session.edit') }}
                </v-chip>
                <v-chip v-else-if="node.autoPeering" size="small" color="success" variant="tonal" rounded="pill" prepend-icon="mdi-lightning-bolt">
                    {{ t('pages.nodes.statusOpen') }}
                </v-chip>
            </div>
        </div>

        <div id="peering" v-if="node" class="peering-container">
            <div class="steps-container">
                <steps-bar class="steps" :step="currentStep" :loading="loading"></steps-bar>
            </div>

            <!-- Step title -->
            <div class="step-title">
                <v-chip size="small" variant="tonal" color="primary" rounded="pill" class="font-weight-semibold">
                    {{ t('pages.peering.stepPrefix') }} {{ currentStepNumber }} · {{ stepTitle }}
                </v-chip>
            </div>

            <!-- Step content card -->
            <div class="step-content-card">
                <Transition :name="stepDirection === 'forward' ? 'step-forward' : 'step-backward'" mode="out-in">
                    <section v-if="currentStep === 'preference'" key="preference" class="step-box preference">
                        <preference-box :router="node" :preference-form="preferenceForm" :nextStep="getRouterInfo"
                            :is-edit-mode="isEditMode" :existing-session="existingSession"
                            v-model:reuseExistingConfig="reuseExistingConfig"></preference-box>
                    </section>
                    <section v-else-if="currentStep === 'interface'" key="interface" class="step-box interface">
                        <interface-box :router="node" :router-info="routerInfo" :preference-form="preferenceForm"
                            :interface-form="interfaceForm" :nextStep="() => goToStep('setup')"
                            :prevStep="() => goToStep('preference')"></interface-box>
                    </section>
                    <section v-else-if="currentStep === 'setup'" key="setup" class="step-box setup">
                        <setup-box :preference-form="preferenceForm" :loading="loading" :router="node"
                            :router-info="routerInfo" :interface-form="interfaceForm" :nextStep="startPeering"
                            :prevStep="() => goToStep('interface')"></setup-box>
                    </section>
                    <section v-else-if="currentStep === 'done'" key="done" class="step-box done">
                        <done-box :router="node"></done-box>
                    </section>
                </Transition>
                <v-overlay :model-value="loading" contained class="align-center justify-center peering-loading-overlay">
                    <div class="d-flex flex-column align-center ga-3 pa-6 rounded-xl loading-pill">
                        <v-progress-circular indeterminate color="primary" size="36" width="3" />
                        <div class="text-body-2 font-weight-medium">{{ t("pages.signIn.pleaseWait") }}</div>
                    </div>
                </v-overlay>
            </div>
        </div>

        <v-dialog v-model="showErrorDialog" max-width="400">
            <v-card rounded="xl" color="surface-container-low" class="pa-2">
                <v-card-title class="text-h6 pt-4 px-5">{{ errorDialogTitle }}</v-card-title>
                <v-card-text class="px-5 text-body-2 text-medium-emphasis">{{ errorDialogContent }}</v-card-text>
                <v-card-actions class="px-5 pb-4">
                    <v-spacer />
                    <v-btn color="primary" variant="flat" rounded="pill" class="px-5" @click="showErrorDialog = false">{{ t('common.ok') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </section>
</template>

<style scoped>
.peering-page {
    max-width: 1200px;
    margin: 0 auto;
    padding: 20px 16px 48px;
}

.peering-top-bar {
    max-width: 760px;
    margin: 0 auto 8px;
}

.page-header {
    text-align: center;
    margin: 8px auto 24px;
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
}

.page-title {
    margin: 0;
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: rgb(var(--v-theme-on-surface));
}

#peering {
    margin-bottom: 40px;
    min-height: 300px;
}

.steps-container {
    max-width: 760px;
    margin: 0 auto;
    padding: 0 0 18px;
}

.step-title {
    text-align: center;
    margin-bottom: 18px;
}

.step-content-card {
    max-width: 760px;
    margin: 0 auto;
    position: relative;
    isolation: isolate;
    background: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.48);
    border-radius: 24px;
    padding: 28px;
    overflow: hidden;
}

.loading-pill {
    background-color: rgb(var(--v-theme-surface-container-low));
    border: 1px solid rgba(var(--v-theme-outline-variant), 0.5);
}

.step-content-card .step-box.setup {
    max-width: 100%;
}

.steps {
    max-width: 100%;
}

/* Direction-aware MD3 Shared Axis X transitions */
.step-forward-enter-active,
.step-backward-enter-active {
    transition: opacity 0.26s var(--md-easing-emphasized-decel),
                transform 0.28s var(--md-easing-emphasized-decel);
}
.step-forward-leave-active,
.step-backward-leave-active {
    transition: opacity 0.16s var(--md-easing-emphasized-accel),
                transform 0.16s var(--md-easing-emphasized-accel);
}
.step-forward-enter-from {
    opacity: 0;
    transform: translateX(22px);
}
.step-forward-leave-to {
    opacity: 0;
    transform: translateX(-16px);
}
.step-backward-enter-from {
    opacity: 0;
    transform: translateX(-22px);
}
.step-backward-leave-to {
    opacity: 0;
    transform: translateX(16px);
}

@media (max-width: 768px) {
    .step-content-card {
        padding: 20px 16px;
    }
    .step-title {
        margin-bottom: 14px;
    }
}
</style>

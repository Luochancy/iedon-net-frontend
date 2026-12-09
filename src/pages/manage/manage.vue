<!--
*******************************************************************
pages/manage/manage.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isAdmin, loggedIn, manageSelectedTab, registerPageTitle, showSnackbar } from '../../common/helper'
import { authenticated } from '../../common/auth'
import ManageShell, { type ManageSectionKey } from '../../components/ManageShell.vue'
import MySessions from './mySessions.vue'
import MyAccount from './myAccount.vue'
import ManageSessions from './manageSessions.vue'
import ManageConfig from './manageConfig.vue'

const { t } = useI18n()
const router = useRouter()
const route = useRoute()

const activeSection = computed<ManageSectionKey>(() => {
    const raw = typeof route.query.tab === 'string' ? route.query.tab : ''
    if (raw === 'account' || (authenticated.value && !loggedIn.value)) return 'account'
    if (raw === 'config' && isAdmin.value) return 'config'
    return 'sessions'
})

const pageTitle = computed(() => {
    switch (activeSection.value) {
        case 'account':
            return t('pages.manage.myAccount')
        case 'config':
            return t('pages.manage.manageConfig')
        case 'sessions':
        default:
            return isAdmin.value ? t('pages.manage.manageSessions') : t('pages.manage.mySessions')
    }
})

watch(
    [activeSection, isAdmin, pageTitle],
    () => {
        registerPageTitle(pageTitle.value)
        if (activeSection.value === 'account') {
            manageSelectedTab.value = 'myAccount'
        } else if (activeSection.value === 'config') {
            manageSelectedTab.value = 'manageConfig'
        } else {
            manageSelectedTab.value = isAdmin.value ? 'manageSessions' : 'mySessions'
        }
    },
    { immediate: true }
)

onMounted(() => {
    if (!authenticated.value) {
        showSnackbar(t('pages.nodes.pleaseSignIn'), 'info')
        router.replace({ path: '/signin' })
    }
})
</script>

<template>
    <manage-shell :active-section="activeSection">
        <template v-if="!isAdmin">
            <my-sessions v-if="activeSection === 'sessions'" />
            <my-account v-else-if="activeSection === 'account'" />
        </template>
        <template v-else>
            <manage-sessions v-if="activeSection === 'sessions'" />
            <manage-config v-else-if="activeSection === 'config'" />
            <my-account v-else-if="activeSection === 'account'" />
        </template>
    </manage-shell>
</template>

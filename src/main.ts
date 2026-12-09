/*
*******************************************************************
main.ts

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
*/
import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import vuetify from './plugins/vuetify'

import router from './router'
import App from './App.vue'
import { authenticated, discoverAuth, initializeAuth, loggedIn } from './common/auth'

import translation from './i18n/export'

const i18n = createI18n({
    legacy: false,
    locale: 'en_US',
    fallbackLocale: 'en_US',
    messages: translation,
})

const app = createApp(App)
void discoverAuth(i18n.global.t)
router.beforeEach(async (to) => {
    if (!to.meta.restoreAuth && !to.meta.networkAccess) return
    await initializeAuth(i18n.global.t)
    if (to.name === 'signin') return authenticated.value ? { name: 'manage' } : undefined
    if (authenticated.value && !loggedIn.value && (to.meta.networkAccess || to.query.tab !== 'account')) {
        return { name: 'manage', query: { tab: 'account' } }
    }
})
app.use(vuetify).use(i18n).use(router).mount('#app')

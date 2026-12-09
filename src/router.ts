/*
*******************************************************************
router.ts

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
*/
import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router'

const pageRoutes: RouteRecordRaw[] = [
  {
    name: "index",
    path: "/",
    component: () => import('./pages/landing/landing.vue')
  },
  {
    name: "signin",
    path: "/signin",
    meta: { restoreAuth: true },
    component: () => import('./pages/signin/signin.vue')
  },
  {
    name: "openAuth",
    path: "/openAuth/:provider([a-z0-9-]+)?",
    component: () => import('./pages/openAuth/openAuth.vue')
  },
  {
    name: "nodes",
    path: "/nodes",
    component: () => import('./pages/nodes/nodes.vue')
  },
  {
    name: "about",
    path: "/about",
    component: () => import('./pages/about/about.vue')
  },  {
    name: "peering",
    path: "/nodes/:uuid",
    meta: { networkAccess: true },
    component: () => import('./pages/nodes/peering.vue')
  },
  {
    name: "health",
    path: "/health",
    component: () => import('./pages/nodes/health.vue'),
  },
  {
    name: "editSession",
    path: "/nodes/:uuid/edit/:sessionId",
    meta: { networkAccess: true },
    component: () => import('./pages/nodes/peering.vue')
  },{
    name: "manage",
    path: "/manage",
    meta: { restoreAuth: true },
    component: () => import('./pages/manage/manage.vue')
  },
  {
    name: "sessionMetrics",
    path: "/manage/metrics/:routerId/:sessionId",
    meta: { networkAccess: true },
    component: () => import('./pages/manage/sessionMetrics.vue')
  },
  {
    name: "adminNodes",
    path: "/admin/nodes",
    meta: { networkAccess: true },
    component: () => import('./pages/admin/nodes.vue')
  },
  {
    name: "adminNodeDetail",
    path: "/admin/nodes/:uuid",
    meta: { networkAccess: true },
    component: () => import('./pages/admin/nodeDetail.vue')
  },
  {
    name: "lg",
    path: "/lg",
    component: () => import('./pages/lg/lg.vue')
  },
  {
    name: "lgDetail",
    path: "/lg/:routerUuid/:protocolName",
    meta: { networkAccess: true },
    component: () => import('./pages/lg/lgDetail.vue')
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  },
]

const routerHistory = createWebHistory()

// Ensure browser reload (F5) always starts cleanly from the top instead of restoring stale scroll offsets
if (typeof window !== 'undefined') {
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual'
  }
  window.scrollTo({ top: 0, left: 0 })
}

const router = createRouter({
  history: routerHistory,
  routes: pageRoutes,
  scrollBehavior(_to, _from, savedPosition) {
    // Wait for LayoutContent's out-in leave transition (~140ms) before scrolling so new pages always land cleanly at top
    return new Promise((resolve) => {
      setTimeout(() => {
        if (savedPosition) {
          resolve(savedPosition)
        } else {
          resolve({ top: 0, left: 0 })
        }
      }, 150)
    })
  }
})

export default router

<!--
*******************************************************************
pages/manage/manageSessions.vue

Copyright (C) 2024 iEdon
Copyright (C) 2026 Luochancy

This file is part of a project derived from iedon-net-frontend.
Modified by Luochancy on 2026-06.

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
-->
<script setup lang="ts">
import { onMounted, Ref, ref } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { isAdmin, loggedIn, sessionMgmtSearchText, showSnackbar } from "../../common/helper";
import {
    makeRequest,
    RouterMetadata,
    RoutersResponse,
    SessionsResponse,
    SessionStatus,
} from "../../common/packetHandler";
import SessionWorkspace from "../../components/SessionWorkspace.vue";
import type { SessionRow } from "../../components/SessionTable.vue";

const { t } = useI18n();
const router = useRouter();
const loading = ref(false);

const sessions: Ref<SessionRow[]> = ref([]);
const routers: Ref<RouterMetadata[]> = ref([]);
const searchKeywords = sessionMgmtSearchText;

const fetchSessions = async () => {
    try {
        loading.value = true;

        let resp = await makeRequest(t, "/admin", {
            action: "enumRouters",
        });
        if (resp.success && resp.response) {
            const data = resp.response as RoutersResponse;
            if (data && Array.isArray(data.routers)) {
                routers.value = data.routers.sort((a, b) =>
                    ("" + a.name).localeCompare(b.name)
                );
            }
        }

        resp = await makeRequest(t, "/admin", {
            action: "enumSessions",
        });
        if (resp.success && resp.response) {
            const data = resp.response as SessionsResponse;
            const newData: SessionRow[] = [];
            if (data && Array.isArray(data.sessions)) {
                data.sessions.forEach((s) =>
                    newData.push({
                        ...(s as SessionRow),
                        routerJoined: routers.value.find(
                            (r: RouterMetadata) => r.uuid === s.router
                        ),
                    })
                );
                sessions.value = newData;
            }
        }
    } catch (error) {
        console.error(error);
    } finally {
        loading.value = false;
    }
};

onMounted(async () => {
    if (!loggedIn.value) {
        showSnackbar(t("pages.nodes.pleaseSignIn"), "info");
        router.replace({ path: "/signin" });
        return;
    }
    await fetchSessions();
});

const simpleActionHandler = async (
    session: SessionRow,
    action:
        | "deleteSession"
        | "enableSession"
        | "disableSession"
        | "approveSession"
) => {
    try {
        loading.value = true;
        await makeRequest(t, "/admin", {
            action,
            router: session.router,
            session: session.uuid,
        });
    } catch (error) {
        console.error(error);
    } finally {
        loading.value = false;
        fetchSessions();
    }
};

const handleEnable = (session: SessionRow) => simpleActionHandler(session, "enableSession");
const handleDisable = (session: SessionRow) => simpleActionHandler(session, "disableSession");
const handleRemove = (session: SessionRow) => simpleActionHandler(session, "deleteSession");
const handleApprove = (session: SessionRow) => simpleActionHandler(session, "approveSession");

const handleViewMetrics = (session: SessionRow, event: MouseEvent) => {
    event.stopPropagation();
    if (
        session.status === SessionStatus.QUEUED_FOR_DELETE ||
        (session.status === SessionStatus.PENDING_APPROVAL && !isAdmin.value)
    ) {
        showSnackbar(t(`pages.manage.session.statusCode['${session.status}']`), "error");
        return;
    }
    router.push({
        path: `/manage/metrics/${session.router}/${session.uuid}`,
    });
};

const handleEdit = (session: SessionRow) => {
    router.push({
        path: `/nodes/${session.router}/edit/${session.uuid}`,
    });
};

const redirectToNodes = () => {
    router.push({ path: "/nodes" });
};
</script>

<template>
    <session-workspace
        v-model:search-keywords="searchKeywords"
        :sessions="sessions"
        :routers="routers"
        :loading="loading"
        :is-admin-mode="true"
        @refresh="fetchSessions"
        @new-session="redirectToNodes"
        @view-metrics="handleViewMetrics"
        @enable="handleEnable"
        @disable="handleDisable"
        @remove="handleRemove"
        @approve="handleApprove"
        @edit="handleEdit"
    />
</template>

<!--
*******************************************************************
components/LayoutFooter.vue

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
import { siteConfig } from '../common/helper'
// @ts-ignore
import markdown_it from 'markdown-it'
// @ts-ignore
import mila from 'markdown-it-link-attributes'

// Safe Markdown renderer with raw HTML disabled to prevent XSS via footerText
const md = new markdown_it({ html: false, linkify: true }).use(mila, {
    attrs: { target: '_blank', rel: 'noopener noreferrer' }
})

const footerText = computed(() => (siteConfig.value.footerText || '').trim())
const renderedFooter = computed(() => footerText.value ? md.renderInline(footerText.value) : '')
</script>

<template>
    <v-footer color="surface-container-low" class="md3-footer pa-5">
        <v-container fluid class="pa-0" style="max-width: 1200px">
            <div class="d-flex flex-column align-center ga-1">
                <template v-if="footerText">
                    <p class="text-caption text-medium-emphasis text-center mb-0 font-mono" v-html="renderedFooter"></p>
                </template>
                <template v-else>
                    <p class="text-caption text-medium-emphasis text-center mb-0 font-mono">
                        &copy; 2026 Luochancy. All rights reserved.
                    </p>
                    <p class="text-caption text-medium-emphasis text-center mb-0 font-mono">
                        Based on iedon-net-frontend by iEdon.
                    </p>
                </template>
            </div>
        </v-container>
    </v-footer>
</template>

<style scoped>
.md3-footer {
    border-top: 1px solid rgba(var(--v-theme-outline-variant), 0.45);
}
</style>

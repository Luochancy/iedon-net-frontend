/*
*******************************************************************
plugins/vuetify.ts

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
*/
import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { aliases, mdi } from 'vuetify/iconsets/mdi'

// Pure Material Design 3 Color System
// Derived from brand seed #1a94bc (ocean cyan-blue) with harmonized neutral-cyan surfaces
// and rose tertiary accent (#eb9395 family), calibrated for WCAG AA/AAA contrast in both modes.

const luocynetLight = {
  dark: false,
  colors: {
    // Low-glare MD3 light surfaces: soft cool-paper canvas + crisp white cards + tinted topbar
    background: '#f2f5f7',
    surface: '#f2f5f7',
    'surface-dim': '#e2e8ed',
    'surface-bright': '#ffffff',
    'surface-container-lowest': '#ffffff',
    'surface-container-low': '#ffffff',
    'surface-container': '#eef3f6',
    'surface-container-high': '#e5ecf1',
    'surface-container-highest': '#dae3ea',
    'surface-variant': '#e5ecf1',
    topbar: '#e2eff5',
    'topbar-scrolled': '#d6e8f1',
    'on-surface': '#191d20',
    'on-surface-variant': '#4b555d',

    // Brand Primary (#1a94bc)
    primary: '#1a94bc',
    'primary-darken-1': '#147799',
    'primary-container': '#d4eef9',
    'on-primary': '#ffffff',
    'on-primary-container': '#083748',

    // Harmonized Cool-Cyan Secondary (distinct active pills on topbar & cards)
    secondary: '#46616e',
    'secondary-darken-1': '#334b57',
    'secondary-container': '#cfe4ef',
    'on-secondary': '#ffffff',
    'on-secondary-container': '#102935',

    // Harmonized Soft Rose Tertiary
    tertiary: '#c0616b',
    'tertiary-darken-1': '#9c4852',
    'tertiary-container': '#fbe0e2',
    'on-tertiary': '#ffffff',
    'on-tertiary-container': '#4a141b',

    // MD3 Semantic Roles
    error: '#c62828',
    'error-darken-1': '#9b1c1c',
    'error-container': '#fde7e7',
    'on-error': '#ffffff',
    'on-error-container': '#4c0a0a',

    info: '#1a94bc',
    'info-container': '#d4eef9',
    'on-info': '#ffffff',
    'on-info-container': '#083748',

    success: '#1b7a3d',
    'success-container': '#d9f2e1',
    'on-success': '#ffffff',
    'on-success-container': '#0a361a',

    warning: '#9a5b00',
    'warning-container': '#fdebd0',
    'on-warning': '#ffffff',
    'on-warning-container': '#3d2200',

    // MD3 Outlines & Inverse
    outline: '#748089',
    'outline-variant': '#cfd9e1',
    'inverse-surface': '#282f34',
    'inverse-on-surface': '#f2f5f7',
    'inverse-primary': '#6cd2fa',
    scrim: '#000000',
    shadow: '#000000',
  },
}

const luocynetDark = {
  dark: true,
  colors: {
    // MD3 Dark Neutral Surfaces (cyan-tinted tonal steps + elevated tinted topbar)
    background: '#0f1417',
    surface: '#0f1417',
    'surface-dim': '#0f1417',
    'surface-bright': '#353a3d',
    'surface-container-lowest': '#0a0f12',
    'surface-container-low': '#171c20',
    'surface-container': '#1c2328',
    'surface-container-high': '#252d33',
    'surface-container-highest': '#303940',
    'surface-variant': '#3f484f',
    topbar: '#151e24',
    'topbar-scrolled': '#1b262d',
    'on-surface': '#e1e5e9',
    'on-surface-variant': '#bdc7ce',

    // MD3 Primary (Tone 80 luminous cyan)
    primary: '#6cd2fa',
    'primary-darken-1': '#49b8e2',
    'primary-container': '#004d66',
    'on-primary': '#003546',
    'on-primary-container': '#bee9ff',

    // MD3 Secondary
    secondary: '#b4cad6',
    'secondary-darken-1': '#98afb9',
    'secondary-container': '#354a54',
    'on-secondary': '#1f333c',
    'on-secondary-container': '#d0e6f2',

    // MD3 Tertiary (Warm Rose)
    tertiary: '#ffb2b9',
    'tertiary-darken-1': '#eb9395',
    'tertiary-container': '#732d37',
    'on-tertiary': '#561822',
    'on-tertiary-container': '#ffd9dc',

    // MD3 Semantic Roles
    error: '#ffb4ab',
    'error-darken-1': '#ff897d',
    'error-container': '#93000a',
    'on-error': '#690005',
    'on-error-container': '#ffdad6',

    info: '#6cd2fa',
    'info-container': '#004d66',
    'on-info': '#003546',
    'on-info-container': '#bee9ff',

    success: '#6dd58c',
    'success-container': '#0f5223',
    'on-success': '#003915',
    'on-success-container': '#c4eed0',

    warning: '#ffb951',
    'warning-container': '#653e00',
    'on-warning': '#452800',
    'on-warning-container': '#ffddb3',

    // MD3 Outlines & Inverse
    outline: '#8a9297',
    'outline-variant': '#40484d',
    'inverse-surface': '#dfe3e7',
    'inverse-on-surface': '#2c3134',
    'inverse-primary': '#006685',
    scrim: '#000000',
    shadow: '#000000',
  },
}

export default createVuetify({
  components,
  directives,
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: { mdi },
  },
  theme: {
    defaultTheme: 'luocynetLight',
    themes: {
      luocynetLight,
      luocynetDark,
    },
  },
  defaults: {
    VBtn: { rounded: 'pill', variant: 'flat' },
    VCard: { rounded: 'xl', elevation: 0, color: 'surface-container-low' },
    VTextField: { variant: 'outlined', density: 'comfortable', rounded: 'lg' },
    VTextarea: { variant: 'outlined', density: 'comfortable', rounded: 'lg' },
    VSelect: { variant: 'outlined', density: 'comfortable', rounded: 'lg' },
    VCheckbox: { density: 'comfortable', color: 'primary' },
    VSwitch: { density: 'comfortable', color: 'primary' },
    VChip: { rounded: 'lg' },
    VAlert: { rounded: 'xl', variant: 'tonal' },
    VSheet: { rounded: 'xl', color: 'surface-container-low' },
    VList: { rounded: 'xl', bgColor: 'surface-container' },
    VNavigationDrawer: { color: 'surface-container-low' },
    VDivider: { thickness: 1 },
    VFab: { size: 'large', rounded: 'xl' },
    VBanner: { rounded: 'xl' },
  },
})

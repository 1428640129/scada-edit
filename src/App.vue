<script setup lang="ts">
import { computed } from 'vue'
import {
  NConfigProvider,
  NDialogProvider,
  NMessageProvider,
  NGlobalStyle,
  darkTheme,
  zhCN,
  dateZhCN,
  type GlobalThemeOverrides,
} from 'naive-ui'
import AuthBoundary from './components/AuthBoundary.vue'
import { useAppearanceStore } from './stores/appearance'

const appearance = useAppearanceStore()
const theme = computed<GlobalThemeOverrides>(() => ({
  common: {
    primaryColor: appearance.isDark ? '#80a8ff' : '#3564e4',
    primaryColorHover: appearance.isDark ? '#a1bfff' : '#527ced',
    primaryColorPressed: appearance.isDark ? '#6693ed' : '#244fca',
    borderRadius: '7px',
    fontFamily: 'Inter, "Segoe UI", "Microsoft YaHei", sans-serif',
    fontSize: '13px',
    textColorBase: appearance.isDark ? '#d4dae5' : '#27344c',
    borderColor: appearance.isDark ? '#2c3543' : '#e5e9f1',
    ...(appearance.isDark
      ? {
          bodyColor: '#070a0f',
          cardColor: '#212a36',
          modalColor: '#212a36',
          popoverColor: '#273140',
          inputColor: '#171e28',
          textColor1: '#e3e8f0',
          textColor2: '#bac5d5',
          textColor3: '#8996aa',
        }
      : {}),
  },
  Button: { fontWeight: '500' },
}))
</script>

<template>
  <NConfigProvider
    :theme="appearance.isDark ? darkTheme : null"
    :theme-overrides="theme"
    :locale="zhCN"
    :date-locale="dateZhCN"
  >
    <NGlobalStyle />
    <NDialogProvider
      ><NMessageProvider><AuthBoundary /></NMessageProvider
    ></NDialogProvider>
  </NConfigProvider>
</template>

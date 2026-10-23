<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { NButton, NSpin, NAlert, NInput } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import { useAppearanceStore } from '../stores/appearance'
import { useAuthStore } from '../stores/auth'
import { isRuntimeAddress } from '../core/project-context'

const auth = useAuthStore()
const appearance = useAppearanceStore()
const ProjectBoundary = defineAsyncComponent(() => import('./ProjectBoundary.vue'))
const form = reactive({ username: '', password: '', tenantId: '', code: '' })
const runtime = ref(isRuntimeAddress())
function updateDestination() { runtime.value = isRuntimeAddress() }
watch(() => auth.authenticated, authenticated => {
  if (authenticated) { form.password = ''; form.code = '' }
})
watch(
  () => auth.tenants,
  (items) => {
    if (!form.tenantId && items[0]) form.tenantId = items[0].tenantId
  },
  { deep: true },
)
async function submit() {
  await auth.login({
    username: form.username,
    password: form.password,
    tenantId: form.tenantId,
    code: form.code,
    uuid: auth.captcha.uuid,
  })
  if (auth.captcha.captchaEnabled) form.code = ''
}
onMounted(() => {
  window.addEventListener('popstate', updateDestination)
  window.addEventListener('hashchange', updateDestination)
  auth.start()
  void auth.loadLoginMeta()
})
onBeforeUnmount(() => {
  auth.stop()
  window.removeEventListener('popstate', updateDestination)
  window.removeEventListener('hashchange', updateDestination)
})
</script>
<template>
  <ProjectBoundary v-if="auth.authenticated" />
  <main v-else class="auth-page" :class="{ 'is-dark': appearance.isDark }">
    <NButton
      quaternary
      class="auth-theme-toggle"
      :aria-label="appearance.isDark ? '切换到白天模式' : '切换到黑夜模式'"
      @click="appearance.toggle"
    >
      <template #icon><AppIcon :name="appearance.isDark ? 'sun' : 'moon'" :size="17" /></template>
      {{ appearance.isDark ? '白天' : '黑夜' }}
    </NButton>
    <section class="auth-card" aria-label="登录验证">
      <div class="auth-brand"><AppIcon name="layers" :size="28" /><strong>组态Scada</strong></div>
      <template v-if="auth.status === 'checking'">
        <NSpin size="medium" />
        <h1>正在验证登录</h1>
        <p>{{ runtime ? '请稍候，即将进入运行系统。' : '请稍候，即将进入编辑器。' }}</p>
      </template>
      <template v-else-if="auth.status === 'logging-out' || auth.status === 'redirecting'">
        <NSpin size="medium" />
        <h1>{{ auth.status === 'logging-out' ? '正在退出登录' : '正在处理登录跳转' }}</h1>
        <p>请稍候。</p>
      </template>
      <template v-else>
        <div class="auth-symbol"><AppIcon name="lock" :size="30" /></div>
        <h1>{{ runtime ? '系统登录' : '账号登录' }}</h1>
        <p>{{ runtime ? '使用系统账号登录后查看已发布页面。' : '使用后台账号进入组态编辑器。' }}</p>
        <NAlert v-if="auth.error" type="warning" :show-icon="false">{{ auth.error }}</NAlert>
        <form class="login-form" @submit.prevent="submit">
          <label class="login-field">
            <span>账号</span>
            <NInput
              v-model:value="form.username"
              placeholder="请输入账号"
              autocomplete="username"
              clearable
            />
          </label>
          <label class="login-field">
            <span>密码</span>
            <NInput
              v-model:value="form.password"
              type="password"
              show-password-on="click"
              placeholder="请输入密码"
              autocomplete="current-password"
            />
          </label>
          <label v-if="auth.captcha.captchaEnabled" class="login-field">
            <span>验证码</span>
            <div class="captcha-row">
              <NInput v-model:value="form.code" placeholder="请输入验证码" autocomplete="off" />
              <button class="captcha-image" type="button" @click="auth.loadCaptcha">
                <NSpin v-if="auth.captchaLoading" size="small" />
                <img v-else-if="auth.captcha.img" :src="auth.captcha.img" alt="验证码" />
                <span v-else>刷新</span>
              </button>
            </div>
          </label>
          <NButton
            attr-type="submit"
            class="login-submit"
            type="primary"
            size="large"
            block
            :loading="auth.loginLoading"
          >
            登录
          </NButton>
          <NButton
            v-if="auth.status === 'error' && auth.token"
            attr-type="button"
            block
            @click="auth.checkSession"
          >
            重新验证
          </NButton>
          <NButton attr-type="button" quaternary block @click="auth.goToLogin">
            打开后台登录页
          </NButton>
        </form>
      </template>
    </section>
  </main>
</template>
<style scoped>
.auth-page {
  position: relative;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 24px;
  overflow: hidden;
  isolation: isolate;
  background-color: #eef6ff;
  background-image:
    linear-gradient(90deg, #f8fbff45 0%, #edf6ff18 46%, #f7fbff52 100%),
    linear-gradient(180deg, #ffffff1f 0%, #d9eaf745 100%),
    url('../assets/login-bg-day.jpg');
  background-position: center;
  background-size: cover;
}
.auth-page::before {
  position: absolute;
  inset: 0;
  z-index: -1;
  content: '';
  background:
    linear-gradient(90deg, #eef6ff52 0%, transparent 28%, transparent 72%, #eef6ff4d 100%),
    linear-gradient(180deg, transparent 0%, #d9e8f747 100%);
}
.auth-theme-toggle {
  position: absolute;
  top: 24px;
  right: 28px;
  color: #2f4562;
  background: #ffffffb8;
  border: 1px solid #ffffffd9;
  box-shadow: 0 12px 34px #4b6c9130;
  backdrop-filter: blur(14px);
}
.auth-card {
  width: min(440px, 100%);
  padding: 36px;
  border: 1px solid #ffffffd9;
  border-radius: 8px;
  background: #fffffff0;
  text-align: center;
  box-shadow: 0 24px 80px #40618a24;
  backdrop-filter: blur(18px);
}
.auth-brand {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: center;
  font-size: 23px;
  margin-bottom: 36px;
  color: #21324a;
}
.auth-symbol {
  display: inline-flex;
  padding: 18px;
  border-radius: 20px;
  color: #4f78df;
  background: #5f88ea18;
}
h1 {
  font-size: 20px;
  margin: 20px 0 12px;
  color: #223149;
}
p {
  line-height: 1.9;
  opacity: 0.65;
  margin-bottom: 24px;
  color: #4d5f76;
}
.login-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 24px;
  text-align: left;
}
.login-field {
  display: grid;
  gap: 8px;
  color: #5c6d83;
  font-size: 13px;
}
.captcha-row {
  display: grid;
  grid-template-columns: 1fr 120px;
  gap: 10px;
}
.captcha-image {
  height: 34px;
  border: 1px solid #dbe4f1;
  border-radius: 7px;
  background: #f7faff;
  color: #667790;
  display: grid;
  place-items: center;
  overflow: hidden;
  cursor: pointer;
}
.captcha-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.login-submit {
  margin-top: 4px;
}
.auth-page.is-dark {
  background-color: #07101c;
  background-image:
    linear-gradient(90deg, #06101fbd 0%, #0a17275c 46%, #07101fc4 100%),
    linear-gradient(180deg, #07101c1f 0%, #07101c96 100%),
    url('../assets/login-bg.jpg');
}
.auth-page.is-dark::before {
  background:
    linear-gradient(90deg, #07101c70 0%, transparent 30%, transparent 70%, #07101c75 100%),
    linear-gradient(180deg, transparent 0%, #07101c66 100%);
}
.auth-page.is-dark .auth-theme-toggle {
  color: #dce8ff;
  background: #152132b8;
  border-color: #9cb7e633;
  box-shadow: 0 12px 34px #00000045;
}
.auth-page.is-dark .auth-card {
  background: #172231e6;
  border-color: #9cb7e633;
  box-shadow: 0 24px 80px #00000052;
}
.auth-page.is-dark .auth-brand {
  color: #e9f1ff;
}
.auth-page.is-dark .auth-symbol {
  color: #8bb2ff;
  background: #6b93f529;
}
.auth-page.is-dark h1 {
  color: #edf4ff;
}
.auth-page.is-dark p {
  color: #c9d5e7;
}
.auth-page.is-dark .login-field {
  color: #aebbd0;
}
.auth-page.is-dark .captcha-image {
  background: #101926;
  border-color: #314159;
  color: #aebbd0;
}
</style>

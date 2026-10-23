import { computed, nextTick, ref } from 'vue'
import { defineStore } from 'pinia'
import { createLegacyApi, UnauthorizedError } from '../core/legacy-api'
import { isRecord } from '../core/point-protocol'
import {
  clearSession,
  loginAddress,
  notifyPublishHost,
  readConnection,
  readSessionToken,
  refreshedToken,
  refreshInterval,
  saveSessionToken,
} from '../core/auth-session'
import { clearProjectContext, readProjectContext, syncProjectAddress } from '../core/project-context'

interface LoginForm {
  username: string
  password: string
  tenantId: string
  code?: string
  uuid?: string
}
interface TenantOption {
  companyName: string
  tenantId: string
}
interface CaptchaInfo {
  captchaEnabled: boolean
  img: string
  uuid: string
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref(readSessionToken())
  const status = ref<
    'anonymous' | 'checking' | 'authenticated' | 'error' | 'redirecting' | 'logging-out'
  >(token.value ? 'checking' : 'anonymous')
  const error = ref('')
  const displayName = ref('')
  const tenantId = ref('')
  const roles = ref<string[]>([])
  const loginLoading = ref(false)
  const tenantLoading = ref(false)
  const captchaLoading = ref(false)
  const tenants = ref<TenantOption[]>([])
  const captcha = ref<CaptchaInfo>({ captchaEnabled: false, img: '', uuid: '' })
  const authenticated = computed(() => status.value === 'authenticated')
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<void> | undefined
  let checking: Promise<void> | undefined
  let lastRefresh = 0
  let started = false
  let redirecting = false
  const cleanups = new Set<() => void>()
  const api = createLegacyApi(readConnection, () => token.value, { onUnauthorized: expire })

  function stopTimer() {
    clearTimeout(timer)
    timer = undefined
  }
  function schedule(delay = refreshInterval()) {
    stopTimer()
    if (authenticated.value) timer = setTimeout(() => void refresh(), delay)
  }
  function onSessionEnd(callback: () => void) {
    cleanups.add(callback)
    return () => cleanups.delete(callback)
  }
  function clear(statusAfter: typeof status.value) {
    generation++
    stopTimer()
    pending = undefined
    checking = undefined
    token.value = ''
    displayName.value = ''
    tenantId.value = ''
    roles.value = []
    status.value = statusAfter
    // Keep the published destination even when it originally came from the
    // session's last page. Credentials/context are still cleared below.
    try {
      const destination = readProjectContext()
      if (destination.runtime && destination.projectId)
        syncProjectAddress(destination.projectId, destination.projectPageId)
    } catch { /* Invalid page parameters must not prevent signing out. */ }
    clearSession()
    clearProjectContext()
    for (const cleanup of cleanups) cleanup()
  }
  async function goToLogin() {
    if (redirecting) return
    let url: string
    try {
      url = loginAddress()
    } catch (cause) {
      error.value = (cause as Error).message
      status.value = token.value ? 'error' : 'anonymous'
      return
    }
    redirecting = true
    status.value = 'redirecting'
    // Let the editor save its design and dispose its MQTT/canvas before navigation.
    await nextTick()
    location.replace(url)
  }
  function expire(sentToken: string) {
    // A late response for the previous token must not clear a renewed session.
    if (!sentToken || sentToken !== token.value || redirecting) return
    notifyPublishHost('scada:session-expired')
    clear('anonymous')
    error.value = '登录已过期，请重新登录'
  }
  function publicApi(timeoutMs = 15000) {
    const config = readConnection()
    return createLegacyApi(() => config, () => '', { timeoutMs })
  }
  function unwrapData(response: unknown) {
    return isRecord(response) && 'data' in response ? response.data : response
  }
  async function loadTenants() {
    if (tenantLoading.value || tenants.value.length) return
    tenantLoading.value = true
    try {
      const data = unwrapData(await publicApi().request('/scada/getProjectAllTenant'))
      if (!isRecord(data)) return
      const rows = Array.isArray(data.voList) ? data.voList : []
      tenants.value = rows
        .filter(isRecord)
        .map((item) => ({
          companyName: String(item.companyName ?? item.tenantName ?? item.tenantId ?? ''),
          tenantId: String(item.tenantId ?? ''),
        }))
        .filter((item) => item.tenantId)
    } catch {
      tenants.value = []
    } finally {
      tenantLoading.value = false
    }
  }
  async function loadCaptcha() {
    if (captchaLoading.value) return
    captchaLoading.value = true
    try {
      const data = unwrapData(await publicApi().request('/auth/code'))
      if (!isRecord(data)) return
      const rawImage = typeof data.img === 'string' ? data.img : ''
      captcha.value = {
        captchaEnabled: data.captchaEnabled === true,
        img:
          rawImage && !rawImage.startsWith('data:')
            ? `data:image/png;base64,${rawImage}`
            : rawImage,
        uuid: String(data.uuid ?? ''),
      }
    } catch {
      captcha.value = { captchaEnabled: false, img: '', uuid: '' }
    } finally {
      captchaLoading.value = false
    }
  }
  async function loadLoginMeta() {
    await Promise.all([loadTenants(), loadCaptcha()])
  }
  async function login(form: LoginForm) {
    if (loginLoading.value || status.value === 'logging-out' || redirecting) return
    const config = readConnection()
    const username = form.username.trim()
    const tenantId = form.tenantId || tenants.value[0]?.tenantId || '000000'
    if (!username || !form.password) {
      error.value = '请输入账号和密码'
      return
    }
    if (captcha.value.captchaEnabled && !form.code?.trim()) {
      error.value = '请输入验证码'
      return
    }
    loginLoading.value = true
    error.value = ''
    try {
      const response = await publicApi().request('/auth/login', {}, {
        username,
        password: form.password,
        tenantId,
        grantType: 'password',
        clientId: config.clientId,
        ...(captcha.value.captchaEnabled
          ? { code: form.code?.trim(), uuid: form.uuid || captcha.value.uuid }
          : {}),
      })
      const nextToken = refreshedToken(response)
      if (!nextToken) throw new Error('登录接口未返回 Token')
      token.value = nextToken
      saveSessionToken(nextToken)
      await checkSession()
    } catch (cause) {
      error.value =
        cause instanceof UnauthorizedError ? '账号、密码或租户不正确' : (cause as Error).message
      status.value = 'anonymous'
      if (captcha.value.captchaEnabled) await loadCaptcha()
    } finally {
      loginLoading.value = false
    }
  }
  async function checkSession() {
    if (checking) return checking
    if (!token.value || redirecting || status.value === 'logging-out') return
    const epoch = ++generation
    stopTimer()
    pending = undefined
    status.value = 'checking'
    error.value = ''
    checking = (async () => {
      try {
        const response = await api.request('/system/user/getInfo')
        if (epoch !== generation) return
        const data = isRecord(response) && isRecord(response.data) ? response.data : response
        if (!isRecord(data) || !isRecord(data.user))
          throw new Error('登录校验返回异常，请检查后台地址')
        tenantId.value = String(data.user.tenantId ?? '')
        roles.value = (Array.isArray(data.roles) ? data.roles : []).map(role =>
          typeof role === 'string' ? role : isRecord(role) ? String(role.roleKey ?? '') : '',
        ).filter(Boolean)
        displayName.value = String(data.user.nickName || data.user.userName || '已登录')
        status.value = 'authenticated'
        lastRefresh = Date.now()
        schedule()
      } catch (cause) {
        if (epoch !== generation) return
        error.value = (cause as Error).message
        status.value = 'error'
      } finally {
        if (epoch === generation) checking = undefined
      }
    })()
    return checking
  }
  async function refresh() {
    if (!authenticated.value) return
    if (pending) return pending
    stopTimer()
    const epoch = generation
    const sentToken = token.value
    let retry = false
    pending = (async () => {
      try {
        const response = await api.refresh()
        if (epoch !== generation || sentToken !== token.value) return
        const replacement = refreshedToken(response)
        if (replacement) {
          token.value = replacement
          saveSessionToken(replacement)
          notifyPublishHost('scada:session-renewed', { previousToken: sentToken, token: replacement })
        }
        lastRefresh = Date.now()
        error.value = ''
      } catch (cause) {
        if (epoch !== generation) return
        error.value = '登录续期暂未成功：' + (cause as Error).message
        retry = true
      } finally {
        if (epoch === generation) {
          pending = undefined
          schedule(retry ? Math.min(30000, refreshInterval()) : refreshInterval())
        }
      }
    })()
    return pending
  }
  async function logout() {
    if (!token.value || status.value === 'logging-out' || redirecting) return
    const oldToken = token.value
    const config = readConnection()
    clear('logging-out')
    error.value = ''
    await nextTick()
    try {
      // Uses the original management system's logout contract; no 401 recursion.
      await createLegacyApi(
        () => config,
        () => oldToken,
        { timeoutMs: 5000 },
      ).request('/auth/logout', {}, null)
    } catch (cause) {
      if (!(cause instanceof UnauthorizedError)) error.value = '本地已退出，后台退出请求未完成'
    }
    status.value = 'anonymous'
  }
  function onVisible() {
    if (
      document.visibilityState === 'visible' &&
      authenticated.value &&
      Date.now() - lastRefresh >= refreshInterval()
    )
      void refresh()
  }
  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted && authenticated.value) void checkSession()
  }
  function start() {
    if (started) return
    started = true
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('pageshow', onPageShow)
    void checkSession()
  }
  function stop() {
    generation++
    stopTimer()
    pending = undefined
    checking = undefined
    started = false
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', onVisible)
    window.removeEventListener('pageshow', onPageShow)
  }
  return {
    token,
    status,
    error,
    displayName,
    tenantId,
    roles,
    authenticated,
    loginLoading,
    tenantLoading,
    captchaLoading,
    tenants,
    captcha,
    start,
    stop,
    loadLoginMeta,
    loadCaptcha,
    login,
    checkSession,
    refresh,
    expire,
    logout,
    goToLogin,
    onSessionEnd,
  }
})

/** Gestiona credenciales, preferencias y sesiones sin permitir operaciones simultáneas sobre la cuenta. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/hooks/useAuth'
import { useI18n } from '../../i18n/useI18n'
import type { TranslationKey } from '../../i18n/resources'
import type { AuthUser, UserPreferences } from '../auth/types/auth.types'
import { ApiError } from '../../shared/api/ApiError'
import AppLayout from '../../shared/layouts/AppLayout'
import AdminLayout from '../admin/layouts/AdminLayout'
import AdminAccountMenu from '../admin/components/AdminAccountMenu'
import SessionActions from '../auth/components/SessionActions'
import { isAdministrator } from '../auth/session/roleAccess'
import FormField from '../../shared/components/FormField'
import PasswordField from '../../shared/components/PasswordField'
import Button from '../../shared/components/Button'

type DeviceSession = {
  id: number
  deviceName: string | null
  platform: string | null
  userAgent: string | null
  ipAddress: string | null
  lastActivity: string | null
  isCurrent: boolean
}
const panel = 'rounded-2xl border border-streamix-border bg-streamix-panel p-5 sm:p-7 space-y-5'
const languages = ['es', 'en', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'zh', 'ar', 'hi']

export default function AccountPage() {
  const { state, privateRequest, logout, acceptPlaybackPreferences } = useAuth()
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const mutationRef = useRef<AbortController | null>(null)
  useEffect(() => () => mutationRef.current?.abort(), [])
  const [email, setEmail] = useState(state.user?.email ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [preferences, setPreferences] = useState<UserPreferences | null>(
    state.user?.preferences ?? null,
  )
  const [sessions, setSessions] = useState<DeviceSession[]>([])
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{
    area: string
    key: TranslationKey
    error: boolean
  } | null>(null)
  const loadSessions = useCallback(
    async (signal?: AbortSignal) => {
      if (signal?.aborted) return
      if (!signal) {
        setLoading(true)
        setSessionError(false)
      }
      try {
        const result = await privateRequest<{ sessions: DeviceSession[] }>('/api/me/sessions', {
          signal,
        })
        if (!result.data || !Array.isArray(result.data.sessions))
          throw new Error('Invalid response')
        setSessions(result.data.sessions)
      } catch {
        if (!signal?.aborted) setSessionError(true)
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [privateRequest],
  )
  useEffect(() => {
    const controller = new AbortController()
    void privateRequest<{ sessions: DeviceSession[] }>('/api/me/sessions', {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return
        if (!result.data || !Array.isArray(result.data.sessions))
          throw new Error('Invalid response')
        setSessions(result.data.sessions)
        setSessionError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setSessionError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [privateRequest])

  // Serializa las modificaciones y permite cancelar la solicitud si excede el tiempo disponible.
  async function mutate(area: string, action: (signal: AbortSignal) => Promise<void>) {
    if (mutationRef.current) return
    const controller = new AbortController()
    mutationRef.current = controller
    const timeout = setTimeout(() => controller.abort(), 15000)
    setBusy(area)
    setFeedback(null)
    try {
      await action(controller.signal)
      if (controller.signal.aborted) return
      setFeedback({
        area,
        key: area === 'sessions' ? 'account.sessionClosed' : 'account.saved',
        error: false,
      })
    } catch (error) {
      const errors: Record<string, TranslationKey> = {
        INVALID_CURRENT_PASSWORD: 'account.invalidCurrent',
        EMAIL_ALREADY_REGISTERED: 'account.duplicateEmail',
        INVALID_EMAIL: 'account.invalidEmail',
        INVALID_PASSWORD: 'account.invalidPassword',
      }
      setFeedback({
        area,
        key: error instanceof ApiError ? (errors[error.code] ?? 'account.error') : 'account.error',
        error: true,
      })
    } finally {
      clearTimeout(timeout)
      if (mutationRef.current === controller) mutationRef.current = null
      setBusy(null)
    }
  }
  function message(area: string) {
    return feedback?.area === area ? (
      <p
        role={feedback.error ? 'alert' : 'status'}
        className={feedback.error ? 'text-rose-300' : 'text-streamix-accent'}
      >
        {t(feedback.key)}
      </p>
    ) : null
  }
  const passwordProps = {
    showLabel: t('account.show'),
    hideLabelText: t('account.hide'),
    disabled: !!busy,
  }
  if (state.status !== 'authenticated' || !preferences) return null
  const admin = isAdministrator(state.user)
  const content = (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link to={admin ? '/admin' : '/'} className="text-button">
        {'← '}
        {t('account.back')}
      </Link>
      <div>
        <h1 className="text-3xl font-bold">{t('account.title')}</h1>
        <p className="mt-2 text-streamix-muted">{t('account.description')}</p>
      </div>
      <form
        className={panel}
        onSubmit={(event) => {
          event.preventDefault()
          if (newPassword !== confirmation) {
            setFeedback({ area: 'credentials', key: 'account.mismatch', error: true })
            return
          }
          if (email.trim() === state.user.email && !newPassword) {
            setFeedback({ area: 'credentials', key: 'account.unchanged', error: true })
            return
          }
          if (
            newPassword &&
            (Array.from(newPassword).length < 8 ||
              new TextEncoder().encode(newPassword).length > 72 ||
              newPassword.includes('\0'))
          ) {
            setFeedback({ area: 'credentials', key: 'account.invalidPassword', error: true })
            return
          }
          void mutate('credentials', async (signal) => {
            const result = await privateRequest<{ requiresLogin: boolean }>('/api/me/credentials', {
              method: 'PATCH',
              signal,
              body: {
                currentPassword,
                ...(email.trim() !== state.user.email ? { email: email.trim() } : {}),
                ...(newPassword ? { newPassword } : {}),
              },
            })
            if (typeof result.data?.requiresLogin !== 'boolean') throw new Error('Invalid response')
            setCurrentPassword('')
            setNewPassword('')
            setConfirmation('')
                // El cambio de correo exige verificar la nueva dirección antes de volver a iniciar sesión.
        if (result.data.requiresLogin) {
              await logout()
              navigate('/verify-email/pending', { replace: true, state: { emailChanged: true } })
            } else await loadSessions()
          })
        }}
      >
        <h2 className="text-xl font-semibold">{t('account.credentials')}</h2>
        <p className="text-sm text-streamix-muted">{t('account.securityHint')}</p>
        <FormField
          label={t('account.email')}
          type="email"
          autoComplete="email"
          required
          maxLength={180}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={!!busy}
        />
        <PasswordField
          {...passwordProps}
          label={t('account.currentPassword')}
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <PasswordField
            {...passwordProps}
            label={t('account.newPassword')}
            autoComplete="new-password"
            hint={t('account.passwordHint')}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <PasswordField
            {...passwordProps}
            label={t('account.confirmPassword')}
            autoComplete="new-password"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </div>
        {message('credentials')}
        <Button type="submit" disabled={!!busy}>
          {t(busy === 'credentials' ? 'account.saving' : 'account.saveCredentials')}
        </Button>
      </form>
      <form
        className={panel}
        onSubmit={(event) => {
          event.preventDefault()
          void mutate('preferences', async (signal) => {
            const { preferredAudioLocale, preferredSubtitleLocale, subtitlesEnabled } = preferences
            const result = await privateRequest<AuthUser>('/api/me/preferences', {
              method: 'PATCH',
              signal,
              body: { preferredAudioLocale, preferredSubtitleLocale, subtitlesEnabled },
            })
            if (result.data?.id !== state.user.id || !result.data.preferences)
              throw new Error('Invalid response')
            setPreferences(result.data.preferences)
            acceptPlaybackPreferences(result.data)
          })
        }}
      >
        <h2 className="text-xl font-semibold">{t('account.playback')}</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          {(['preferredAudioLocale', 'preferredSubtitleLocale'] as const).map((field) => (
            <label key={field} className="space-y-2">
              <span className="block text-sm text-streamix-muted">
                {t(field === 'preferredAudioLocale' ? 'account.audio' : 'account.subtitles')}
              </span>
              <select
                className="min-h-12 w-full rounded-xl border border-streamix-border bg-streamix-background px-3"
                disabled={!!busy}
                value={preferences[field] ?? ''}
                onChange={(e) =>
                  setPreferences({ ...preferences, [field]: e.target.value || null })
                }
              >
                <option value="">{t('account.automatic')}</option>
                {[
                  ...new Set([...languages, ...(preferences[field] ? [preferences[field]] : [])]),
                ].map((code) => (
                  <option key={code} value={code}>
                    {new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={preferences.subtitlesEnabled}
            disabled={!!busy}
            onChange={(e) => setPreferences({ ...preferences, subtitlesEnabled: e.target.checked })}
            className="size-5 accent-streamix-accent"
          />
          {t('account.enabled')}
        </label>
        {message('preferences')}
        <Button type="submit" disabled={!!busy}>
          {t(busy === 'preferences' ? 'account.saving' : 'account.savePreferences')}
        </Button>
      </form>
      <form
        className={panel}
        onSubmit={(event) => {
          event.preventDefault()
          void mutate('content', async (signal) => {
            const result = await privateRequest<AuthUser>('/api/me/preferences', {
              method: 'PATCH',
              signal,
              body: { adultContentEnabled: preferences.adultContentEnabled ?? false },
            })
            if (
              result.data?.id !== state.user.id ||
              typeof result.data.preferences?.adultContentEnabled !== 'boolean'
            )
              throw new Error('Invalid response')
            setPreferences(result.data.preferences)
            acceptPlaybackPreferences(result.data)
          })
        }}
      >
        <h2 className="text-xl font-semibold">{t('account.content')}</h2>
        <p className="text-sm text-streamix-muted">{t('account.adultHint')}</p>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={preferences.adultContentEnabled ?? false}
            disabled={!!busy}
            onChange={(e) =>
              setPreferences({ ...preferences, adultContentEnabled: e.target.checked })
            }
            className="size-5 accent-streamix-accent"
          />
          {t('account.adult')}
        </label>
        {message('content')}
        <Button type="submit" disabled={!!busy}>
          {t(busy === 'content' ? 'account.saving' : 'account.saveContent')}
        </Button>
      </form>
      <section className={panel} aria-labelledby="sessions-title">
        <h2 id="sessions-title" className="text-xl font-semibold">
          {t('account.sessions')}
        </h2>
        {loading && <p role="status">{t('account.loading')}</p>}
        {sessionError && <p role="alert">{t('account.error')}</p>}
        <Button
          variant="secondary"
          disabled={loading || !!busy}
          onClick={() => void loadSessions()}
        >
          {t('account.retry')}
        </Button>
        {!loading && !sessionError && (
          <ul className="space-y-3">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-streamix-border p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {session.deviceName && session.deviceName !== 'Unknown Device'
                      ? session.deviceName
                      : t('account.unknownDevice')}{' '}
                    {session.isCurrent && (
                      <span className="text-sm text-streamix-accent">
                        {'· '}
                        {t('account.current')}
                      </span>
                    )}
                  </p>
                  <p className="break-words text-xs text-streamix-muted">
                    {session.platform || session.userAgent}
                    {' · '}
                    {session.ipAddress}
                  </p>
                  <p className="mt-2 text-sm text-streamix-muted">
                    {t('account.lastActivity')}
                    {': '}
                    {session.lastActivity
                      ? new Date(session.lastActivity).toLocaleString(locale)
                      : '—'}
                  </p>
                </div>
                {!session.isCurrent && (
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() =>
                      void mutate('sessions', async (signal) => {
                        await privateRequest(`/api/me/sessions/${session.id}`, {
                          method: 'DELETE',
                          signal,
                        })
                        setSessions((previous) => previous.filter((item) => item.id !== session.id))
                      })
                    }
                  >
                    {t('account.revoke')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {message('sessions')}
      </section>
    </div>
  )
  return admin ? (
    <AdminLayout>{content}</AdminLayout>
  ) : (
    <AppLayout
      homeLabel={t('common.home')}
      skipLabel={t('common.skipToContent')}
      actions={
        <>
          <SessionActions />
          <AdminAccountMenu />
        </>
      }
    >
      {content}
    </AppLayout>
  )
}

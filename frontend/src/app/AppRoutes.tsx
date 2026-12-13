/** Define las pantallas públicas y protege las rutas privadas según la sesión y el rol. */
import LegalPage from '../features/info/LegalPage'
import { AboutPage, ReleaseNotesPage } from '../features/info/InfoPages'
import PlaybackSyncProvider from '../features/playback/sync/PlaybackSyncProvider'
import WatchPage from '../features/playback/pages/WatchPage'
import UploadProvider from '../features/uploads/UploadProvider'
import SeriesDetailPage from '../features/home/pages/SeriesDetailPage'
import AccountPage from '../features/account/AccountPage'
import { lazy, Suspense } from 'react'
import AdminSeriesEditorPage from '../features/admin/pages/AdminSeriesEditorPage'
import ToastProvider from '../shared/notifications/ToastProvider'
import { useAuth } from '../features/auth/hooks/useAuth'
import UnverifiedAccountPage from '../features/auth/pages/UnverifiedAccountPage'
import RequireAdmin from '../features/auth/components/RequireAdmin'
import AdminHomePage from '../features/admin/pages/AdminHomePage'
import { Link, Route, Routes } from 'react-router'
import LoginPage from '../features/auth/pages/LoginPage'
import RegisterPage from '../features/auth/pages/RegisterPage'
import VerifyEmailPendingPage from '../features/auth/pages/VerifyEmailPendingPage'
import VerifyEmailPage from '../features/auth/VerifyEmailPage'
import AuthLayout from '../shared/layouts/AuthLayout'
import { useI18n } from '../i18n/useI18n'
import LanguageSelector from '../shared/components/LanguageSelector'
import RequireAuth from '../features/auth/components/RequireAuth'
import GuestOnly from '../features/auth/components/GuestOnly'
import HomePage from '../features/home/pages/HomePage'
import AdminSeriesPage from '../features/admin/pages/AdminSeriesPage'

const AdminTagsPage = lazy(() => import('../features/admin/pages/AdminTagsPage'))

function TagsRoute() {
  const { t } = useI18n()
  return (
    <Suspense fallback={<p role="status">{t('admin.tagsLoading')}</p>}>
      <AdminTagsPage />
    </Suspense>
  )
}

function NotFoundPage() {
  const { t } = useI18n()

  return (
    <AuthLayout tagline={t('common.tagline')} titleId="not-found-title">
      <div className="mb-5">
        <LanguageSelector />
      </div>

      <div className="text-center">
        <p className="mb-3 text-sm font-semibold tracking-widest text-streamix-accent">404</p>

        <h1 id="not-found-title" className="mb-4 text-3xl font-bold text-streamix-text">
          {t('common.notFoundTitle')}
        </h1>

        <p className="mb-6 leading-relaxed text-streamix-muted">
          {t('common.notFoundDescription')}
        </p>

        <Link to="/login" className="text-button">
          {t('common.backToLogin')}
        </Link>
      </div>
    </AuthLayout>
  )
}

export default function AppRoutes() {
  const { state } = useAuth()
  return (
    <ToastProvider key={state.user?.id ?? 'guest'}>
      <UploadProvider key={state.user?.id ?? 'guest'}>
        <PlaybackSyncProvider>
          <Routes>
            <Route path="/terminos" element={<LegalPage kind="terms" />} />
            <Route path="/privacidad" element={<LegalPage kind="privacy" />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/release-notes" element={<ReleaseNotesPage />} />
            <Route element={<GuestOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-email/unverified" element={<UnverifiedAccountPage />} />
            </Route>

            <Route path="/verify-email/pending" element={<VerifyEmailPendingPage />} />

            <Route path="/verify-email" element={<VerifyEmailPage />} />

            <Route element={<RequireAuth />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/watch/:videoId" element={<WatchPage />} />
              <Route path="/series/:seriesId" element={<SeriesDetailPage />} />
              <Route element={<RequireAdmin />}>
                <Route path="/admin" element={<AdminHomePage />} />
                <Route path="/admin/series" element={<AdminSeriesPage />} />
                <Route path="/admin/tags" element={<TagsRoute />} />
                <Route path="/admin/series/new" element={<AdminSeriesEditorPage />} />
                <Route path="/admin/series/:seriesId/edit" element={<AdminSeriesEditorPage />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </PlaybackSyncProvider>
      </UploadProvider>
    </ToastProvider>
  )
}

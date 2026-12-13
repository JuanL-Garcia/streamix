/** Comparte el marco de las páginas informativas y adapta su navegación al tipo de sesión. */
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/hooks/useAuth'
import { isAdministrator } from '../auth/session/roleAccess'
import { useI18n } from '../../i18n/useI18n'
import type { TranslationKey } from '../../i18n/resources'
import CatalogLayout from '../home/components/CatalogLayout'
import AdminLayout from '../admin/layouts/AdminLayout'
import AppLayout from '../../shared/layouts/AppLayout'
import LanguageSelector from '../../shared/components/LanguageSelector'
import StreamixMark from '../../shared/components/StreamixMark'
import { APP_VERSION } from '../../shared/config/release'
import './info.css'

export function InfoLayout({ children }: { children: ReactNode }) {
  const { state } = useAuth()
  const { t } = useI18n()
  if (state.status === 'authenticated') {
    return isAdministrator(state.user) ? (
      <AdminLayout>{children}</AdminLayout>
    ) : (
      <CatalogLayout>{children}</CatalogLayout>
    )
  }
  return (
    <AppLayout
      homeLabel={t('common.home')}
      skipLabel={t('common.skipToContent')}
      actions={
        <>
          <LanguageSelector />
          <Link className="text-button" to="/login">
            {t('common.signIn')}
          </Link>
        </>
      }
    >
      {children}
    </AppLayout>
  )
}

function InfoIcon({
  kind,
}: {
  kind: 'collection' | 'play' | 'episodes' | 'progress' | 'account' | 'admin' | 'language' | 'spark'
}) {
  const paths = {
    collection: 'M4 5h16v14H4z M8 2v3m8-3v3M4 10h16',
    play: 'm9 5 11 7-11 7z',
    episodes: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
    progress: 'M20 7v5h-5M20 12a8 8 0 1 0-2 6M12 7v5l3 2',
    account: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
    admin: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    language: 'M3 5h12M9 2v3M5 5c0 7 8 11 8 11M13 5c0 7-5 10-10 12M14 21l4-10 4 10M16 17h4',
    spark: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
  }
  return (
    <svg
      aria-hidden="true"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[kind]} />
    </svg>
  )
}

function InfoCard({
  title,
  description,
  icon,
  heading: Heading = 'h3',
}: {
  title: TranslationKey
  description: TranslationKey
  icon: Parameters<typeof InfoIcon>[0]['kind']
  heading?: 'h2' | 'h3'
}) {
  const { t } = useI18n()
  return (
    <article className="info-card">
      <span className="info-icon">
        <InfoIcon kind={icon} />
      </span>
      <Heading>{t(title)}</Heading>
      <p>{t(description)}</p>
    </article>
  )
}

export function AboutPage() {
  const { t } = useI18n()
  return (
    <InfoLayout>
      <div className="info-page">
        <section className="info-hero">
          <div className="info-brand">
            <StreamixMark className="h-12 w-11" />
            <span>
              STREAM<span className="text-streamix-accent">IX</span>
            </span>
          </div>
          <p className="info-eyebrow">{t('common.aboutEyebrow')}</p>
          <h1>{t('common.aboutTitle')}</h1>
          <p className="info-lead">{t('common.aboutDescription')}</p>
          <div className="info-actions">
            <Link to="/release-notes" className="info-primary-link">
              {t('common.exploreRelease')}
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 12h16m-6-6 6 6-6 6" />
              </svg>
            </Link>
            <span className="info-version">
              {t('common.version')} {APP_VERSION}
            </span>
          </div>
          <StreamixMark className="info-hero-mark" />
        </section>
        <section aria-label={t('common.about')} className="info-grid info-about-grid">
          <InfoCard
            heading="h2"
            title="common.aboutLocalTitle"
            description="common.aboutLocalDescription"
            icon="collection"
          />
          <InfoCard
            heading="h2"
            title="common.aboutProgressTitle"
            description="common.aboutProgressDescription"
            icon="progress"
          />
          <InfoCard
            heading="h2"
            title="common.aboutFutureTitle"
            description="common.aboutFutureDescription"
            icon="spark"
          />
        </section>
        <section className="info-planned" aria-labelledby="about-license">
          <h2 id="about-license">{t('common.license')}</h2>
          <p className="info-section-description">{t('common.aboutLicense')}</p>
          <a
            className="info-primary-link"
            href="https://github.com/JuanL-Garcia/streamix/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('common.license')}
          </a>
        </section>
        <p className="info-closing">{t('common.aboutClosing')}</p>
      </div>
    </InfoLayout>
  )
}

const features = [
  ['common.featureCatalogTitle', 'common.featureCatalogDescription', 'collection'],
  ['common.featurePlayerTitle', 'common.featurePlayerDescription', 'play'],
  ['common.featureEpisodesTitle', 'common.featureEpisodesDescription', 'episodes'],
  ['common.featureProgressTitle', 'common.featureProgressDescription', 'progress'],
  ['common.featureAccountTitle', 'common.featureAccountDescription', 'account'],
  ['common.featureAdminTitle', 'common.featureAdminDescription', 'admin'],
  ['common.featureLanguagesTitle', 'common.featureLanguagesDescription', 'language'],
] as const

export function ReleaseNotesPage() {
  const { t } = useI18n()
  return (
    <InfoLayout>
      <div className="info-page">
        <section className="info-hero info-release-hero">
          <p className="info-eyebrow">
            STREAMIX <span className="info-beta">{t('common.betaLabel')}</span>
          </p>
          <p className="info-release-version">{APP_VERSION}</p>
          <h1>{t('common.releaseTitle')}</h1>
          <p className="info-lead">{t('common.releaseDescription')}</p>
        </section>
        <section aria-labelledby="available-title">
          <div className="info-section-heading">
            <h2 id="available-title">{t('common.availableTitle')}</h2>
            <span className="info-status">
              <span />
              {t('common.availableLabel')}
            </span>
          </div>
          <div className="info-grid">
            {features.map(([title, description, icon]) => (
              <InfoCard key={title} title={title} description={description} icon={icon} />
            ))}
          </div>
        </section>
        <section aria-labelledby="planned-title" className="info-planned">
          <div className="info-section-heading">
            <h2 id="planned-title">{t('common.pendingTitle')}</h2>
            <span className="info-pending-badge">{t('common.pendingLabel')}</span>
          </div>
          <p className="info-section-description">{t('common.pendingDescription')}</p>
          <div className="info-grid">
            <InfoCard
              title="common.futureThemesTitle"
              description="common.futureThemesDescription"
              icon="spark"
            />
            <InfoCard
              title="common.futureRecommendationsTitle"
              description="common.futureRecommendationsDescription"
              icon="collection"
            />
            <InfoCard
              title="common.futureListTitle"
              description="common.futureListDescription"
              icon="episodes"
            />
          </div>
        </section>
        <p className="info-beta-notice">{t('common.betaNotice')}</p>
      </div>
    </InfoLayout>
  )
}

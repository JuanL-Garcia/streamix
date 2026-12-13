/** Presenta los textos legales y el contacto público de la instalación en el idioma seleccionado. */
import { useAuth } from '../auth/hooks/useAuth'
import { Link } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { InfoLayout } from './InfoPages'
import {
  INSTANCE_CONTACT_EMAIL,
  INSTANCE_OPERATOR,
  LEGAL_UPDATED_AT,
} from '../../shared/config/legal'
import './legal.css'

const terms = [
  'termsInstance',
  'termsAccount',
  'termsContent',
  'termsRatings',
  'termsBeta',
  'termsLicense',
] as const
const privacy = [
  'privacyOperator',
  'privacyAccount',
  'privacyPlayback',
  'privacyPurpose',
  'privacyBrowser',
  'privacyProviders',
  'privacyRetention',
  'privacyRequests',
] as const

export default function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const { t, formatDate } = useI18n()
  const { state } = useAuth()
  const sections = kind === 'terms' ? terms : privacy
  const title = t(kind === 'terms' ? 'legal.termsTitle' : 'legal.privacyTitle')
  const date = formatDate(new Date(LEGAL_UPDATED_AT + 'T12:00:00Z'), {
    dateStyle: 'long',
    timeZone: 'UTC',
  })

  return (
    <InfoLayout>
      <article className="info-page legal-page">
        <header className="info-hero legal-hero">
          <p className="info-eyebrow">{t('legal.eyebrow')}</p>
          <h1>{title}</h1>
          <p className="info-lead">
            {t(kind === 'terms' ? 'legal.termsIntro' : 'legal.privacyIntro')}
          </p>
          <p className="legal-updated">
            {t('legal.updated')}: <time dateTime={LEGAL_UPDATED_AT}>{date}</time>
          </p>
        </header>
        <nav aria-label={t('legal.navigation')} className="legal-index">
          {sections.map((key) => (
            <a key={key} href={'#' + key}>
              {t(`legal.${key}Title`)}
            </a>
          ))}
        </nav>
        <div className="legal-content">
          {sections.map((key) => (
            <section key={key} aria-labelledby={key}>
              <h2 id={key}>{t(`legal.${key}Title`)}</h2>
              <p>{t(`legal.${key}Body`)}</p>
            </section>
          ))}
        </div>
        <section className="legal-contact" aria-labelledby="legal-contact-title">
          <h2 id="legal-contact-title">{t('legal.contactLabel')}</h2>
          <p>
            <span className="text-streamix-muted">{t('legal.operatorLabel')}: </span>
            {INSTANCE_OPERATOR ?? t('legal.operatorFallback')}
          </p>
          {INSTANCE_CONTACT_EMAIL ? (
            <a
              className="text-button"
              href={'mailto:' + encodeURIComponent(INSTANCE_CONTACT_EMAIL)}
            >
              {INSTANCE_CONTACT_EMAIL}
            </a>
          ) : (
            <p>{t('legal.contactFallback')}</p>
          )}
        </section>
        <p className="info-beta-notice">{t('legal.instanceNote')}</p>
        <nav className="legal-links" aria-label={t('legal.related')}>
          <Link to={state.status === 'authenticated' ? '/' : '/register'} className="text-button">
            {t(state.status === 'authenticated' ? 'common.backToStreamix' : 'legal.backRegister')}
          </Link>
          <Link to={kind === 'terms' ? '/privacidad' : '/terminos'} className="text-button">
            {t(kind === 'terms' ? 'legal.privacyTitle' : 'legal.termsTitle')}
          </Link>
        </nav>
      </article>
    </InfoLayout>
  )
}

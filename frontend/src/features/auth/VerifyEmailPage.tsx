import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { resolveInterfaceLocale } from '../../i18n/locales'
import { useI18n } from '../../i18n/useI18n'
import type { TranslationKey } from '../../i18n/resources'
import LanguageSelector from '../../shared/components/LanguageSelector'
import AuthLayout from '../../shared/layouts/AuthLayout'
import '../../App.css'
import './VerifyEmailPage.css'

type VerificationResult = 'success' | 'already_verified' | 'invalid' | 'expired' | 'unknown'
const resultKeys: Record<
    VerificationResult,
    { title: TranslationKey; description: TranslationKey }
  > = {
    success: {
      title: 'auth.verificationSuccessTitle',
      description: 'auth.verificationSuccessDescription',
    },
    already_verified: {
      title: 'auth.verificationAlreadyTitle',
      description: 'auth.verificationAlreadyDescription',
    },
    invalid: {
      title: 'auth.verificationInvalidTitle',
      description: 'auth.verificationInvalidDescription',
    },
    expired: {
      title: 'auth.verificationExpiredTitle',
      description: 'auth.verificationExpiredDescription',
    },
    unknown: {
      title: 'auth.verificationUnknownTitle',
      description: 'auth.verificationUnknownDescription',
    },
  }

function readResult(value: string | null): VerificationResult {
  switch (value) {
    case 'success':
    case 'already_verified':
    case 'invalid':
    case 'expired':
      return value
    default:
      return 'unknown'
  }
}

function ResultIcon({ result }: { result: VerificationResult }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {result === 'success' || result === 'already_verified' ? (
        <>
          <path d="M24 4 40 10v13c0 10-9 17-16 21C17 40 8 33 8 23V10Z" />
          <path d="m16 24 6 6 12-13" />
        </>
      ) : result === 'expired' ? (
        <>
          <circle cx="24" cy="24" r="18" />
          <path d="M24 13v12l8 5" />
        </>
      ) : result === 'invalid' ? (
        <>
          <circle cx="24" cy="24" r="18" />
          <path d="m18 18 12 12m0-12L18 30" />
        </>
      ) : (
        <>
          <rect x="5" y="10" width="38" height="28" rx="5" />
          <path d="m6 12 18 14 18-14" />
        </>
      )}
    </svg>
  )
}

export default function VerifyEmailPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { setLocale, t } = useI18n()

  const result = readResult(searchParams.get('result'))
  const requestedLocale = resolveInterfaceLocale(
    searchParams.get('locale'),
  )

  const content = resultKeys[result]
  const title = t(content.title)
  const isSuccess =
    result === 'success' || result === 'already_verified'

  // Aplica el idioma enviado por Symfony cuando llega o cambia la URL.
  // Si no hay uno compatible, conserva la elección del proveedor.
  useEffect(() => {
    if (requestedLocale) setLocale(requestedLocale)
  }, [requestedLocale, setLocale])

  useEffect(() => {
    const previousTitle = document.title
    document.title = `${title} | Streamix`

    return () => {
      document.title = previousTitle
    }
  }, [title])

  return (
    <AuthLayout
      tagline={t('common.tagline')}
      titleId="verification-title"
      cardClassName={`verification-card verification-card--${result}`}
    >
      <div className="verification-toolbar">
        <LanguageSelector
          onLocaleChange={(nextLocale) => {
            const nextParams = new URLSearchParams(searchParams)
            nextParams.set('locale', nextLocale)

            setSearchParams(nextParams, { replace: true })
          }}
        />
      </div>

      <div className="verification-icon">
        <ResultIcon result={result} />
      </div>

      <p className="verification-eyebrow">
        {t('auth.verificationEyebrow')}
      </p>

      <h1 id="verification-title" className="verification-title">
        {title}
      </h1>

      <p className="verification-description">
        {t(content.description)}
      </p>

      <Link
        className="submit-button verification-action"
        to="/login"
      >
        <span>
          {isSuccess
            ? t('auth.verificationLogin')
            : t('common.backToLogin')}
        </span>
        <span className="button-arrow" aria-hidden="true">
          →
        </span>
      </Link>

      {isSuccess && (
        <p className="verification-note">
          {t('auth.verificationNote')}
        </p>
      )}
    </AuthLayout>
  )
}
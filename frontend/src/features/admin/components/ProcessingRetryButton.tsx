/** Solicita el reintento de un proceso y muestra los errores sin duplicar solicitudes. */
import { useEffect, useRef, useState } from 'react'
import Button from '../../../shared/components/Button'
import { useAuth } from '../../auth/hooks/useAuth'
import { useI18n } from '../../../i18n/useI18n'
import { useToast } from '../../../shared/notifications/ToastContext'
import { retryProcessing, recoverProcessing } from '../api/processingApi'
import ContentModal from './ContentModal'
export default function ProcessingRetryButton({
  id,
  onQueued,
  mode = 'retry',
  compact = false,
}: {
  id: string
  onQueued: () => void
  mode?: 'retry' | 'recover'
  compact?: boolean
}) {
  const { privateRequest } = useAuth()
  const { t } = useI18n()
  const notify = useToast()
  const operation = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const recovery = mode === 'recover'
  useEffect(() => () => operation.current?.abort(), [])
  async function run() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true)
    setFailed(false)
    try {
      const status = recovery
        ? await recoverProcessing(privateRequest, id, controller.signal)
        : (await retryProcessing(privateRequest, id, controller.signal), null)
      if (!controller.signal.aborted) {
        notify({
          key: !recovery
            ? 'admin.processingRetryQueued'
            : status === 'failed'
              ? 'admin.processingRecoveryExhausted'
              : status === 'cancelled'
                ? 'admin.processingRecoveryCancelled'
                : 'admin.processingRecovered',
        })
        setConfirm(false)
        onQueued()
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      operation.current = null
    }
  }
  const label = t(recovery ? 'admin.processingRecover' : 'admin.processingRetry')
  const error = failed && (
    <p role="alert" className="text-xs text-rose-300">
      {t(recovery ? 'admin.processingRecoverFailed' : 'admin.processingRetryFailed')}
    </p>
  )
  return (
    <div className={compact ? 'space-y-2' : 'mt-3 space-y-2'}>
      <Button
        size="sm"
        variant="secondary"
        className={compact ? 'w-full !justify-start !border-0 !bg-transparent !text-xs' : undefined}
        disabled={busy}
        onClick={() => {
          if (recovery) {
            setFailed(false)
            setConfirm(true)
          } else void run()
        }}
      >
        <svg
          aria-hidden="true"
          className="size-4 text-streamix-accent"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M20 7v5h-5 M20 12a8 8 0 1 0-2 5 M20 7v5" />
        </svg>
        {busy ? t('admin.processingRetrySending') : label}
      </Button>
      {!confirm && error}
      {confirm && (
        <ContentModal title={label} busy={busy} onClose={() => setConfirm(false)}>
          <p className="text-sm leading-relaxed">{t('admin.processingRecoverConfirm')}</p>
          {error}
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>
              {t('admin.seriesCancel')}
            </Button>
            <Button size="sm" disabled={busy} onClick={() => void run()}>
              {label}
            </Button>
          </div>
        </ContentModal>
      )}
    </div>
  )
}

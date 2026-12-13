/** Solicita la vista previa de eliminación antes de permitir la confirmación del contenido. */
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/hooks/useAuth'
import { useI18n } from '../../../i18n/useI18n'
import { useToast } from '../../../shared/notifications/ToastContext'
import Button from '../../../shared/components/Button'
import ContentModal from './ContentModal'
import VideoEditIcon from './VideoEditIcon'
import { deleteContent, deletionWarning } from '../api/contentDeletionApi'
import type { ContentKind } from '../api/contentDeletionApi'

export default function DeleteContentButton({
  kind,
  id,
  name,
  disabled,
  onDeleted,
}: {
  kind: ContentKind
  id: number
  name: string
  disabled?: boolean
  onDeleted: () => void
}) {
  const { privateRequest } = useAuth()
  const { locale, t } = useI18n()
  const notify = useToast()
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [warning, setWarning] = useState<{ key: string; message: string; failed: boolean } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const operation = useRef<AbortController | null>(null)
  const key = locale + ':' + attempt
  const label = t(
    kind === 'series'
      ? 'admin.deleteSeries'
      : kind === 'seasons'
        ? 'admin.deleteSeasonContent'
        : 'admin.deleteVideoContent',
  )
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => {
    if (!open || kind === 'videos') return
    const controller = new AbortController()
    deletionWarning(privateRequest, kind, id, locale, controller.signal).then(
      (message) => {
        if (!controller.signal.aborted) setWarning({ key, message, failed: false })
      },
      () => {
        if (!controller.signal.aborted) setWarning({ key, message: '', failed: true })
      },
    )
    return () => controller.abort()
  }, [open, kind, id, locale, key, privateRequest])
  async function remove() {
    if (operation.current || (kind !== 'videos' && (warning?.key !== key || warning.failed))) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true)
    setFailed(false)
    try {
      await deleteContent(privateRequest, kind, id, controller.signal)
      if (controller.signal.aborted) return
      notify({ key: 'admin.deleteContentDone' })
      setOpen(false)
      onDeleted()
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      operation.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const ready = kind === 'videos' || (warning?.key === key && !warning.failed)
  return (
    <div className="inline-flex" onClick={(event) => event.stopPropagation()}>
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        aria-label={label + ': ' + name}
        className="!text-rose-300"
        onClick={(event) => {
          event.stopPropagation()
          setFailed(false)
          setAttempt((value) => value + 1)
          setOpen(true)
        }}
      >
        <VideoEditIcon name="delete" />
      </Button>
      {open && (
        <ContentModal title={label} busy={busy} onClose={() => setOpen(false)}>
          <p className="mb-3 break-words font-semibold">{name}</p>
          {kind === 'videos' ? (
            <p>{t('admin.deleteVideoConfirm')}</p>
          ) : warning?.key !== key ? (
            <p role="status">{t('admin.deleteWarningLoading')}</p>
          ) : warning.failed ? (
            <div role="alert">
              <p>{t('admin.deleteWarningFailed')}</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAttempt((value) => value + 1)}
              >
                {t('admin.retry')}
              </Button>
            </div>
          ) : (
            <p className="whitespace-pre-line">{warning.message}</p>
          )}
          {failed && (
            <p role="alert" className="mt-3 text-rose-300">
              {t('admin.deleteContentFailed')}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
              {t('admin.seriesCancel')}
            </Button>
            <Button size="sm" disabled={busy || !ready} onClick={() => void remove()}>
              {t('admin.deleteContent')}
            </Button>
          </div>
        </ContentModal>
      )}
    </div>
  )
}

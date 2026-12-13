/** Agrupa los campos de inicio y fin de intro y créditos para su validación conjunta. */
import { useI18n } from '../../../i18n/useI18n'
import Button from '../../../shared/components/Button'
import { editorControlClass } from './SeriesEditorForm'
import type { EpisodeValues } from '../api/seriesWorkspaceApi'

import { markerFields } from './videoMarkers'
import type { MarkerField } from './videoMarkers'
export default function VideoMarkersFields({
  values,
  update,
  capture,
}: {
  values: EpisodeValues
  update: (field: MarkerField, value: number | null) => void
  capture?: (field: MarkerField) => void
}) {
  const { t } = useI18n()
  return (
    <div className="space-y-3">
      <p className="text-xs text-streamix-muted">{t('admin.markersHelp')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {markerFields.map((field) => (
          <div key={field}>
            <label className="block text-sm">
              <span className="mb-2 block">{t(`admin.${field}`)}</span>
              <input
                type="number"
                min={0}
                step={1}
                max={values.duration > 0 ? values.duration : 2147483647}
                value={values[field] ?? ''}
                onChange={(event) =>
                  update(
                    field,
                    event.currentTarget.value === '' ? null : event.currentTarget.valueAsNumber,
                  )
                }
                className={editorControlClass}
              />
            </label>
            {capture && (
              <Button
                size="sm"
                variant="secondary"
                className="mt-2"
                onClick={() => capture(field)}
                aria-label={t('admin.captureTime') + ': ' + t(`admin.${field}`)}
              >
                {t('admin.captureTime')}
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

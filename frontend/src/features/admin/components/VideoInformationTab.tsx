/** Edita los metadatos y traducciones del episodio dentro del formulario administrativo. */
import type { EpisodeItem, EpisodeValues, SeasonItem } from '../api/seriesWorkspaceApi'
import { useI18n } from '../../../i18n/useI18n'
import { supportedLocales } from '../../../i18n/locales'
import VideoTimeInput from './VideoTimeInput'
import type { TranslationKey } from '../../../i18n/resources'
import TranslationEditor from '../../../shared/components/TranslationEditor'
import type {
  TranslationDrafts,
  TranslationDraft,
} from '../../../shared/components/TranslationEditor'

const control =
  'min-h-10 w-full min-w-0 rounded-lg border border-streamix-border bg-streamix-background px-3 py-2 text-sm outline-none focus:border-streamix-accent focus:ring-1 focus:ring-streamix-accent/40'
export default function VideoInformationTab({
  episode,
  season,
  values,
  durationDraft,
  contentLocale,
  showErrors,
  update,
  setDuration,
  drafts,
  onTranslationChange,
  disabled,
  processingReady,
}: {
  episode?: EpisodeItem
  season: SeasonItem
  values: EpisodeValues
  durationDraft: string
  contentLocale: string
  showErrors: boolean
  update: <K extends keyof EpisodeValues>(field: K, value: EpisodeValues[K]) => void
  setDuration: (value: string) => void
  drafts: TranslationDrafts
  onTranslationChange: (locale: string, draft: TranslationDraft) => void
  disabled: boolean
  processingReady: boolean
}) {
  const { t, formatNumber } = useI18n()
  const durationError: TranslationKey | null =
    !Number.isSafeInteger(values.duration) || values.duration < 0 ? 'admin.invalidTimeFormat' : null
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(14rem,1fr)]">
      <div className="min-w-0 space-y-4">
        <TranslationEditor
          value={drafts}
          onChange={onTranslationChange}
          initialLocale={contentLocale}
          disabled={disabled}
          nameLabel={t('admin.videoTitle')}
          descriptionLabel={t('admin.seriesDescriptionLabel')}
          help={t('admin.videoTranslationsHelp')}
          nameLimit={255}
          descriptionLimit={2000}
        />
        <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(7rem,0.7fr)_minmax(0,1.5fr)]">
          <label className="block text-sm">
            <span className="mb-2 block">
              {t('admin.episodeNumber')}{' '}
              <span aria-hidden="true" className="text-rose-400">
                *
              </span>
            </span>
            <input
              type="number"
              required
              min={1}
              max={2147483647}
              step={1}
              value={Number.isFinite(values.episodeNumber) ? values.episodeNumber : ''}
              aria-invalid={
                showErrors &&
                (!Number.isSafeInteger(values.episodeNumber) || values.episodeNumber < 1)
              }
              onChange={(event) => update('episodeNumber', event.currentTarget.valueAsNumber)}
              className={control}
            />
          </label>
          <div className="min-w-0">
            <VideoTimeInput
              label={t('admin.durationTime')}
              value={durationDraft}
              disabled={!processingReady}
              error={showErrors || durationDraft ? durationError : null}
              onChange={setDuration}
            />
            {processingReady && values.duration === episode?.duration ? (
              <span className="mt-2 inline-block rounded border border-streamix-border bg-streamix-panel-soft px-2 py-1 text-[11px] text-streamix-muted">
                {t('admin.durationFromFile')}
              </span>
            ) : (
              !processingReady && (
                <p className="mt-2 text-xs text-streamix-muted">
                  {t('admin.videoDurationPending')}
                </p>
              )
            )}
          </div>
        </div>
      </div>
      <aside className="min-w-0 space-y-4 rounded-xl border border-streamix-border bg-streamix-background/50 p-4">
        <h3 className="text-sm font-semibold">{t('admin.videoAdditionalInfo')}</h3>
        <dl className="space-y-4 text-sm">
          <div>
            <dt className="text-xs text-streamix-muted">{t('admin.seriesContentLanguage')}</dt>
            <dd className="mt-2 rounded-lg border border-streamix-border bg-streamix-background p-2 uppercase">
              {supportedLocales
                .filter((language) => drafts[language.code]?.name.trim())
                .map((language) => language.label)
                .join(', ') || t('admin.translationEmpty')}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-streamix-muted">{t('admin.seasonNumber')}</dt>
            <dd className="mt-1">{season.name || formatNumber(season.seasonNumber)}</dd>
          </div>
          <div>
            <dt className="text-xs text-streamix-muted">{t('admin.videoAvailability')}</dt>
            <dd className="mt-2 inline-flex rounded-full border border-streamix-border px-2 py-1 text-xs text-streamix-accent">
              {t(processingReady ? 'admin.statusReady' : 'admin.videoNotReady')}
            </dd>
          </div>
        </dl>
        <p className="text-xs leading-relaxed text-streamix-muted">
          {t('admin.videoAdditionalHelp')}
        </p>
      </aside>
    </div>
  )
}

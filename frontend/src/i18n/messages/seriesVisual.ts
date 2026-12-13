/** Diccionario de seriesVisual: mantiene las mismas claves en español e inglés para traducir la interfaz. */
const es = {
  seriesTranslationsHelp:
    'Completa al menos un título de 3 a 255 caracteres. Los idiomas vacíos no se guardan. Cada descripción necesita un título en su idioma.',
  seriesTranslationsInvalid:
    'Completa al menos un título de 3 a 255 caracteres. Revisa los idiomas incompletos: no se pueden guardar descripciones sin título ni vaciar títulos existentes.',

  'seriesCreateVisualDescription': 'Registra una nueva serie en STREAMIX.',
  'seriesLanguagesVisualHelp':
    'Edita el título y la descripción de la serie en el idioma de contenido actual.',
  'seriesClassificationHeading': 'Clasificación de edad y etiquetas',
  'seriesClassificationHelp':
    'Define la clasificación de edad y agrega etiquetas para ayudar a los usuarios a encontrar la serie.',
  'seriesAgeVisualHelp': 'Selecciona la clasificación de edad apropiada para esta serie.',
  'seriesTagsVisualHelp': 'Selecciona una o más etiquetas que describan la serie.',
  'seriesPublicationVisualHelp': 'Define si la serie estará disponible para los usuarios.',
  'seriesPosterHeading': 'Póster de la serie',
  'seriesPosterVisualHelp': 'Esta imagen se mostrará como portada principal de la serie.',
  'seriesSelectPoster': 'Seleccionar archivo',
  'seriesSeasonsVisualHelp': 'Administra las temporadas de esta serie después de guardarla.',
  'seriesEpisodesVisualHelp':
    'Selecciona una temporada para administrar sus episodios y subir videos.',
}
const en: Record<keyof typeof es, string> = {
  seriesTranslationsHelp:
    'Enter at least one title of 3–255 characters. Empty languages are not saved. Each description needs a title in its language.',
  seriesTranslationsInvalid:
    'Enter at least one title of 3–255 characters. Check incomplete languages: descriptions need a title and existing titles cannot be cleared.',

  'seriesCreateVisualDescription': 'Register a new series in STREAMIX.',
  'seriesLanguagesVisualHelp':
    'Edit the series title and description in the current content language.',
  'seriesClassificationHeading': 'Age rating and tags',
  'seriesClassificationHelp': 'Set the age rating and add tags to help users find the series.',
  'seriesAgeVisualHelp': 'Select the appropriate age rating for this series.',
  'seriesTagsVisualHelp': 'Select one or more tags that describe the series.',
  'seriesPublicationVisualHelp': 'Choose whether this series will be available to users.',
  'seriesPosterHeading': 'Series poster',
  'seriesPosterVisualHelp': 'This image will be used as the main cover for the series.',
  'seriesSelectPoster': 'Select file',
  'seriesSeasonsVisualHelp': 'Manage this series’ seasons after saving it.',
  'seriesEpisodesVisualHelp': 'Select a season to manage its episodes and upload videos.',
}
export const seriesVisualMessages = { es, en }

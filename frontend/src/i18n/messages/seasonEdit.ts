/** Diccionario de seasonEdit: mantiene las mismas claves en español e inglés para traducir la interfaz. */
const es = {
  seasonCreate: 'Crear temporada',
  seasonContext: 'Agrega una nueva temporada a esta serie',
  seasonEditContext: 'Actualiza la información de esta temporada',
  seasonLanguages: 'Información en diferentes idiomas',
  seasonLanguagesHelp:
    'Completa al menos un nombre. Los idiomas vacíos no se guardan. Cada descripción necesita un nombre en su idioma.',
  translationComplete: 'Completo',
  translationIncomplete: 'Incompleto',
  translationEmpty: 'Vacío',
  seasonNumberHelp: 'Este número identifica el orden de la temporada en la serie.',
  seasonDecrease: 'Disminuir número de temporada',
  seasonIncrease: 'Aumentar número de temporada',
  seasonInvalid:
    'Revisa el número (1–999) y completa al menos un nombre. No dejes descripciones sin nombre.',
  seasonDuplicate: 'Ya existe una temporada con este número en la serie.',
  seasonLoadTranslationsFailed:
    'No se pudieron cargar las traducciones. Cierra y vuelve a intentarlo; no se ha modificado información.',
  seasonPosterHelp: 'Esta imagen se mostrará como portada de la temporada.',
  seasonPosterRemove: 'Eliminar portada',
  seasonPosterChange: 'Cambiar imagen',
  seasonPublicationHeading: 'Publicación',
  seasonPublicationHelp: 'Define si la temporada estará disponible para los usuarios.',
  seasonPublicationNote: 'La temporada será visible cuando ella y su serie estén publicadas.',
  seasonDiscard: '¿Descartar los cambios sin guardar de esta temporada?',
  seasonPartialDiscard:
    'Parte de la información ya se guardó. Se descartarán los cambios pendientes.',
}
const en: Record<keyof typeof es, string> = {
  seasonCreate: 'Create season',
  seasonContext: 'Add a new season to this series',
  seasonEditContext: 'Update this season’s information',
  seasonLanguages: 'Information in different languages',
  seasonLanguagesHelp:
    'Enter at least one name. Empty languages are not saved. Each description needs a name in its language.',
  translationComplete: 'Complete',
  translationIncomplete: 'Incomplete',
  translationEmpty: 'Empty',
  seasonNumberHelp: 'This number identifies the season’s order within the series.',
  seasonDecrease: 'Decrease season number',
  seasonIncrease: 'Increase season number',
  seasonInvalid:
    'Check the number (1–999) and enter at least one name. Descriptions cannot be saved without a name.',
  seasonDuplicate: 'A season with this number already exists in this series.',
  seasonLoadTranslationsFailed:
    'Translations could not be loaded. Close and try again; no information has been changed.',
  seasonPosterHelp: 'This image will be used as the season cover.',
  seasonPosterRemove: 'Remove cover',
  seasonPosterChange: 'Change image',
  seasonPublicationHeading: 'Publication',
  seasonPublicationHelp: 'Choose whether this season will be available to users.',
  seasonPublicationNote: 'The season is visible when both it and its series are published.',
  seasonDiscard: 'Discard unsaved changes to this season?',
  seasonPartialDiscard:
    'Some information has already been saved. Pending changes will be discarded.',
}
export const seasonEditMessages = { es, en }

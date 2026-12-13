/** Diccionario de dashboard: mantiene las mismas claves en español e inglés para traducir la interfaz. */
const es = {
  statsLoading: 'Cargando resumen…',
  statsUnavailable: 'Datos no disponibles',
  statsLoadFailed: 'No pudimos actualizar el resumen. Intenta nuevamente.',
  refreshDashboard: 'Actualizar resumen',
  statsScope: 'Incluye todos los registros, publicados o no.',
  titlesUnit: 'títulos',
  unrated: 'Sin clasificación',
  ageDistributionChart: 'Distribución de títulos por clasificación de edad',
  distributionScope: 'Series y películas registradas, incluidas las no publicadas.',
}
const en: Record<keyof typeof es, string> = {
  statsLoading: 'Loading summary…',
  statsUnavailable: 'Data unavailable',
  statsLoadFailed: 'We could not update the summary. Please try again.',
  refreshDashboard: 'Refresh summary',
  statsScope: 'Includes all records, whether published or not.',
  titlesUnit: 'titles',
  unrated: 'Unrated',
  ageDistributionChart: 'Title distribution by age rating',
  distributionScope: 'Registered series and movies, including unpublished titles.',
}
export const dashboardMessages = { es, en }

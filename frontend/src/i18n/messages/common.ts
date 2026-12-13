/** Diccionario de common: mantiene las mismas claves en español e inglés para traducir la interfaz. */
const es = {
  tagline: 'TU MUNDO EN STREAMING',
  documentation: 'Documentación',
  about: 'Acerca de',
  releaseNotes: 'Esta versión',
  footerNavigation: 'Información de Streamix',
  version: 'Versión',
  aboutEyebrow: 'Tu colección. Tu espacio.',
  aboutTitle: 'Tus historias, en casa.',
  aboutDescription:
    'Streamix nació de una idea sencilla: organizar las series y películas de tu computadora y recordar dónde te quedaste. Ahora reúne tu colección en una experiencia de streaming que puedes disfrutar en tu red local.',
  aboutLocalTitle: 'En tu propia red',
  aboutLocalDescription:
    'Tu contenido se almacena en tu equipo o servidor. Accede desde los dispositivos de tu casa mientras la plataforma esté en funcionamiento.',
  aboutProgressTitle: 'Sigue donde lo dejaste',
  aboutProgressDescription:
    'Retoma tus episodios y películas, elige tus pistas de audio y subtítulos y conserva tu progreso entre dispositivos.',
  aboutFutureTitle: 'Una plataforma en evolución',
  aboutFutureDescription:
    'Esta beta reúne las funciones esenciales. Las siguientes versiones seguirán creciendo con la experiencia y los comentarios de quienes la utilizan.',
  license: 'Licencia MIT',
  aboutLicense:
    'Código y documentación bajo licencia MIT. Las dependencias y los recursos de terceros conservan sus propias licencias; esta licencia no concede derechos sobre el contenido cargado.',
  aboutClosing: 'De una colección de archivos a tu propio lugar para ver historias.',
  backToStreamix: 'Volver a Streamix',
  exploreRelease: 'Explorar esta versión',
  betaLabel: 'Beta',
  releaseTitle: 'Lo que ya puedes disfrutar.',
  releaseDescription:
    'Una primera beta para organizar tu colección, reproducirla y continuar donde te quedaste. Aquí puedes ver qué está disponible y qué llegará más adelante.',
  availableTitle: 'Disponible en esta beta',
  availableLabel: 'Disponible',
  pendingTitle: 'Lo que viene después',
  pendingLabel: 'Pendiente',
  pendingDescription:
    'Estas funciones todavía no están disponibles. No tienen una fecha de publicación definida.',
  featureCatalogTitle: 'Tu colección, organizada',
  featureCatalogDescription:
    'Explora series y películas por temporadas y episodios. Busca y filtra por etiquetas y clasificación de edad.',
  featurePlayerTitle: 'Un reproductor a tu ritmo',
  featurePlayerDescription:
    'Audio y subtítulos seleccionables, avance interactivo, pantalla completa, salto de intro y créditos cuando estén registrados y reproducción automática opcional.',
  featureEpisodesTitle: 'Episodios siempre a mano',
  featureEpisodesDescription:
    'Navega entre capítulos y abre el panel por temporadas sin tapar el video. Consulta la vista previa del próximo episodio.',
  featureProgressTitle: 'Continúa en otro dispositivo',
  featureProgressDescription:
    'Recupera tu progreso de reproducción y mantenlo sincronizado entre tus sesiones.',
  featureAccountTitle: 'Tu cuenta, bajo tu control',
  featureAccountDescription:
    'Cambia tus credenciales y preferencias, elige si quieres ver contenido NC-17 y cierra sesiones en otros dispositivos.',
  featureAdminTitle: 'Administra tu plataforma',
  featureAdminDescription:
    'Carga contenido, organiza series, temporadas y etiquetas y consulta el avance de los procesos desde el panel de administración.',
  featureLanguagesTitle: 'En español o en inglés',
  featureLanguagesDescription:
    'Cambia el idioma de la interfaz y configura tus preferencias de audio y subtítulos.',
  futureThemesTitle: 'Temas personalizados',
  futureThemesDescription:
    'Variantes de color y plantillas para darle tu propio estilo a la plataforma.',
  futureRecommendationsTitle: 'Recomendaciones',
  futureRecommendationsDescription: 'Nuevas formas de descubrir qué ver dentro de tu colección.',
  futureListTitle: 'Mi lista',
  futureListDescription: 'Un espacio para guardar el contenido que quieras ver después.',
  betaNotice:
    'Estamos en beta: algunas funciones y estilos seguirán ajustándose. Tu experiencia ayuda a mejorar las próximas versiones.',

  language: 'Idioma',
  signIn: 'Inicia sesión',
  signUp: 'Regístrate',
  backToLogin: 'Volver al inicio de sesión',
  continueWith: 'o continúa con',
  comingSoon: 'Próximamente',
  notFoundTitle: 'Página no encontrada',
  notFoundDescription: 'La dirección que abriste no está disponible.',
  skipToContent: 'Saltar al contenido',
  home: 'Inicio de Streamix',
  mainNavigation: 'Navegación principal',
  signOut: 'Cerrar sesión',
  adminHomeTitle: 'Administración de Streamix',
  adminHomeDescription: 'Desde aquí podrás administrar el contenido de Streamix.',
  homeTitle: 'Bienvenido a Streamix',
  homeDescription: 'Tu sesión está activa. Pronto encontrarás aquí el catálogo.',
}

export type CommonKey = keyof typeof es

const en: Record<CommonKey, string> = {
  tagline: 'YOUR WORLD OF STREAMING',
  documentation: 'Documentation',
  about: 'About',
  releaseNotes: 'This release',
  footerNavigation: 'About Streamix',
  version: 'Version',
  aboutEyebrow: 'Your collection. Your space.',
  aboutTitle: 'Your stories, at home.',
  aboutDescription:
    'Streamix started with a simple idea: organize the shows and movies on your computer and remember where you left off. It now brings your collection together in a streaming experience you can enjoy on your local network.',
  aboutLocalTitle: 'On your own network',
  aboutLocalDescription:
    'Your content stays on your computer or server. Access it from devices around your home while the platform is running.',
  aboutProgressTitle: 'Pick up where you left off',
  aboutProgressDescription:
    'Resume episodes and movies, choose your audio and subtitles, and keep your progress across devices.',
  aboutFutureTitle: 'A platform that keeps growing',
  aboutFutureDescription:
    'This beta brings together the essentials. Future releases will grow through the experience and feedback of the people using it.',
  license: 'MIT License',
  aboutLicense:
    'Code and documentation under the MIT License. Third-party dependencies and assets retain their own licenses; this license grants no rights to uploaded content.',
  aboutClosing: 'From a folder of files to your own place for stories.',
  backToStreamix: 'Back to Streamix',
  exploreRelease: 'Explore this release',
  betaLabel: 'Beta',
  releaseTitle: 'What you can enjoy today.',
  releaseDescription:
    'A first beta to organize your collection, play it, and pick up where you left off. See what is available and what is planned for later.',
  availableTitle: 'Available in this beta',
  availableLabel: 'Available',
  pendingTitle: 'What comes next',
  pendingLabel: 'Planned',
  pendingDescription: 'These features are not available yet. No release date has been set.',
  featureCatalogTitle: 'Your collection, organized',
  featureCatalogDescription:
    'Explore shows and movies by season and episode. Search and filter by tags and age rating.',
  featurePlayerTitle: 'Playback at your pace',
  featurePlayerDescription:
    'Selectable audio and subtitles, interactive seeking, fullscreen, intro and credits skipping when markers exist, and optional continuous playback.',
  featureEpisodesTitle: 'Episodes within reach',
  featureEpisodesDescription:
    'Navigate between episodes and open the season panel without covering the video. Preview the next episode.',
  featureProgressTitle: 'Continue on another device',
  featureProgressDescription:
    'Restore your playback progress and keep it synchronized across your sessions.',
  featureAccountTitle: 'Your account, your control',
  featureAccountDescription:
    'Update your credentials and preferences, choose whether to show NC-17 content, and sign out other devices.',
  featureAdminTitle: 'Manage your platform',
  featureAdminDescription:
    'Upload content, organize shows, seasons, and tags, and follow processing progress from the administration dashboard.',
  featureLanguagesTitle: 'Spanish or English',
  featureLanguagesDescription:
    'Switch the interface language and set your audio and subtitle preferences.',
  futureThemesTitle: 'Custom themes',
  futureThemesDescription: 'Color variants and templates to give the platform your own style.',
  futureRecommendationsTitle: 'Recommendations',
  futureRecommendationsDescription: 'New ways to discover what to watch in your collection.',
  futureListTitle: 'My list',
  futureListDescription: 'A place to save the content you want to watch later.',
  betaNotice:
    'This is a beta: some features and styles will keep evolving. Your experience helps improve future releases.',

  language: 'Language',
  signIn: 'Sign in',
  signUp: 'Sign up',
  backToLogin: 'Back to sign in',
  continueWith: 'or continue with',
  comingSoon: 'Coming soon',
  notFoundTitle: 'Page not found',
  notFoundDescription: 'The address you opened is not available.',
  skipToContent: 'Skip to content',
  home: 'Streamix home',
  mainNavigation: 'Main navigation',
  signOut: 'Sign out',
  adminHomeTitle: 'Streamix administration',
  adminHomeDescription: 'You will be able to manage Streamix content here.',
  homeTitle: 'Welcome to Streamix',
  homeDescription: 'Your session is active. The catalog will be available here soon.',
}

export const commonMessages = { es, en }

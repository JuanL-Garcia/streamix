/** Diccionario de legal: mantiene las mismas claves en español e inglés para traducir la interfaz. */
const es = {
  'termsTitle': 'Términos de uso',
  'privacyTitle': 'Privacidad',
  'eyebrow': 'Información de esta instalación',
  'updated': 'Última actualización',
  'operatorLabel': 'Administración de la instalación',
  'operatorFallback': 'Administrador de esta instalación',
  'contactLabel': 'Contacto',
  'contactFallback':
    'Para consultas sobre esta instalación y tus datos, contacta a la persona que te proporcionó acceso.',
  'navigation': 'En esta página',
  'related': 'Información relacionada',
  'backRegister': 'Volver al registro',
  'termsIntro':
    'Estas condiciones describen el uso de Streamix, una plataforma autoalojada pensada para instalarse y utilizarse en entornos locales, para organizar y reproducir contenido. Al registrarte y usar esta instalación, aceptas estas condiciones y puedes consultar cómo se utiliza tu información en el aviso de privacidad.',
  'privacyIntro':
    'Este aviso explica qué información utiliza la configuración estándar de Streamix, pensada para instalarse y utilizarse en una red local, para gestionar tu cuenta y reproducir contenido. Los servicios y accesos dependen de quien administra esta instalación.',
  'termsInstanceTitle': '1. Instalación y uso en la red local',
  'termsInstanceBody':
    'Streamix está pensado para instalarse y utilizarse dentro de una red local. Quien modifique o adapte la plataforma para ofrecer acceso a través de Internet es responsable de esas modificaciones o adaptaciones y de configurar y mantener la seguridad, los accesos y la protección de los datos en ese entorno. La administración decide qué contenido publica y quién puede acceder. El proyecto Streamix no proporciona un catálogo central ni administra las cuentas de otras instalaciones.',
  'termsAccountTitle': '2. Tu cuenta y acceso',
  'termsAccountBody':
    'Proporciona un correo que puedas verificar y protege tu contraseña y tus sesiones. Usa únicamente cuentas y accesos autorizados. Puedes consultar las sesiones de tu cuenta y cerrar las de otros dispositivos desde Administrar cuenta.',
  'termsContentTitle': '3. Contenido y uso permitido',
  'termsContentBody':
    'Carga y comparte únicamente contenido para el que tengas los permisos necesarios y respeta los derechos de otras personas. No utilices la plataforma para acceder a cuentas ajenas, vulnerar la seguridad o interferir con el servidor. La administración gestiona el contenido y los permisos de esta instalación.',
  'termsRatingsTitle': '4. Clasificaciones y preferencias',
  'termsRatingsBody':
    'La visibilidad del contenido NC-17 depende de una preferencia de la cuenta. Este filtro no verifica la edad ni determina por sí solo si un contenido es adecuado para una persona. La administración debe decidir a quién concede acceso y revisar las clasificaciones que asigna.',
  'termsBetaTitle': '5. Disponibilidad de la beta',
  'termsBetaBody':
    'Esta versión beta puede presentar fallos, interrupciones y cambios. La disponibilidad depende del servidor, la red y el navegador. La administración debe mantener respaldos y planificar las actualizaciones; conserva también tus archivos originales.',
  'termsLicenseTitle': '6. Software y cambios de estas condiciones',
  'termsLicenseBody':
    'El código y la documentación de Streamix se distribuyen bajo la licencia MIT, cuyo texto completo está en el archivo LICENSE del repositorio. Permite usar, modificar y redistribuir el software, incluso comercialmente, conservando los avisos de copyright y permiso, y lo proporciona sin garantías según sus términos. Las dependencias y los recursos de terceros conservan sus propias licencias; MIT no concede derechos sobre el contenido cargado. Estas condiciones describen el uso de esta instalación; consulta a su administración si cambian o necesitas aclaraciones.',
  'privacyOperatorTitle': '1. Quién administra tus datos',
  'privacyOperatorBody':
    'En una instalación local, los datos se guardan en el servidor, la base de datos y los respaldos que gestione su administración. Streamix no incorpora servicios externos de métricas, telemetría o seguimiento, ni envía a sus desarrolladores o a servicios externos de analítica información que identifique a los usuarios o su historial de reproducción. La excepción necesaria para verificar cuentas es el correo electrónico descrito en la sección de servicios.',
  'privacyAccountTitle': '2. Información de cuenta y sesiones',
  'privacyAccountBody':
    'Se guardan tu nombre de usuario, correo, contraseña mediante un hash, roles, estado de verificación, fechas y preferencias. Las sesiones incluyen actividad, vencimiento, dirección IP y datos del navegador; también pueden incluir nombre, identificador, plataforma o zona horaria del dispositivo cuando se proporcionan.',
  'privacyPlaybackTitle': '3. Reproducción y archivos',
  'privacyPlaybackBody':
    'Se guarda el avance por video, el estado de finalización y las selecciones de audio y subtítulos para retomar y sincronizar la reproducción. También se guardan el idioma de interfaz y la preferencia de mostrar contenido NC-17. Las cargas administrativas incluyen archivos, nombres originales, metadatos y registros de procesamiento.',
  'privacyPurposeTitle': '4. Para qué se usa la información',
  'privacyPurposeBody':
    'La información permite verificar el correo, iniciar y mantener sesiones, aplicar permisos y preferencias, mostrar Continuar viendo, sincronizar dispositivos y diagnosticar problemas de funcionamiento. Esta descripción no cubre servicios de analítica, publicidad u otras integraciones que un administrador añada por su cuenta.',
  'privacyBrowserTitle': '5. Almacenamiento en tu navegador',
  'privacyBrowserBody':
    'La sesión usa sessionStorage para guardar el token y su vencimiento. El idioma, volumen, reproducción continua e identificador de dispositivo pueden conservarse en localStorage. La sincronización utiliza una cookie de autorización del hub de eventos. Borrar los datos del sitio puede cerrar tu sesión y restablecer preferencias locales, pero no elimina por sí solo los datos del servidor.',
  'privacyProvidersTitle': '6. Servicios y acceso a los datos',
  'privacyProvidersBody':
    'En la configuración estándar para uso local, el único servicio externo necesario es el proveedor de correo electrónico configurado mediante SMTP para enviar los mensajes de verificación de cuenta. Este proveedor procesa la dirección del destinatario y el mensaje de verificación; el tratamiento de esa información se rige por sus términos, condiciones y política de privacidad. La administración debe informar qué proveedor utiliza. Si configura portadas alojadas en sitios externos, el navegador también contactará esos sitios, que podrán recibir datos de conexión como la dirección IP. Quien añada integraciones o adapte la plataforma para Internet debe informar de esos cambios y del tratamiento adicional de datos. Las personas con acceso autorizado al servidor, la base de datos o los respaldos pueden acceder a la información que gestionen.',
  'privacyRetentionTitle': '7. Conservación y seguridad',
  'privacyRetentionBody':
    'Los plazos de conservación de cuentas, progreso, sesiones, registros y respaldos dependen de la administración; la beta no ofrece eliminación automática de cuentas ni un plazo universal para esos datos. La limpieza de archivos temporales no equivale a borrar cuentas o historial. Cerrar sesión revoca el acceso de esa sesión, pero no borra su información histórica. Una red local no cifra por sí sola las conexiones HTTP.',
  'privacyRequestsTitle': '8. Consultas, correcciones y eliminación',
  'privacyRequestsBody':
    'Puedes modificar correo, contraseña y preferencias y cerrar sesiones de otros dispositivos desde Administrar cuenta. Para solicitar información, corregir otros datos o pedir su eliminación, contacta a la administración de esta instalación. Estas solicitudes no se ejecutan automáticamente desde esta página; su atención depende de la administración y de las obligaciones que le correspondan.',
  'instanceNote':
    'La administración debe comunicar su identidad, contacto, proveedores y plazos de conservación, y revisar este texto si modifica el funcionamiento estándar de Streamix.',
  'newTab': 'Se abre en una pestaña nueva',
} as const

export type LegalKey = keyof typeof es

const en: Record<LegalKey, string> = {
  'termsTitle': 'Terms of use',
  'privacyTitle': 'Privacy',
  'eyebrow': 'Information about this installation',
  'updated': 'Last updated',
  'operatorLabel': 'Installation operator',
  'operatorFallback': 'Administrator of this installation',
  'contactLabel': 'Contact',
  'contactFallback':
    'For questions about this installation and your data, contact the person who provided your access.',
  'navigation': 'On this page',
  'related': 'Related information',
  'backRegister': 'Back to registration',
  'termsIntro':
    'These terms describe the use of Streamix, a self-hosted platform intended for installation and use in local environments to organize and play content. By registering and using this installation, you accept these terms and can read how your information is used in the privacy notice.',
  'privacyIntro':
    'This notice explains the information used by the standard Streamix configuration, intended for installation and use on a local network, to manage your account and play content. Services and access depend on the operator of this installation.',
  'termsInstanceTitle': '1. Installation and use on a local network',
  'termsInstanceBody':
    'Streamix is intended for installation and use within a local network. Anyone modifying or adapting the platform to provide Internet access is responsible for those modifications or adaptations and for configuring and maintaining security, access controls, and data protection in that environment. The operator decides which content to publish and who can access it. The Streamix project does not provide a central catalog or manage accounts for other installations.',
  'termsAccountTitle': '2. Your account and access',
  'termsAccountBody':
    'Provide an email address you can verify and protect your password and sessions. Use only authorized accounts and access. In Manage account, you can review your sessions and sign out other devices.',
  'termsContentTitle': '3. Content and permitted use',
  'termsContentBody':
    'Upload and share only content you have the necessary permissions for, and respect other people’s rights. Do not use the platform to access other accounts, compromise security, or interfere with the server. The operator manages content and permissions for this installation.',
  'termsRatingsTitle': '4. Ratings and preferences',
  'termsRatingsBody':
    'NC-17 visibility depends on an account preference. This filter does not verify age or independently determine whether content is suitable for someone. The operator must decide who receives access and review assigned age ratings.',
  'termsBetaTitle': '5. Beta availability',
  'termsBetaBody':
    'This beta may contain errors, interruptions, and changes. Availability depends on the server, network, and browser. The operator should maintain backups and plan updates; keep your original files as well.',
  'termsLicenseTitle': '6. Software and changes to these terms',
  'termsLicenseBody':
    'Streamix code and documentation are distributed under the MIT License, whose full text is in the repository LICENSE file. It permits use, modification, and redistribution, including commercially, while retaining the copyright and permission notices, and provides the software without warranties under its terms. Third-party dependencies and assets retain their own licenses; MIT grants no rights to uploaded content. These terms describe use of this installation; contact its operator if they change or you need clarification.',
  'privacyOperatorTitle': '1. Who operates your data',
  'privacyOperatorBody':
    'In a local installation, data is stored on the server, database, and backups managed by its operator. Streamix includes no external metrics, telemetry, or tracking services and does not send information identifying users or their viewing history to its developers or external analytics services. The exception required to verify accounts is email, described in the services section.',
  'privacyAccountTitle': '2. Account and session information',
  'privacyAccountBody':
    'The platform stores username, email, a password hash, roles, verification status, dates, and preferences. Sessions include activity, expiration, IP address, and browser information; they may also include device name, identifier, platform, or timezone when supplied.',
  'privacyPlaybackTitle': '3. Playback and files',
  'privacyPlaybackBody':
    'Per-video position, completion state, and audio/subtitle selections are saved to resume and synchronize playback. Interface language and the NC-17 visibility preference are also saved. Administrative uploads include files, original names, metadata, and processing records.',
  'privacyPurposeTitle': '4. How information is used',
  'privacyPurposeBody':
    'Information enables email verification, sessions, permissions and preferences, Continue watching, device synchronization, and operational diagnostics. This description does not cover analytics, advertising, or other integrations an operator independently adds.',
  'privacyBrowserTitle': '5. Storage in your browser',
  'privacyBrowserBody':
    'Sessions use sessionStorage for the token and expiration. Language, volume, continuous playback, and a device identifier may remain in localStorage. Synchronization uses an event-hub authorization cookie. Clearing site data can sign you out and reset local preferences, but does not itself remove server data.',
  'privacyProvidersTitle': '6. Services and data access',
  'privacyProvidersBody':
    'In the standard local configuration, the only external service required is the email provider configured through SMTP to send account verification messages. This provider processes the recipient address and verification message; its terms, conditions, and privacy policy govern the handling of that information. The operator must identify the provider used. If the operator configures externally hosted artwork, the browser also contacts those websites, which may receive connection data such as the IP address. Anyone adding integrations or adapting the platform for Internet access must disclose those changes and any additional data processing. People with authorized access to the server, database, or backups can access the information they manage.',
  'privacyRetentionTitle': '7. Retention and security',
  'privacyRetentionBody':
    'Retention periods for accounts, progress, sessions, logs, and backups depend on the operator; the beta provides neither automatic account deletion nor one universal retention period for those records. Temporary-file cleanup does not delete accounts or viewing history. Signing out revokes access for that session without erasing its historical information. A local network does not itself encrypt HTTP connections.',
  'privacyRequestsTitle': '8. Questions, corrections, and deletion',
  'privacyRequestsBody':
    'Manage account lets you update email, password, and preferences and sign out other devices. Contact this installation’s operator to request information, correct other data, or ask for deletion. This page does not automatically execute those requests; handling depends on the operator and applicable obligations.',
  'instanceNote':
    'The operator must communicate their identity, contact details, providers, and retention periods, and review this text if they change the standard Streamix behavior.',
  'newTab': 'Opens in a new tab',
}

export const legalMessages = { es, en }

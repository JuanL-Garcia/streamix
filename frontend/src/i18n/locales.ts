export const supportedLocales = [
    {
        code: 'es',
        label: 'Español',
        formatLocale: 'es-MX',
        direction: 'ltr',
    },
    {
        code: 'en',
        label: 'English',
        formatLocale: 'en-US',
        direction: 'ltr',
    },

] as const

export type InterfaceLocale = (typeof supportedLocales)[number]['code']

export const defaultLocale: InterfaceLocale = 'es'

export function resolveInterfaceLocale(
    value: string | null | undefined,
): InterfaceLocale | null {

    if(!value) return null

    let candidate = value.trim().toLowerCase().replaceAll('_', '-')

    while(candidate){
        const match = supportedLocales.find(
            (locale) => locale.code === candidate,
        )

        if(match) return match.code

        const separator = candidate.lastIndexOf('-')

        if(separator === -1) break

        candidate = candidate.slice(0, separator)
    }

    return null
}

export function getInitialLocale(): InterfaceLocale{
    try{
        const saved = resolveInterfaceLocale(
            localStorage.getItem('streamix.interfaceLocale'),
        )

        if(saved) return saved
    } catch {
        // Si el almacenamiento está bloqueado, usamos el navegador
    }

    for(const language of navigator.languages){
        const compatible = resolveInterfaceLocale(language)

        if(compatible) return compatible
    }

    return defaultLocale
}

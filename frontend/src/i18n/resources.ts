/** Agrupa los diccionarios por idioma y obtiene las claves válidas para las traducciones. */
import { legalMessages, type LegalKey } from './messages/legal'
import { catalogMessages, type CatalogKey } from './messages/catalog'
import { accountMessages, type AccountKey } from './messages/account'
import type { InterfaceLocale } from './locales'
import { commonMessages } from './messages/common'
import type { CommonKey } from './messages/common'
import { authMessages } from './messages/auth'
import type { AuthKey } from './messages/auth'
import { adminMessages } from './messages/admin'
import type { AdminKey } from './messages/admin'

export type TranslationKey =
  | `legal.${LegalKey}`
  | `catalog.${CatalogKey}`
  | `account.${AccountKey}`
  | `common.${CommonKey}`
  | `auth.${AuthKey}`
  | `admin.${AdminKey}`

type TranslationResources = {
  legal: Record<LegalKey, string>
  catalog: Record<CatalogKey, string>
  account: Record<AccountKey, string>
  common: Record<CommonKey, string>
  auth: Record<AuthKey, string>
  admin: Record<AdminKey, string>
}

export const resources: Record<InterfaceLocale, TranslationResources> = {
  es: {
    legal: legalMessages.es,
    catalog: catalogMessages.es,
    account: accountMessages.es,
    common: commonMessages.es,
    auth: authMessages.es,
    admin: adminMessages.es,
  },
  en: {
    legal: legalMessages.en,
    catalog: catalogMessages.en,
    account: accountMessages.en,
    common: commonMessages.en,
    auth: authMessages.en,
    admin: adminMessages.en,
  },
}

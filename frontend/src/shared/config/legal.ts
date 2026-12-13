/** Lee únicamente datos públicos del administrador y valida el correo antes de mostrar el contacto. */
export const LEGAL_UPDATED_AT = '2026-11-24'
export const INSTANCE_OPERATOR = import.meta.env.VITE_INSTANCE_OPERATOR?.trim() || null

const contactEmail = import.meta.env.VITE_INSTANCE_CONTACT_EMAIL?.trim() || ''
export const INSTANCE_CONTACT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)
  ? contactEmail
  : null

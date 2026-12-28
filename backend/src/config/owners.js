export const FIXED_OWNERS = [
  { name: 'Aminur', email: 'aminur222@gmail.com' },
  { name: 'Rafi', email: 'rafi111@gmail.com' },
  { name: 'Maria', email: 'maria123@gmail.com' },
]

export const FIXED_OWNER_EMAILS = new Set(FIXED_OWNERS.map((owner) => owner.email))

export function isFixedOwnerEmail(email) {
  return FIXED_OWNER_EMAILS.has(String(email ?? '').trim().toLowerCase())
}

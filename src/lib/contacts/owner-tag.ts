import type { Tag } from '@/types'

/** Tag that marks a contact as a BnB / lodge / property owner. */
export const OWNER_TAG_NAME = 'BnB/Lodge Owner'
export const OWNER_TAG_COLOR = '#f59e0b'

/** Finds the owner tag: exact name first, then any tag mentioning "owner". */
export function findOwnerTag(tags: readonly Tag[]): Tag | undefined {
  const exact = tags.find((t) => t.name.trim().toLowerCase() === OWNER_TAG_NAME.toLowerCase())
  if (exact) return exact
  return tags.find((t) => /\bowners?\b/i.test(t.name))
}

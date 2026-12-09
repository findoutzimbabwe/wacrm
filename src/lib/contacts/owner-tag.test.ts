import { describe, expect, it } from 'vitest'
import { findOwnerTag } from './owner-tag'
import type { Tag } from '@/types'

const tag = (id: string, name: string) => ({ id, name, color: '#000' }) as Tag

describe('findOwnerTag', () => {
  it('prefers the exact owner tag name', () => {
    expect(findOwnerTag([tag('a', 'Lodge owners'), tag('b', 'BnB/Lodge Owner')])?.id).toBe('b')
  })
  it('falls back to any tag mentioning owner', () => {
    expect(findOwnerTag([tag('a', 'VIP'), tag('b', 'Property Owners')])?.id).toBe('b')
  })
  it('does not match words that merely contain "owner"', () => {
    expect(findOwnerTag([tag('a', 'Ownership docs')])).toBeUndefined()
  })
})

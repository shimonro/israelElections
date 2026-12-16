import { describe, expect, test } from 'vitest'
import { STANDARD_BLOCS, withStandardBlocs } from '../../scripts/lib/blocs.mjs'

const keys = (blocs: { key: string }[]) => blocs.map((b) => b.key)
const std = (key: string) => STANDARD_BLOCS.find((b) => b.key === key)

describe('STANDARD_BLOCS', () => {
  test('are in seating order, ending with "other", each with an English name and a colour', () => {
    expect(keys(STANDARD_BLOCS)).toEqual(['far-left', 'left', 'centre-left', 'centre', 'centre-right', 'right', 'far-right', 'other'])
    for (const b of STANDARD_BLOCS) {
      expect(b.name.en).toBeTruthy()
      expect(b.color).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})

describe('withStandardBlocs', () => {
  const left = { key: 'left', name: { en: 'Mine' } }
  const right = { key: 'right', name: { en: 'Mine' } }

  test('returns a copy of the blocs when nothing is needed', () => {
    const blocs = [left]
    const out = withStandardBlocs(blocs, [])
    expect(out).toEqual(blocs)
    expect(out).not.toBe(blocs)
  })

  test('keeps the country\'s own bloc instead of adding the standard one', () => {
    expect(withStandardBlocs([left], ['left'])).toEqual([left])
  })

  test('ignores used keys that are not standard blocs', () => {
    expect(withStandardBlocs([left], ['arab', 'sectorial'])).toEqual([left])
  })

  test('inserts a missing bloc before the first existing bloc that sits later on the scale', () => {
    expect(keys(withStandardBlocs([left, right], ['centre']))).toEqual(['left', 'centre', 'right'])
    expect(withStandardBlocs([left, right], ['centre'])[1]).toBe(std('centre'))
  })

  test('appends a bloc that sits after all existing ones', () => {
    expect(keys(withStandardBlocs([left, right], ['far-right']))).toEqual(['left', 'right', 'far-right'])
    expect(keys(withStandardBlocs([left], ['other']))).toEqual(['left', 'other'])
  })

  test('puts a bloc first when everything else is later, and before "other"', () => {
    expect(keys(withStandardBlocs([right], ['far-left']))).toEqual(['far-left', 'right'])
    expect(keys(withStandardBlocs([{ key: 'other', name: { en: 'x' } }], ['left']))).toEqual(['left', 'other'])
  })

  test('the country\'s own non-standard blocs do not count as a position on the scale', () => {
    const custom = { key: 'greens', name: { en: 'Greens' } }
    expect(keys(withStandardBlocs([custom, right], ['left']))).toEqual(['greens', 'left', 'right'])
    expect(keys(withStandardBlocs([custom], ['left']))).toEqual(['greens', 'left'])
  })

  test('several used blocs each land in their place, whatever the order they are asked for', () => {
    expect(keys(withStandardBlocs([], ['far-right', 'left', 'centre', 'left']))).toEqual(['left', 'centre', 'far-right'])
  })

  test('does not change the blocs passed in', () => {
    const blocs = [right]
    withStandardBlocs(blocs, ['left'])
    expect(blocs).toEqual([right])
  })
})

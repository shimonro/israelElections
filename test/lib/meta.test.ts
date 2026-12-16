import { describe, expect, test } from 'vitest'
import { metaOf } from '../../scripts/lib/meta.mjs'

const data = {
  meta: { code: 'xx', name: { en: 'Xland' }, slug: 'xland', flag: 'xx.png' },
  chamber: { en: 'National Assembly', seats: 100 },
  blocs: [
    { key: 'left', name: { en: 'Left' }, hue: 0, color: '#dc2626' },
    { key: 'other', name: { en: 'Other' }, color: '#94a3b8' },
  ],
  terms: [
    { year: 1990, seats: 90, results: [{ id: 'a', name: 'A', seats: 90, bloc: 'left' }] },
    {
      year: 2020,
      seats: 100,
      results: [
        { id: 'a', name: { en: 'A' }, seats: 60, bloc: 'left', color: '#ff0000' },
        { id: 'b', name: { en: 'B' }, seats: 40, bloc: 'other' },
      ],
    },
  ],
}

describe('metaOf', () => {
  test('summarizes a country with the first and last year, bloc colours and the latest results', () => {
    expect(metaOf(data)).toEqual({
      code: 'xx',
      name: { en: 'Xland' },
      slug: 'xland',
      flag: 'xx.png',
      years: [1990, 2020],
      chamber: { en: 'National Assembly', seats: 100 },
      blocs: [
        { key: 'left', hue: 0, color: '#dc2626' },
        { key: 'other', color: '#94a3b8' },
      ],
      latest: {
        year: 2020,
        seats: 100,
        results: [
          { id: 'a', seats: 60, bloc: 'left', color: '#ff0000' },
          { id: 'b', seats: 40, bloc: 'other' },
        ],
      },
    })
  })

  test('only adds a result colour when there is one, and drops names from blocs and results', () => {
    const m = metaOf(data)
    expect(m.latest.results[0]).toHaveProperty('color', '#ff0000')
    expect(m.latest.results[1]).not.toHaveProperty('color')
    expect(m.blocs[0]).not.toHaveProperty('name')
    expect(m.latest.results[0]).not.toHaveProperty('name')
  })

  test('one election means the same year twice', () => {
    expect(metaOf({ ...data, terms: [data.terms[0]] }).years).toEqual([1990, 1990])
  })

  test('does not mutate the data and keeps every meta field', () => {
    const copy = JSON.parse(JSON.stringify(data))
    expect(metaOf({ ...data, meta: { ...data.meta, extra: true } })).toHaveProperty('extra', true)
    expect(data).toEqual(copy)
  })
})

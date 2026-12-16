// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'

test('renders the app into #root', async () => {
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  await import('../../src/main')
  await waitFor(() => expect(within(root).getByRole('heading', { level: 1, name: 'Election Lapser' })).toBeTruthy())
  expect(root.querySelector('footer')).not.toBeNull()
  expect(within(root).getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0)
  expect(screen.getByRole('combobox', { name: 'Go to a country' })).toBeTruthy()
  root.remove()
})

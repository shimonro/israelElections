// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

test('jsdom setup provides the browser APIs the app needs', () => {
  render(<p>hello</p>)
  expect(screen.getByText('hello')).toBeTruthy()
  expect(matchMedia('(pointer: coarse)').matches).toBe(false)
  expect(typeof ResizeObserver).toBe('function')
  expect(typeof HTMLMediaElement.prototype.play).toBe('function')
})

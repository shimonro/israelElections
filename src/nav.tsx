import { useEffect, useState } from 'react'

/** Moves to another page of the site without reloading it, so music keeps playing. */
export function navigate(path: string) {
  history.pushState(null, '', path)
  dispatchEvent(new Event('navigate'))
  scrollTo(0, 0)
}

export function usePath() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const update = () => setPath(location.pathname)
    addEventListener('popstate', update)
    addEventListener('navigate', update)
    return () => {
      removeEventListener('popstate', update)
      removeEventListener('navigate', update)
    }
  }, [])
  return path
}

/** A link inside the site; ctrl-click, middle-click and the like still open a new tab. */
export function Link({ href, onClick, ...props }: React.ComponentProps<'a'> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        navigate(href)
      }}
      {...props}
    />
  )
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode, type AnchorHTMLAttributes } from 'react'

interface Route {
  path: string
  parts: string[]
  query: URLSearchParams
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/'
  const [path, qs] = raw.split('?')
  return { path, parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs ?? '') }
}

const RouterCtx = createContext<Route>(parse())

export function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>(parse)
  useEffect(() => {
    const on = () => {
      setRoute(parse())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return <RouterCtx.Provider value={route}>{children}</RouterCtx.Provider>
}

export function useRoute() {
  return useContext(RouterCtx)
}

export function useNavigate() {
  return useCallback((to: string) => {
    window.location.hash = to
  }, [])
}

export function Link({ to, children, ...rest }: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return (
    <a href={'#' + to} {...rest}>
      {children}
    </a>
  )
}

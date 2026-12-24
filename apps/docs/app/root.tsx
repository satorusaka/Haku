import type { ReactNode } from 'react'
import { Banner } from 'fumadocs-ui/components/banner'
import { RootProvider } from 'fumadocs-ui/provider/react-router'
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import type { Route } from './+types/root'
import NotFound from './routes/not-found.tsx'
import Search from './search.tsx'
import './app.css'

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <Meta />
        <Links />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider search={{ SearchDialog: Search }}>
          {/* Until HAK-651 adds a version menu, the site has the docs of main only. */}
          <Banner height="2.25rem" className="gap-2.5 border-b bg-shell text-xs font-normal whitespace-nowrap text-fd-muted-foreground sm:text-[0.8125rem]">
            <span className="eyebrow rounded-[0.3125rem] border px-1.5 text-[0.6875rem] max-[22rem]:hidden">Next</span>
            These pages can be ahead of the version you run.
          </Banner>
          {children}
        </RootProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App() {
  return <Outlet />
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />
  return (
    <main className="mx-auto w-full max-w-3xl p-4 pt-16">
      <h1 className="mb-2 text-xl font-semibold">This page didn’t load</h1>
      <p>Reload it to try again.</p>
    </main>
  )
}

import { usePageTitle } from "@/hooks/use-page-title"

export function NotFound({ embedded = false }: { embedded?: boolean }) {
  usePageTitle("Page not found")
  const Container = embedded ? "div" : "main"
  return (
    <Container className="grid min-h-[60dvh] place-items-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-muted-foreground">
          This page doesn’t exist. Check the address, or go back to Overview.
        </p>
      </div>
    </Container>
  )
}

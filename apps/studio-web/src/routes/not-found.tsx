export function NotFound({ embedded = false }: { embedded?: boolean }) {
  const Container = embedded ? "div" : "main"
  return (
    <Container className="grid min-h-[60dvh] place-items-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">Nothing here yet</h1>
        <p className="mt-2 text-muted-foreground">
          The new Studio is still being built. Use the reference Studio for now.
        </p>
      </div>
    </Container>
  )
}

import { Footer, Nav } from './frame'
import { ButtonLink } from './ui'

export function NotFoundPage() {
  return (
    <>
      <Nav />
      <main className="page lost w" id="top">
        <h1>Page not found</h1>
        <ButtonLink variant="jade" href="/">
          Go to the home page
        </ButtonLink>
      </main>
      <Footer />
    </>
  )
}

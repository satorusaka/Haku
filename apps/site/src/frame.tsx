// What every page has around it: the navigation, with its menu on phones, and the footer.
import { useEffect, useState, type MouseEvent } from 'react'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { ArrowLeft01Icon, Cancel01Icon, Github01Icon, Menu01Icon } from '@hugeicons/core-free-icons'
import { Sheet, SheetClose, SheetPopup, SheetTrigger } from '@/components/ui/sheet'
import { Button, ButtonLink } from './ui'

export const docs = 'https://docs.hakudisplay.dev',
  repo = 'https://github.com/satorusaka/Haku'
const links = [
  ['Widgets', '/widgets'],
  ['Extensions', '/extensions'],
  ['Changelog', '/changelog'],
  ['Docs', docs],
]
export const Icon = ({ icon, size = 18 }: { icon: IconSvgElement; size?: number }) => (
  <HugeiconsIcon icon={icon} size={size} strokeWidth={1.6} />
)

export function Mark({ size = 28 }: { size?: number }) {
  return <img src="/favicon.svg" width={size} height={size} alt="" />
}
function Brand() {
  return (
    <a className="brand" href="/#top">
      <Mark />
      Haku
    </a>
  )
}
function Links() {
  return links.map(([label, href]) => (
    <a key={label} href={href}>
      {label}
    </a>
  ))
}

function Menu() {
  const [open, setOpen] = useState(false)
  // A phone turned on its side has room for the links again, and no button to close the menu with.
  useEffect(() => {
    const wide = matchMedia('(min-width: 721px)'),
      close = () => setOpen(false)
    wide.addEventListener('change', close)
    return () => wide.removeEventListener('change', close)
  }, [])
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="menu-button" aria-label="Menu" render={<Button variant="ghost" size="icon" />}>
        <Icon icon={Menu01Icon} size={22} />
      </SheetTrigger>
      <SheetPopup side="top" className="menu" aria-label="Menu" showCloseButton={false}>
        <div className="menu-head w">
          <Brand />
          <SheetClose className="menu-button" aria-label="Close" render={<Button variant="ghost" size="icon" />}>
            <Icon icon={Cancel01Icon} size={22} />
          </SheetClose>
        </div>
        <nav className="w" onClick={() => setOpen(false)}>
          <Links />
          <a href={repo}>GitHub</a>
        </nav>
      </SheetPopup>
    </Sheet>
  )
}

export function Nav() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const look = () => setScrolled(scrollY > 12)
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [])
  return (
    <nav className="nav" data-scrolled={scrolled || undefined} aria-label="Main">
      <div className="w">
        <Brand />
        <span className="links">
          <Links />
        </span>
        <span className="right">
          <a className="gh" href={repo} aria-label="Haku on GitHub">
            <Icon icon={Github01Icon} size={20} />
          </a>
          <ButtonLink variant="jade" href="/#install">
            Install Haku
          </ButtonLink>
          <Menu />
        </span>
      </div>
    </nav>
  )
}

export function Footer() {
  return (
    <footer className="ruled">
      <div className="w">
        <Brand />
        <span className="links">
          <Links />
          <a href={repo}>GitHub</a>
        </span>
        <p>MIT license</p>
      </div>
    </footer>
  )
}

/** Goes back in the browser when the visitor came from the list, so they return to where they were in it. */
function back(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || document.referrer !== event.currentTarget.href) return
  event.preventDefault()
  history.back()
}
/** The link from a page back to the list it came from. */
export const Back = ({ href, children }: { href: string; children: string }) => (
  <a className="back" href={href} onClick={back}>
    <Icon icon={ArrowLeft01Icon} size={24} />
    {children}
  </a>
)

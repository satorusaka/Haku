import { useEffect, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { Add01Icon, Delete02Icon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons"
import tokens from "@haku/tokens/tokens.json"

import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import { KitComposites } from "@/routes/kit-composites"
import { KitPrimitives } from "@/routes/kit-primitives"
import { cn } from "@/lib/utils"
import { useTheme, type Theme } from "@/theme/theme"

/** Token name as written in Sketch ("Border/Control hover") → its CSS variable (--haku-border-control-hover). */
const cssVar = (name: string) => "--haku-" + name.toLowerCase().replace(/[/\s]+/g, "-")

const colorNames = Object.keys(tokens.color.dark)
const colorGroups = colorNames.reduce<Record<string, string[]>>((groups, name) => {
  const group = name.split("/")[0] ?? name
  ;(groups[group] ??= []).push(name)
  return groups
}, {})

// Literal class names so Tailwind generates them.
const typeClass: Record<string, string> = {
  "studio-display": "text-studio-display",
  "studio-title": "text-studio-title",
  "studio-heading": "text-studio-heading",
  "studio-subheading": "text-studio-subheading",
  "studio-body": "text-studio-body",
  "studio-body-strong": "text-studio-body-strong",
  "studio-small": "text-studio-small",
  "studio-caption": "text-studio-caption",
  "studio-label": "text-studio-label font-mono uppercase",
  "studio-code": "text-studio-code font-mono",
  "display-numeral-xl": "text-display-numeral-xl",
  "display-numeral-l": "text-display-numeral-l",
  "display-numeral-m": "text-display-numeral-m",
  "display-title": "text-display-title",
  "display-body": "text-display-body",
  "display-label": "text-display-label font-mono uppercase",
  "display-caption": "text-display-caption",
}

const studioType =Object.entries(tokens.typography).filter(([name]) => name.startsWith("studio-"))
const displayType = Object.entries(tokens.typography).filter(([name]) => name.startsWith("display-"))

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="border-t border-border-default py-10 first:border-t-0 first:pt-0">
      <h2 className="text-studio-label font-mono text-text-tertiary uppercase">{title}</h2>
      {description ? <p className="mt-1 max-w-prose text-text-secondary">{description}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  )
}

function Swatch({ name }: { name: string }) {
  const variable = cssVar(name)
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        className="size-9 shrink-0 rounded-md border border-border-default"
        style={{ background: `var(${variable})` }}
        aria-hidden
      />
      <span className="min-w-0">
        <span className="block truncate text-text-primary">{name}</span>
        <span className="block truncate font-mono text-studio-caption text-text-tertiary">{variable}</span>
      </span>
    </div>
  )
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const next: Theme = theme === "dark" ? "light" : "dark"
  return (
    <Button variant="secondary" size="m" onClick={() => setTheme(next)}>
      <Icon icon={theme === "dark" ? Sun03Icon : Moon02Icon} />
      Switch to {next} theme
    </Button>
  )
}

const buttonVariants = ["primary", "secondary", "ghost", "danger"] as const
const buttonSizes = ["m", "s"] as const

export default function Kit() {
  const { theme, setTheme } = useTheme()
  const [params] = useSearchParams()

  // ?theme=light|dark opens the kit in one theme for visual checks. It sets the starting theme
  // only, so the toggle still works afterwards.
  const requested = params.get("theme")
  useEffect(() => {
    if (requested === "light" || requested === "dark") setTheme(requested)
  }, [requested, setTheme])

  return (
    <div className="min-h-dvh bg-surface-canvas">
      <header className="sticky top-0 z-10 border-b border-border-default bg-surface-canvas">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <div className="min-w-0">
            <h1 className="truncate text-studio-subheading text-text-primary">Haku Studio kit</h1>
            <p className="truncate text-studio-small text-text-secondary">
              Tokens and themed primitives · {theme} theme
            </p>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-8">
        <Section title="Colour roles" description="Semantic tokens from Haku Theme · Dark and Light. Studio UI never uses display key colours.">
          <div className="grid gap-10">
            {Object.entries(colorGroups).map(([group, names]) => (
              <div key={group}>
                <h3 className="text-studio-body-strong text-text-primary">{group}</h3>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {names.map(name => <Swatch key={name} name={name} />)}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Text on surfaces" description="Text hierarchy on each Studio surface, for contrast review in both themes.">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(["canvas", "panel", "raised", "overlay", "inset", "sidebar"] as const).map(surface => (
              <div
                key={surface}
                className="rounded-lg border border-border-default p-4"
                style={{ background: `var(--haku-surface-${surface})` }}
              >
                <p className="font-mono text-studio-label text-text-tertiary uppercase">Surface/{surface}</p>
                <p className="mt-2 text-text-primary">Primary · Kitchen panel</p>
                <p className="text-text-secondary">Secondary · Last seen 3 h ago</p>
                <p className="text-text-tertiary">Tertiary · 800 × 480 · Landscape</p>
                <p className="text-text-disabled" data-kit-disabled-sample>Disabled · Not available</p>
                <p className="text-accent-text">Accent text · Learn more</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Type" description="Geist and Geist Mono. Studio styles, then the Display styles used by the shared renderer.">
          <div className="grid gap-4">
            {studioType.map(([name, style]) => (
              <div key={name} className="grid grid-cols-1 items-baseline gap-1 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <span className="font-mono text-studio-caption text-text-tertiary">
                  {name} · {style.fontSize}/{style.lineHeight} · {style.fontWeight}
                </span>
                <span
                  className={cn(typeClass[name], "truncate text-text-primary")}
                >
                  Kitchen panel · 800 × 480
                </span>
              </div>
            ))}
          </div>
          <div className="mt-10 grid gap-4">
            {displayType.map(([name, style]) => (
              <div key={name} className="grid grid-cols-1 items-baseline gap-1 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <span className="font-mono text-studio-caption text-text-tertiary">
                  {name} · {style.fontSize}/{style.lineHeight} · {style.fontWeight}
                </span>
                <span
                  className={cn(typeClass[name], "truncate text-text-primary")}
                >
                  {name.includes("numeral") ? "21.5" : "Living room"}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Radius" description="Badge 4, control 6, panel 10, dialog 14, editor bezel 16. Display tiles and wells scale with the display theme.">
          <div className="flex flex-wrap gap-6">
            {Object.entries(tokens.radius).map(([name, value]) => (
              <div key={name} className="grid justify-items-center gap-2">
                <span
                  className="size-16 border border-border-strong bg-surface-raised"
                  style={{ borderRadius: `var(--haku-radius-${name})` }}
                  aria-hidden
                />
                <span className="font-mono text-studio-caption text-text-secondary">
                  {name} · {value}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Spacing" description="4 px base.">
          <div className="grid gap-2">
            {tokens.spacing.scale.filter(step => step > 0).map(step => (
              <div key={step} className="flex items-center gap-4">
                <span className="w-10 font-mono text-studio-caption text-text-secondary">{step}</span>
                <span className="h-3 rounded-sm bg-accent-subtle" style={{ width: step }} aria-hidden />
              </div>
            ))}
          </div>
        </Section>

        <Section title="Focus" description="2 px gap in Surface/Canvas plus a 2 px Focus/Ring. Press Tab to see it; it never shows on pointer clicks.">
          <div className="flex flex-wrap items-center gap-6">
            <span className="inline-flex h-8 items-center rounded-md border border-border-strong px-3 shadow-focus">
              Outer ring
            </span>
            <span className="inline-flex h-8 items-center rounded-md border border-border-strong px-3 shadow-focus-inset">
              Inset ring
            </span>
          </div>
        </Section>

        <Section title="Motion" description="Provisional durations from the tokens. Final values are reported back to Sketch.">
          <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-2">
            {Object.entries(tokens.motion).map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-text-secondary">{name}</dt>
                <dd className="font-mono text-text-primary">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="Button" description="Primary, Secondary, Ghost and Danger × M (32) and S (28), with disabled and loading.">
          <div className="grid gap-6">
            {buttonSizes.map(size => (
              <div key={size} className="grid gap-3">
                {buttonVariants.map(variant => (
                  <div key={variant} className="flex flex-wrap items-center gap-3">
                    <span className="w-24 font-mono text-studio-label text-text-tertiary uppercase">
                      {variant} {size}
                    </span>
                    <Button variant={variant} size={size}>
                      <Icon icon={variant === "danger" ? Delete02Icon : Add01Icon} />
                      {variant === "danger" ? "Revoke pairing" : "New display"}
                    </Button>
                    <Button variant={variant} size={size} disabled>
                      <Icon icon={variant === "danger" ? Delete02Icon : Add01Icon} />
                      {variant === "danger" ? "Revoke pairing" : "New display"}
                    </Button>
                    <Button variant={variant} size={size} loading>
                      <Icon icon={variant === "danger" ? Delete02Icon : Add01Icon} />
                      {variant === "danger" ? "Revoke pairing" : "New display"}
                    </Button>
                    <Button
                      variant={variant}
                      size={size === "m" ? "icon-m" : "icon-s"}
                      aria-label={variant === "danger" ? "Revoke pairing" : "New display"}
                    >
                      <Icon icon={variant === "danger" ? Delete02Icon : Add01Icon} />
                    </Button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Section>
        <KitPrimitives />
        <KitComposites />
      </main>
    </div>
  )
}

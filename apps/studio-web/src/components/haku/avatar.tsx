import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"

/** One gradient: OKLCH hues for the lit side, the body and the deep side, and where the lit and deep sides sit (%). */
type Palette = { hues: [lit: number, body: number, deep: number]; lit: [x: number, y: number]; deep: [x: number, y: number] }

const palettes: Palette[] = [
  { hues: [40, 15, 350], lit: [75, 78], deep: [22, 19] },
  { hues: [345, 305, 278], lit: [75, 22], deep: [19, 78] },
  { hues: [225, 250, 272], lit: [25, 75], deep: [78, 22] },
  { hues: [160, 175, 235], lit: [28, 22], deep: [81, 81] },
  { hues: [68, 45, 25], lit: [47, 13], deep: [53, 94] },
  { hues: [230, 285, 330], lit: [13, 38], deep: [91, 66] },
  { hues: [195, 215, 265], lit: [72, 25], deep: [25, 85] },
  { hues: [15, 350, 315], lit: [25, 72], deep: [80, 25] },
  { hues: [300, 275, 255], lit: [28, 25], deep: [78, 80] },
  { hues: [130, 150, 195], lit: [70, 78], deep: [25, 20] },
]

/** The same username always gets the same gradient, whatever its case (FNV-1a). */
export function avatarPalette(username: string) {
  let hash = 0x811c9dc5
  for (const character of username.trim().toLowerCase()) hash = Math.imul(hash ^ character.codePointAt(0)!, 0x01000193) >>> 0
  return hash % palettes.length
}

/** The first letter or number of the username ("kai" → "K"). */
export function avatarLetter(username: string) {
  return username.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? "?"
}

const oklch = (lightness: number, chroma: number, hue: number, alpha = 1) => `oklch(${lightness} ${chroma} ${hue} / ${alpha})`

function surface({ hues: [lit, body, deep], lit: [lx, ly], deep: [dx, dy] }: Palette) {
  const shade = (alpha: number) => oklch(0.16, 0.07, deep, alpha)
  return {
    backgroundColor: oklch(0.52, 0.18, body),
    backgroundImage: [
      // Light from above, a little of it bounced back at the base, and shading toward the lower edge.
      "radial-gradient(48% 33% at 50% 5%, rgb(255 255 255 / 0.14), rgb(255 255 255 / 0))",
      `radial-gradient(42% 27% at 50% 103%, ${oklch(0.8, 0.14, lit, 0.16)}, ${oklch(0.8, 0.14, lit, 0)})`,
      `radial-gradient(66% 66% at 50% 37.5%, ${shade(0)} 52%, ${shade(0.34)})`,
      `radial-gradient(62% 62% at ${lx}% ${ly}%, ${oklch(0.575, 0.155, lit)}, ${oklch(0.575, 0.155, lit, 0)})`,
      `radial-gradient(72% 72% at ${dx}% ${dy}%, ${oklch(0.4, 0.175, deep)}, ${oklch(0.4, 0.175, deep, 0)})`,
    ].join(", "),
    textShadow: `0 0.05em 0.09em ${shade(0.45)}`,
    "--avatar-near": oklch(0.3, 0.08, deep, 0.18),
    "--avatar-far": oklch(0.45, 0.15, body, 0.16),
  } as CSSProperties
}

const base = "inline-flex shrink-0 select-none items-center justify-center rounded-full"

/** An account's avatar: its letter on its own gradient. Decorative, so show the name beside it or label the control. */
export function Avatar({ username, size = 32, disabled, className }: { username: string; size?: number; disabled?: boolean; className?: string }) {
  // Every measure below is in em, so the lighting scales with the avatar.
  return <span aria-hidden data-slot="avatar" style={{ ...surface(palettes[avatarPalette(username)]!), width: size, height: size, fontSize: size * 0.484 }}
    className={cn(base, "font-haku leading-none font-medium text-white",
      "shadow-[inset_0_0.04em_0.02em_-0.01em_rgb(255_255_255/0.38),inset_0_-0.03em_0.02em_-0.01em_rgb(255_255_255/0.12),0_0.04em_0.065em_var(--avatar-near),0_0.1em_0.23em_var(--avatar-far)]",
      "dark:shadow-[inset_0_0.04em_0.02em_-0.01em_rgb(255_255_255/0.38),inset_0_-0.03em_0.02em_-0.01em_rgb(255_255_255/0.12),0_0.05em_0.13em_rgb(0_0_0/0.5)]",
      disabled && "opacity-50 grayscale", className)}>{avatarLetter(username)}</span>
}

/** Holds an avatar's place for someone who hasn't joined yet. */
export function AvatarPlaceholder({ size = 32, className }: { size?: number; className?: string }) {
  return <span aria-hidden style={{ width: size, height: size }} className={cn(base, "border border-dashed border-haku-tertiary/60", className)} />
}

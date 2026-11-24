"""Generate tokens.json and tokens.css from a Sketch swatch export.

Usage: python3 docs/design/handoff/source/generate_tokens.py docs/design/handoff docs/design/handoff/source/sketch-swatches.json
"""
import json, re, sys

out_dir = sys.argv[1]
src = json.loads(open(sys.argv[2]).read())
dark, light = src["Haku Theme · Dark"], src["Haku Theme · Light"]
keys = {k.split(" · ")[1].lower(): v for k, v in src.items() if k.startswith("Haku Key")}

def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")

def css_hex(v):
    v = v.lower()
    return v[:7] if v.endswith("ff") else v

text = {
  "studio-display":   ["Geist", 32, 40, 400, 0, "none"],
  "studio-title":     ["Geist", 24, 32, 400, 0, "none"],
  "studio-heading":   ["Geist", 20, 28, 400, 0, "none"],
  "studio-subheading":["Geist", 16, 24, 400, 0, "none"],
  "studio-body":      ["Geist", 14, 20, 400, 0, "none"],
  "studio-body-strong":["Geist", 14, 20, 400, 0, "none"],
  "studio-small":     ["Geist", 13, 18, 400, 0, "none"],
  "studio-caption":   ["Geist", 12, 16, 400, 0, "none"],
  "studio-label":     ["Geist Mono", 12, 16, 400, 1.2, "uppercase"],
  "studio-code":      ["Geist Mono", 13, 20, 400, 0, "none"],
  "display-numeral-xl":["Geist Mono", 96, 100, 100, 0, "none"],
  "display-numeral-l": ["Geist Mono", 64, 68, 100, 0, "none"],
  "display-numeral-m": ["Geist Mono", 40, 44, 400, 0, "none"],
  "display-title":    ["Geist", 24, 30, 400, 0, "none"],
  "display-body":     ["Geist", 18, 24, 400, 0, "none"],
  "display-label":    ["Geist Mono", 14, 18, 400, 1.4, "uppercase"],
  "display-caption":  ["Geist Mono", 13, 18, 400, 0, "none"],
}
radius = {"badge": 4, "control": 6, "panel": 10, "dialog": 14, "bezel": 16,
          "tile-1row": 16, "tile-2row": 20, "well": 12}
spacing_base = 4
shadow = {
  "overlay": "0 16px 40px -8px #00000080, 0 2px 6px 0 #0000004d",
  "chassis": "inset 0 1px 0 0 #ffffff1a, 0 6px 14px -4px #00000059, 0 1px 2px 0 #00000033",
  "keycap": "inset 0 1px 0 0 #ffffff1f, inset 0 -3px 0 0 #00000040, 0 6px 14px -4px #00000059, 0 1px 2px 0 #00000033",
  "well": "inset 0 2px 6px 0 #000000b3",
  "focus": "0 0 0 2px var(--haku-surface-canvas), 0 0 0 4px var(--haku-focus-ring)",
}
motion = {"feedback": "150ms", "panel-in": "200ms", "panel-out": "140ms", "page-swipe": "280ms",
          "ease-out": "cubic-bezier(0.2, 0, 0, 1)"}

tokens = {
  "$description": "Haku design tokens exported from the Sketch libraries Haku Theme · Dark / Light, Haku Key · *, and Haku DS text styles. Generated; edit in Sketch and re-export.",
  "color": {"dark": {k: css_hex(v) for k, v in dark.items()},
            "light": {k: css_hex(v) for k, v in light.items()},
            "key": {name: {k: css_hex(v) for k, v in vals.items()} for name, vals in keys.items()}},
  "typography": {k: {"fontFamily": v[0], "fontSize": v[1], "lineHeight": v[2], "fontWeight": v[3],
                     "letterSpacing": v[4], "textTransform": v[5]} for k, v in text.items()},
  "radius": radius, "spacing": {"base": spacing_base, "scale": [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64]},
  "shadow": shadow, "motion": motion,
}
open(f"{out_dir}/tokens.json", "w").write(json.dumps(tokens, indent=2, ensure_ascii=False) + "\n")

def block(sel, vals):
    lines = [f"{sel} {{"]
    for k, v in vals.items():
        lines.append(f"  --haku-{slug(k)}: {css_hex(v)};")
    lines.append("}")
    return "\n".join(lines)

shadcn = {
  "background": "surface-canvas", "foreground": "text-primary",
  "card": "surface-panel", "card-foreground": "text-primary",
  "popover": "surface-overlay", "popover-foreground": "text-primary",
  "primary": "accent-solid", "primary-foreground": "text-on-accent",
  "secondary": "surface-raised", "secondary-foreground": "text-primary",
  "muted": "surface-raised", "muted-foreground": "text-secondary",
  "accent": "state-hover", "accent-foreground": "text-primary",
  "destructive": "status-danger", "destructive-foreground": "text-on-accent",
  "border": "border-default", "input": "border-control", "ring": "focus-ring",
  "sidebar": "surface-sidebar", "sidebar-foreground": "text-secondary",
  "sidebar-primary": "accent-solid", "sidebar-primary-foreground": "text-on-accent",
  "sidebar-accent": "state-selected", "sidebar-accent-foreground": "text-primary",
  "sidebar-border": "border-subtle", "sidebar-ring": "focus-ring",
}
css = ["/* Generated from docs/design/handoff/tokens.json. Do not edit by hand. */", ""]
css.append("/* Haku semantic tokens. Dark is the default theme. */")
css.append(block(":root,\n[data-theme=\"dark\"]", dark))
css.append("")
css.append(block("[data-theme=\"light\"]", light))
css.append("")
css.append("/* Display key colour (LED accent). Cyan is the default; set data-key on the display root. */")
css.append(block(":root,\n[data-key=\"cyan\"]", keys["cyan"]))
for name, vals in keys.items():
    if name != "cyan":
        css.append(block(f"[data-key=\"{name}\"]", vals))
css.append("")
css.append("/* Radius, spacing, motion, shadow */")
css.append(":root {")
for k, v in radius.items():
    css.append(f"  --haku-radius-{k}: {v}px;")
for k, v in motion.items():
    css.append(f"  --haku-motion-{k}: {v};")
for k, v in shadow.items():
    css.append(f"  --haku-shadow-{k}: {v};")
css.append("  --haku-font-sans: \"Geist\", ui-sans-serif, system-ui, sans-serif;")
css.append("  --haku-font-mono: \"Geist Mono\", ui-monospace, monospace;")
css.append("}")
css.append("")
css.append("/* shadcn/ui roles mapped onto Haku tokens (Studio only). */")
css.append(":root {")
for role, tok in shadcn.items():
    css.append(f"  --{role}: var(--haku-{tok});")
css.append("  --radius: 6px; /* controls; panels use --haku-radius-panel */")
css.append("}")
css.append("")
css.append("/* Tailwind v4: expose tokens as utilities (bg-canvas, text-secondary, border-default, rounded-panel...). */")
css.append("@theme inline {")
for k in dark:
    s = slug(k)
    css.append(f"  --color-{s}: var(--haku-{s});")
for k in keys["cyan"]:
    s = slug(k)
    css.append(f"  --color-{s}: var(--haku-{s});")
for role in shadcn:
    css.append(f"  --color-{role}: var(--{role});")
for k in radius:
    css.append(f"  --radius-{k}: var(--haku-radius-{k});")
css.append("  --font-sans: var(--haku-font-sans);")
css.append("  --font-mono: var(--haku-font-mono);")
for k, v in text.items():
    css.append(f"  --text-{k}: {v[1]}px;")
    css.append(f"  --text-{k}--line-height: {v[2]}px;")
    if v[4]:
        css.append(f"  --text-{k}--letter-spacing: {v[4]}px;")
    if v[3] != 400:
        css.append(f"  --text-{k}--font-weight: {v[3]};")
css.append("}")
open(f"{out_dir}/tokens.css", "w").write("\n".join(css) + "\n")
print("ok", len(dark), len(light), list(keys))

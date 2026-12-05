// The More drawer (HAK-143, ADR-039): a system-drawn panel over the dimmed page, centred, for the settings that don't
// fit on the tile. The widget declares its rows as data; Base UI's Dialog supplies the modal mechanics (focus, Escape,
// outside press, scroll lock) and the look is Haku's own. Changes go out as they're made: there is no Done.
import { Dialog } from '@base-ui/react/dialog'
import type { CSSProperties } from 'react'
import { DrawerRows, type VisibleSection } from './drawer-rows.tsx'
import { namedIcons } from './icons.ts'
import { Icon } from './primitives.tsx'
import { referenceCellPitch } from './style.ts'
import { StyledSurface } from './surface.tsx'
import type { Context } from './widget.tsx'

/** The drawer's width at 100% zoom; it scales with the page zoom and never comes closer than 15 px to the screen's sides. */
export const drawerWidth = 462

export function MoreDrawer({ title, sections, context, open, onOpenChange }: {
  title: string; sections: VisibleSection[]; context: Context; open: boolean; onOpenChange: (open: boolean) => void
}) {
  const zoom = context.style.cellPitch / referenceCellPitch
  const size = { '--hd2-drawer-width': `min(${drawerWidth * zoom}px, 100vw - 30px)` } as CSSProperties
  return <Dialog.Root open={open} onOpenChange={next => onOpenChange(next)}>
    <Dialog.Portal>
      {/* The portal leaves the page's surface, so the drawer carries the display's style with it. */}
      <StyledSurface style={context.style} className="hd2-drawer-layer">
        <Dialog.Backdrop className="hd2-drawer-dim" />
        <Dialog.Popup className="hd2-drawer" style={size}>
          <header className="hd2-drawer-header">
            <Dialog.Title className="hd2-drawer-title">{title}</Dialog.Title>
            <Dialog.Close className="hd2-drawer-key" aria-label="Close"><Icon data={namedIcons.cancel} /></Dialog.Close>
          </header>
          <div className="hd2-drawer-body">
            <DrawerRows sections={sections} context={context} onOpen={() => {}} />
          </div>
        </Dialog.Popup>
      </StyledSurface>
    </Dialog.Portal>
  </Dialog.Root>
}


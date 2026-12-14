import { useRef, useState, type ReactNode } from 'react'
import { NamedIconSvg } from '../v2/haku-icon.tsx'
import { namedIcons } from '../v2/icons.ts'

/** Keep secondary controls out of the tile's measured tree and native tab order until opened. */
export function Disclosure({label,active,children}:{label:string;active:boolean;children:ReactNode}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open,setOpen] = useState(false)
  return <>
    <button type="button" className="hv3-control hv3-disclosure" data-plain="true" aria-label={label}
      aria-haspopup="dialog" disabled={!active} onClick={()=>{
        dialog.current?.showModal()
        setOpen(true)
      }}>
      <NamedIconSvg width="calc(24 * var(--u))" height="calc(24 * var(--u))" paths={namedIcons['more-horizontal'].regular}/>
    </button>
    <dialog className="hv3-dialog" ref={dialog} aria-label={label} onClose={event=>{
      // The native close event is queued. Ignore it if the user reopened the dialog
      // before that event ran, or it would clear the newly opened contents.
      if (!event.currentTarget.open) setOpen(false)
    }}>
      {open && <>
        <header><strong>{label}</strong><button type="button" onClick={()=>dialog.current?.close()}>Close</button></header>
        <div className="hv3-column">{children}</div>
      </>}
    </dialog>
  </>
}

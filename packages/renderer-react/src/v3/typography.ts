import type { CSSProperties } from 'react'
import type { V3Typography } from '@haku/contracts/v3'

export function typeAttributes(font?:V3Typography) {
  return {
    'data-family':font?.family, 'data-weight':font?.weight,
    'data-leading':font?.leading, 'data-tracking':font?.tracking,
    'data-case':font?.transform, 'data-sized':font?.size!==undefined || undefined,
    style:font?.size===undefined ? undefined : {'--hv3-type-size':font.size} as CSSProperties,
  }
}

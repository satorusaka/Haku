import { HakuIcon, type ChromeIconName } from '@haku/renderer-react'
import type { ComponentProps } from 'react'

function icon(name: ChromeIconName) {
  return function DisplayIcon(props: Omit<ComponentProps<typeof HakuIcon>, 'name'>) {
    return <HakuIcon name={name} width={24} height={24} {...props} />
  }
}

export const ChevronDownIcon = icon('chevron-down')
export const ChevronUpIcon = icon('chevron-up')
export const ChevronsUpDownIcon = icon('unfold-more')
export const CheckIcon = icon('check-small')
export const SpinnerIcon = icon('progress-activity')

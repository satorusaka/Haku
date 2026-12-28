// The key colours the site offers: Haku's own, then Studio's.
import { keyColors } from '@/features/displays/display-settings'

export const swatches = [{ name: 'Haku', hex: '#4cd2ab' }, ...keyColors.map(({ name, hex }) => ({ name, hex }))]

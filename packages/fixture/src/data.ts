import { builtinLight } from '@haku/contracts'
import display from './display.json' with { type: 'json' }

export const displayFixture = { ...display, definitions: [builtinLight] }

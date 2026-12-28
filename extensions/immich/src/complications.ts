import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { library as capability } from './capability.ts'

const library = input('library', capability.name)
const field = (key: string) => library.field(key)
const months = { needs: null, owner: 'Sam', videos: 3127, albums: 86, people: 41, month: 214, year: 4870, early: [], late: [], usedShare: 61 }
const sample = { library: { ...months, photos: 48213, free: 1.4, freeUnit: 'TB' } }

const photos = defineComplication({
  key: 'haku.immich.photos', release: '1.0.0', title: 'Photos', shape: 'inline', inputs: [library],
  content: {
    icon: 'photo_library', text: concat(fmt.number(field('photos')), ' photos'), label: 'Immich',
    spoken: concat(fmt.number(field('photos')), ' photos in Immich'), short: 'Photos',
  },
  preview: { reports: sample },
})

const freeStorage = defineComplication({
  key: 'haku.immich.free-storage', release: '1.0.0', title: 'Free storage', shape: 'inline', inputs: [library],
  content: {
    icon: 'hard_drive', text: concat(fmt.number(field('free'), 1), ' ', field('freeUnit'), ' free'), label: 'Immich',
    spoken: concat(fmt.number(field('free'), 1), ' ', field('freeUnit'), ' free for photos'), short: 'Storage',
  },
  preview: { reports: sample },
})

export const complications = [photos, freeStorage]

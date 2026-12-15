// The production measurement worker: no image assets, so artwork measures as its fallback.
import { installMeasurement } from './install.jsx'

installMeasurement(() => undefined)

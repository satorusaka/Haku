import { assetSource } from '../../../../packages/browser/src/v3/dev-assets.ts'
import { installMeasurement } from '../../v3-measurement/install.jsx'

// The lab resolves its small raster fixture so artwork measures as it displays.
installMeasurement(assetSource)

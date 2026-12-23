import { assetSource } from '../../../../packages/browser/src/widgets/dev-assets.ts'
import { installMeasurement } from './measurement-install.jsx'

// The lab resolves its small raster fixture so artwork measures as it displays.
installMeasurement(assetSource)

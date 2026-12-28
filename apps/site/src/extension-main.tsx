import { ExtensionPage } from './extensions-page'
import { draw, given } from './mount'

draw(<ExtensionPage from={given()} />)

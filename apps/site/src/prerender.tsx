// The page as HTML, for the first paint, search engines and readers without JavaScript. Widgets need a measured box, so
// their places are empty until the page runs.
import { renderToString } from 'react-dom/server'
import { Site } from './site'

export const html = () => renderToString(<Site />)

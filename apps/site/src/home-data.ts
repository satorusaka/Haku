// The widgets the home page shows. Import it before anything that draws them.
import data from './generated/home.json'
import { addWidgets } from './haku'

addWidgets(data)

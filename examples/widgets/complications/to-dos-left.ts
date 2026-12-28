import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { moment, tasks } from './samples.ts'

// How many tasks are open, over one or more lists.
const lists = input('lists', 'tasks.list.v1', { multiple: { combine: { open: 'sum' } } })
const open = fmt.number(lists.all('open'))

export default defineComplication({
  key: 'haku.to-dos-left', release: '1.0.0', title: 'To-dos left', shape: 'inline', inputs: [lists],
  content: { icon: 'checklist', text: open, label: 'To-dos', spoken: concat(open, fmt.when([{ field: lists.all('open'), equals: 1 }], ' to-do', ' to-dos'), ' left'), short: 'To-dos' },
  preview: { ...moment, reports: { lists: tasks } },
})

import { clock, concat, defineComplication, fmt, input, pick } from 'haku-sdk/widgets'
import { moment, tasks } from './samples.ts'

// The open task due first, after its day: "Today Water the plants".
const lists = input('lists', 'tasks.list.v1', { multiple: { combine: { items: { by: ['due'] } } } })
const next = pick('next', lists.all('items'), item => [{ field: item.done!, equals: false }, { field: item.due!, present: true }])
const { due, title } = next.item
const any = [{ field: next.count, above: 0 }]
const day = fmt.when([{ field: due!, before: clock.today }], 'Overdue', fmt.when([{ field: due!, days: 1 }], 'Today',
  fmt.when([{ field: due!, days: 7 }], fmt.weekday(due!), concat(fmt.day(due!), ' ', fmt.month(due!)))))

export default defineComplication({
  key: 'haku.next-to-do', release: '1.0.0', title: 'Next to-do due', shape: 'inline', inputs: [lists], picks: [next],
  content: {
    icon: 'task_alt', text: fmt.when(any, title!, 'Nothing due'), label: fmt.when(any, day),
    spoken: fmt.when(any, concat(title!, ', due: ', day), 'Nothing due'), short: 'To-dos',
  },
  preview: { ...moment, reports: { lists: tasks } },
})

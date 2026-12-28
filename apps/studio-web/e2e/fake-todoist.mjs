// A Todoist account for a rehearsal, with the API token "todoist-rehearsal": two projects, a few tasks due today and one
// that repeats every day.
import { daily, fakeTodoist, project, task } from '../../../extensions/todoist/test/fake-todoist.ts'

const day = days => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const due = date => ({ date, is_recurring: false })

export const todoistToken = 'todoist-rehearsal'
export const todoist = fakeTodoist({
  token: todoistToken,
  projects: [project('inbox', 'Inbox', { inbox_project: true }), project('home', 'Home', { child_order: 1 }), project('groceries', 'Groceries', { child_order: 2 })],
  tasks: [
    task('call', 'inbox', 'Call the dentist about moving the Thursday appointment', { due: due(`${day(0)}T10:30:00`) }),
    task('plants', 'home', 'Water the balcony plants', { due: daily(day(0)) }),
    task('bins', 'home', 'Take out the **recycling**', { child_order: 1, due: due(`${day(0)}T20:00:00`) }),
    task('ferry', 'home', 'Book the [ferry](https://ferry.example.com)', { child_order: 2, due: due(day(-1)) }),
    task('books', 'home', 'Renew the library books', { child_order: 3, due: due(day(3)) }),
    ...['Oat milk', 'Eggs', 'Spinach', 'Lemons', 'Sourdough', 'Coffee beans'].map((name, index) => task(`food${index}`, 'groceries', name, { child_order: index })),
  ],
})

/** Answers for api.todoist.com, and undefined for anywhere else. */
export async function answerTodoist({ url, method = 'GET', headers = {}, body }) {
  const answer = todoist.respond({ url: new URL(url), method, headers: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])), body: body?.toString() })
  return answer && { status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) }
}

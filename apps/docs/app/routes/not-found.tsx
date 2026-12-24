import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { DefaultNotFound } from 'fumadocs-ui/layouts/home/not-found'
import { baseOptions } from '../layout.tsx'

export const meta = () => [{ title: 'Page not found · Haku' }]

// No header: the host serves this page without scripts, so search and the theme switch would do nothing.
export default function NotFound() {
  return <HomeLayout {...baseOptions()} nav={{ enabled: false }}><DefaultNotFound /></HomeLayout>
}

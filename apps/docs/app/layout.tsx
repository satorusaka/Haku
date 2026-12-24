import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { repository, siteName } from './site.ts'

export const baseOptions = (): BaseLayoutProps => ({ nav: { title: siteName }, githubUrl: repository })

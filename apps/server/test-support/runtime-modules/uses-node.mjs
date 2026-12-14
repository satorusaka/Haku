import { readFileSync } from 'node:fs'
export const catalog = () => readFileSync('/etc/passwd', 'utf8')

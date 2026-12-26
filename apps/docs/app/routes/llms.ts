import { serveText } from '../source.ts'

export const loader = async ({ request }: { request: Request }) => (await serveText(new URL(request.url).pathname))!

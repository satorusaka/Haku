import { docsLlms } from '../source.ts'

export const loader = async ({ request }: { request: Request }) => (await docsLlms.serve(new URL(request.url).pathname))!

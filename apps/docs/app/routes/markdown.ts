import { serveText } from '../source.ts'

export const loader = async ({ params }: { params: { '*'?: string } }) => await serveText(`/${params['*']}`) ?? new Response(null, { status: 404 })

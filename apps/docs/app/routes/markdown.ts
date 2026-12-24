import { docsLlms } from '../source.ts'

export const loader = async ({ params }: { params: { '*'?: string } }) => await docsLlms.serve(`/${params['*']}`) ?? new Response(null, { status: 404 })

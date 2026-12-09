import type { APIRoute } from 'astro'
import { archive } from '../../../lib/skill.ts'

export const GET: APIRoute = async () =>
  new Response(await archive, { headers: { 'Content-Type': 'application/gzip' } })

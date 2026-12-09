import type { APIRoute } from 'astro'
import { archive, description, name } from '../../../lib/skill.ts'

export const GET: APIRoute = async () => {
  const hash = await crypto.subtle.digest('SHA-256', await archive)
  const hex = Buffer.from(hash).toString('hex')
  return Response.json({
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name,
        type: 'archive',
        description,
        url: `/.well-known/agent-skills/${name}.tar.gz`,
        digest: `sha256:${hex}`,
      },
    ],
  })
}

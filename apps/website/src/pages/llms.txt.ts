import type { APIRoute } from 'astro'
import { getCollection } from 'astro:content'
import { description, name } from '../lib/skill.ts'

// Generate from the agent skill so llms.txt and the skills CLI serve the same files.
export const GET: APIRoute = async ({ site }) => {
  const at = (path: string) => new URL(`/.well-known/agent-skills/${name}/${path}`, site).href
  const references = await getCollection('docs', (entry) =>
    entry.filePath?.startsWith(`../../skills/${name}/`),
  )
  const links = references
    .map(({ filePath, data }) => ({
      path: filePath?.replace(`../../skills/${name}/`, '') ?? '',
      data,
    }))
    .toSorted((a, b) => a.path.localeCompare(b.path))
    .map(({ path, data }) => `- [${data.title}](${at(path)}): ${data.description}`)
  const body = [
    `# ${name}`,
    `> ${description}`,
    `Install it as an agent skill with \`pnpx skills add ${site?.host}\`, or read it here.`,
    `## Skill`,
    [
      `- [SKILL.md](${at('SKILL.md')}): which guide to read for a task, the capture calls and the rules.`,
      ...links,
    ].join('\n'),
  ]
  return new Response(`${body.join('\n\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

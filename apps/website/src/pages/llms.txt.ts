import type { APIRoute } from 'astro'
import { description, files, name } from '../lib/skill.ts'

// Generate from the agent skill so llms.txt and the skills CLI serve the same files.
export const GET: APIRoute = async ({ site }) => {
  const at = (path: string) => new URL(`/.well-known/agent-skills/${name}/${path}`, site).href
  const links = files
    .filter((file) => file.name.startsWith('references/'))
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(({ name: path, data }) => {
      const title = /^title: (.+)$/m.exec(data)?.[1] ?? path
      const summary = /^description: (.+)$/m.exec(data)?.[1] ?? ''
      return `- [${title}](${at(path)}): ${summary}`
    })
  const body = [
    `# ${name}`,
    `> ${description}`,
    `Install it as an agent skill with \`pnpx skills add ${site?.host}\`, or read it here.`,
    `## Skill`,
    [
      `- [SKILL.md](${at('SKILL.md')}): Set up React and Vite, capture Plates and verify the result.`,
      ...links,
    ].join('\n'),
    `## Documentation`,
    `- [Getting started](${new URL('/guides/getting-started/', site)})\n- [Glossary](${new URL('/glossary/', site)})`,
  ]
  return new Response(`${body.join('\n\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

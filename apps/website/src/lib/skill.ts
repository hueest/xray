import { createTarGzip } from 'nanotar'

const ROOT = '../../../../skills/xray/'

/** Agent skill markdown files keyed by their relative path inside the skill folder. */
export const files = Object.entries(
  import.meta.glob<string>('../../../../skills/xray/**/*.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).map(([path, text]) => ({ name: path.replace(ROOT, ''), data: text }))

const skill = files.find((file) => file.name === 'SKILL.md')?.data ?? ''

export const name = /^name: (.+)$/m.exec(skill)?.[1] ?? ''
export const description = /^description: (.+)$/m.exec(skill)?.[1] ?? ''

// Pin mtime to 0 for deterministic archive digests, and copy into Uint8Array<ArrayBuffer> for Response and Web Crypto.
export const archive = createTarGzip(files, { attrs: { mtime: 0 } }).then(
  (bytes) => new Uint8Array(bytes),
)

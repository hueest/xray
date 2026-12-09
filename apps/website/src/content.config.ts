import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { docsSchema } from '@astrojs/starlight/schema'

const DOCS = 'apps/website/src/content/docs/'
const SKILL = 'skills/xray/references/'

// Share one copy of guides and glossary with the agent skill; use one glob because separate loaders drop each other's entries.
export const collections = {
  docs: defineCollection({
    loader: glob({
      base: '../..',
      pattern: [`${DOCS}**/[^_]*.{md,mdx}`, `${SKILL}**/*.md`],
      generateId: ({ entry }) =>
        entry
          .replace(DOCS, '')
          .replace(SKILL, '')
          .replace(/\.mdx?$/, '')
          .toLowerCase(),
    }),
    schema: docsSchema(),
  }),
}

import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { docsSchema } from '@astrojs/starlight/schema'

const DOCS = 'apps/website/src/content/docs/'
const SKILL = 'skills/xray/references/'

// One glob prevents separate loaders from dropping entries; match only guides/ so agent-only references stay unindexed.
export const collections = {
  docs: defineCollection({
    loader: glob({
      base: '../..',
      pattern: [`${DOCS}**/[^_]*.{md,mdx}`, `${SKILL}guides/*.md`],
      generateId: ({ entry, data }) =>
        typeof data.slug === 'string'
          ? data.slug
          : entry
              .replace(DOCS, '')
              .replace(SKILL, '')
              .replace(/\.mdx?$/, '')
              .toLowerCase(),
    }),
    schema: docsSchema(),
  }),
}

// @ts-check
import { defineConfig, fontProviders } from 'astro/config'
import starlight from '@astrojs/starlight'
import { satteri } from '@astrojs/markdown-satteri'
import mermaid from 'astro-mermaid'
import starlightTypeDoc, {
  createStarlightTypeDocPlugin,
  typeDocSidebarGroup,
} from 'starlight-typedoc'
import { GITHUB } from './src/lib/site.ts'

const [coreTypeDoc, coreTypeDocSidebarGroup] = createStarlightTypeDocPlugin()
const [presetsTypeDoc, presetsTypeDocSidebarGroup] = createStarlightTypeDocPlugin()
const [reactTypeDoc, reactTypeDocSidebarGroup] = createStarlightTypeDocPlugin()
const [virtualTypeDoc, virtualTypeDocSidebarGroup] = createStarlightTypeDocPlugin()

export default defineConfig({
  site: 'https://xray-js.dev',
  markdown: {
    processor: satteri({
      mdastPlugins: [
        // Skill guides use relative .md links for disk traversal; rewrite them to site page URLs.
        {
          name: 'skill-links',
          link(node, ctx) {
            const at = ctx.fileURL?.pathname.split('/skills/xray/references/')[1]
            if (!at || !/^[\w.-]+(\/[\w.-]+)*\.md(#|$)/.test(node.url)) return
            const url = new URL(node.url, `https://site/${at}`)
            ctx.setField(node, 'url', url.pathname.replace(/\.md$/, '/') + url.hash)
          },
        },
      ],
    }),
  },
  // Self-host fonts with metric-matched fallbacks to avoid layout shift on swap; rendered via Head.astro.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Bricolage Grotesque',
      cssVariable: '--xrw-font-display',
      weights: ['200 800'],
      styles: ['normal'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Public Sans',
      cssVariable: '--xrw-font-body',
      weights: ['100 900'],
      styles: ['normal', 'italic'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'JetBrains Mono',
      cssVariable: '--xrw-font-mono',
      weights: ['100 800'],
      styles: ['normal'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
  ],
  integrations: [
    // Run before starlight so mermaid claims fenced diagrams ahead of expressive-code.
    // Widen wrappingWidth from mermaid 12's narrow default so flowchart labels stay readable.
    mermaid({ autoTheme: true, mermaidConfig: { flowchart: { wrappingWidth: 240 } } }),
    starlight({
      title: 'xray',
      social: [{ icon: 'github', label: 'GitHub', href: GITHUB }],
      customCss: ['./src/styles/theme.css'],
      plugins: [
        starlightTypeDoc({
          entryPoints: ['../../packages/xray/src/index.ts'],
          tsconfig: '../../packages/xray/tsconfig.json',
          output: 'reference/api/xray',
          sidebar: { label: '@hueest/xray' },
          typeDoc: { name: '@hueest/xray', readme: 'none' },
        }),
        coreTypeDoc({
          entryPoints: ['../../packages/xray/src/core.ts'],
          tsconfig: '../../packages/xray/tsconfig.json',
          output: 'reference/api/core',
          sidebar: { label: '@hueest/xray/core' },
          typeDoc: { name: '@hueest/xray/core', readme: 'none' },
        }),
        presetsTypeDoc({
          entryPoints: ['../../packages/xray/src/presets.ts'],
          tsconfig: '../../packages/xray/tsconfig.json',
          output: 'reference/api/presets',
          sidebar: { label: '@hueest/xray/presets' },
          typeDoc: { name: '@hueest/xray/presets', readme: 'none' },
        }),
        reactTypeDoc({
          entryPoints: ['../../packages/xray/src/react.tsx'],
          tsconfig: '../../packages/xray/tsconfig.json',
          output: 'reference/api/react',
          sidebar: { label: '@hueest/xray/react' },
          typeDoc: { name: '@hueest/xray/react', readme: 'none' },
        }),
        virtualTypeDoc({
          entryPoints: ['../../packages/xray/virtual.d.ts'],
          tsconfig: '../../packages/xray/tsconfig.json',
          output: 'reference/api/virtual',
          sidebar: { label: '@hueest/xray/virtual' },
          typeDoc: { name: '@hueest/xray/virtual', readme: 'none' },
        }),
      ],
      expressiveCode: {
        // Pin a single dark theme so the root light-mode invert flips code blocks consistently.
        // Leave `useStarlightUiThemeColors` off to avoid hashed CSS mismatches with a single theme.
        themes: ['github-dark'],
        styleOverrides: {
          borderRadius: 'var(--xrw-radius-md)',
          // Remap diff markers onto the site palette tokens so they invert cleanly in light mode.
          textMarkers: {
            markBackground: 'color-mix(in oklab, var(--xrw-accent), transparent 90%)',
            markBorderColor: 'color-mix(in oklab, var(--xrw-accent), transparent 55%)',
            insBackground: 'color-mix(in oklab, var(--xrw-bone), transparent 91%)',
            insBorderColor: 'color-mix(in oklab, var(--xrw-accent), transparent 45%)',
            insDiffIndicatorColor: 'var(--xrw-accent)',
            delBackground: 'color-mix(in oklab, var(--xrw-crimson), transparent 88%)',
            delBorderColor: 'color-mix(in oklab, var(--xrw-crimson), transparent 45%)',
            delDiffIndicatorColor: 'var(--xrw-crimson)',
          },
        },
      },
      components: {
        Head: './src/components/Head.astro',
        Footer: './src/components/Footer.astro',
        SiteTitle: './src/components/SiteTitle.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
        Hero: './src/components/Hero.astro',
        Header: './src/components/Header.astro',
      },
      sidebar: [
        {
          label: 'Guides',
          items: [
            { label: 'Getting started', slug: 'guides/getting-started' },
            { label: 'Agentic use', slug: 'guides/agents' },
            { label: 'The HUD & Light Box', slug: 'guides/hud-light-box' },
            { label: 'The Sweep', slug: 'guides/sweep' },
            { label: 'Skeleton placement', slug: 'guides/placement' },
            { label: 'Responsive layouts', slug: 'guides/responsive-views' },
            { label: 'Nested skeletons', slug: 'guides/nested-skeletons' },
            { label: 'Capture options', slug: 'guides/capture-customization' },
            { label: 'Fixtures', slug: 'guides/fixtures' },
            { label: 'Timing & motion', slug: 'guides/display-timing' },
            { label: 'Theming', slug: 'guides/theming' },
            { label: 'Accessibility', slug: 'guides/accessibility' },
            { label: 'The core API', slug: 'guides/core' },
          ],
        },
        {
          label: 'API Reference',
          items: [
            typeDocSidebarGroup,
            coreTypeDocSidebarGroup,
            presetsTypeDocSidebarGroup,
            reactTypeDocSidebarGroup,
            virtualTypeDocSidebarGroup,
          ],
        },
        {
          // Sidebar grouping only; keep slugs at the root so short URLs stay intact.
          label: 'Project',
          items: [
            { label: 'Architecture', slug: 'architecture' },
            { label: 'Glossary', slug: 'glossary' },
            { label: 'Roadmap', slug: 'roadmap' },
            { label: 'Status', slug: 'status' },
          ],
        },
      ],
    }),
  ],
})

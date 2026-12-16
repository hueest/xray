import { experimental_getFontFileURL, fontData } from 'astro:assets'
import { getCollection } from 'astro:content'
import type { APIRoute } from 'astro'
import { Renderer, type Node } from '@takumi-rs/core'
import { wordmark } from '../../../../../assets/marks.ts'
import logo from '../../assets/logo.svg?raw'
import { DESCRIPTION } from '../../lib/site.ts'

/** List the homepage and doc pages that build static social preview images. */
export async function getStaticPaths() {
  const docs = await getCollection('docs', ({ id }) => id !== '404')
  return [
    { params: { slug: 'xray' } },
    ...docs.map(({ id, data }) => ({ params: { slug: id }, props: { title: data.title } })),
  ]
}

const renderer = new Renderer()
const compact = Buffer.from(wordmark)
// Takumi applies the SVG's light-theme inversion filter even on dark film.
const hero = Buffer.from(logo.replace('<svg ', '<svg style="filter:none" '))

function font(name: 'mono' | 'display', url: URL) {
  const path = fontData[`--xrw-font-${name}`][0].src[0].url
  return {
    name,
    async data() {
      const response = await fetch(experimental_getFontFileURL(path, url))
      if (!response.ok) throw new Error(`Could not load ${name}: ${response.status}`)
      return response.arrayBuffer()
    },
  }
}

/** Render the JPEG social preview card for the homepage or a doc page. */
export const GET: APIRoute<{ title?: string }> = async ({ params, props, url }) => {
  const { title } = props
  let children: Node[]
  if (title) {
    const [group, , entry] = params.slug!.split('/')
    const section =
      group === 'reference' ? `API / ${entry}` : group === 'guides' ? 'Guides' : 'Project'
    children = [
      {
        type: 'image',
        src: compact,
        style: { position: 'absolute', left: 96, top: 180, width: 156.8, height: 70 },
      },
      {
        type: 'text',
        text: `/ ${section}`,
        style: { position: 'absolute', left: 282, top: 197, fontSize: 38, color: '#91b1c9' },
      },
      {
        type: 'text',
        text: title,
        style: {
          position: 'absolute',
          left: 96,
          bottom: 218,
          width: 1080,
          fontFamily: 'display',
          fontSize: 122,
          fontWeight: 800,
          whiteSpace: 'nowrap',
          textFit: 'shrink',
        },
      },
    ]
  } else {
    children = [
      {
        type: 'image',
        src: hero,
        style: { position: 'absolute', left: 164, top: 48, width: 952, height: 420 },
      },
      {
        type: 'text',
        text: DESCRIPTION,
        style: {
          position: 'absolute',
          top: 486,
          left: 100,
          width: 1080,
          textAlign: 'center',
          fontSize: 36,
          lineHeight: 1.25,
        },
      },
    ]
  }
  const image = await renderer.render(
    {
      type: 'container',
      style: {
        width: 1280,
        height: 640,
        fontFamily: 'mono',
        lineHeight: 1,
        color: '#d2e7f4',
        backgroundImage: 'radial-gradient(ellipse 65% 65% at center, #101c29, #05080e)',
      },
      children,
    },
    {
      width: 1280,
      height: 640,
      format: 'jpeg',
      quality: 95,
      fonts: [font('mono', url), font('display', url)],
    },
  )
  return new Response(image, { headers: { 'Content-Type': 'image/jpeg' } })
}

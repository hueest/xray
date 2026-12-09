import type { APIRoute, GetStaticPaths } from 'astro'
import { files } from '../../../../lib/skill.ts'

export const getStaticPaths = (() =>
  files.map(({ name, data }) => ({
    params: { path: name },
    props: { data },
  }))) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) =>
  new Response(props.data, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })

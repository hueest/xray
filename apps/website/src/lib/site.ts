import xray from '../../../../packages/xray/package.json' with { type: 'json' }

/** Short product description shared by homepage metadata and the default social preview. */
export const DESCRIPTION = xray.description
/** Canonical GitHub repository URL shared across navigation and hero links. */
export const GITHUB = 'https://github.com/hueest/xray'
/** Published npm package page URL. */
export const NPM = 'https://www.npmjs.com/package/@hueest/xray'
/** Default package install command displayed in the hero copy chip. */
export const INSTALL = 'pnpm add @hueest/xray'
/** Site-root path to the machine-readable llms.txt index built from the agent skill. */
export const LLMS_TXT = '/llms.txt'

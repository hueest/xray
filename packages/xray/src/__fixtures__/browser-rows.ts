export const svg = (width: number, height: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#8ac"/></svg>`)}`

const LABEL = 'Save changes'
const MED = 'A short sentence of body text that wraps at narrow widths.'
const LONG =
  'A longer block of body text that runs past one line at the capture width, so its natural single-line width is wider than the container it was captured in.'
const P40 =
  'Skeleton screens stand in for content while a page loads. Each block keeps the place and rough size of the thing it replaces, so the layout holds still when the real text, images and buttons finally arrive and the reader keeps their place on the page.'
const PREFS = 'Notification and privacy preferences'
const B80 = '<div class="b" style="flex: none; width: 80px; height: 20px; background: #ccc"></div>'
const BFLEX = '<div class="b" style="flex: 1; height: 20px; background: #ccc"></div>'
const BCELL = '<div class="b" style="height: 20px; background: #ccc"></div>'
const BTN = 'padding: 12px 24px; border: 1px solid #888; background: #eee; font: inherit'
const CARD = 'padding: 12px; border: 1px solid #888'

export interface Row {
  name: string
  html: string
  css: string
  /** Expected Bones in order: `"<kind> <selector>"`. */
  bones: string[]
  /** Box widths to check after capturing at 480px. */
  widths?: number[]
  /** Also assert vertical top coordinates against the real elements. */
  checkY?: boolean
  /** Known failure reason; marks the row expected-fail until fixed. */
  gap?: string
}

/** Phone-to-desktop column widths. */
export const WIDTHS = [900, 640, 480, 320]
// Include widths narrower than the longest word to check the shrink floor.
const TIGHT = [...WIDTHS, 80, 40]

export const ROWS: Row[] = [
  {
    name: 'icon-first inline-flex control baseline',
    html: '<div class="line"><a class="control"><svg class="icon" width="20" height="20"></svg><span class="label">Save</span></a></div><div class="next"></div>',
    css: `.line { font: 16px/28px Arial }
      .control { display: inline-flex; height: 44px; align-items: center; gap: 16px; font: 14px/20px Arial }
      .next { height: 12px; background: #ccc }`,
    bones: ['media .icon', 'text-line .label', 'box .next'],
    checkY: true,
  },
  { name: 'block text', html: `<div class="t">${MED}</div>`, css: '', bones: ['text-line .t'] },
  {
    name: 'block text with inline margins',
    html: `<div class="t">${MED}</div>`,
    css: '.t { margin-inline: 16px }',
    bones: ['text-line .t'],
  },
  {
    name: 'inline-block badge',
    html: '<span class="t">New badge</span>',
    css: '.t { display: inline-block; padding: 4px 8px }',
    bones: ['text-line .t'],
  },
  {
    name: 'text at flex 0 1 auto beside a fixed box',
    html: `<div class="c"><div class="t">Account settings</div>${B80}</div>`,
    css: '.c { display: flex; gap: 8px } .t { flex: 0 1 auto }',
    bones: ['text-line .t', 'box .b'],
  },
  {
    name: 'text at flex 1 beside a fixed box',
    html: `<div class="c"><div class="t">${PREFS}</div>${B80}</div>`,
    css: '.c { display: flex; gap: 8px } .t { flex: 1 }',
    bones: ['text-line .t', 'box .b'],
    widths: TIGHT,
  },
  {
    name: 'text at flex-basis 50%',
    html: `<div class="c"><div class="t">${MED}</div>${BFLEX}</div>`,
    css: '.c { display: flex; gap: 8px } .t { flex-basis: 50% }',
    bones: ['text-block .t', 'box .b'],
  },
  {
    name: 'text in a stretched flex column',
    html: `<div class="c"><div class="t">${MED}</div></div>`,
    css: '.c { display: flex; flex-direction: column }',
    bones: ['text-line .t'],
  },
  {
    name: 'text in a centered flex column',
    html: `<div class="c"><div class="t">${LABEL}</div></div>`,
    css: '.c { display: flex; flex-direction: column; align-items: center }',
    bones: ['text-line .t'],
  },
  {
    name: 'text in a start-aligned flex column',
    html: `<div class="c"><div class="t">${LABEL}</div></div>`,
    css: '.c { display: flex; flex-direction: column; align-items: flex-start }',
    bones: ['text-line .t'],
  },
  {
    name: 'text in a 1fr 1fr grid',
    html: `<div class="c"><div class="t">${MED}</div>${BCELL}</div>`,
    css: '.c { display: grid; grid-template-columns: 1fr 1fr; gap: 16px }',
    bones: ['text-block .t', 'box .b'],
  },
  {
    name: 'text at justify-self start',
    html: `<div class="c"><div class="t">${LABEL}</div>${BCELL}</div>`,
    css: '.c { display: grid; grid-template-columns: 1fr 1fr; gap: 16px } .t { justify-self: start }',
    bones: ['text-line .t', 'box .b'],
  },
  {
    name: 'absolute text pinned left and right',
    html: `<div class="c"><div class="t">${MED}</div></div>`,
    css: '.c { position: relative; height: 80px } .t { position: absolute; top: 0; left: 0; right: 0 }',
    bones: ['text-line .t'],
  },
  {
    name: 'absolute text pinned left',
    html: `<div class="c"><div class="t">${LABEL}</div></div>`,
    css: '.c { position: relative; height: 40px } .t { position: absolute; top: 0; left: 0 }',
    bones: ['text-line .t'],
  },
  {
    name: 'text in a float',
    html: `<div style="float: left"><div class="t">${LONG}</div></div>`,
    css: '',
    bones: ['text-block .t'],
  },
  {
    name: 'text in an inline-block',
    html: `<div style="display: inline-block"><div class="t">${LONG}</div></div>`,
    css: '',
    bones: ['text-block .t'],
  },
  {
    name: 'text in a table cell',
    html: `<table style="border-collapse: collapse"><tbody><tr><td style="padding: 0"><div class="t">${LONG}</div></td></tr></tbody></table>`,
    css: '',
    bones: ['text-block .t'],
  },
  {
    name: 'image at 100% width',
    html: `<img class="t" alt="" src="${svg(1600, 900)}">`,
    css: '.t { display: block; width: 100%; height: auto }',
    bones: ['media .t'],
  },
  {
    name: 'input at 100% width',
    html: '<input class="t">',
    css: '.t { width: 100% }',
    bones: ['media .t'],
  },
  {
    name: 'iframe filling a 16:9 padding box',
    html: '<div class="card"><div class="ratio"><iframe class="t"></iframe></div></div>',
    css: `.card { width: 90%; max-width: 480px; padding: 12px; border: 1px solid #888 }
      .ratio { position: relative; height: 0; padding-bottom: 56.25% }
      .t { position: absolute; inset: 0; width: 100%; height: 100%; border: none }`,
    bones: ['media .t'],
  },
  {
    name: 'avatar image',
    html: `<img class="t" alt="" src="${svg(64, 64)}">`,
    css: '',
    bones: ['media .t'],
  },
  {
    name: 'natural size image',
    html: `<img class="t" alt="" src="${svg(300, 200)}">`,
    css: '',
    bones: ['media .t'],
  },
  {
    name: 'image in a flex column',
    html: `<div class="c"><img class="t" alt="" src="${svg(300, 200)}"></div>`,
    css: '.c { display: flex; flex-direction: column }',
    bones: ['media .t'],
  },
  {
    name: 'image sized by attributes',
    html: `<img class="t" alt="" width="64" height="64" src="${svg(800, 800)}">`,
    css: '',
    bones: ['media .t'],
  },
  {
    name: 'logo at a fixed height',
    html: `<img class="t" alt="" src="${svg(284, 160)}">`,
    css: '.t { height: 40px }',
    bones: ['media .t'],
  },
  {
    name: 'image at 100% in a grid cell',
    html: `<div class="c"><img class="t" alt="" src="${svg(1600, 900)}">${BCELL}</div>`,
    css: '.c { display: grid; grid-template-columns: 1fr 1fr; gap: 16px } .t { width: 100% }',
    bones: ['media .t', 'box .b'],
  },
  {
    name: 'image at 100% in a flex item',
    html: `<div class="c"><div style="flex: 1"><img class="t" alt="" src="${svg(1600, 900)}"></div>${B80}</div>`,
    css: '.c { display: flex; gap: 8px } .t { width: 100% }',
    bones: ['media .t', 'box .b'],
  },
  {
    name: 'image width in a layer',
    html: `<img class="t" alt="" src="${svg(1600, 900)}">`,
    css: '@layer base { .t { display: block; width: 100% } }',
    bones: ['media .t'],
  },
  {
    name: 'button',
    html: `<button class="t">${LABEL}</button>`,
    css: `.t { ${BTN} }`,
    bones: ['text-line .t'],
  },
  {
    name: 'block button',
    html: `<button class="t">${LABEL}</button>`,
    css: `.t { display: block; ${BTN} }`,
    bones: ['text-line .t'],
  },
  {
    name: 'button at 100% width',
    html: `<button class="t">${LABEL}</button>`,
    css: `.t { width: 100%; ${BTN} }`,
    bones: ['text-line .t'],
    gap: "The button container loses the browser's border-box sizing and centered text.",
  },
  {
    name: 'wrapping button at flex 1',
    html: `<div class="c"><button class="t">${MED}</button>${B80}</div>`,
    css: `.c { display: flex; gap: 8px } .t { flex: 1; ${BTN} }`,
    bones: ['text-block .t', 'box .b'],
    gap: "The full-width reflow grid keeps its text track at the start even with the button's centered text.",
  },
  {
    name: 'text at max-width',
    html: `<div class="t">${LONG}</div>`,
    css: '.t { max-width: 480px }',
    bones: ['text-block .t'],
  },
  {
    name: 'centered text at max-width',
    html: `<div class="t">${LONG}</div>`,
    css: '.t { max-width: 300px; margin-inline: auto }',
    bones: ['text-block .t'],
  },
  {
    name: 'text at fit-content',
    html: `<div class="t">${LABEL}</div>`,
    css: '.t { width: fit-content }',
    bones: ['text-line .t'],
  },
  {
    name: 'flex label',
    html: `<div class="t">${LABEL}</div>`,
    css: '.t { display: flex }',
    bones: ['text-line .t'],
  },
  {
    name: 'card in a horizontal scroller',
    html: `<div class="c"><div class="t">${MED}</div>${'<div class="b" style="flex: 0 0 260px; height: 40px; background: #ccc"></div>'.repeat(3)}</div>`,
    css: '.c { display: flex; overflow-x: auto; gap: 12px } .t { flex: 0 0 260px; padding: 12px }',
    bones: ['text-block .t', 'box .b:nth-child(2)', 'box .b:nth-child(3)'],
  },
  {
    name: 'short text in a card sized by a nowrap sibling',
    html: `<div style="display: inline-block; ${CARD}"><div class="s" style="white-space: nowrap">A long sibling headline sets the card width</div><div class="t">Short</div></div>`,
    css: '',
    bones: ['text-line .s', 'text-line .t'],
  },
  {
    name: 'badge drawn by ::before',
    html: '<span class="t"></span>',
    css: '.t { display: inline-block; padding: 2px 8px } .t::before { content: "NEW" }',
    bones: ['text-line .t'],
    gap: "Generated content isn't captured, so a badge that is all ::before has no Bone.",
  },
  {
    name: 'paragraph',
    html: `<p class="t">${P40}</p>`,
    css: '.t { margin: 16px 0 }',
    bones: ['text-block .t'],
  },
  {
    name: 'paragraph in a start-aligned flex column',
    html: `<div class="c"><p class="t">${P40}</p></div>`,
    css: '.c { display: flex; flex-direction: column; align-items: flex-start } .t { margin: 16px 0 }',
    bones: ['text-block .t'],
  },
  {
    name: 'paragraph in a float',
    html: `<div style="float: left"><p class="t">${P40}</p></div>`,
    css: '.t { margin: 16px 0 }',
    bones: ['text-block .t'],
  },
  {
    name: 'paragraph in a flex 1 card',
    html: `<div class="c"><div style="flex: 1; ${CARD}"><p class="t">${P40}</p></div>${B80}</div>`,
    css: '.c { display: flex; gap: 8px } .t { margin: 16px 0 }',
    bones: ['text-block .t', 'box .b'],
  },
  {
    name: 'paragraph in a grid cell',
    html: `<div class="c"><div><p class="t">${P40}</p></div>${BCELL}</div>`,
    css: '.c { display: grid; grid-template-columns: 1fr 1fr; gap: 16px } .t { margin: 16px 0 }',
    bones: ['text-block .t', 'box .b'],
  },
  {
    name: 'paragraph in a card in a start-aligned flex column',
    html: `<div class="c"><div style="${CARD}"><p class="t">${P40}</p></div></div>`,
    css: '.c { display: flex; flex-direction: column; align-items: flex-start } .t { margin: 16px 0 }',
    bones: ['text-block .t'],
  },
  {
    name: 'paragraph through display: contents',
    html: `<div class="c"><div style="display: contents"><p class="t">${P40}</p>${B80}</div></div>`,
    css: '.c { display: flex; gap: 8px } .t { margin: 16px 0 }',
    bones: ['text-block .t', 'box .b'],
  },
  {
    name: 'text in an inline-block, tight',
    html: `<div style="display: inline-block"><div class="t">${PREFS}</div></div>`,
    css: '',
    bones: ['text-line .t'],
    widths: TIGHT,
  },
  {
    name: 'text in an auto grid track, tight',
    html: `<div class="c"><div class="t">${PREFS}</div>${BCELL}</div>`,
    css: '.c { display: grid; grid-template-columns: auto 1fr; gap: 16px }',
    bones: ['text-line .t', 'box .b'],
    widths: TIGHT,
  },
  {
    name: 'icon and label in a row',
    html: `<div class="c"><svg width="12" height="12" viewBox="0 0 12 12" style="flex: none"><rect width="12" height="12" rx="2" fill="#8ac"/></svg><div class="t">${PREFS}</div></div>`,
    css: '.c { display: flex; align-items: center; gap: 8px }',
    bones: ['text-line .c'],
    widths: TIGHT,
  },
  {
    name: 'escaped utility classes',
    html: '<div class="flex gap-2"><div class="w-1/6 py-1.5 b1"></div><div class="w-[120px] 2col-pad b2"></div></div>',
    css: `.flex { display: flex }
      .gap-2 { gap: 8px }
      .w-1\\/6 { width: 16.6667% }
      .py-1\\.5 { padding-block: 6px }
      .w-\\[120px\\] { width: 120px }
      .\\32 col-pad { padding-inline: 12px }
      .b1, .b2 { height: 24px; background: #ccc; box-sizing: border-box }`,
    bones: ['box .b1', 'box .b2'],
  },
  {
    name: 'hinted inline span with stylesheet display inline',
    html: '<div class="line"><span class="m" data-xr-bone-kind="media">ICON</span><span class="t">Following label</span></div>',
    css: '.m { display: inline; margin-right: 8px }',
    bones: ['media .m', 'text-line .t'],
  },
  {
    name: 'hinted inline span with inline style display inline',
    html: '<div class="line"><span class="m" style="display: inline; margin-right: 8px" data-xr-bone-kind="media">ICON</span><span class="t">Following label</span></div>',
    css: '',
    bones: ['media .m', 'text-line .t'],
  },
  {
    name: 'absorbed inline badge with inline style display inline',
    html: '<div class="line"><span class="b" style="display: inline; background: #ccc; padding: 2px 6px; margin-right: 8px"><span style="display: inline-block">NEW</span></span><span class="t">Following label</span></div>',
    css: '',
    bones: ['box .b', 'text-line .t'],
  },
  {
    name: 'reset defaults',
    html: '<h1>Title</h1><p>Summary</p><ul><li>Item</li></ul><button>Save</button>',
    css: `@layer base { * { margin: 0; padding: 0; box-sizing: border-box } h1 { font: inherit } button { text-align: inherit; font: inherit; border: 0; background: none } } button { width: 100% }`,
    bones: ['text-line h1', 'text-line p', 'text-line li', 'text-line button'],
    checkY: true,
  },
  {
    name: 'author overrides browser defaults',
    html: '<h1>Title</h1><p>Summary</p><ol><li>Item</li></ol><button>Save</button>',
    css: `h1 { font-size: 20px; margin: 4px } p { margin-block: 6px } ol { padding-inline-start: 18px } button { ${BTN}; width: 60%; text-align: right; box-sizing: content-box }`,
    bones: ['text-line h1', 'text-line p', 'text-line li', 'text-line button'],
    checkY: true,
  },
  {
    name: 'browser margins on quotes, figures, preformatted text and definitions',
    html: '<blockquote>Quote</blockquote><figure>Figure</figure><pre>Code</pre><dl><dt>Term</dt><dd>Definition</dd></dl>',
    css: '',
    bones: [
      'text-line blockquote',
      'text-line figure',
      'text-line pre',
      'text-line dt',
      'text-line dd',
    ],
    checkY: true,
  },
  {
    name: 'paragraph margins without reset',
    html: '<p class="p1">Paragraph 1</p><p class="p2">Paragraph 2</p><p class="p3">Paragraph 3</p>',
    css: '',
    bones: ['text-line .p1', 'text-line .p2', 'text-line .p3'],
    checkY: true,
  },
  {
    name: 'heading margins without reset',
    html: '<h1 class="h1">Section</h1><p class="p1">Summary line</p>',
    css: '',
    bones: ['text-line .h1', 'text-line .p1'],
    checkY: true,
  },
  {
    name: 'bare paragraphs without reset',
    html: '<p class="p1">First paragraph</p><p class="p2">Second paragraph</p><p class="p3">Third paragraph</p>',
    css: '',
    bones: ['text-line .p1', 'text-line .p2', 'text-line .p3'],
    checkY: true,
    gap: 'Template gives the first paragraph a wider Bone than its captured text.',
  },
  {
    name: 'bare unordered list without reset',
    html: '<ul><li class="i1">First item</li><li class="i2">Second item</li></ul>',
    css: '',
    bones: ['text-line .i1', 'text-line .i2'],
    checkY: true,
  },
  {
    name: 'bare heading and paragraph without reset',
    html: '<h1 class="h1">Section title</h1><p class="p1">Summary line</p>',
    css: '',
    bones: ['text-line .h1', 'text-line .p1'],
    checkY: true,
  },
]

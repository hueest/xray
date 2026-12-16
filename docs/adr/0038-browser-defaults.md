---
status: accepted
---

# Preserve browser spacing at fallback priority

Plates use `div` elements. Without a reset, three paragraphs lose two collapsed margins and a list loses its indentation.

Measure keeps nonzero browser margins on paragraphs, headings, lists, block quotes, figures and preformatted text, plus list padding. It expresses block margins in `em` against the font size available on the replacement `div`. It skips spacing covered by unconditional author declarations and puts the rest below copied rules, including layered resets.

Buttons stay out of these defaults. Centering text on a block `div` moves the label because the `div` fills the row while a native button shrink-wraps, and a wrapping label uses a full-width grid whose track stays at the start even when the button centers its text.

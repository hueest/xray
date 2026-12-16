/** Capture-time grouping options. Unset keys inherit the project defaults. */
export interface CapturePolicy {
  /** Combine compact controls into solid Bones or use ordinary classification. */
  controls?: 'solid' | 'preserve'
  /** Hide secondary ornaments, group small icon clusters into one Bone, or keep their detail. */
  ornaments?: 'hide' | 'group' | 'preserve'
  /** Drop container Frames, keep only outermost Frames, or keep every visible Frame. */
  frames?: 'none' | 'outer' | 'all'
  /** Paint multi-line text blocks as solid rectangles or per-line masked bars. */
  paragraphs?: 'solid' | 'lines'
}

/**
 * Default Capture policy. Combine compact controls, hide secondary ornaments, drop container
 * Frames, and paint multi-line paragraphs as solid blocks.
 */
export const MINIMAL = Object.freeze({
  controls: 'solid',
  ornaments: 'hide',
  frames: 'none',
  paragraphs: 'solid',
} satisfies CapturePolicy)

/** Combine compact controls, group icon clusters, keep Frames, and stripe multi-line paragraphs. */
export const BALANCED = Object.freeze({
  controls: 'solid',
  ornaments: 'group',
  frames: 'all',
  paragraphs: 'lines',
} satisfies CapturePolicy)

/** Leave controls, ornaments, Frames, and paragraphs to ordinary Capture. */
export const DETAILED = Object.freeze({
  controls: 'preserve',
  ornaments: 'preserve',
  frames: 'all',
  paragraphs: 'lines',
} satisfies CapturePolicy)

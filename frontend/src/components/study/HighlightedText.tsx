import type { ReactNode } from 'react'

import { renderWithCitations } from '../reader/CitationLink'
import { findInlineSlokaSpans } from '../reader/inlineSloka'
import type { SynonymFlat } from '../reader/synonymsFormatting'
import type { Highlight } from '../../types/study'
import { highlightsForSegment, type TextSegment } from './highlightable'

export function renderSegmentWithHighlights(
  segment: TextSegment,
  highlights: Highlight[],
  onHighlightClick: (highlight: Highlight, anchorEl: HTMLElement) => void,
): ReactNode {
  const local = highlightsForSegment(highlights, segment)
  if (local.length === 0) return renderWithCitations(segment.text)

  const pieces: ReactNode[] = []
  let cursor = 0

  local.forEach((h) => {
    if (h.localStart > cursor) {
      pieces.push(<span key={`t-${h.id}`}>{renderWithCitations(segment.text.slice(cursor, h.localStart))}</span>)
    }
    if (h.localStart >= cursor) {
      pieces.push(
        <mark
          key={`h-${h.id}`}
          data-highlight-id={h.id}
          onClick={(e) => onHighlightClick(h, e.currentTarget)}
          className="relative group/hl rounded-sm cursor-pointer"
          style={{ backgroundColor: h.color, color: '#1a1a1a' }}
          title={h.tags ? `Tag: ${h.tags}` : undefined}
        >
          {renderWithCitations(segment.text.slice(h.localStart, h.localEnd))}
          {h.tags && (
            <span
              className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/hl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg shadow-xl border border-neutral-700 bg-neutral-900 text-amber-300 text-xs font-medium z-50 text-left not-italic font-sans normal-case leading-snug"
              style={{ width: 'max-content', maxWidth: '340px' }}
            >
              <span className="shrink-0 text-xs">🏷️</span>
              <span className="whitespace-normal break-words">{h.tags}</span>
            </span>
          )}
        </mark>,
      )
      cursor = h.localEnd
    }
  })

  if (cursor < segment.text.length) {
    pieces.push(<span key="t-end">{renderWithCitations(segment.text.slice(cursor))}</span>)
  }

  return pieces
}

interface StyleRegion {
  start: number
  end: number
  render: (text: string) => ReactNode
}

/** The shared merge engine behind `renderSynonymsSegment` and
 * `renderParagraphWithSpeaker`: intersects an arbitrary set of "style
 * regions" (lemma spans, a dialogue speaker prefix, ...) against the
 * verse's highlight ranges so neither system has to know about the other —
 * every atomic run gets exactly the style + highlight-or-not treatment it
 * should, and a highlight can freely span across (or sit inside) a styled
 * region without either breaking. Regions are assumed non-overlapping with
 * each other; where none apply, `renderWithCitations` is used as the
 * default (unstyled prose, still citation-aware). */
function renderWithStyleRegions(
  segment: TextSegment,
  regions: StyleRegion[],
  highlights: Highlight[],
  onHighlightClick: (highlight: Highlight, anchorEl: HTMLElement) => void,
): ReactNode {
  const localHighlights = highlightsForSegment(highlights, segment)
  if (regions.length === 0) return renderSegmentWithHighlights(segment, highlights, onHighlightClick)

  const boundarySet = new Set<number>([0, segment.text.length])
  regions.forEach((r) => {
    boundarySet.add(r.start)
    boundarySet.add(r.end)
  })
  localHighlights.forEach((h) => {
    boundarySet.add(h.localStart)
    boundarySet.add(h.localEnd)
  })
  const boundaries = [...boundarySet].sort((a, b) => a - b)

  const pieces: ReactNode[] = []
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i]
    const end = boundaries[i + 1]
    if (start >= end) continue

    const region = regions.find((r) => r.start <= start && r.end >= end)
    const activeHighlight = localHighlights.find((h) => h.localStart <= start && h.localEnd >= end)
    const text = segment.text.slice(start, end)
    const content = region ? region.render(text) : renderWithCitations(text)

    pieces.push(
      activeHighlight ? (
        <mark
          key={`${start}-${end}`}
          data-highlight-id={activeHighlight.id}
          onClick={(e) => onHighlightClick(activeHighlight, e.currentTarget)}
          className="relative group/hl rounded-sm cursor-pointer"
          style={{ backgroundColor: activeHighlight.color, color: '#1a1a1a' }}
          title={activeHighlight.tags ? `Tag: ${activeHighlight.tags}` : undefined}
        >
          {content}
          {activeHighlight.tags && (
            <span
              className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/hl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg shadow-xl border border-neutral-700 bg-neutral-900 text-amber-300 text-xs font-medium z-50 text-left not-italic font-sans normal-case leading-snug"
              style={{ width: 'max-content', maxWidth: '340px' }}
            >
              <span className="shrink-0 text-xs">🏷️</span>
              <span className="whitespace-normal break-words">{activeHighlight.tags}</span>
            </span>
          )}
        </mark>
      ) : (
        <span key={`${start}-${end}`}>{content}</span>
      ),
    )
  }

  return pieces
}

/** Milestone 3.2: like `renderSegmentWithHighlights`, but for the synonyms
 * segment specifically — splits runs on lemma/separator boundaries (from
 * `synonymsFormatting.ts`) so each Sanskrit lemma gets its own golden-accent
 * styling independent of any highlight overlapping it. */
export function renderSynonymsSegment(
  segment: TextSegment,
  synonyms: SynonymFlat,
  highlights: Highlight[],
  onHighlightClick: (highlight: Highlight, anchorEl: HTMLElement) => void,
  onLemmaClick?: (lemma: string) => void,
): ReactNode {
  const regions: StyleRegion[] = [
    ...synonyms.lemmaRanges.map((r) => ({
      ...r,
      render: (text: string) =>
        onLemmaClick ? (
          <button
            type="button"
            onClick={() => onLemmaClick(text)}
            title={`Find every occurrence of "${text}" in the corpus`}
            className="font-semibold italic cursor-pointer hover:underline decoration-dotted underline-offset-2 bg-transparent border-0 p-0"
            style={{ color: 'var(--accent-color)' }}
          >
            {text}
          </button>
        ) : (
          <span className="font-semibold" style={{ color: 'var(--accent-color)' }}>
            {text}
          </span>
        ),
    })),
    ...synonyms.separatorRanges.map((r) => ({
      ...r,
      render: (text: string) => <span className="text-neutral-600">{text}</span>,
    })),
  ]
  return renderWithStyleRegions(segment, regions, highlights, onHighlightClick)
}

/**
 * Renders a prose purport paragraph, automatically styling any embedded Sanskrit/Bengali
 * verses or quotations in italics (.inline-sloka) while preserving user highlights and citations.
 * Optionally supports an initial speaker prefix for dialogue paragraphs.
 */
export function renderProseParagraph(
  segment: TextSegment,
  highlights: Highlight[],
  onHighlightClick: (highlight: Highlight, anchorEl: HTMLElement) => void,
  speakerPrefixEnd?: number,
): ReactNode {
  const regions: StyleRegion[] = []

  if (speakerPrefixEnd && speakerPrefixEnd > 0) {
    regions.push({
      start: 0,
      end: speakerPrefixEnd,
      render: (text: string) => <span className="speaker-name">{text}</span>,
    })
  }

  const slokaSpans = findInlineSlokaSpans(segment.text)
  slokaSpans.forEach((span) => {
    // If dialogue prefix exists, ensure span starts after it
    if (speakerPrefixEnd && span.start < speakerPrefixEnd) return
    regions.push({
      start: span.start,
      end: span.end,
      render: (text: string) => <span className="inline-sloka">{renderWithCitations(text)}</span>,
    })
  })

  if (regions.length === 0) {
    return renderSegmentWithHighlights(segment, highlights, onHighlightClick)
  }

  regions.sort((a, b) => a.start - b.start)
  return renderWithStyleRegions(segment, regions, highlights, onHighlightClick)
}

/** Milestone 3.3: renders a purport paragraph classified as dialogue
 * (`"Reporter: What about..."`), styling the `Speaker:` prefix distinctly
 * from the spoken text that follows, plus any inline Sanskrit ślokas in italics. */
export function renderParagraphWithSpeaker(
  segment: TextSegment,
  speakerPrefixEnd: number,
  highlights: Highlight[],
  onHighlightClick: (highlight: Highlight, anchorEl: HTMLElement) => void,
): ReactNode {
  return renderProseParagraph(segment, highlights, onHighlightClick, speakerPrefixEnd)
}

/**
 * Lightweight helper to render prose text (e.g. in ParallelScripturePanel)
 * with inline Sanskrit verses in italics (.inline-sloka) and citations turned
 * into clickable links, for callers without interactive segment highlights.
 */
export function renderProseWithInlineSlokas(text: string): ReactNode {
  const spans = findInlineSlokaSpans(text)
  if (spans.length === 0) return renderWithCitations(text)

  const pieces: ReactNode[] = []
  let cursor = 0

  spans.forEach((span) => {
    if (span.start > cursor) {
      pieces.push(<span key={`text-${cursor}`}>{renderWithCitations(text.slice(cursor, span.start))}</span>)
    }
    pieces.push(
      <span key={`sloka-${span.start}`} className="inline-sloka">
        {renderWithCitations(text.slice(span.start, span.end))}
      </span>,
    )
    cursor = span.end
  })

  if (cursor < text.length) {
    pieces.push(<span key="text-end">{renderWithCitations(text.slice(cursor))}</span>)
  }

  return pieces
}

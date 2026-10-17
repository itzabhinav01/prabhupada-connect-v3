import { type ReactNode } from 'react'
import { CitationLink } from '../reader/CitationLink'
import { segmentCitations } from '../reader/citations'
import { resolveDirectReference } from '../../services/directReference'
import { deriveNavigationTarget } from '../../utils/recordKey'
import { useOpenReaderForVerse } from '../tabs/useOpenReaderForVerse'

export interface NoteContentRendererProps {
  content?: string | null
  contentJson?: string | null
  className?: string
}

const WIKILINK_OR_TAG_RE = /(\[\[[^\]]+\]\]|#[a-zA-Z0-9_-]+)/g

function SubTextSegment({ text }: { text: string }) {
  const openReaderForVerse = useOpenReaderForVerse()

  const parts = text.split(WIKILINK_OR_TAG_RE)
  if (parts.length === 1) return <>{text}</>

  return (
    <>
      {parts.map((part, i) => {
        const wikiMatch = part.match(/^\[\[(.+)\]\]$/)
        if (wikiMatch) {
          const ref = wikiMatch[1]
          return (
            <button
              key={i}
              type="button"
              onClick={() => {
                void resolveDirectReference(ref).then((resolved) => {
                  if (!resolved) return
                  const target = deriveNavigationTarget(resolved.recordKey)
                  if (target) {
                    void openReaderForVerse(target.bookKey, target.chapterKey, resolved.recordKey, {
                      newTab: true,
                      titleSuffix: resolved.reference,
                    })
                  }
                })
              }}
              className="text-amber-400 hover:text-amber-300 underline underline-offset-2 font-medium cursor-pointer"
              title={`Open ${ref} in new tab`}
            >
              [[{ref}]]
            </button>
          )
        }
        if (/^#[a-zA-Z0-9_-]+$/.test(part)) {
          return (
            <span key={i} className="text-amber-500/85 font-medium px-1 py-0.5 rounded bg-amber-500/10">
              {part}
            </span>
          )
        }
        return <span key={i}>{part}</span>
      })}
    </>
  )
}

export function TextWithCitationsAndWikiLinks({ text }: { text: string }) {
  if (!text) return null
  const citationSegments = segmentCitations(text)
  return (
    <>
      {citationSegments.map((seg, sIdx) => {
        if (seg.kind === 'citation' && seg.citation) {
          return (
            <CitationLink key={sIdx} citation={seg.citation}>
              {seg.text}
            </CitationLink>
          )
        }
        return <SubTextSegment key={sIdx} text={seg.text} />
      })}
    </>
  )
}

interface TipTapMark {
  type: string
  attrs?: Record<string, any>
}

interface TipTapNode {
  type: string
  attrs?: Record<string, any>
  content?: TipTapNode[]
  text?: string
  marks?: TipTapMark[]
}

function renderTipTapText(node: TipTapNode, key: React.Key): ReactNode {
  let inner: ReactNode = <TextWithCitationsAndWikiLinks text={node.text ?? ''} />
  if (node.marks && node.marks.length > 0) {
    for (const mark of node.marks) {
      switch (mark.type) {
        case 'bold':
          inner = <strong className="font-bold text-neutral-100">{inner}</strong>
          break
        case 'italic':
          inner = <em className="italic">{inner}</em>
          break
        case 'strike':
          inner = <s className="line-through text-neutral-400">{inner}</s>
          break
        case 'underline':
          inner = <u className="underline underline-offset-2">{inner}</u>
          break
        case 'code':
          inner = (
            <code className="bg-neutral-800 text-amber-300 px-1 py-0.5 rounded font-mono text-xs">
              {inner}
            </code>
          )
          break
        case 'highlight':
          inner = (
            <mark
              className="px-0.5 rounded"
              style={{
                backgroundColor: mark.attrs?.color || 'rgba(245, 158, 11, 0.3)',
                color: 'inherit',
              }}
            >
              {inner}
            </mark>
          )
          break
        case 'link':
          inner = (
            <a
              href={mark.attrs?.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-400 hover:text-amber-300 underline underline-offset-2"
            >
              {inner}
            </a>
          )
          break
      }
    }
  }
  return <span key={key}>{inner}</span>
}

function renderTipTapNode(node: TipTapNode, key: React.Key): ReactNode {
  if (!node) return null

  switch (node.type) {
    case 'text':
      return renderTipTapText(node, key)

    case 'paragraph': {
      if (!node.content || node.content.length === 0) {
        return <div key={key} className="h-2" />
      }
      return (
        <p key={key} className="leading-relaxed mb-2 last:mb-0">
          {node.content.map((child, idx) => renderTipTapNode(child, idx))}
        </p>
      )
    }

    case 'heading': {
      const level = node.attrs?.level ?? 1
      const children = node.content?.map((child, idx) => renderTipTapNode(child, idx))
      if (level === 1) {
        return (
          <h1 key={key} className="text-lg font-bold text-amber-400 mt-3 mb-1.5">
            {children}
          </h1>
        )
      }
      if (level === 2) {
        return (
          <h2 key={key} className="text-base font-bold text-amber-400 mt-2.5 mb-1">
            {children}
          </h2>
        )
      }
      return (
        <h3 key={key} className="text-sm font-semibold text-amber-400 mt-2 mb-1">
          {children}
        </h3>
      )
    }

    case 'table':
      return (
        <div key={key} className="overflow-x-auto my-3 rounded-lg border border-neutral-800/80 bg-neutral-900/30 shadow-sm">
          <table className="note-preview-table w-full border-collapse text-left text-sm">
            <tbody>
              {node.content?.map((row, rIdx) => renderTipTapNode(row, rIdx))}
            </tbody>
          </table>
        </div>
      )

    case 'tableRow':
      return (
        <tr
          key={key}
          className="border-b border-neutral-800/70 last:border-b-0 hover:bg-neutral-800/25 transition-colors"
        >
          {node.content?.map((cell, cIdx) => renderTipTapNode(cell, cIdx))}
        </tr>
      )

    case 'tableHeader':
      return (
        <th
          key={key}
          colSpan={node.attrs?.colspan ?? 1}
          rowSpan={node.attrs?.rowspan ?? 1}
          className="border-r border-neutral-800/70 last:border-r-0 px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-amber-400/90 bg-neutral-900/90 align-top"
        >
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </th>
      )

    case 'tableCell':
      return (
        <td
          key={key}
          colSpan={node.attrs?.colspan ?? 1}
          rowSpan={node.attrs?.rowspan ?? 1}
          className="border-r border-neutral-800/70 last:border-r-0 px-3.5 py-2.5 text-neutral-200 align-top leading-relaxed"
        >
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </td>
      )

    case 'bulletList':
      return (
        <ul key={key} className="list-disc pl-5 my-2 space-y-1 text-neutral-300">
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </ul>
      )

    case 'orderedList':
      return (
        <ol key={key} className="list-decimal pl-5 my-2 space-y-1 text-neutral-300">
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </ol>
      )

    case 'listItem':
      return (
        <li key={key} className="leading-relaxed">
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </li>
      )

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="border-l-2 border-amber-500/60 pl-3 py-1 italic text-neutral-300 my-2 bg-amber-500/5 rounded-r"
        >
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </blockquote>
      )

    case 'codeBlock':
      return (
        <pre
          key={key}
          className="bg-neutral-950 border border-neutral-800 rounded-md p-3 font-mono text-xs text-amber-300/90 overflow-x-auto my-2"
        >
          {node.content?.map((child, idx) => renderTipTapNode(child, idx))}
        </pre>
      )

    case 'horizontalRule':
      return <hr key={key} className="border-neutral-800 my-3" />

    default:
      if (node.content && node.content.length > 0) {
        return (
          <div key={key}>
            {node.content.map((child, idx) => renderTipTapNode(child, idx))}
          </div>
        )
      }
      return null
  }
}

function isMarkdownTable(block: string): boolean {
  const lines = block.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length < 2) return false
  return (
    lines.every((l) => l.startsWith('|') && l.endsWith('|')) &&
    lines.some((l) => /^\|[\s\-:]+(\|[\s\-:]+)+\|$/.test(l))
  )
}

function renderMarkdownTable(block: string, key: React.Key): ReactNode {
  const rawLines = block.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const rows = rawLines.filter((line) => !/^\|[\s\-:]+(\|[\s\-:]+)+\|$/.test(line))
  if (rows.length === 0) return null

  const parseCells = (line: string) => {
    return line
      .slice(1, -1)
      .split('|')
      .map((c) => c.trim())
  }

  const headerRow = parseCells(rows[0])
  const dataRows = rows.slice(1).map(parseCells)

  return (
    <div key={key} className="overflow-x-auto my-3 rounded-lg border border-neutral-800/80 bg-neutral-900/30 shadow-sm">
      <table className="note-preview-table w-full border-collapse text-left text-sm">
        {headerRow.length > 0 && (
          <thead>
            <tr className="border-b border-neutral-800/70 bg-neutral-900/90">
              {headerRow.map((cell, cIdx) => (
                <th
                  key={cIdx}
                  className="border-r border-neutral-800/70 last:border-r-0 px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-amber-400/90"
                >
                  <TextWithCitationsAndWikiLinks text={cell} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {dataRows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="border-b border-neutral-800/70 last:border-b-0 hover:bg-neutral-800/25 transition-colors"
            >
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="border-r border-neutral-800/70 last:border-r-0 px-3.5 py-2.5 text-neutral-200 align-top leading-relaxed"
                >
                  <TextWithCitationsAndWikiLinks text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function renderPlainTextOrMarkdown(content: string, className: string): ReactNode {
  const paragraphs = content.split(/\r?\n\s*\r?\n/)

  return (
    <div className={`space-y-2.5 ${className}`}>
      {paragraphs.map((para, pIdx) => {
        const trimmed = para.trim()
        if (!trimmed) return null

        if (isMarkdownTable(trimmed)) {
          return renderMarkdownTable(trimmed, pIdx)
        }

        const isQuote = trimmed.startsWith('> ')
        const cleanPara = isQuote ? trimmed.replace(/^>\s*/, '') : trimmed

        if (isQuote) {
          return (
            <blockquote
              key={pIdx}
              className="border-l-2 border-amber-500/60 pl-3 py-1 italic text-neutral-300 my-1 bg-amber-500/5 rounded-r"
            >
              <TextWithCitationsAndWikiLinks text={cleanPara} />
            </blockquote>
          )
        }

        return (
          <p key={pIdx} className="leading-relaxed whitespace-pre-wrap">
            <TextWithCitationsAndWikiLinks text={cleanPara} />
          </p>
        )
      })}
    </div>
  )
}

/**
 * Renders personal note content with full fidelity:
 * - TipTap JSON document structure (tables, headings, blockquotes, lists, bold/italic, etc.)
 * - Markdown tables in plain text
 * - Embedded scripture citations & `@` references (`@bg 4.8`, `@SB 4.2.2`, `[Bg. 4.8]`)
 * - `[[WikiLinks]]` become clickable scripture/note links.
 * - `#hashtags` become gold tag badges.
 */
export function NoteContentRenderer({ content, contentJson, className = '' }: NoteContentRendererProps) {
  // 1. Try to render from TipTap JSON structure
  const rawJson = contentJson || (content && content.trim().startsWith('{') ? content.trim() : null)
  if (rawJson) {
    try {
      const doc = JSON.parse(rawJson)
      if (doc && doc.type === 'doc' && Array.isArray(doc.content)) {
        return (
          <div className={`note-content-preview text-neutral-200 ${className}`}>
            {doc.content.map((child: TipTapNode, idx: number) => renderTipTapNode(child, idx))}
          </div>
        )
      }
    } catch {
      // Fallback to text rendering
    }
  }

  // 2. Fallback to plain text / markdown rendering
  if (!content || !content.trim()) {
    return <span className="text-neutral-500 italic">(empty)</span>
  }

  return renderPlainTextOrMarkdown(content, className)
}

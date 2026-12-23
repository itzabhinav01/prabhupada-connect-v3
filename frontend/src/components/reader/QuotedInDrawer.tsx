import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, BookOpen, ChevronDown, ChevronRight, Loader2, Quote, Search, X } from 'lucide-react'

import {
  getVerseCitations,
  type ReverseCitationMatch,
  type VerseCitationsResult,
} from '../../services/api'
import { useNavigationStore } from '../../stores/useNavigationStore'
import { deriveNavigationTarget } from '../../utils/recordKey'
import { useOpenReaderForVerse } from '../tabs/useOpenReaderForVerse'

function highlightCitationInSnippet(snippet: string, rawCitation: string): ReactNode {
  if (!rawCitation) return snippet
  const lowerSnip = snippet.toLowerCase()
  const lowerCit = rawCitation.toLowerCase()
  const idx = lowerSnip.indexOf(lowerCit)
  if (idx === -1) return snippet

  return (
    <>
      {snippet.slice(0, idx)}
      <mark className="bg-amber-500/20 text-amber-300 rounded-sm px-1 py-0.2 font-medium">
        {snippet.slice(idx, idx + rawCitation.length)}
      </mark>
      {snippet.slice(idx + rawCitation.length)}
    </>
  )
}

interface BookGroup {
  bookKey: string
  bookTitle: string
  items: ReverseCitationMatch[]
}

export function QuotedInDrawer({
  recordKey,
  verseLabel,
  onClose,
}: {
  recordKey: string
  verseLabel: string
  onClose: () => void
}) {
  const [result, setResult] = useState<VerseCitationsResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [bookFilter, setBookFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [collapsedBooks, setCollapsedBooks] = useState<Record<string, boolean>>({})

  const openReaderForVerse = useOpenReaderForVerse()
  const currentChapterKey = useNavigationStore((s) => s.selectedChapter?.chapterKey)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setBookFilter(null)
    setQuery('')
    setCollapsedBooks({})

    void getVerseCitations(recordKey)
      .then((res) => {
        if (!cancelled) {
          setResult(res)
          setLoading(false)
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e))
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [recordKey])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const filteredMatches = useMemo(() => {
    if (!result) return []
    const q = query.trim().toLowerCase()
    return result.matches
      .filter((m) => !bookFilter || m.sourceBookKey === bookFilter)
      .filter(
        (m) =>
          !q ||
          m.snippet.toLowerCase().includes(q) ||
          (m.sourceReference ?? '').toLowerCase().includes(q) ||
          (m.sourceTitle ?? '').toLowerCase().includes(q) ||
          m.sourceBookTitle.toLowerCase().includes(q),
      )
  }, [result, bookFilter, query])

  const groupedByBook = useMemo<BookGroup[]>(() => {
    const groups = new Map<string, BookGroup>()
    for (const item of filteredMatches) {
      let group = groups.get(item.sourceBookKey)
      if (!group) {
        group = {
          bookKey: item.sourceBookKey,
          bookTitle: item.sourceBookTitle,
          items: [],
        }
        groups.set(item.sourceBookKey, group)
      }
      group.items.push(item)
    }
    return [...groups.values()]
  }, [filteredMatches])

  const toggleBookCollapse = (bookKey: string) => {
    setCollapsedBooks((prev) => ({ ...prev, [bookKey]: !prev[bookKey] }))
  }

  const handleOpenMatch = (m: ReverseCitationMatch) => {
    const target = deriveNavigationTarget(m.sourceRecordKey)
    if (!target) return
    const openInNewTab = target.chapterKey === currentChapterKey
    void openReaderForVerse(target.bookKey, target.chapterKey, m.sourceRecordKey, {
      newTab: openInNewTab,
    })
  }

  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-xl h-full bg-neutral-950 border-l border-neutral-800 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-neutral-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Quote size={16} className="text-amber-400 shrink-0" />
              <h2 className="text-base font-semibold text-neutral-100 truncate">
                Quoted In · <span className="text-amber-400">{verseLabel}</span>
              </h2>
            </div>
            {result && !loading && (
              <p className="text-xs text-neutral-500 mt-1">
                {result.totalRecords === 0 ? (
                  'No cross-references found across the 48 volumes'
                ) : (
                  <>
                    Quoted in{' '}
                    <span className="text-neutral-300 font-medium">
                      {result.totalRecords.toLocaleString()}
                    </span>{' '}
                    {result.totalRecords === 1 ? 'section' : 'sections'} across{' '}
                    <span className="text-neutral-300 font-medium">
                      {result.byBook.length}
                    </span>{' '}
                    {result.byBook.length === 1 ? 'volume' : 'volumes'}
                    {result.totalMentions > result.totalRecords && (
                      <span> ({result.totalMentions.toLocaleString()} total mentions)</span>
                    )}
                  </>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quoted In drawer"
            className="p-1.5 rounded-md text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center text-neutral-500 text-sm gap-2">
            <Loader2 size={16} className="animate-spin" /> Loading cross-references…
          </div>
        ) : error ? (
          <div className="flex-1 flex flex-col items-center justify-center text-neutral-400 text-sm gap-2 px-6 text-center">
            <p className="text-red-400 font-medium">Could not load cross-references</p>
            <p className="text-xs text-neutral-500">{error}</p>
          </div>
        ) : (
          <>
            {/* Book filter pills */}
            {result && result.byBook.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin px-4 py-3 border-b border-neutral-800">
                <button
                  type="button"
                  onClick={() => setBookFilter(null)}
                  className={`shrink-0 text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                    bookFilter === null
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'bg-neutral-900 text-neutral-400 border border-transparent hover:bg-neutral-800'
                  }`}
                >
                  All ({result.totalRecords})
                </button>
                {result.byBook.map((b) => (
                  <button
                    key={b.bookKey}
                    type="button"
                    title={b.bookTitle}
                    onClick={() => setBookFilter(b.bookKey === bookFilter ? null : b.bookKey)}
                    className={`shrink-0 text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
                      bookFilter === b.bookKey
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 font-medium'
                        : 'bg-neutral-900 text-neutral-400 border border-transparent hover:bg-neutral-800'
                    }`}
                  >
                    {b.abbreviation || b.bookKey} <span className="opacity-75">{b.count}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick text filter */}
            {result && result.totalRecords > 0 && (
              <div className="px-4 py-2.5 border-b border-neutral-800">
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
                  />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter by chapter, book, or keyword…"
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-md pl-8 pr-8 py-1.5 text-sm text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-amber-500/50"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Grouped Results List */}
            <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-3 space-y-4">
              {filteredMatches.length === 0 ? (
                <div className="py-10 text-center text-sm text-neutral-500">
                  {result?.totalRecords === 0
                    ? 'No citations to this record were found in the corpus.'
                    : 'No matching cross-references for your filter.'}
                </div>
              ) : (
                groupedByBook.map((group) => {
                  const isCollapsed = bookFilter === null && Boolean(collapsedBooks[group.bookKey])
                  return (
                    <section key={group.bookKey} className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => bookFilter === null && toggleBookCollapse(group.bookKey)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md bg-neutral-900/70 border border-neutral-800/80 text-left ${
                          bookFilter === null ? 'hover:bg-neutral-900 cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {bookFilter === null ? (
                            isCollapsed ? (
                              <ChevronRight size={14} className="text-neutral-500 shrink-0" />
                            ) : (
                              <ChevronDown size={14} className="text-neutral-500 shrink-0" />
                            )
                          ) : (
                            <BookOpen size={13} className="text-amber-500/80 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-neutral-200 truncate">
                            {group.bookTitle}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-neutral-400 bg-neutral-800/80 px-2 py-0.5 rounded-full shrink-0 ml-2 tabular-nums">
                          {group.items.length}
                        </span>
                      </button>

                      {!isCollapsed && (
                        <div className="flex flex-col gap-1 pl-1">
                          {group.items.map((m) => (
                            <button
                              key={`${m.sourceRecordKey}-${m.field}`}
                              type="button"
                              onClick={() => handleOpenMatch(m)}
                              className="group w-full text-left px-3 py-2.5 rounded-md border border-transparent hover:border-neutral-800 hover:bg-neutral-900/60 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-semibold text-amber-400 shrink-0">
                                    {m.sourceReference ?? m.sourceRecordKey}
                                  </span>
                                  <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-400 border border-neutral-800 shrink-0">
                                    {m.field}
                                  </span>
                                  {m.mentionCount > 1 && (
                                    <span className="text-[10px] text-amber-400/80 font-medium shrink-0">
                                      {m.mentionCount}×
                                    </span>
                                  )}
                                  {m.sourceTitle &&
                                    m.sourceTitle !== m.sourceReference && (
                                      <span className="text-xs text-neutral-500 truncate">
                                        {m.sourceTitle}
                                      </span>
                                    )}
                                </div>
                                <ArrowUpRight
                                  size={13}
                                  className="text-neutral-600 group-hover:text-amber-400 shrink-0 transition-colors"
                                />
                              </div>
                              <p className="text-xs leading-relaxed text-neutral-300">
                                {highlightCitationInSnippet(m.snippet, m.rawCitation)}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  )
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

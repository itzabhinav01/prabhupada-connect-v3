import { useEffect, useRef, useState } from 'react'

import { useNavigationStore } from '../../stores/useNavigationStore'
import { READING_WIDTH_PX, useReaderStore } from '../../stores/useReaderStore'
import type { VerseRecord } from '../../types/scripture'
import { VerseView } from './VerseView'

const chapterScrollMemory = new Map<string, number>()

function getSavedScrollTop(tabId: string | undefined, scrollKey: string): number | undefined {
  if (tabId && chapterScrollMemory.has(`${tabId}:${scrollKey}`)) {
    return chapterScrollMemory.get(`${tabId}:${scrollKey}`)
  }
  return chapterScrollMemory.get(scrollKey)
}

function saveScrollTop(tabId: string | undefined, scrollKey: string, top: number) {
  chapterScrollMemory.set(scrollKey, top)
  if (tabId) {
    chapterScrollMemory.set(`${tabId}:${scrollKey}`, top)
  }
}

export function ContinuousReader({
  records,
  citationCounts,
  isActive = true,
  tabId,
}: {
  records: VerseRecord[]
  citationCounts?: Record<string, number>
  isActive?: boolean
  tabId?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map())
  const readingWidth = useReaderStore((s) => s.readingWidth)
  const activeVerseId = useNavigationStore((s) => s.activeVerseId)
  const setActiveVerse = useNavigationStore((s) => s.setActiveVerse)
  const jumpToken = useNavigationStore((s) => s.jumpToken)
  const selectedChapterKey = useNavigationStore((s) => s.selectedChapter?.chapterKey ?? null)
  const selectedBookKey = useNavigationStore((s) => s.selectedBook?.bookKey ?? '')
  const scrollKey = `${selectedBookKey}:${selectedChapterKey ?? 'default'}`

  const restoredForChapterRef = useRef<string | null>(null)
  const restoredJumpTokenRef = useRef<number>(-1)
  const suppressScrollSyncRef = useRef(false)
  const wasActiveRef = useRef(isActive)

  const targetIdx = activeVerseId ? records.findIndex((r) => r.recordKey === activeVerseId) : 0
  const minRequiredCount = Math.min(records.length, Math.max(30, (targetIdx >= 0 ? targetIdx : 0) + 12))
  const [streamState, setStreamState] = useState<{ records: VerseRecord[]; count: number }>({
    records,
    count: minRequiredCount,
  })
  const baseCount = streamState.records === records ? streamState.count : minRequiredCount
  const renderedCount = records.length <= 40 ? records.length : Math.min(records.length, Math.max(baseCount, minRequiredCount))
  const visibleRecords = renderedCount >= records.length ? records : records.slice(0, renderedCount)

  // Incrementally stream large chapters (>40 verses) in batches of 40 per animation frame
  // so initial paint stays instant while the full chapter becomes scrollable/searchable smoothly.
  useEffect(() => {
    if (!isActive || records.length <= 40) return
    if (renderedCount >= records.length) return
    const rafId = requestAnimationFrame(() => {
      setStreamState((prev) => {
        const start = prev.records === records ? Math.max(prev.count, minRequiredCount) : minRequiredCount
        return {
          records,
          count: Math.min(records.length, start + 40),
        }
      })
    })
    return () => cancelAnimationFrame(rafId)
  }, [isActive, records, renderedCount, minRequiredCount])

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!isActive || suppressScrollSyncRef.current) return
    const top = e.currentTarget.scrollTop
    // If scrollTop is 0 but scrollHeight <= clientHeight, the content hasn't rendered or is empty;
    // don't overwrite a positive saved position!
    if (top === 0 && e.currentTarget.scrollHeight <= e.currentTarget.clientHeight) {
      return
    }
    saveScrollTop(tabId, scrollKey, top)
  }

  // Save scroll position immediately as this tab becomes inactive:
  useEffect(() => {
    if (!isActive && wasActiveRef.current) {
      const container = containerRef.current
      if (container && container.scrollTop > 0) {
        saveScrollTop(tabId, scrollKey, container.scrollTop)
      }
    }
    wasActiveRef.current = isActive
  }, [isActive, scrollKey, tabId])

  // Restore scroll position whenever this tab transitions from inactive to active:
  useEffect(() => {
    if (!isActive || records.length === 0) return

    const container = containerRef.current
    if (!container) return

    const savedTop = getSavedScrollTop(tabId, scrollKey)
    if (savedTop !== undefined && savedTop > 0) {
      suppressScrollSyncRef.current = true
      container.scrollTop = savedTop
      // Re-apply on animation frames and short timeout to allow Header insertion and flex layout to settle
      const rafId = requestAnimationFrame(() => {
        if (container) container.scrollTop = savedTop
      })
      const timer50 = window.setTimeout(() => {
        if (container) container.scrollTop = savedTop
      }, 50)
      const timer200 = window.setTimeout(() => {
        suppressScrollSyncRef.current = false
      }, 200)
      return () => {
        cancelAnimationFrame(rafId)
        window.clearTimeout(timer50)
        window.clearTimeout(timer200)
      }
    }

    // Fallback: scroll active verse into view
    const currentActiveVerse = activeVerseId ?? useNavigationStore.getState().activeVerseId
    if (currentActiveVerse) {
      const targetEl = itemRefs.current.get(currentActiveVerse)
      if (targetEl) {
        suppressScrollSyncRef.current = true
        targetEl.scrollIntoView({ behavior: 'instant', block: 'start' })
        const rafId = requestAnimationFrame(() => {
          targetEl.scrollIntoView({ behavior: 'instant', block: 'start' })
        })
        const timer = window.setTimeout(() => {
          suppressScrollSyncRef.current = false
        }, 200)
        return () => {
          cancelAnimationFrame(rafId)
          window.clearTimeout(timer)
        }
      }
    }
  }, [isActive, records, scrollKey, tabId, activeVerseId])

  // Scroll restoration: smoothly scroll to activeVerseId when jumpToken changes,
  // or restore exact pixel position when returning to a chapter.
  useEffect(() => {
    if (records.length === 0 || !isActive) return
    const chapterChanged = restoredForChapterRef.current !== selectedChapterKey
    const jumped = restoredJumpTokenRef.current !== jumpToken
    if (!chapterChanged && !jumped) return

    restoredForChapterRef.current = selectedChapterKey
    restoredJumpTokenRef.current = jumpToken

    const container = containerRef.current
    if (!container) return

    // Explicit jump requested (e.g. clicked verse in TOC, search hit, or citation link):
    if (jumped && activeVerseId) {
      const targetEl = itemRefs.current.get(activeVerseId)
      if (targetEl) {
        suppressScrollSyncRef.current = true
        targetEl.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' })
        const timer = window.setTimeout(() => {
          suppressScrollSyncRef.current = false
        }, 150)
        return () => window.clearTimeout(timer)
      }
    }

    // Returning to a chapter already scrolled in: restore exact pixel position
    const savedTop = getSavedScrollTop(tabId, scrollKey)
    if (savedTop !== undefined && savedTop > 0) {
      suppressScrollSyncRef.current = true
      container.scrollTop = savedTop
      const rafId = requestAnimationFrame(() => {
        if (container) container.scrollTop = savedTop
      })
      const timer = window.setTimeout(() => {
        suppressScrollSyncRef.current = false
      }, 150)
      return () => {
        cancelAnimationFrame(rafId)
        window.clearTimeout(timer)
      }
    }

    // Initial load: scroll to active verse or top of chapter
    const targetKey = activeVerseId ?? records[0]?.recordKey
    if (targetKey) {
      const targetEl = itemRefs.current.get(targetKey)
      if (targetEl) {
        suppressScrollSyncRef.current = true
        targetEl.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' })
        const timer = window.setTimeout(() => {
          suppressScrollSyncRef.current = false
        }, 150)
        return () => window.clearTimeout(timer)
      }
    }
  }, [selectedChapterKey, jumpToken, records, activeVerseId, scrollKey, isActive, tabId])

  // Track active verse via IntersectionObserver as user scrolls
  useEffect(() => {
    const container = containerRef.current
    if (!container || records.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (!isActive || suppressScrollSyncRef.current) return
        // Pick the topmost visible entry
        const visibleEntries = entries.filter((e) => e.isIntersecting)
        if (visibleEntries.length > 0) {
          // Sort by top coordinate relative to viewport
          visibleEntries.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
          const topKey = visibleEntries[0].target.getAttribute('data-verse-key')
          if (topKey && topKey !== useNavigationStore.getState().activeVerseId) {
            setActiveVerse(topKey)
          }
        }
      },
      {
        root: container,
        rootMargin: '-5% 0px -75% 0px',
        threshold: 0,
      },
    )

    itemRefs.current.forEach((el) => {
      observer.observe(el)
    })

    return () => observer.disconnect()
  }, [records, renderedCount, setActiveVerse, isActive])

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      data-reader-canvas
      className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden scrollbar-thin"
    >
      <div
        className="mx-auto px-6 py-8 flex flex-col gap-8"
        style={{ maxWidth: READING_WIDTH_PX[readingWidth] }}
      >
        {visibleRecords.map((record) => (
          <div
            key={record.recordKey}
            data-verse-key={record.recordKey}
            ref={(node) => {
              if (node) {
                itemRefs.current.set(record.recordKey, node)
              } else {
                itemRefs.current.delete(record.recordKey)
              }
            }}
            className="w-full"
          >
            <VerseView record={record} quotedInCount={citationCounts?.[record.recordKey] ?? 0} />
          </div>
        ))}
      </div>
    </div>
  )
}

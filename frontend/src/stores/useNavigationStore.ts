import { create } from 'zustand'

import { getBookFolders, getBookToc, getBooks, getChapterRecords, getVerseRecord, saveSetting, type BookFolder } from '../services/api'
import type { Book, TocChapter, VerseRecord } from '../types/scripture'
import { debounce } from '../utils/debounce'
import { useStudyStore } from './useStudyStore'

export type ReadingMode = 'continuous' | 'focus'

const debouncedSaveReadingMode = debounce(
  (mode: ReadingMode) => void saveSetting('readingMode', JSON.stringify(mode)),
  400,
)

interface NavigationState {
  books: Book[]
  /** The user's custom book folders (Settings → Corpus & Books) — kept here
   * rather than fetched locally by each consumer so the Library catalog and
   * Sidebar both see the same list without duplicating the fetch. */
  folders: BookFolder[]
  /** Sidebar book order the user dragged into place (a list of `bookKey`s,
   * the virtual `'CC'` key included) — `[]` means "no override." */
  customBookOrder: string[]
  selectedBook: Book | null
  toc: TocChapter[]
  selectedChapter: TocChapter | null
  chapterRecords: VerseRecord[]
  activeVerseId: string | null
  /** Bumped by `jumpToVerse` so the continuous reader knows to scroll —
   * plain scroll-driven `setActiveVerse` calls leave it untouched. */
  jumpToken: number
  readingMode: ReadingMode

  isLoadingBooks: boolean
  isLoadingToc: boolean
  isLoadingChapter: boolean
  error: string | null

  loadBooks: () => Promise<void>
  loadFolders: () => Promise<void>
  saveCustomBookOrder: (order: string[]) => Promise<void>
  selectBook: (book: Book, initialChapterKey?: string) => Promise<void>
  selectChapter: (chapter: TocChapter) => Promise<void>
  setActiveVerse: (verseId: string) => void
  jumpToVerse: (verseId: string) => void
  toggleReadingMode: () => void
  setReadingMode: (mode: ReadingMode) => void
  nextVerse: () => void
  prevVerse: () => void
  nextChapter: () => Promise<void>
  prevChapter: (landOnLastVerse?: boolean) => Promise<void>
  /** Jumps to a citation target (bookKey/chapterKey/recordKey), verifying
   * the verse actually exists in this corpus before navigating anywhere. */
  navigateToCitation: (bookKey: string, chapterKey: string, recordKey: string) => Promise<boolean>
}

let navSeq = 0
let inflightTarget: { bookKey: string; chapterKey?: string } | null = null

/** True while `selectBook` or `selectChapter` is already fetching this target,
 * allowing `useReaderTabSync` to avoid firing a duplicate IPC load. */
export function isNavigatingTo(bookKey: string, chapterKey?: string): boolean {
  if (!inflightTarget || inflightTarget.bookKey !== bookKey) return false
  if (!chapterKey) return true
  return inflightTarget.chapterKey === chapterKey
}

export const useNavigationStore = create<NavigationState>((set, get) => ({
  books: [],
  folders: [],
  customBookOrder: [],
  selectedBook: null,
  toc: [],
  selectedChapter: null,
  chapterRecords: [],
  activeVerseId: null,
  jumpToken: 0,
  readingMode: 'continuous',

  isLoadingBooks: false,
  isLoadingToc: false,
  isLoadingChapter: false,
  error: null,

  loadBooks: async () => {
    set({ isLoadingBooks: true, error: null })
    try {
      const books = await getBooks()
      set({ books, isLoadingBooks: false })
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e), isLoadingBooks: false })
    }
    void get().loadFolders()
  },

  loadFolders: async () => {
    try {
      const folders = await getBookFolders()
      set({ folders })
    } catch {
      set({ folders: [] })
    }
  },

  saveCustomBookOrder: async (order: string[]) => {
    set({ customBookOrder: order })
    await saveSetting('customBookOrder', JSON.stringify(order))
  },

  selectBook: async (book: Book, initialChapterKey?: string) => {
    const seq = ++navSeq
    inflightTarget = { bookKey: book.bookKey, chapterKey: initialChapterKey }
    set({
      selectedBook: book,
      toc: [],
      selectedChapter: null,
      chapterRecords: [],
      activeVerseId: null,
      isLoadingToc: true,
      isLoadingChapter: true,
      error: null,
    })
    try {
      const toc = await getBookToc(book.bookKey)
      if (seq !== navSeq) return
      set({ toc, isLoadingToc: false })

      if (toc.length > 0) {
        const targetChapter = initialChapterKey
          ? toc.find((c) => c.chapterKey === initialChapterKey) ?? toc[0]
          : toc[0]
        inflightTarget = { bookKey: book.bookKey, chapterKey: targetChapter.chapterKey }
        set({ selectedChapter: targetChapter })

        const records = await getChapterRecords(book.bookKey, targetChapter.chapterKey)
        if (seq !== navSeq) return

        void useStudyStore.getState().loadChapterStudyData(records)
        const currentActive = get().activeVerseId
        set({
          chapterRecords: records,
          activeVerseId:
            currentActive && records.some((r) => r.recordKey === currentActive)
              ? currentActive
              : records[0]?.recordKey ?? null,
          isLoadingChapter: false,
          error: null,
        })
      } else {
        set({ isLoadingChapter: false })
      }
    } catch (e) {
      if (seq === navSeq) {
        set({
          error: e instanceof Error ? e.message : String(e),
          isLoadingToc: false,
          isLoadingChapter: false,
        })
      }
    } finally {
      if (seq === navSeq) {
        inflightTarget = null
        if (get().isLoadingToc) set({ isLoadingToc: false })
        if (get().isLoadingChapter) set({ isLoadingChapter: false })
      }
    }
  },

  selectChapter: async (chapter: TocChapter) => {
    const { selectedBook } = get()
    if (!selectedBook) return
    const seq = ++navSeq
    inflightTarget = { bookKey: selectedBook.bookKey, chapterKey: chapter.chapterKey }
    set({ selectedChapter: chapter, chapterRecords: [], isLoadingChapter: true, error: null })
    try {
      const records = await getChapterRecords(selectedBook.bookKey, chapter.chapterKey)
      if (seq !== navSeq) return

      void useStudyStore.getState().loadChapterStudyData(records)
      const currentActive = get().activeVerseId
      set({
        chapterRecords: records,
        activeVerseId:
          currentActive && records.some((r) => r.recordKey === currentActive)
            ? currentActive
            : records[0]?.recordKey ?? null,
        isLoadingChapter: false,
        error: null,
      })
    } catch (e) {
      if (seq === navSeq) {
        set({ error: e instanceof Error ? e.message : String(e), isLoadingChapter: false })
      }
    } finally {
      if (seq === navSeq) {
        inflightTarget = null
        if (get().isLoadingChapter) {
          set({ isLoadingChapter: false })
        }
      }
    }
  },

  setActiveVerse: (verseId: string) => set({ activeVerseId: verseId }),

  jumpToVerse: (verseId: string) => set((s) => ({ activeVerseId: verseId, jumpToken: s.jumpToken + 1 })),

  toggleReadingMode: () =>
    set((s) => {
      const readingMode = s.readingMode === 'continuous' ? 'focus' : 'continuous'
      debouncedSaveReadingMode(readingMode)
      return { readingMode }
    }),

  setReadingMode: (mode: ReadingMode) => {
    set({ readingMode: mode })
    debouncedSaveReadingMode(mode)
  },

  nextVerse: () => {
    const { chapterRecords, activeVerseId } = get()
    const idx = chapterRecords.findIndex((r) => r.recordKey === activeVerseId)
    if (idx === -1) return
    if (idx < chapterRecords.length - 1) {
      const nextKey = chapterRecords[idx + 1].recordKey
      set((s) => ({ activeVerseId: nextKey, jumpToken: s.jumpToken + 1 }))
    } else {
      void get().nextChapter()
    }
  },

  prevVerse: () => {
    const { chapterRecords, activeVerseId } = get()
    const idx = chapterRecords.findIndex((r) => r.recordKey === activeVerseId)
    if (idx === -1) return
    if (idx > 0) {
      const prevKey = chapterRecords[idx - 1].recordKey
      set((s) => ({ activeVerseId: prevKey, jumpToken: s.jumpToken + 1 }))
    } else {
      void get().prevChapter(true)
    }
  },

  nextChapter: async () => {
    const { toc, selectedChapter } = get()
    if (!selectedChapter) return
    const idx = toc.findIndex((c) => c.chapterKey === selectedChapter.chapterKey)
    if (idx === -1 || idx >= toc.length - 1) return
    await get().selectChapter(toc[idx + 1])
    const records = get().chapterRecords
    if (records.length > 0) {
      const firstKey = records[0].recordKey
      set((s) => ({ activeVerseId: firstKey, jumpToken: s.jumpToken + 1 }))
    }
  },

  prevChapter: async (landOnLastVerse = false) => {
    const { toc, selectedChapter } = get()
    if (!selectedChapter) return
    const idx = toc.findIndex((c) => c.chapterKey === selectedChapter.chapterKey)
    if (idx <= 0) return
    await get().selectChapter(toc[idx - 1])
    const records = get().chapterRecords
    if (records.length > 0) {
      const targetKey = landOnLastVerse ? records[records.length - 1].recordKey : records[0].recordKey
      set((s) => ({ activeVerseId: targetKey, jumpToken: s.jumpToken + 1 }))
    }
  },

  navigateToCitation: async (bookKey: string, chapterKey: string, recordKey: string) => {
    const verse = await getVerseRecord(recordKey).catch(() => null)
    if (!verse) return false
    const resolvedRecordKey = verse.recordKey

    let { books } = get()
    if (books.length === 0) {
      await get().loadBooks()
      books = get().books
    }
    const book = books.find((b) => b.bookKey === bookKey)
    if (!book) return false

    const alreadyOnBook = get().selectedBook?.bookKey === bookKey
    if (!alreadyOnBook) {
      await get().selectBook(book, chapterKey)
    } else if (get().selectedChapter?.chapterKey !== chapterKey) {
      let toc = get().toc
      if (toc.length === 0) {
        toc = await getBookToc(bookKey).catch(() => [])
        set({ toc })
      }
      const chapter = toc.find((c) => c.chapterKey === chapterKey)
      if (chapter) {
        await get().selectChapter(chapter)
      }
    }
    get().jumpToVerse(resolvedRecordKey)
    return true
  },
}))

/** Seeds readingMode from persisted settings at startup without triggering
 * a redundant save. */
export function hydrateReadingMode(readingMode: ReadingMode) {
  useNavigationStore.setState({ readingMode })
}

/** Seeds the sidebar's custom book order from persisted settings at startup
 * without triggering a redundant save. */
export function hydrateCustomBookOrder(order: string[]) {
  useNavigationStore.setState({ customBookOrder: order })
}

if (import.meta.env.DEV) {
  // Dev-only escape hatch so the store can be driven directly from an
  // external devtools/CDP session for automated verification, without
  // depending on fragile DOM click simulation.
  ;(window as unknown as { __navStore: typeof useNavigationStore }).__navStore = useNavigationStore
}

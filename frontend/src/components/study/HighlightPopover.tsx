import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Tag, Trash2 } from 'lucide-react'

import type { Highlight } from '../../types/study'
import { useHighlightPaletteStore } from '../../stores/useHighlightPaletteStore'

export function HighlightPopover({
  highlight,
  anchorEl,
  onClose,
  onDelete,
  onChangeColor,
  onUpdateTags,
}: {
  highlight: Highlight
  anchorEl: HTMLElement
  onClose: () => void
  onDelete: () => void
  onChangeColor: (color: string) => void
  onUpdateTags?: (tags: string | null) => void
}) {
  const rect = anchorEl.getBoundingClientRect()
  const highlightColors = useHighlightPaletteStore((s) => s.palette)
  const [tagInput, setTagInput] = useState(highlight.tags ?? '')

  useEffect(() => {
    const handleDown = (e: MouseEvent) => {
      const el = document.getElementById('highlight-popover')
      if (el && !el.contains(e.target as Node)) onClose()
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handleDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  const handleSaveTags = () => {
    const cleaned = tagInput.trim() || null
    onUpdateTags?.(cleaned)
  }

  return createPortal(
    <div
      id="highlight-popover"
      className="fixed z-50 flex flex-col gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 p-2 shadow-2xl min-w-[220px]"
      style={{
        left: Math.max(120, Math.min(window.innerWidth - 130, rect.left + rect.width / 2)),
        top: rect.top,
        transform: 'translate(-50%, calc(-100% - 8px))',
      }}
    >
      <div className="flex items-center gap-1.5 justify-between">
        <div className="flex items-center gap-1">
          {highlightColors.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onChangeColor(c.hex)}
              className="w-5 h-5 rounded-full border border-black/20 hover:scale-110 transition-transform"
              style={{ backgroundColor: c.hex, boxShadow: c.hex === highlight.color ? '0 0 0 2px white' : 'none' }}
              title={c.label}
            />
          ))}
        </div>
        <div className="w-px h-4 bg-neutral-700 mx-0.5" />
        <button
          type="button"
          onClick={onDelete}
          className="p-1 rounded-md text-red-400 hover:bg-neutral-800"
          title="Remove highlight"
        >
          <Trash2 size={13} />
        </button>
      </div>

      {onUpdateTags && (
        <div className="flex items-center gap-1 pt-1 border-t border-neutral-800">
          <Tag size={12} className="text-amber-500/80 shrink-0 ml-0.5" />
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleSaveTags()
              }
            }}
            placeholder="Add tag or comment (shows on hover)..."
            className="flex-1 bg-neutral-950 border border-neutral-800 focus:border-amber-500/70 rounded px-1.5 py-0.5 text-xs text-neutral-200 placeholder:text-neutral-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSaveTags}
            className="p-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-medium"
            title="Save tag or comment (or press Enter)"
          >
            <Check size={12} />
          </button>
        </div>
      )}
    </div>,
    document.body,
  )
}

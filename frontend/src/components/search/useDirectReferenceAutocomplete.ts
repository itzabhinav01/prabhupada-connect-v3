import { useEffect, useRef, useState } from 'react'

import {
  getDirectReferenceSuggestions,
  isReferenceQuery,
  type ReferenceSuggestion,
} from '../../services/directReference'

/** Drives the "@" direct-reference autocomplete for any search input: not
 * active at all until the text starts with "@", then debounced IPC calls
 * into the Rust-side grammar (see `direct_reference.rs`) keep the
 * suggestion list current as the user types. */
export function useDirectReferenceAutocomplete(query: string) {
  const [suggestions, setSuggestions] = useState<ReferenceSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const debounceRef = useRef<number | null>(null)
  const reqSeqRef = useRef(0)
  const active = isReferenceQuery(query)

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    const seq = ++reqSeqRef.current
    if (!active) {
      setSuggestions([])
      setLoading(false)
      setSelectedIndex(0)
      return
    }
    setLoading(true)
    debounceRef.current = window.setTimeout(() => {
      getDirectReferenceSuggestions(query, 20)
        .then((next) => {
          if (seq !== reqSeqRef.current) return
          setSuggestions(next)
          setSelectedIndex(0)
        })
        .catch(() => {
          if (seq !== reqSeqRef.current) return
          setSuggestions([])
          setSelectedIndex(0)
        })
        .finally(() => {
          if (seq === reqSeqRef.current) setLoading(false)
        })
    }, 60)
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
    }
  }, [query, active])

  const clampedIndex = suggestions.length > 0 ? Math.min(selectedIndex, suggestions.length - 1) : 0

  return {
    active,
    suggestions,
    loading,
    selectedIndex: clampedIndex,
    setSelectedIndex,
  }
}

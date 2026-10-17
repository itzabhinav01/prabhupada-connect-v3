// Classifies each purport paragraph so it can be rendered with the right
// structural treatment (quoted 4-line verse, dialogue turn, bold section
// subheading, or plain prose), and formats flattened Sanskrit verses into
// traditional 4-line śloka (pāda) layout matching vedabase.io.

const IAST_DIACRITICS = /[āīūṛṝḷḹēōñṅṇṃṁḥśṣṭḍ]/gi

const ENGLISH_PROSE_WORDS =
  /\b(the|and|that|this|with|from|which|because|however|therefore|when|where|what|there|their|they|have|has|had|will|would|should|could|about|into|only|also|very|much|every|other|some|such|must|cannot)\b/i

/** Cleans stray OCR / Folio audio artifacts or unescaped backslashes from Devanagari text. */
export function cleanDevanagari(raw: string): string {
  if (!raw) return ''
  return raw
    .replace(/\\?\*?[ब|औ|स].*?(?:औदिओ|सम्प्ले|audio|sample).*$/gim, '')
    .replace(/\\न्तरेन्/g, '\nन्तरेन्')
    .replace(/\?\\नहम्/g, '?\nअहम्')
    .replace(/\\+\s*$/gm, '')
    .trim()
}

/** True when a paragraph is a quoted Sanskrit/Bengali śloka in Roman transliteration. */
export function isQuotedVerse(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > 700) return false
  if (ENGLISH_PROSE_WORDS.test(trimmed)) return false
  const alphaChars = trimmed.match(/[A-Za-zāīūṛṝḷḹēōñṅṇṃṁḥśṣṭḍ]/g) ?? []
  if (alphaChars.length < 12) return false
  const diacriticChars = trimmed.match(IAST_DIACRITICS) ?? []
  const ratio = diacriticChars.length / alphaChars.length

  // High confidence diacritic ratio (lowered from 0.11 to 0.05 to catch verses like imaṁ vivasvate at 0.09)
  if (ratio >= 0.05) return true

  // Also match verses containing typical Sanskrit/Bengali meter indicators or speaker declarations
  if (
    diacriticChars.length >= 2 &&
    /\b(?:uvāca|uvācuḥ|iti|tathā|sadā|eva|caiva|bhavet|syāt|bhavān|viduḥ|mama|te|vai|api|kahe|bale|prabhu)\b/i.test(trimmed)
  ) {
    return true
  }

  return false
}

/** Counts Sanskrit/Bengali vowel nuclei (syllables) in a transliterated word. */
function countSyllablesInWord(word: string): number {
  const matches = word.toLowerCase().match(/ai|au|[aāiīuūṛṝḷḹeēoō]/g)
  return matches ? matches.length : word.length > 0 ? 1 : 0
}

/** Splits an array of words into `numLines` balanced lines by Sanskrit syllable count. */
function splitWordsBySyllables(words: string[], numLines: number): string[] {
  if (words.length < numLines) return [words.join(' ')]
  const sylls = words.map(countSyllablesInWord)
  const total = sylls.reduce((a, b) => a + b, 0)
  if (total === 0) return [words.join(' ')]

  const lines: string[] = []
  let startIdx = 0
  let cumulative = 0

  for (let lineIdx = 1; lineIdx < numLines; lineIdx++) {
    const target = (total * lineIdx) / numLines
    let bestEnd = startIdx + 1
    let bestDist = Infinity

    // Leave at least (numLines - lineIdx) words for remaining lines
    const maxEnd = words.length - (numLines - lineIdx)
    let running = cumulative
    for (let i = startIdx; i < maxEnd; i++) {
      running += sylls[i]
      const dist = Math.abs(running - target)
      if (dist <= bestDist) {
        bestDist = dist
        bestEnd = i + 1
      } else {
        break
      }
    }

    lines.push(words.slice(startIdx, bestEnd).join(' '))
    cumulative += sylls.slice(startIdx, bestEnd).reduce((a, b) => a + b, 0)
    startIdx = bestEnd
  }

  lines.push(words.slice(startIdx).join(' '))
  return lines
}

export const SPEAKER_START_RE =
  /^(?:[\s]*)([A-Za-z\p{L}\-'\s]+?\b(?:uvāca|uvācuḥ|ūcuḥ|kahe|kahena|bale|bolilā)|brahmovāca|devy uvāca)\s*[\r\n]+([\s\S]+)$/u

export const SPEAKER_INLINE_RE =
  /^([A-Za-z\p{L}\-'\s]{2,35}?\b(?:uvāca|uvācuḥ|ūcuḥ|kahe|kahena|bale|bolilā)|brahmovāca|devy uvāca)\s+([a-z\p{L}\-].{12,})$/u

export const SPEAKER_LINE_RE =
  /^([A-Za-z\p{L}\-'\s]+?\b(?:uvāca|uvācuḥ|ūcuḥ|kahe|kahena|bale|bolilā)|brahmovāca|devy uvāca)\s*$/u

/** Heals OCR/Folio word wraps inside a quoted Sanskrit verse and formats it
 * into traditional śloka lines (pādas) matching vedabase.io. */
export function formatQuotedVerse(raw: string): string {
  if (!raw) return ''

  // Clean glued section titles at start e.g. "Introductionoṁ", "Prefaceoṁ", etc.
  const cleanRaw = raw
    .replace(/^Introduction\s*(oṁ|om|\b)/i, '$1')
    .replace(/^Preface\s*(oṁ|om|\b)/i, '$1')
    .replace(/^Foreword\s*(oṁ|om|\b)/i, '$1')
    .replace(/\\?\*?[ब|औ|स].*?(?:औदिओ|सम्प्ले|audio|sample).*$/gim, '')
    .replace(/\\+\s*$/gm, '')
    .trim()

  // 1. Separate speaker declaration (e.g. "dhṛtarāṣṭra uvāca", "arjuna uvāca")
  // so it is NEVER merged into the meter of the verse!
  const speakerMatch = cleanRaw.match(SPEAKER_START_RE)
  if (speakerMatch) {
    const speaker = speakerMatch[1].trim()
    const rest = speakerMatch[2].trim()
    return `${speaker}\n${formatQuotedVerse(rest)}`
  }

  const inlineSpeakerMatch = cleanRaw.match(SPEAKER_INLINE_RE)
  if (inlineSpeakerMatch) {
    const speaker = inlineSpeakerMatch[1].trim()
    const rest = inlineSpeakerMatch[2].trim()
    return `${speaker}\n${formatQuotedVerse(rest)}`
  }

  if (SPEAKER_LINE_RE.test(cleanRaw)) {
    return cleanRaw
  }

  const healed = cleanRaw
    // Heal hyphenated line wraps like "bhakty-\nupahṛtam" -> "bhakty-upahṛtam"
    .replace(/-\s*\r?\n\s*/g, '-')
    // Heal stray single-char diacritic wraps like "yogina\nḥ" -> "yoginaḥ"
    .replace(/\r?\n\s*([ḥṁṃm])(?=\s|$)/gi, '$1')
    // Heal OCR trailing asterisks / footnote markers
    .replace(/\s*[*]+\s*$/g, '')
    .replace(/\s+[*]+(?=\s|$)/g, '')
    // Heal known split Sanskrit compounds in JSD/SSR/QFE
    .replace(/\bprayatātm\s+anaḥ\b/gi, 'prayatātmanaḥ')
    .replace(/\bmānā\s+pamānayoḥ\b/gi, 'mānāpamānayoḥ')
    .replace(/\bloṣṭrāśm\s+a-kāñcanaḥ\b/gi, 'loṣṭrāśma-kāñcanaḥ')
    .replace(/\bbhūta-mah\s+eśvaram\b/gi, 'bhūta-maheśvaram')
    .trim()

  let rawLines = healed
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  if (rawLines.length === 0) return ''

  // Milestone 3.4: Extract trailing citation (e.g. [Bs. 5.54], (SB 7.5.23))
  let trailingCitation: string | null = null
  if (
    rawLines.length > 1 &&
    /^(?:\[|\()(?:Bg|SB|Cc|Bs|ŚU|Gītā|Brs|NoI|Iso|\d).*?(?:\]|\))$/i.test(rawLines[rawLines.length - 1])
  ) {
    trailingCitation = rawLines.pop()!
  }

  // Milestone 3.4: If rawLines has > 4 lines (e.g. 5 lines due to an accidental line-break like "dadāti\n sva-padāntikam"),
  // merge adjacent fragment lines where both are under standard 7-8 syllable pāda length, or one is an orphaned tail.
  if (rawLines.length > 4) {
    const merged: string[] = []
    let i = 0
    while (i < rawLines.length) {
      const cur = rawLines[i]
      if (i + 1 < rawLines.length) {
        const nxt = rawLines[i + 1]
        const s1 = cur.split(/\s+/).reduce((acc, w) => acc + countSyllablesInWord(w), 0)
        const s2 = nxt.split(/\s+/).reduce((acc, w) => acc + countSyllablesInWord(w), 0)
        if (s1 < 7 && s2 < 7 && s1 + s2 >= 6 && s1 + s2 <= 14) {
          merged.push(`${cur} ${nxt}`)
          i += 2
          continue
        } else if ((s2 <= 3 || nxt.split(/\s+/).length === 1) && s1 < 8 && s1 + s2 <= 12) {
          merged.push(`${cur} ${nxt}`)
          i += 2
          continue
        } else if ((s1 <= 3 || cur.split(/\s+/).length === 1) && s2 < 8 && s1 + s2 <= 12) {
          merged.push(`${cur} ${nxt}`)
          i += 2
          continue
        }
      }
      merged.push(cur)
      i++
    }
    rawLines = merged
  }

  const result = (() => {
    // If already 4 or more lines (standard 4-line śloka), DO NOT scramble or re-slice!
    if (rawLines.length >= 4) {
      return rawLines.join('\n')
    }

    // If exactly 3 lines (e.g. 3 pādas), keep them
    if (rawLines.length === 3) {
      return rawLines.join('\n')
    }

    // 2 half-verses (each containing 2 pādas): split each half-verse into 2 lines -> 4 lines
    if (rawLines.length === 2) {
      const w0 = rawLines[0].split(/\s+/)
      const w1 = rawLines[1].split(/\s+/)
      const s0 = w0.reduce((acc, w) => acc + countSyllablesInWord(w), 0)
      const s1 = w1.reduce((acc, w) => acc + countSyllablesInWord(w), 0)
      if (s0 >= 13 && s1 >= 13 && w0.length >= 3 && w1.length >= 3) {
        return [...splitWordsBySyllables(w0, 2), ...splitWordsBySyllables(w1, 2)].join('\n')
      }
      return rawLines.join('\n')
    }

    // Single flat line: split into 4 pādas (or 2 lines for a short half-śloka)
    const words = healed.split(/\s+/).filter(Boolean)
    const totalSyllables = words.reduce((acc, w) => acc + countSyllablesInWord(w), 0)
    if (words.length >= 6 && totalSyllables >= 20) {
      return splitWordsBySyllables(words, 4).join('\n')
    }
    if (words.length >= 4 && totalSyllables >= 12) {
      return splitWordsBySyllables(words, 2).join('\n')
    }

    return rawLines.join('\n')
  })()

  return trailingCitation ? `${result}\n${trailingCitation}` : result
}

// Explicit code headings like "JSD 5.3: Making Friends with the Mind", "RTW 2.1: ...", "2.1 Everyone Can See God"
const CODE_HEADING_RE = /^(?:[A-ZĀĪŪŚṢṚḶ]{2,10}\s+)?\d+(?:\.\d+)+\s*:?\s+\S/u

// Numbered chapter headings like "5. Yoga and Meditation"
const NUMBERED_HEADING_RE = /^\d+\.\s+[A-ZŚĀĪŪṚḶ][^.!?]+$/u

const SIGN_OFF_WORDS =
  /\b(18\d\d|19\d\d|20\d\d|Publishers?|Editors?|Author|Swami|Goswami|Gosvāmī|Translated|January|February|March|April|May|June|July|August|September|October|November|December)\b/i

const MINOR_TITLE_WORDS = new Set([
  'of',
  'the',
  'in',
  'on',
  'to',
  'for',
  'and',
  'or',
  'a',
  'an',
  'with',
  'from',
  'by',
  'as',
  'at',
  'into',
  'vs',
  'vs.',
  'is',
  'are',
])

export const SCRIPTURE_MARKERS = new Set(['SYNONYMS', 'TRANSLATION', 'PURPORT', 'SŪTRA', 'SUTRA', 'TEXT'])

/** A dialogue turn with colon: "Speaker Name: spoken text...". */
const DIALOGUE_COLON_RE =
  /^([A-ZŚĀĪŪṚḶṄÑṆṬḌṢ][\p{L}.'’\-]*(?:\s+(?:\([0-9]+\)|[A-ZŚĀĪŪṚḶṄÑṆṬḌṢ][\p{L}.'’\-]*)){0,4}):\s+(.+)$/su

/** A dialogue turn with period (common in Life Comes From Life, Conversations, Morning Walks):
 * "Śrīla Prabhupāda. [holding a rose in his hand]. Can any scientist...", "Dr. Singh. That is not possible." */
const DIALOGUE_PERIOD_RE =
  /^(Śrīla Prabhupāda|Dr\.\s+[A-ZŚĀĪŪṚḶ][\p{L}.'’\-]+|[A-ZŚĀĪŪṚḶ][\p{L}.'’\-]+(?:\s+[A-ZŚĀĪŪṚḶ][\p{L}.'’\-]+){0,2})\.\s+(?:\[.*?\]\.\s+)?(.+)$/su

export interface DialogueMatch {
  speakerEnd: number
}

function matchDialogue(text: string): DialogueMatch | null {
  if (CODE_HEADING_RE.test(text)) return null
  const mColon = DIALOGUE_COLON_RE.exec(text)
  if (mColon) {
    const speaker = mColon[1]
    if (speaker.length <= 40 && !/\d{2,}/.test(speaker)) {
      return { speakerEnd: speaker.length + 1 } // includes ':'
    }
  }
  const mPeriod = DIALOGUE_PERIOD_RE.exec(text)
  if (mPeriod) {
    const speaker = mPeriod[1]
    if (speaker.length <= 40 && !/\d/.test(speaker)) {
      return { speakerEnd: speaker.length + 1 } // includes '.'
    }
  }
  return null
}

/** Detects chapter/section subheadings embedded in prose across all books:
 *  1. Explicit numbered section headings (`JSD 5.3: Making Friends with the Mind`, `2.1 Everyone Can See God`)
 *  2. Predominantly uppercase headings
 *  3. Standalone Title-Case section headings (`Making Friends with the Mind`, `Understanding the Soul`) */
export function isSubheading(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > 85 || trimmed.includes('\n')) return false

  // Never classify scripture markers as prose subheadings
  if (SCRIPTURE_MARKERS.has(trimmed.toUpperCase())) return false

  // 1. Explicit section code heading like "JSD 5.3: Making Friends with the Mind" or "2.1 Everyone Can See God"
  if (CODE_HEADING_RE.test(trimmed)) return true
  if (NUMBERED_HEADING_RE.test(trimmed) && trimmed.length <= 70) return true

  // Exclude lines ending with prose sentence punctuation or brackets/parens
  if (/[.!?;,:)\]"”']$/.test(trimmed)) return false
  if (/^[—–\-([[]/.test(trimmed)) return false
  if (SIGN_OFF_WORDS.test(trimmed)) return false
  if (isQuotedVerse(trimmed)) return false

  const letters = trimmed.match(/\p{L}/gu) ?? []
  if (letters.length < 3) return false
  const upper = trimmed.match(/\p{Lu}/gu) ?? []

  // 2. All-caps subheading (excluding scripture markers)
  if (upper.length / letters.length > 0.7) return true

  // 3. Title-Case standalone heading (2 to 10 words, starts with capital letter, >= 75% of major words capitalized)
  const words = trimmed.split(/\s+/).filter(Boolean)
  if (words.length < 2 || words.length > 10) return false
  if (!/^[A-ZŚĀĪŪṚḶ"“']/.test(words[0])) return false

  const majorWords = words.filter((w) => !MINOR_TITLE_WORDS.has(w.toLowerCase().replace(/^["“']+|["”']+$/g, '')))
  if (majorWords.length === 0) return false
  const capCount = majorWords.filter((w) => /^[A-ZŚĀĪŪṚḶṄÑṆṬḌṢ]/.test(w.replace(/^["“']+/g, ''))).length
  return capCount / majorWords.length >= 0.8
}

export type ParagraphKind =
  | { kind: 'verse' }
  | { kind: 'dialogue'; speakerEnd: number }
  | { kind: 'scripture-marker'; label: string }
  | { kind: 'subheading' }
  | { kind: 'prose' }

export function classifyPurportParagraph(text: string): ParagraphKind {
  const trimmed = text.trim()
  const upper = trimmed.toUpperCase()
  if (SCRIPTURE_MARKERS.has(upper)) {
    return { kind: 'scripture-marker', label: trimmed }
  }
  if (isSubheading(text)) return { kind: 'subheading' }
  const dialogue = matchDialogue(text)
  if (dialogue) return { kind: 'dialogue', speakerEnd: dialogue.speakerEnd }
  if (isQuotedVerse(text)) return { kind: 'verse' }
  return { kind: 'prose' }
}

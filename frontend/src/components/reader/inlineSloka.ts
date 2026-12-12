/**
 * Detection of inline Sanskrit/Bengali verses, quotations, scriptural book titles,
 * and theological terms embedded inside prose purport and translation paragraphs.
 *
 * Matches the typography on vedabase.io (where mid-paragraph quotations, book titles,
 * and Sanskrit technical terms like uttamā bhakti, karma, jñāna, bhakti-latā, kaunteya pratijānīhi, etc.
 * are italicized so readers can instantly distinguish scriptural terms from English commentary).
 */

export interface InlineSlokaSpan {
  start: number
  end: number
  text: string
}

// Strictly English words that NEVER appear as valid Sanskrit vocabulary.
// Deliberately omits short dual-language words like 'me' (Sanskrit enclitic pronoun:
// 'na me bhaktaḥ praṇaśyati', 'priyo 'si me'), 'no' (Sanskrit 'na u'), 'as' (root), 'am', 'an', 'in', 'to'.
const STRICT_ENGLISH_WORDS = new Set([
  'the', 'and', 'or', 'but', 'nor', 'at', 'by', 'for', 'from', 'into', 'of', 'on', 'onto',
  'with', 'about', 'above', 'after', 'against', 'along', 'among', 'around', 'before', 'behind', 'below',
  'beneath', 'beside', 'between', 'beyond', 'during', 'except', 'inside', 'near', 'past', 'since', 'through',
  'toward', 'under', 'until', 'upon', 'within', 'without',
  'is', 'are', 'was', 'were', 'be', 'being', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'shall',
  'will', 'should', 'would', 'may', 'might', 'must', 'can', 'could',
  'my', 'mine', 'myself', 'you', 'your', 'yours', 'yourself', 'he', 'him', 'his', 'himself', 'she',
  'her', 'hers', 'herself', 'it', 'its', 'itself', 'we', 'us', 'our', 'ours', 'ourselves', 'they', 'them',
  'their', 'theirs', 'themselves',
  'this', 'that', 'these', 'those', 'what', 'which', 'who', 'whom', 'whose', 'whatever', 'whichever', 'whoever',
  'whomever', 'all', 'another', 'any', 'both', 'each', 'either', 'enough', 'every', 'few', 'fewer', 'less',
  'little', 'many', 'more', 'most', 'much', 'neither', 'none', 'one', 'other', 'several', 'some', 'such',
  'how', 'when', 'where', 'why', 'there', 'here', 'then', 'so', 'than', 'too', 'very', 'just', 'only', 'even',
  'also', 'now', 'still', 'already', 'always', 'never', 'often', 'sometimes', 'usually',
  'because', 'although', 'though', 'unless', 'while', 'if', 'whether',
  'man', 'men', 'woman', 'women', 'person', 'persons', 'people', 'child', 'children', 'body', 'life', 'death',
  'world', 'mind', 'god', 'lord', 'spiritual', 'material', 'transcendental', 'pure', 'devotion', 'service',
  'devotee', 'consciousness', 'writes', 'said', 'says', 'stated', 'explains', 'according', 'commentator',
  'comments', 'translation', 'purport', 'verse', 'chapter', 'book',
  'tell', 'tells', 'told', 'speak', 'speaks', 'spoke', 'spoken',
  'ask', 'asks', 'asked', 'reply', 'replies', 'replied',
  'instruct', 'instructs', 'instructed', 'instruction',
  'address', 'addresses', 'addressed', 'advise', 'advises', 'advised',
  'regard', 'regards', 'respect', 'connection', 'order', 'meaning',
  'words', 'word', 'term', 'terms', 'follow', 'following', 'follows',
  'like', 'called', 'named', 'states', 'quoting', 'quotes',
  'quoted', 'given', 'gives', 'give', 'know', 'knows', 'known',
  'see', 'sees', 'seen', 'take', 'takes', 'taken', 'come', 'comes',
  'came', 'become', 'becomes', 'became', 'say', 'saying',
  'assure', 'assures', 'assured', 'declare', 'declares', 'declared'
])

export const PROPER_NAMES = new Set([
  'kṛṣṇa', 'kṛṣṇas', "kṛṣṇa's", 'caitanya', 'mahāprabhu', 'gaurāṅga', 'nityānanda', 'advaita', 'gadādhara',
  'śrīvāsa', 'prabhupāda', "prabhupāda's", 'bhaktisiddhānta', 'bhaktivinoda', 'rūpa', 'gosvāmī', "gosvāmī's",
  'sanātana', 'jīva', 'gopāla', 'bhaṭṭa', 'raghunātha', 'dāsa', 'sūta', 'śukadeva', 'vyāsadeva', 'nārada',
  'brahmā', 'śiva', 'viṣṇu', 'nārāyaṇa', 'rāma', 'arjuna', 'yudhiṣṭhira', 'bhīma', 'nakula', 'sahadeva',
  'karṇa', 'droṇa', 'bhīṣma', 'dhṛtarāṣṭra', 'duryodhana', 'gandhārī', 'kuntī', 'draupadī', 'subhadrā',
  'balarāma', 'vṛndāvana', 'māyāpur', 'navadvīpa', 'jagannātha', 'purī', 'dvārakā', 'mathurā', 'hastināpura',
  'kurukṣetra', 'goloka', 'vaikuṇṭha', 'ganges', 'yamunā', 'prahlāda', 'mahārāja', 'bali', 'ambarīṣa',
  'dhruva', 'parīkṣit', 'janamejaya', 'gautama', 'vasiṣṭha', 'viśvāmitra', 'agastya', 'vālmīki', 'kapila',
  'kardama', 'devahūti', 'manu', 'manus', 'indra', 'varuṇa', 'vāyu', 'sūrya', 'candra', 'yama', 'yamarāja',
  'govinda', 'mukunda', 'mādhava', 'hari', 'keśava', 'acyuta', 'janārdana', 'vāsudeva', 'nanda', 'yaśodā',
  'rādhā', 'rādhikā', 'rādhārāṇī', 'lalitā', 'viśākhā', 'citrā', 'campakalatā', 'tuṅgavidyā', 'induśobhā',
  'raṅgadevī', 'sudevī', 'gopīs', 'gopī', 'ajāmila', 'akrūra', 'śyāmasundara', 'sārvabhauma', 'kṛṣṇadāsa',
  'saṅkarṣaṇa', 'jarāsandha', 'gopīnātha', 'śaṅkarācārya', 'durgā', 'miśra', 'garuḍa', 'tulasī', 'lakṣmī',
  'rādhā-kṛṣṇa', 'rāvaṇa', 'mādhavendra', 'madhvācārya', 'kavirāja', 'kīrtanānanda', 'śiśupāla', 'nṛsiṁhadeva',
  'nṛsiṁha', 'kāliya', 'bhīṣmadeva', 'ṛṣabhadeva', 'garbhodakaśāyī', 'pūtanā', 'puruṣottama', 'hayagrīva',
  'svāyambhuva', 'pārtha', 'bhṛgu', 'jagadānanda', 'vyāsa', 'brahmājī', 'satī', 'pṛthā', 'purañjana',
  'acyutānanda', 'rāmeśvara', 'kaśyapa', 'sītā', 'kuntīdevī', 'śivānanda', 'paraśurāma', 'vṛtrāsura', 'durvāsā',
  'girirāja', 'śeṣa', 'kṣīrodakaśāyī', 'śālva', 'śrīla', 'śrī'
])

export const SCRIPTURE_TITLES = [
  'Bhagavad-gītā',
  'Śrīmad-Bhāgavatam',
  'Caitanya-caritāmṛta',
  'Bhakti-rasāmṛta-sindhu',
  'Brahma-saṁhitā',
  'Nectar of Instruction',
  'Nectar of Devotion',
  'Teachings of Lord Caitanya',
  'Teachings of Queen Kunti',
  'Teachings of Lord Kapila',
  'Śrī Īśopaniṣad',
  'Īśopaniṣad',
  'Muṇḍaka Upaniṣad',
  'Kaṭha Upaniṣad',
  'Śvetāśvatara Upaniṣad',
  'Chāndogya Upaniṣad',
  'Bṛhad-āraṇyaka Upaniṣad',
  'Kena Upaniṣad',
  'Praśna Upaniṣad',
  'Taittirīya Upaniṣad',
  'Aitareya Upaniṣad',
  'Māṇḍūkya Upaniṣad',
  'Padma Purāṇa',
  'Viṣṇu Purāṇa',
  'Varāha Purāṇa',
  'Brahma-vaivarta Purāṇa',
  'Skanda Purāṇa',
  'Garuda Purāṇa',
  'Kūrma Purāṇa',
  'Matsya Purāṇa',
  'Vāyu Purāṇa',
  'Agni Purāṇa',
  'Bhaviṣya Purāṇa',
  'Mahābhārata',
  'Rāmāyaṇa',
  'Vedānta-sūtra',
  'Brahma-sūtra',
  'Nārada-bhakti-sūtra',
  'Hari-bhakti-vilāsa',
  'Gopāla-tāpanī Upaniṣad',
  'Caitanya-bhāgavata',
  'Caitanya-maṅgala',
  'Nala-naiṣadha',
  'Bhāgavatam',
  'Gītā',
  'Śikṣāṣṭaka',
  'Upadeśāmṛta',
  'Gītā-govinda',
  'Laghu-bhāgavatāmṛta',
  'Bhakti-sandarbha',
  'Tattva-sandarbha',
  'Kṛṣṇa-sandarbha',
  'Purāṇas',
  'Purāṇa',
  'Upaniṣads',
  'Upaniṣad',
  'Ṛg Veda',
  'Sāma Veda',
  'Yajur Veda',
  'Atharva Veda'
]

export const FAMOUS_VEDIC_APHORISMS = [
  'tat tvam asi',
  'ahaṁ brahmāsmi',
  'so ’ham',
  "so 'ham",
  'oṁ tat sat',
  'athāto brahma-jijñāsā',
  'janmādy asya yataḥ',
  'ānanda-mayo ’bhyāsāt',
  "ānanda-mayo 'bhyāsāt",
  'anandamayobhyāsāt',
  'satyam eva jayate',
  'brahma satyaṁ jagan mithyā',
  'īśāvāsyam idaṁ sarvam',
  'parasya brahmaṇaḥ śaktiḥ',
]

export const COMMON_SANSKRIT_TERMS = new Set([
  'karma', 'karmas', 'karmī', 'karmīs', 'jñāna', 'jñānī', 'jñānīs', 'bhakti', 'bhaktir', 'bhaktas',
  'yogī', 'yogīs', 'yoga', 'yogas', 'mahātmā', 'mahātmās', 'durātmā', 'durātmās', 'ācārya', 'ācāryas',
  'prasādam', 'prasāda', 'māyā', 'saṁsāra', 'jīva', 'jīvas', 'samādhi', 'varṇāśrama', 'dharma', 'bhāva',
  'prema', 'avatāra', 'avatāras', 'mūrti', 'mūrtis', 'tilaka', 'japa', 'kīrtana', 'kīrtanam', 'mantra',
  'mantras', 'guru', 'gurus', 'śiṣya', 'śiṣyas', 'vaiṣṇava', 'vaiṣṇavas', 'brāhmaṇa', 'brāhmaṇas',
  'kṣatriya', 'kṣatriyas', 'vaiśya', 'vaiśyas', 'śūdra', 'śūdras', 'sannyāsa', 'sannyāsī', 'sannyāsīs',
  'vānaprastha', 'gṛhastha', 'brahmacarya', 'brahmacārī', 'brahmacārīs', 'guṇa', 'guṇas', 'prakṛti',
  'puruṣa', 'puruṣas', 'yajña', 'yajñas', 'tapasya', 'tapaḥ', 'śāstra', 'śāstras', 'śāstrīya', 'anarthas',
  'anartha', 'dāsya', 'dāsyam', 'sakhya', 'sakhyam', 'śravaṇa', 'śravaṇam', 'smaraṇa', 'smaraṇam',
  'arcana', 'arcanam', 'vandana', 'vandanam', 'pāda-sevana', 'pāda-sevanam', 'ātma-nivedana', 'ātma-nivedanam',
  'upadeśa', 'upadeśāmṛta', 'śraddhā', 'niṣṭhā', 'ruci', 'āsakti', 'bhāva-bhakti', 'prema-bhakti',
  'sādhana', 'sādhana-bhakti', 'rāgānugā', 'vaidhī', 'vaidhī-bhakti', 'rāgānugā-bhakti',
  'abhyāsa', 'abhyāsa-yoga', 'bhakti-yoga', 'jñāna-yoga', 'karma-yoga', 'aṣṭāṅga-yoga', 'kuṇḍalinī',
  'ātmā', 'paramātmā', 'brahman', 'ahaṁkāra', 'citta', 'buddhi', 'manas', 'prāṇa', 'indriyas',
  'sukha', 'duḥkha', 'kāma', 'krodha', 'lobha', 'moha', 'mada', 'mātsarya', 'avidyā', 'vidyā',
  'mokṣa', 'mukti', 'apavarga', 'bhoga', 'tyāga', 'vairāgya', 'yukta-vairāgya', 'phalgu-vairāgya',
  'sevā', 'kṛpā', 'darśana', 'parikramā', 'dhāma', 'dhāmas', 'līlā', 'līlās', 'vigraha', 'arcā-vigraha',
  'bhāgavata', 'mahā-bhāgavata', 'madhyama-adhikārī', 'kaniṣṭha-adhikārī', 'uttama-adhikārī',
  'aparādha', 'aparādhas', 'nāma-aparādha', 'vaiṣṇava-aparādha', 'sevā-aparādha',
  'mahā-mantra', 'harināma', 'saṅkīrtana', 'saṅkīrtanam', 'bhajana', 'bhajanam', 'arcā',
  'sad-dharma', 'sanātana-dharma', 'varṇa', 'āśrama', 'aśvamedha', 'rājasūya', 'yuga', 'yugas',
  'satya-yuga', 'tretā-yuga', 'dvāpara-yuga', 'kali-yuga', 'kalau', 'brahmāṇḍa', 'virāṭ-rūpa',
  'saccidānanda', 'sat-cit-ānanda', 'aprākṛta', 'prākṛta-sahajiyā', 'sahajiyā', 'māyāvāda', 'māyāvādī', 'māyāvādīs',
  'advaitavāda', 'dvaitavāda', 'acintya-bhedābheda', 'rasa', 'rasas', 'śānta', 'vātsalya', 'mādhurya',
  'sādhu', 'ṛṣi', 'sāṅkhya', 'bhaktyā', 'varṇāśrama-dharma', 'īśvara', 'īśvaraḥ', 'sarvaṁ',
  'paramahaṁsa', 'paramparā', 'oṁkāra', 'yamadūtas', 'viṣṇudūtas', 'tattvataḥ', 'namaḥ',
  'brahmānanda', 'yogamāyā', 'rāsa', 'rāsa-līlā', 'ratha-yātrā', 'svarūpa', 'adhikārī', 'madhyama',
  'kaniṣṭha', 'uttama', 'uttamā', 'nitya-siddha', 'nitya-baddha', 'paraṁ', 'sarva-dharmān', 'parama',
  'brahmāsmi', 'tat', 'tvam', 'asi', 'bhāṣya', 'amṛta', 'pravāha', 'vivṛti', 'ṭīkā', 'kārikā',
  'śloka', 'ślokas', 'sūtra', 'sūtras', 'stotra', 'stotras', 'kavaca', 'kavacam', 'aṣṭaka', 'aṣṭakam'
])

const MAHAMANTRA_REGEX = /Hare\s+Kṛṣṇa[,\s]+Hare\s+Kṛṣṇa[,\s]+Kṛṣṇa\s+Kṛṣṇa[,\s]+Hare\s+Hare[,\s/–—]+Hare\s+Rāma[,\s]+Hare\s+Rāma[,\s]+Rāma\s+Rāma[,\s]+Hare\s+Hare/gui
const IAST_DIACRITICS_REGEX = /[āīūṛṝḷḹēōñṅṇṃṁḥśṣṭḍ]/i

/**
 * Determines whether candidate text is a Sanskrit quotation or verse.
 */
export function isSanskritPassage(text: string): boolean {
  const clean = text.replace(/^['"“‘—–.,;:?!()[\]\s]+|['"”’—–.,;:?!()[\]\s]+$/g, '')
  // Reject numbered lists / references / chapter titles (e.g. "18. Brahmaṇya Tīrtha 19.")
  if (/\d/.test(clean)) {
    return false
  }

  const words = clean.match(/[\p{L}]+(?:['’-][\p{L}]+)*/gu)
  if (!words || words.length < 2 || clean.length < 8) {
    return false
  }

  // Must NOT contain any strictly English words
  for (const w of words) {
    if (STRICT_ENGLISH_WORDS.has(w.toLowerCase())) {
      return false
    }
  }

  // Count diacritic characters
  const diacriticsMatches = clean.match(/[āīūṛṝḷḹēōñṅṇṃṁḥśṣṭḍ]/gi)
  const diacriticsCount = diacriticsMatches ? diacriticsMatches.length : 0

  let alphaCount = 0
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (/[\p{L}]/u.test(ch)) {
      alphaCount++
    }
  }

  const ratio = alphaCount > 0 ? diacriticsCount / alphaCount : 0

  // At least 2 diacritics with >= 3.5% density, or >= 3 diacritics total
  return (diacriticsCount >= 2 && ratio >= 0.035) || diacriticsCount >= 3
}

/**
 * Scans a paragraph text for inline Sanskrit verses, book titles, and theological terms.
 * Returns non-overlapping spans with character offsets suitable for styling.
 */
export function findInlineSlokaSpans(text: string): InlineSlokaSpan[] {
  if (!text || text.length < 3) return []

  const rawSpans: InlineSlokaSpan[] = []

  // 1. Recognized scripture titles (e.g. Bhagavad-gītā, Śrīmad-Bhāgavatam, Bhakti-rasāmṛta-sindhu)
  for (const pat of SCRIPTURE_TITLES) {
    const re = new RegExp(`(?:^|[^\\p{L}\\-])(${pat})(?=[^\\p{L}\\-]|$)`, 'gui')
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const matchText = m[1]
      const startIdx = m.index + m[0].indexOf(matchText)
      rawSpans.push({ start: startIdx, end: startIdx + matchText.length, text: matchText })
      re.lastIndex = m.index + m[0].length
    }
  }

  // 2. Famous Vedic aphorisms & mahā-vākyas (e.g. tat tvam asi, ahaṁ brahmāsmi, so 'ham, oṁ tat sat)
  for (const aph of FAMOUS_VEDIC_APHORISMS) {
    const re = new RegExp(`(?:^|[^\\p{L}\\-])(${aph})(?=[^\\p{L}\\-]|$)`, 'gui')
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const matchText = m[1]
      const startIdx = m.index + m[0].indexOf(matchText)
      rawSpans.push({ start: startIdx, end: startIdx + matchText.length, text: matchText })
      re.lastIndex = m.index + m[0].length
    }
  }

  // 3. Hare Kṛṣṇa Mahā-mantra
  let mM: RegExpExecArray | null
  while ((mM = MAHAMANTRA_REGEX.exec(text)) !== null) {
    rawSpans.push({ start: mM.index, end: mM.index + mM[0].length, text: mM[0] })
  }

  // 4. In double quotes: "..." or “...”
  const doubleQuoteRegex = /["“]([^"”\n]{8,})["”]/g
  let match: RegExpExecArray | null
  while ((match = doubleQuoteRegex.exec(text)) !== null) {
    let candidate = match[1].trim()
    let endIdx = match.index + match[0].length - 1
    const startIdx = match.index + 1

    const citMatch = candidate.match(/\s*([(\[][\p{L}\s\d.,;:\-]+[)\]])\.?$/u)
    if (citMatch) {
      endIdx -= citMatch[0].length
      candidate = candidate.slice(0, citMatch.index).trim()
    }

    if (isSanskritPassage(candidate)) {
      rawSpans.push({ start: startIdx, end: endIdx, text: candidate })
    }
  }

  // 5. In single quotes: '...' or ‘...’
  const singleQuoteRegex = /(?:^|\s)['‘]([^'’\n]{8,})['’]/g
  while ((match = singleQuoteRegex.exec(text)) !== null) {
    let candidate = match[1].trim()
    const quoteCharOffset = match[0].indexOf(match[0].includes('‘') ? '‘' : "'")
    const startIdx = match.index + quoteCharOffset + 1
    let endIdx = startIdx + match[1].length

    const citMatch = candidate.match(/\s*([(\[][\p{L}\s\d.,;:\-]+[)\]])\.?$/u)
    if (citMatch) {
      endIdx -= citMatch[0].length
      candidate = candidate.slice(0, citMatch.index).trim()
    }

    if (isSanskritPassage(candidate)) {
      rawSpans.push({ start: startIdx, end: endIdx, text: candidate })
    }
  }

  // 6. Clauses bounded by punctuation (comma, colon, semicolon, dash, newline)
  // Accommodates optional trailing citation brackets e.g. ", kaunteya pratijānīhi na me bhaktaḥ praṇaśyati [Bg. 9.31]:"
  const delimRegex = /(?:^|[,:;—–\n])\s*([\p{L}'’\-][^\n,:;—–"”’]+?(?:\s*[\[(][\p{L}\s\d.,;:\-]+[\])])?)(?=[,:;—–.!?\n"”’]|$)/gu
  while ((match = delimRegex.exec(text)) !== null) {
    let candidate = match[1].trim()
    const startIdx = match.index + match[0].indexOf(match[1])
    let endIdx = startIdx + match[1].length

    const citMatch = candidate.match(/\s*([(\[][\p{L}\s\d.,;:\-]+[)\]])\.?$/u)
    if (citMatch) {
      endIdx -= citMatch[0].length
      candidate = candidate.slice(0, citMatch.index).trim()
    }

    if (isSanskritPassage(candidate)) {
      rawSpans.push({ start: startIdx, end: endIdx, text: candidate })
    }
  }

  // 7. Standalone sentence in the paragraph
  const sentenceRegex = /(?:^|[.!?][ \t]+)([\p{L}'’\-][^\n]+?[.!?])(?=[ \t]+[A-Z"“]|$)/gu
  while ((match = sentenceRegex.exec(text)) !== null) {
    let candidate = match[1].trim()
    const startIdx = match.index + match[0].indexOf(match[1])
    let endIdx = startIdx + match[1].length

    const citMatch = candidate.match(/\s*([(\[][\p{L}\s\d.,;:\-]+[)\]])\.?$/u)
    if (citMatch) {
      endIdx -= citMatch[0].length
      candidate = candidate.slice(0, citMatch.index).trim()
    }

    if (isSanskritPassage(candidate)) {
      rawSpans.push({ start: startIdx, end: endIdx, text: candidate })
    }
  }

  // 8. Common Sanskrit philosophical terms & hyphenated compounds
  const wordRegex = /(?:^|[^\p{L}\-])([\p{L}]+(?:-[\p{L}]+)*)(?=[^\p{L}\-]|$)/gu
  while ((match = wordRegex.exec(text)) !== null) {
    const word = match[1]
    const lower = word.toLowerCase()
    const startIdx = match.index + match[0].indexOf(word)
    const endIdx = startIdx + word.length
    wordRegex.lastIndex = match.index + match[0].length

    if (COMMON_SANSKRIT_TERMS.has(lower) && !PROPER_NAMES.has(lower)) {
      rawSpans.push({ start: startIdx, end: endIdx, text: word })
    } else if (word.includes('-') && IAST_DIACRITICS_REGEX.test(word)) {
      const parts = lower.split('-')
      if (!parts.some((p) => STRICT_ENGLISH_WORDS.has(p)) && !parts.some((p) => PROPER_NAMES.has(p))) {
        rawSpans.push({ start: startIdx, end: endIdx, text: word })
      }
    }
  }

  // Deduplicate and resolve overlapping spans (prefer earlier start, then longer span)
  rawSpans.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
  const nonOverlapping: InlineSlokaSpan[] = []
  let lastEnd = 0

  for (const span of rawSpans) {
    if (span.start >= lastEnd && span.end > span.start) {
      nonOverlapping.push(span)
      lastEnd = span.end
    }
  }

  // Merge adjacent spans separated only by whitespace or hyphens (e.g. "uttamā" + "bhakti" -> "uttamā bhakti")
  const merged: InlineSlokaSpan[] = []
  for (const span of nonOverlapping) {
    if (merged.length === 0) {
      merged.push(span)
    } else {
      const prev = merged[merged.length - 1]
      const between = text.slice(prev.end, span.start)
      if (/^[ \t]+$/.test(between) || between === '-') {
        prev.end = span.end
        prev.text = text.slice(prev.start, prev.end)
      } else {
        merged.push(span)
      }
    }
  }

  return merged
}

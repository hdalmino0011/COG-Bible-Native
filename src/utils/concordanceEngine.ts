import { BIBLE_BOOKS } from '../data/books';
import { BookChapters, VerseItem } from '../types';
import { formatVerseText } from './divineName';

export type ConcordanceLanguage = 'english' | 'cebuano' | 'tagalog';
export type ConcordanceMatchMode = 'exact' | 'prefix' | 'phrase';
export type ConcordanceTestamentFilter = 'all' | 'Old' | 'New';
export type ConcordanceSortMode = 'alpha' | 'freq';

export interface CorpusVerse {
  id: number;
  bookIndex: number; // 0..65 in canonical order
  book: string;
  cebBook: string;
  tagBook: string;
  testament: 'Old' | 'New';
  chapter: number;
  verse: number;
  rawEn: string;
  rawCeb: string;
  rawTag: string;
}

export interface WordPosting {
  /** Flat parallel arrays for minimal memory footprint on mobile devices */
  verseIds: number[];
  counts: number[];
  totalOccurrences: number;
  otOccurrences: number;
  ntOccurrences: number;
  otVerses: number;
  ntVerses: number;
}

export interface WordSummary {
  word: string;
  totalOccurrences: number;
  verseCount: number;
  otOccurrences: number;
  ntOccurrences: number;
}

export interface BookBreakdownItem {
  bookIndex: number;
  book: string;
  cebBook: string;
  tagBook: string;
  testament: 'Old' | 'New';
  occurrences: number;
  verses: number;
}

export interface ConcordanceVerseMatch {
  verseId: number;
  bookIndex: number;
  book: string;
  cebBook: string;
  tagBook: string;
  testament: 'Old' | 'New';
  chapter: number;
  verse: number;
  primaryText: string;
  enText: string;
  cebText: string;
  tagText: string;
  matchCount: number;
}

export interface ConcordanceQueryResult {
  query: string;
  normalizedQuery: string;
  mode: ConcordanceMatchMode;
  language: ConcordanceLanguage;
  totalOccurrences: number;
  totalVerses: number;
  otOccurrences: number;
  ntOccurrences: number;
  otVerses: number;
  ntVerses: number;
  bookBreakdown: BookBreakdownItem[];
  matchedWords: Array<{ word: string; occurrences: number; verses: number }>;
  relatedWords: Array<{ word: string; occurrences: number; verses: number }>;
  matches: ConcordanceVerseMatch[];
}

export interface ConcordanceIndex {
  language: ConcordanceLanguage;
  useOriginalDivineName: boolean;
  totalVerses: number;
  totalWordTokens: number;
  uniqueWordCount: number;
  /** Formatted text per verse ID for this language & divine name setting */
  formattedTexts: string[];
  /** Word -> exact posting list */
  postings: Map<string, WordPosting>;
  /** Alphabetically sorted array of all unique words */
  sortedWords: string[];
  /** Words grouped by first uppercase ASCII base letter A-Z */
  wordsByLetter: Record<string, string[]>;
}

// ============================================================================
// SINGLETON IN-MEMORY CORPUS & INDEX CACHE (100% OFFLINE, ZERO DUPLICATION)
// ============================================================================

let cachedCorpus: CorpusVerse[] | null = null;
let corpusLoadPromise: Promise<CorpusVerse[]> | null = null;
const indexCache = new Map<string, ConcordanceIndex>();

/**
 * Strips diacritics from the first letter so accented Cebuano/Tagalog words
 * (e.g. "Á...", "Ñ...") cleanly map into A–Z alphabetical buckets.
 */
export function getAlphabetBucket(word: string): string {
  if (!word) return '#';
  const base = word[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (base >= 'A' && base <= 'Z') return base;
  return '#';
}

/**
 * Normalizes punctuation inside text before tokenizing:
 * - Curly apostrophes -> ASCII '
 * - En-dash / Em-dash between letters -> ASCII - (e.g., "Beth–lehem" -> "Beth-lehem")
 */
export function normalizeTextForTokens(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/(\p{L})[\u2013\u2014](\p{L})/gu, '$1-$2');
}

/**
 * Normalizes user search input using the exact same rules as the tokenizer.
 */
export function normalizeConcordanceQuery(raw: string): string {
  return normalizeTextForTokens(raw)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const WORD_TOKEN_REGEX = /\p{L}+(?:['-]\p{L}+)*/gu;

/**
 * Extracts exact lowercase word tokens from formatted Bible text.
 */
export function extractWordTokens(text: string): string[] {
  if (!text) return [];
  const normalized = normalizeTextForTokens(text).toLowerCase();
  return normalized.match(WORD_TOKEN_REGEX) || [];
}

/**
 * Escapes special RegExp characters.
 */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a regex that matches the exact word/prefix/phrase on Unicode letter boundaries,
 * handling both ASCII hyphens and en/em-dashes as well as straight/curly apostrophes.
 */
export function buildHighlightRegex(
  normalizedQuery: string,
  mode: ConcordanceMatchMode
): RegExp | null {
  if (!normalizedQuery) return null;

  const JOINER = "['\\u2018\\u2019\\u02BC\\-\\u2013\\u2014]";
  const LEFT_BOUNDARY = `(?<!\\p{L})(?<!\\p{L}${JOINER})`;
  const RIGHT_BOUNDARY = `(?!\\p{L})(?!${JOINER}\\p{L})`;

  const toFlexiblePattern = (token: string) =>
    escapeRegex(token)
      .replace(/'/g, "['\\u2018\\u2019\\u02BC]")
      .replace(/-/g, "[-\\u2013\\u2014]");

  if (mode === 'phrase') {
    const words = extractWordTokens(normalizedQuery);
    if (words.length === 0) return null;
    const inner = words.map(toFlexiblePattern).join('[^\\p{L}]+');
    return new RegExp(`${LEFT_BOUNDARY}(${inner})${RIGHT_BOUNDARY}`, 'giu');
  }

  const singleTokens = extractWordTokens(normalizedQuery);
  const core = singleTokens[0] || normalizedQuery;
  const escaped = toFlexiblePattern(core);

  if (mode === 'prefix') {
    return new RegExp(
      `${LEFT_BOUNDARY}(${escaped}\\p{L}*(?:${JOINER}\\p{L}+)*)${RIGHT_BOUNDARY}`,
      'giu'
    );
  }

  // Exact word match (strict concordance precision matching extractWordTokens 1:1)
  return new RegExp(`${LEFT_BOUNDARY}(${escaped})${RIGHT_BOUNDARY}`, 'giu');
}

/**
 * Loads all 66 Bible books in canonical order (Genesis -> Revelation) into a single
 * flat CorpusVerse array. Yields between small batches so mobile UI stays 60fps smooth.
 */
export async function loadBibleCorpus(
  getBookData: (bookName: string) => Promise<BookChapters | null>,
  onProgress?: (loadedBooks: number, totalBooks: number) => void
): Promise<CorpusVerse[]> {
  if (cachedCorpus) {
    onProgress?.(BIBLE_BOOKS.length, BIBLE_BOOKS.length);
    return cachedCorpus;
  }

  if (corpusLoadPromise) {
    const result = await corpusLoadPromise;
    onProgress?.(BIBLE_BOOKS.length, BIBLE_BOOKS.length);
    return result;
  }

  corpusLoadPromise = (async () => {
    const totalBooks = BIBLE_BOOKS.length;
    const loadedBooksData: Array<BookChapters | null> = new Array(totalBooks).fill(null);

    // Load in batches of 6 books for fast parallel I/O without freezing WebView
    const BATCH_SIZE = 6;
    for (let start = 0; start < totalBooks; start += BATCH_SIZE) {
      const end = Math.min(start + BATCH_SIZE, totalBooks);
      const batchPromises: Promise<void>[] = [];

      for (let i = start; i < end; i++) {
        const bookInfo = BIBLE_BOOKS[i];
        batchPromises.push(
          getBookData(bookInfo.name).then((data) => {
            loadedBooksData[i] = data;
          })
        );
      }

      await Promise.all(batchPromises);
      onProgress?.(end, totalBooks);

      // Yield a frame to keep progress indicator & scroll responsive
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const corpus: CorpusVerse[] = [];
    let verseId = 0;

    for (let bookIndex = 0; bookIndex < totalBooks; bookIndex++) {
      const bookInfo = BIBLE_BOOKS[bookIndex];
      const chaptersObj = loadedBooksData[bookIndex];
      if (!chaptersObj) continue;

      const chapterNumbers = Object.keys(chaptersObj)
        .map((k) => parseInt(k, 10))
        .filter((n) => !isNaN(n))
        .sort((a, b) => a - b);

      for (const chapterNum of chapterNumbers) {
        const verses: VerseItem[] = chaptersObj[chapterNum];
        if (!Array.isArray(verses)) continue;

        for (let i = 0; i < verses.length; i++) {
          const v = verses[i];
          corpus.push({
            id: verseId++,
            bookIndex,
            book: bookInfo.name,
            cebBook: bookInfo.cebName,
            tagBook: bookInfo.tagName,
            testament: bookInfo.testament,
            chapter: chapterNum,
            verse: v.v,
            rawEn: v.en || '',
            rawCeb: v.ceb || '',
            rawTag: v.tag || ''
          });
        }
      }
    }

    cachedCorpus = corpus;
    return corpus;
  })();

  try {
    return await corpusLoadPromise;
  } catch (err) {
    corpusLoadPromise = null;
    throw err;
  }
}

/**
 * Builds (or retrieves from cache) the complete exhaustive inverted index for
 * the selected language and Divine Name display preference.
 */
export async function getOrBuildConcordanceIndex(
  language: ConcordanceLanguage,
  useOriginalDivineName: boolean,
  getBookData: (bookName: string) => Promise<BookChapters | null>,
  onProgress?: (stage: 'loading' | 'indexing', done: number, total: number) => void
): Promise<ConcordanceIndex> {
  const cacheKey = `${language}:${useOriginalDivineName ? '1' : '0'}`;
  const existing = indexCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const corpus = await loadBibleCorpus(getBookData, (loaded, total) => {
    onProgress?.('loading', loaded, total);
  });

  const totalVerses = corpus.length;
  const formattedTexts: string[] = new Array(totalVerses);
  const postings = new Map<string, WordPosting>();
  let totalWordTokens = 0;

  // Process in chunks of 4,500 verses (~7 yields across 31,102 verses) so mobile UI stays fluid
  const CHUNK_SIZE = 4500;
  for (let start = 0; start < totalVerses; start += CHUNK_SIZE) {
    const end = Math.min(start + CHUNK_SIZE, totalVerses);

    for (let id = start; id < end; id++) {
      const cv = corpus[id];
      const raw =
        language === 'english'
          ? cv.rawEn
          : language === 'cebuano'
            ? cv.rawCeb
            : cv.rawTag;

      const formatted = formatVerseText(raw, language, useOriginalDivineName);
      formattedTexts[id] = formatted;

      const tokens = extractWordTokens(formatted);
      if (tokens.length === 0) continue;

      totalWordTokens += tokens.length;

      // Count occurrences of each word within this single verse
      const localCounts = new Map<string, number>();
      for (let t = 0; t < tokens.length; t++) {
        const w = tokens[t];
        localCounts.set(w, (localCounts.get(w) || 0) + 1);
      }

      const isOT = cv.testament === 'Old';

      localCounts.forEach((count, word) => {
        let entry = postings.get(word);
        if (!entry) {
          entry = {
            verseIds: [id],
            counts: [count],
            totalOccurrences: count,
            otOccurrences: isOT ? count : 0,
            ntOccurrences: isOT ? 0 : count,
            otVerses: isOT ? 1 : 0,
            ntVerses: isOT ? 0 : 1
          };
          postings.set(word, entry);
        } else {
          entry.verseIds.push(id);
          entry.counts.push(count);
          entry.totalOccurrences += count;
          if (isOT) {
            entry.otOccurrences += count;
            entry.otVerses += 1;
          } else {
            entry.ntOccurrences += count;
            entry.ntVerses += 1;
          }
        }
      });
    }

    onProgress?.('indexing', end, totalVerses);
    if (end < totalVerses) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const sortedWords = Array.from(postings.keys()).sort((a, b) => a.localeCompare(b));
  const wordsByLetter: Record<string, string[]> = {};
  for (let code = 65; code <= 90; code++) {
    wordsByLetter[String.fromCharCode(code)] = [];
  }

  for (let i = 0; i < sortedWords.length; i++) {
    const w = sortedWords[i];
    const bucket = getAlphabetBucket(w);
    if (wordsByLetter[bucket]) {
      wordsByLetter[bucket].push(w);
    }
  }

  const built: ConcordanceIndex = {
    language,
    useOriginalDivineName,
    totalVerses,
    totalWordTokens,
    uniqueWordCount: sortedWords.length,
    formattedTexts,
    postings,
    sortedWords,
    wordsByLetter
  };

  indexCache.set(cacheKey, built);
  return built;
}

/**
 * Returns the exact list of words for a given A–Z letter, filtered by optional
 * Testament or Book, and sorted alphabetically or by occurrence frequency.
 */
export function getDirectoryWordsForLetter(
  index: ConcordanceIndex,
  letter: string,
  testamentFilter: ConcordanceTestamentFilter,
  bookFilter: string, // 'All' or canonical English book name
  sortMode: ConcordanceSortMode
): WordSummary[] {
  const words = index.wordsByLetter[letter] || [];
  const corpus = cachedCorpus;
  if (!corpus) return [];

  const targetBookIndex =
    bookFilter !== 'All'
      ? BIBLE_BOOKS.findIndex((b) => b.name === bookFilter)
      : -1;

  const summaries: WordSummary[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const posting = index.postings.get(word);
    if (!posting) continue;

    if (targetBookIndex >= 0) {
      // Exact count restricted strictly to this book
      let occ = 0;
      let vCount = 0;
      const vIds = posting.verseIds;
      const cnts = posting.counts;
      for (let j = 0; j < vIds.length; j++) {
        const cv = corpus[vIds[j]];
        if (cv.bookIndex === targetBookIndex) {
          occ += cnts[j];
          vCount += 1;
        } else if (cv.bookIndex > targetBookIndex) {
          // Canonical order allows early exit
          break;
        }
      }
      if (occ > 0) {
        const isOT = BIBLE_BOOKS[targetBookIndex].testament === 'Old';
        summaries.push({
          word,
          totalOccurrences: occ,
          verseCount: vCount,
          otOccurrences: isOT ? occ : 0,
          ntOccurrences: isOT ? 0 : occ
        });
      }
    } else if (testamentFilter === 'Old') {
      if (posting.otOccurrences > 0) {
        summaries.push({
          word,
          totalOccurrences: posting.otOccurrences,
          verseCount: posting.otVerses,
          otOccurrences: posting.otOccurrences,
          ntOccurrences: 0
        });
      }
    } else if (testamentFilter === 'New') {
      if (posting.ntOccurrences > 0) {
        summaries.push({
          word,
          totalOccurrences: posting.ntOccurrences,
          verseCount: posting.ntVerses,
          otOccurrences: 0,
          ntOccurrences: posting.ntOccurrences
        });
      }
    } else {
      summaries.push({
        word,
        totalOccurrences: posting.totalOccurrences,
        verseCount: posting.verseIds.length,
        otOccurrences: posting.otOccurrences,
        ntOccurrences: posting.ntOccurrences
      });
    }
  }

  if (sortMode === 'freq') {
    summaries.sort((a, b) => b.totalOccurrences - a.totalOccurrences || a.word.localeCompare(b.word));
  }

  return summaries;
}

/**
 * Finds related morphological/stem words in the index for quick discovery
 * (e.g., for "love": "loved", "loveth", "lovely", "lovers", "loves", "loving").
 */
function findRelatedWords(
  index: ConcordanceIndex,
  baseWord: string,
  excludeSet: Set<string>
): Array<{ word: string; occurrences: number; verses: number }> {
  if (!baseWord || baseWord.length < 2) return [];
  const root = baseWord.length >= 5 ? baseWord.slice(0, baseWord.length - 1) : baseWord;
  const bucket = index.wordsByLetter[getAlphabetBucket(baseWord)] || [];
  const related: Array<{ word: string; occurrences: number; verses: number }> = [];

  for (let i = 0; i < bucket.length; i++) {
    const candidate = bucket[i];
    if (excludeSet.has(candidate)) continue;
    if (candidate.startsWith(baseWord) || (root.length >= 4 && candidate.startsWith(root))) {
      const p = index.postings.get(candidate);
      if (p) {
        related.push({
          word: candidate,
          occurrences: p.totalOccurrences,
          verses: p.verseIds.length
        });
      }
    }
  }

  related.sort((a, b) => b.occurrences - a.occurrences || a.word.localeCompare(b.word));
  return related.slice(0, 14);
}

/**
 * Executes an exact, exhaustive concordance query across all 66 books & 31,102 verses.
 * Supports:
 *  - 'exact'  : exact single-word concordance match
 *  - 'prefix' : starts-with / word-family match (e.g. "sabbath" -> sabbath, sabbaths, sabbath's)
 *  - 'phrase' : exact multi-word phrase match (e.g. "church of god", "in the beginning")
 */
export function executeConcordanceQuery(
  index: ConcordanceIndex,
  rawQuery: string,
  requestedMode: ConcordanceMatchMode,
  testamentFilter: ConcordanceTestamentFilter,
  bookFilter: string, // 'All' or canonical English book name
  useOriginalDivineName: boolean
): ConcordanceQueryResult {
  const corpus = cachedCorpus || [];
  const normalizedQuery = normalizeConcordanceQuery(rawQuery);
  const queryTokens = extractWordTokens(normalizedQuery);

  // Automatically treat multi-word input as an exact phrase search
  const effectiveMode: ConcordanceMatchMode =
    queryTokens.length > 1 ? 'phrase' : requestedMode;

  const emptyResult: ConcordanceQueryResult = {
    query: rawQuery,
    normalizedQuery,
    mode: effectiveMode,
    language: index.language,
    totalOccurrences: 0,
    totalVerses: 0,
    otOccurrences: 0,
    ntOccurrences: 0,
    otVerses: 0,
    ntVerses: 0,
    bookBreakdown: [],
    matchedWords: [],
    relatedWords: [],
    matches: []
  };

  if (queryTokens.length === 0) return emptyResult;

  const targetBookIndex =
    bookFilter !== 'All'
      ? BIBLE_BOOKS.findIndex((b) => b.name === bookFilter)
      : -1;

  // Map of verseId -> exact occurrence count in that verse
  const verseMatchCounts = new Map<number, number>();
  const matchedWords: Array<{ word: string; occurrences: number; verses: number }> = [];
  const matchedWordSet = new Set<string>();

  if (effectiveMode === 'exact') {
    const token = queryTokens[0];
    const posting = index.postings.get(token);
    if (posting) {
      matchedWordSet.add(token);
      matchedWords.push({
        word: token,
        occurrences: posting.totalOccurrences,
        verses: posting.verseIds.length
      });
      for (let i = 0; i < posting.verseIds.length; i++) {
        verseMatchCounts.set(posting.verseIds[i], posting.counts[i]);
      }
    }
  } else if (effectiveMode === 'prefix') {
    const prefix = queryTokens[0];
    const bucket = index.wordsByLetter[getAlphabetBucket(prefix)] || [];
    for (let i = 0; i < bucket.length; i++) {
      const candidate = bucket[i];
      if (!candidate.startsWith(prefix)) continue;
      const posting = index.postings.get(candidate);
      if (!posting) continue;
      matchedWordSet.add(candidate);
      matchedWords.push({
        word: candidate,
        occurrences: posting.totalOccurrences,
        verses: posting.verseIds.length
      });
      for (let j = 0; j < posting.verseIds.length; j++) {
        const vId = posting.verseIds[j];
        verseMatchCounts.set(vId, (verseMatchCounts.get(vId) || 0) + posting.counts[j]);
      }
    }
    matchedWords.sort((a, b) => b.occurrences - a.occurrences || a.word.localeCompare(b.word));
  } else {
    // Exact phrase search: intersect postings starting from the rarest word for <5ms speed
    const tokenPostings: WordPosting[] = [];
    for (let i = 0; i < queryTokens.length; i++) {
      const p = index.postings.get(queryTokens[i]);
      if (!p) {
        return emptyResult;
      }
      tokenPostings.push(p);
    }

    // Sort by smallest posting list first
    tokenPostings.sort((a, b) => a.verseIds.length - b.verseIds.length);
    let candidateIds = tokenPostings[0].verseIds;

    for (let pIdx = 1; pIdx < tokenPostings.length && candidateIds.length > 0; pIdx++) {
      const otherSet = new Set(tokenPostings[pIdx].verseIds);
      candidateIds = candidateIds.filter((id) => otherSet.has(id));
    }

    const phraseRegex = buildHighlightRegex(normalizedQuery, 'phrase');
    if (phraseRegex) {
      for (let i = 0; i < candidateIds.length; i++) {
        const vId = candidateIds[i];
        const text = index.formattedTexts[vId];
        phraseRegex.lastIndex = 0;
        const hits = text.match(phraseRegex);
        if (hits && hits.length > 0) {
          verseMatchCounts.set(vId, hits.length);
        }
      }
    }
  }

  // Sort matched verse IDs in strict canonical Bible order (Genesis 1:1 -> Revelation 22:21)
  const allMatchedVerseIds = Array.from(verseMatchCounts.keys()).sort((a, b) => a - b);

  // Compute full-Bible book breakdown & OT/NT stats (always across all 66 books for context,
  // while filteredMatches respects active Testament & Book filters)
  const bookMap = new Map<number, BookBreakdownItem>();
  let totalOccurrences = 0;
  let totalVerses = 0;
  let otOccurrences = 0;
  let ntOccurrences = 0;
  let otVerses = 0;
  let ntVerses = 0;

  const matches: ConcordanceVerseMatch[] = [];

  for (let i = 0; i < allMatchedVerseIds.length; i++) {
    const vId = allMatchedVerseIds[i];
    const cv = corpus[vId];
    if (!cv) continue;
    const count = verseMatchCounts.get(vId) || 1;

    // Track full book breakdown across testament filter
    const passesTestament =
      testamentFilter === 'all' || cv.testament === testamentFilter;

    if (passesTestament) {
      let bk = bookMap.get(cv.bookIndex);
      if (!bk) {
        bk = {
          bookIndex: cv.bookIndex,
          book: cv.book,
          cebBook: cv.cebBook,
          tagBook: cv.tagBook,
          testament: cv.testament,
          occurrences: 0,
          verses: 0
        };
        bookMap.set(cv.bookIndex, bk);
      }
      bk.occurrences += count;
      bk.verses += 1;
    }

    const passesBook =
      targetBookIndex < 0 || cv.bookIndex === targetBookIndex;

    if (passesTestament && passesBook) {
      totalOccurrences += count;
      totalVerses += 1;
      if (cv.testament === 'Old') {
        otOccurrences += count;
        otVerses += 1;
      } else {
        ntOccurrences += count;
        ntVerses += 1;
      }

      matches.push({
        verseId: vId,
        bookIndex: cv.bookIndex,
        book: cv.book,
        cebBook: cv.cebBook,
        tagBook: cv.tagBook,
        testament: cv.testament,
        chapter: cv.chapter,
        verse: cv.verse,
        primaryText: index.formattedTexts[vId],
        enText:
          index.language === 'english'
            ? index.formattedTexts[vId]
            : formatVerseText(cv.rawEn, 'english', useOriginalDivineName),
        cebText:
          index.language === 'cebuano'
            ? index.formattedTexts[vId]
            : formatVerseText(cv.rawCeb, 'cebuano', useOriginalDivineName),
        tagText:
          index.language === 'tagalog'
            ? index.formattedTexts[vId]
            : formatVerseText(cv.rawTag, 'tagalog', useOriginalDivineName),
        matchCount: count
      });
    }
  }

  const bookBreakdown = Array.from(bookMap.values()).sort(
    (a, b) => a.bookIndex - b.bookIndex
  );

  const relatedWords =
    effectiveMode !== 'phrase'
      ? findRelatedWords(index, queryTokens[0], matchedWordSet)
      : [];

  return {
    query: rawQuery,
    normalizedQuery,
    mode: effectiveMode,
    language: index.language,
    totalOccurrences,
    totalVerses,
    otOccurrences,
    ntOccurrences,
    otVerses,
    ntVerses,
    bookBreakdown,
    matchedWords,
    relatedWords,
    matches
  };
}

/**
 * Returns top autocomplete word suggestions for live typing in the Concordance search bar.
 */
export function getConcordanceSuggestions(
  index: ConcordanceIndex,
  rawQuery: string,
  limit: number = 8
): Array<{ word: string; occurrences: number; verses: number }> {
  const norm = normalizeConcordanceQuery(rawQuery);
  if (!norm || norm.includes(' ')) return [];

  const bucket = index.wordsByLetter[getAlphabetBucket(norm)] || [];
  const results: Array<{ word: string; occurrences: number; verses: number }> = [];

  for (let i = 0; i < bucket.length; i++) {
    const w = bucket[i];
    if (w.startsWith(norm)) {
      const p = index.postings.get(w);
      if (p) {
        results.push({
          word: w,
          occurrences: p.totalOccurrences,
          verses: p.verseIds.length
        });
      }
    }
  }

  // Put exact match first, then sort by frequency descending
  results.sort((a, b) => {
    if (a.word === norm) return -1;
    if (b.word === norm) return 1;
    return b.occurrences - a.occurrences || a.word.localeCompare(b.word);
  });

  return results.slice(0, limit);
}

/**
 * Curated key scriptural terms per translation for instant one-tap exploration.
 */
export const QUICK_CONCORDANCE_TERMS: Record<ConcordanceLanguage, string[]> = {
  english: [
    'truth',
    'justice',
    'righteousness',
    'sabbath',
    'covenant',
    'passover',
    'faith',
    'grace',
    'love',
    'church of god',
    'kingdom',
    'salvation'
  ],
  cebuano: [
    'kamatuoran',
    'justicia',
    'pagkamatarung',
    'gugma',
    'pagtoo',
    'iglesia',
    'iglesia sa dios',
    'adlaw nga igpapahulay',
    'tugon',
    'pasko',
    'gracia',
    'gingharian',
    'kaluwasan'
  ],
  tagalog: [
    'katotohanan',
    'katuwiran',
    'pagibig',
    'pananampalataya',
    'iglesia',
    'iglesia ng dios',
    'sabbath',
    'tipan',
    'paskua',
    'biyaya',
    'kaharian',
    'kaligtasan'
  ]
};

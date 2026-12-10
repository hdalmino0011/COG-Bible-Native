import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  X,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  BookOpen,
  BarChart3,
  Layers,
  SortAsc,
  TrendingUp,
  Loader2,
  RotateCcw
} from 'lucide-react';
import { BIBLE_BOOKS } from '../data/books';
import { BookChapters } from '../types';
import {
  ConcordanceIndex,
  ConcordanceLanguage,
  ConcordanceMatchMode,
  ConcordanceQueryResult,
  ConcordanceSortMode,
  ConcordanceTestamentFilter,
  QUICK_CONCORDANCE_TERMS,
  buildHighlightRegex,
  executeConcordanceQuery,
  getConcordanceSuggestions,
  getDirectoryWordsForLetter,
  getOrBuildConcordanceIndex,
  normalizeConcordanceQuery
} from '../utils/concordanceEngine';

interface ConcordanceScreenProps {
  getBookData: (bookName: string) => Promise<BookChapters | null>;
  useOriginalDivineName: boolean;
  onNavigateToVerse: (book: string, chapter: number, verse?: number) => void;
  initialQuery?: string;
  onConsumeInitialQuery?: () => void;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIRECTORY_PAGE_SIZE = 80;
const RESULTS_PAGE_SIZE = 50;

function formatHeadword(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export const ConcordanceScreen: React.FC<ConcordanceScreenProps> = ({
  getBookData,
  useOriginalDivineName,
  onNavigateToVerse,
  initialQuery,
  onConsumeInitialQuery
}) => {
  // Language & index state
  const [language, setLanguage] = useState<ConcordanceLanguage>('english');
  const [index, setIndex] = useState<ConcordanceIndex | null>(null);
  const [isBuildingIndex, setIsBuildingIndex] = useState(true);
  const [loadProgress, setLoadProgress] = useState<{
    stage: 'loading' | 'indexing';
    done: number;
    total: number;
  }>({ stage: 'loading', done: 0, total: 66 });
  const [indexError, setIndexError] = useState<string | null>(null);

  // Search & filter state
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [matchMode, setMatchMode] = useState<ConcordanceMatchMode>('exact');
  const [testamentFilter, setTestamentFilter] = useState<ConcordanceTestamentFilter>('all');
  const [bookFilter, setBookFilter] = useState<string>('All');
  const [showSuggestions, setShowSuggestions] = useState(false);

  // A-Z Directory state
  const [selectedLetter, setSelectedLetter] = useState<string>('A');
  const [sortMode, setSortMode] = useState<ConcordanceSortMode>('alpha');
  const [directoryVisibleCount, setDirectoryVisibleCount] = useState<number>(DIRECTORY_PAGE_SIZE);

  // Results display state
  const [resultsVisibleCount, setResultsVisibleCount] = useState<number>(RESULTS_PAGE_SIZE);
  const [showBookBreakdown, setShowBookBreakdown] = useState<boolean>(false);
  const [showParallelText, setShowParallelText] = useState<boolean>(false);

  // Scroll & ref management
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const savedDirectoryScrollRef = useRef<number>(0);

  // Build or retrieve exhaustive index whenever language or Divine Name preference changes
  useEffect(() => {
    let cancelled = false;
    setIsBuildingIndex(true);
    setIndexError(null);

    getOrBuildConcordanceIndex(
      language,
      useOriginalDivineName,
      getBookData,
      (stage, done, total) => {
        if (!cancelled) {
          setLoadProgress({ stage, done, total });
        }
      }
    )
      .then((builtIndex) => {
        if (!cancelled) {
          setIndex(builtIndex);
          setIsBuildingIndex(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('Concordance indexing error:', err);
          setIndexError('Unable to build the Bible concordance index. Please try again.');
          setIsBuildingIndex(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [language, useOriginalDivineName, getBookData]);

  // Handle incoming cross-link query from Dictionary screen
  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      const cleaned = initialQuery.trim();
      setLanguage('english');
      setSearchInput(cleaned);
      setActiveQuery(cleaned);
      setMatchMode(cleaned.includes(' ') ? 'phrase' : 'exact');
      setBookFilter('All');
      setTestamentFilter('all');
      setResultsVisibleCount(RESULTS_PAGE_SIZE);
      setShowSuggestions(false);
      onConsumeInitialQuery?.();
    }
  }, [initialQuery, onConsumeInitialQuery]);

  // Close autocomplete suggestions when clicking outside
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Reset book filter if testament filter excludes the currently selected book
  useEffect(() => {
    if (bookFilter !== 'All' && testamentFilter !== 'all') {
      const info = BIBLE_BOOKS.find((b) => b.name === bookFilter);
      if (info && info.testament !== testamentFilter) {
        setBookFilter('All');
      }
    }
  }, [testamentFilter, bookFilter]);

  // Available books for the book dropdown (filtered by testament)
  const availableBooks = useMemo(() => {
    if (testamentFilter === 'all') return BIBLE_BOOKS;
    return BIBLE_BOOKS.filter((b) => b.testament === testamentFilter);
  }, [testamentFilter]);

  // Live autocomplete suggestions while typing
  const suggestions = useMemo(() => {
    if (!index || !searchInput.trim()) return [];
    return getConcordanceSuggestions(index, searchInput, 8);
  }, [index, searchInput]);

  // Directory word list for selected letter A-Z
  const directoryWords = useMemo(() => {
    if (!index || activeQuery) return [];
    return getDirectoryWordsForLetter(
      index,
      selectedLetter,
      testamentFilter,
      bookFilter,
      sortMode
    );
  }, [index, activeQuery, selectedLetter, testamentFilter, bookFilter, sortMode]);

  // Reset directory pagination when letter/filters change
  useEffect(() => {
    setDirectoryVisibleCount(DIRECTORY_PAGE_SIZE);
  }, [selectedLetter, testamentFilter, bookFilter, sortMode, language]);

  // Execute exact concordance query when activeQuery is set
  const queryResult: ConcordanceQueryResult | null = useMemo(() => {
    if (!index || !activeQuery.trim()) return null;
    return executeConcordanceQuery(
      index,
      activeQuery,
      matchMode,
      testamentFilter,
      bookFilter,
      useOriginalDivineName
    );
  }, [index, activeQuery, matchMode, testamentFilter, bookFilter, useOriginalDivineName]);

  // Reset results pagination when query or filters change
  useEffect(() => {
    setResultsVisibleCount(RESULTS_PAGE_SIZE);
  }, [activeQuery, matchMode, testamentFilter, bookFilter, language]);

  // Highlight regex for the active query
  const highlightRegex = useMemo(() => {
    if (!queryResult) return null;
    return buildHighlightRegex(queryResult.normalizedQuery, queryResult.mode);
  }, [queryResult]);

  // Open a word or phrase in results view
  const handleSelectWordOrPhrase = useCallback(
    (term: string, forcedMode?: ConcordanceMatchMode) => {
      const cleaned = term.trim();
      if (!cleaned) return;

      if (!activeQuery && scrollContainerRef.current) {
        savedDirectoryScrollRef.current = scrollContainerRef.current.scrollTop;
      }

      const norm = normalizeConcordanceQuery(cleaned);
      const nextMode: ConcordanceMatchMode =
        forcedMode || (norm.includes(' ') ? 'phrase' : matchMode === 'phrase' ? 'exact' : matchMode);

      setSearchInput(cleaned);
      setActiveQuery(cleaned);
      setMatchMode(nextMode);
      setShowSuggestions(false);
      setResultsVisibleCount(RESULTS_PAGE_SIZE);

      requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
      });
    },
    [activeQuery, matchMode]
  );

  // Return from results view to A-Z directory
  const handleBackToDirectory = useCallback(() => {
    setActiveQuery('');
    setSearchInput('');
    setShowBookBreakdown(false);
    setShowSuggestions(false);
    requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = savedDirectoryScrollRef.current;
      }
    });
  }, []);

  // Submit search bar
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    handleSelectWordOrPhrase(searchInput);
  };

  // Switch translation cleanly
  const handleLanguageChange = (nextLang: ConcordanceLanguage) => {
    if (nextLang === language) return;
    setLanguage(nextLang);
    // Clear active query when switching languages so user isn't stuck on an English word in Cebuano
    setActiveQuery('');
    setSearchInput('');
    setShowSuggestions(false);
    setShowBookBreakdown(false);
  };

  // Render verse text with exact word-boundary highlighting
  const renderHighlightedVerse = (text: string) => {
    if (!highlightRegex || !text) return text;
    const parts = text.split(highlightRegex);
    if (parts.length <= 1) return text;

    return (
      <>
        {parts.map((part, i) =>
          i % 2 === 1 ? (
            <mark
              key={i}
              className="bg-[#C9A227]/30 dark:bg-[#E4C765]/25 text-[#0E1B33] dark:text-[#FDE68A] font-bold px-0.5 rounded-xs"
            >
              {part}
            </mark>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          )
        )}
      </>
    );
  };

  const getBookDisplayName = (book: string, cebBook: string, tagBook: string) => {
    if (language === 'cebuano' && cebBook !== book) return `${book} (${cebBook})`;
    if (language === 'tagalog' && tagBook !== book) return `${book} (${tagBook})`;
    return book;
  };

  const progressPercent =
    loadProgress.total > 0
      ? Math.min(100, Math.round((loadProgress.done / loadProgress.total) * 100))
      : 0;

  const languageLabel =
    language === 'english'
      ? 'English (KJV)'
      : language === 'cebuano'
        ? 'Cebuano (Bugna)'
        : 'Filipino (ADB 1905)';

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-y-auto overscroll-y-contain px-3 sm:px-6 py-4 max-w-4xl mx-auto w-full pb-28 space-y-4"
    >
      {/* ================= 1. SEARCH BAR & AUTOCOMPLETE ================= */}
      <div ref={searchWrapperRef} className="relative z-20">
        <form onSubmit={handleSearchSubmit} className="relative flex items-center">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 pointer-events-none" />
          <input
            id="concordance-search-input"
            type="text"
            value={searchInput}
            onFocus={() => setShowSuggestions(true)}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              setShowSuggestions(true);
              if (!val.trim() && activeQuery) {
                setActiveQuery('');
              }
            }}
            placeholder={
              language === 'english'
                ? 'Search any Bible word or phrase (e.g. faith, sabbath, church of god)...'
                : language === 'cebuano'
                  ? 'Pangitaa ang bisan unsang pulong (pananglitan: kamatuoran, gugma)...'
                  : 'Maghanap ng anumang salita o parirala (hal. katotohanan, pagibig)...'
            }
            className="w-full min-h-[44px] pl-10 pr-24 py-2.5 bg-white/85 dark:bg-[#0E2240]/85 backdrop-blur-md border border-[#E2DED2] dark:border-white/15 rounded-2xl text-sm text-[#0E1B33] dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A227] shadow-xs"
            autoComplete="off"
          />
          <div className="absolute right-2 flex items-center gap-1">
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setActiveQuery('');
                  setShowSuggestions(false);
                }}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white transition-colors cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={!searchInput.trim() || isBuildingIndex}
              className="px-3 py-1.5 rounded-xl bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] text-xs font-bold hover:opacity-95 active:scale-95 transition-all disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Find
            </button>
          </div>
        </form>

        {/* Autocomplete Dropdown */}
        {showSuggestions && suggestions.length > 0 && !isBuildingIndex && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-[#0E2240] border border-[#E2DED2] dark:border-white/15 rounded-2xl shadow-xl overflow-hidden divide-y divide-gray-100 dark:divide-white/10">
            {suggestions.map((sug) => (
              <button
                key={sug.word}
                type="button"
                onClick={() => handleSelectWordOrPhrase(sug.word, 'exact')}
                className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#C9A227]/10 transition-colors cursor-pointer"
              >
                <span className="font-serif font-bold text-sm text-[#0E1B33] dark:text-white">
                  {formatHeadword(sug.word)}
                </span>
                <span className="text-xs text-gray-500 dark:text-slate-400 tabular-nums">
                  {sug.occurrences.toLocaleString()} occurrences · {sug.verses.toLocaleString()} verses
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ================= 2. TRANSLATION & SCOPE FILTERS ================= */}
      <div className="space-y-2.5">
        {/* Translation Segmented Bar */}
        <div className="flex p-1 bg-white/75 dark:bg-white/5 backdrop-blur-md border border-[#E2DED2] dark:border-white/10 rounded-2xl gap-1">
          {(
            [
              { id: 'english', label: 'English (KJV)' },
              { id: 'cebuano', label: 'Cebuano (Bugna)' },
              { id: 'tagalog', label: 'Filipino (ADB)' }
            ] as Array<{ id: ConcordanceLanguage; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleLanguageChange(item.id)}
              className={`flex-1 min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap truncate ${
                language === item.id
                  ? 'bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] shadow-xs font-bold'
                  : 'text-gray-600 dark:text-slate-300 hover:text-[#0E1B33] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Match Mode, Testament & Book Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {/* Match Mode */}
          <div className="flex p-1 bg-white/70 dark:bg-white/5 border border-[#E2DED2] dark:border-white/10 rounded-xl gap-1">
            {(
              [
                { id: 'exact', label: 'Exact' },
                { id: 'prefix', label: 'Family' },
                { id: 'phrase', label: 'Phrase' }
              ] as Array<{ id: ConcordanceMatchMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMatchMode(m.id)}
                className={`flex-1 min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  matchMode === m.id
                    ? 'bg-[#1B3A6B]/15 dark:bg-[#C9A227]/25 text-[#1B3A6B] dark:text-[#FDE68A] font-bold'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Testament Filter */}
          <div className="flex p-1 bg-white/70 dark:bg-white/5 border border-[#E2DED2] dark:border-white/10 rounded-xl gap-1">
            {(
              [
                { id: 'all', label: 'All (66)' },
                { id: 'Old', label: 'OT (39)' },
                { id: 'New', label: 'NT (27)' }
              ] as Array<{ id: ConcordanceTestamentFilter; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTestamentFilter(t.id)}
                className={`flex-1 min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  testamentFilter === t.id
                    ? 'bg-[#1B3A6B]/15 dark:bg-[#C9A227]/25 text-[#1B3A6B] dark:text-[#FDE68A] font-bold'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Book Filter */}
          <select
            aria-label="Filter by Bible Book"
            value={bookFilter}
            onChange={(e) => setBookFilter(e.target.value)}
            className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#0E2240]/85 border border-[#E2DED2] dark:border-white/15 text-xs font-semibold text-[#0E1B33] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C9A227] cursor-pointer"
          >
            <option value="All">
              {testamentFilter === 'all'
                ? 'All 66 Books'
                : testamentFilter === 'Old'
                  ? 'All Old Testament (39)'
                  : 'All New Testament (27)'}
            </option>
            {availableBooks.map((b) => (
              <option key={b.name} value={b.name}>
                {language === 'cebuano' && b.cebName !== b.name
                  ? `${b.name} (${b.cebName})`
                  : language === 'tagalog' && b.tagName !== b.name
                    ? `${b.name} (${b.tagName})`
                    : b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ================= 3. LOADING / ERROR STATES ================= */}
      {isBuildingIndex ? (
        <div className="bg-white/85 dark:bg-[#0E2240]/85 backdrop-blur-xl border border-[#E2DED2] dark:border-white/15 rounded-3xl p-8 text-center space-y-4">
          <Loader2 className="w-7 h-7 text-[#C9A227] animate-spin mx-auto" />
          <div className="space-y-1">
            <h3 className="font-serif text-base font-bold text-[#0E1B33] dark:text-white">
              Preparing Complete {languageLabel} Concordance
            </h3>
            <p className="text-xs text-gray-500 dark:text-slate-400 tabular-nums">
              {loadProgress.stage === 'loading'
                ? `Loading Scripture books (${loadProgress.done} / ${loadProgress.total})`
                : `Indexing all verses (${loadProgress.done.toLocaleString()} / ${loadProgress.total.toLocaleString()})`}
            </p>
          </div>
          <div className="max-w-xs mx-auto h-1.5 bg-gray-200 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#C9A227] transition-all duration-150"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      ) : indexError ? (
        <div className="bg-white/85 dark:bg-[#0E2240]/85 border border-rose-300 dark:border-rose-500/30 rounded-3xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{indexError}</p>
          <button
            type="button"
            onClick={() => handleLanguageChange(language === 'english' ? 'cebuano' : 'english')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B3A6B] text-white text-xs font-bold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      ) : queryResult ? (
        /* ================= 4. WORD / PHRASE CONCORDANCE RESULTS VIEW ================= */
        <div className="space-y-4">
          {/* Top Navigation Bar */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleBackToDirectory}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[#1B3A6B] text-white hover:bg-[#10203D] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              A–Z Directory
            </button>

            <button
              type="button"
              onClick={() => setShowParallelText((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                showParallelText
                  ? 'bg-[#C9A227]/15 border-[#C9A227] text-[#1B3A6B] dark:text-[#FDE68A]'
                  : 'bg-white/75 dark:bg-white/5 border-[#E2DED2] dark:border-white/15 text-gray-600 dark:text-slate-300 hover:border-[#C9A227]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {showParallelText ? 'Parallel On' : 'Show Parallel'}
            </button>
          </div>

          {/* Headword Summary Panel */}
          <div className="bg-white/85 dark:bg-[#0E2240]/85 backdrop-blur-xl border border-[#E2DED2] dark:border-white/15 rounded-3xl p-4 sm:p-6 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#0E1B33] dark:text-white">
                “{formatHeadword(queryResult.query)}”
              </h2>
              <div className="text-xs text-gray-500 dark:text-slate-400">
                <span>{languageLabel}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>
                  {queryResult.mode === 'exact'
                    ? 'Exact Word'
                    : queryResult.mode === 'prefix'
                      ? 'Word Family'
                      : 'Exact Phrase'}
                </span>
                {bookFilter !== 'All' && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-semibold text-[#1B3A6B] dark:text-[#E4C765]">
                      {bookFilter}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* 4-Column Quantitative Concordance Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-gray-200/70 dark:border-white/10">
              <div>
                <div className="text-[11px] text-gray-500 dark:text-slate-400">Occurrences</div>
                <div className="text-xl font-bold text-[#1B3A6B] dark:text-[#E4C765] tabular-nums">
                  {queryResult.totalOccurrences.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray-500 dark:text-slate-400">Verses</div>
                <div className="text-xl font-bold text-[#0E1B33] dark:text-white tabular-nums">
                  {queryResult.totalVerses.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray-500 dark:text-slate-400">Old / New</div>
                <div className="text-sm font-bold text-[#0E1B33] dark:text-white tabular-nums pt-1">
                  OT {queryResult.otOccurrences.toLocaleString()} · NT {queryResult.ntOccurrences.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray-500 dark:text-slate-400">Books Found</div>
                <div className="text-xl font-bold text-[#0E1B33] dark:text-white tabular-nums">
                  {queryResult.bookBreakdown.length}
                  <span className="text-xs font-normal text-gray-500 dark:text-slate-400"> / 66</span>
                </div>
              </div>
            </div>

            {/* Matched Forms in Word Family Mode */}
            {queryResult.mode === 'prefix' && queryResult.matchedWords.length > 1 && (
              <div className="pt-3 border-t border-gray-200/70 dark:border-white/10 space-y-2">
                <div className="text-xs font-semibold text-gray-600 dark:text-slate-300">
                  Included word forms ({queryResult.matchedWords.length}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {queryResult.matchedWords.slice(0, 20).map((mw) => (
                    <button
                      key={mw.word}
                      type="button"
                      onClick={() => handleSelectWordOrPhrase(mw.word, 'exact')}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 dark:bg-white/10 text-[#0E1B33] dark:text-slate-200 hover:bg-[#C9A227]/20 transition-colors cursor-pointer tabular-nums"
                    >
                      {mw.word} ({mw.occurrences})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Related Word Forms (for Exact Mode) */}
            {queryResult.mode === 'exact' && queryResult.relatedWords.length > 0 && (
              <div className="pt-3 border-t border-gray-200/70 dark:border-white/10 space-y-2">
                <div className="text-xs font-semibold text-gray-600 dark:text-slate-300">
                  Related word forms:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {queryResult.relatedWords.map((rw) => (
                    <button
                      key={rw.word}
                      type="button"
                      onClick={() => handleSelectWordOrPhrase(rw.word, 'exact')}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 dark:bg-white/10 text-[#0E1B33] dark:text-slate-200 hover:bg-[#C9A227]/20 transition-colors cursor-pointer tabular-nums"
                    >
                      {rw.word} ({rw.occurrences})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Book-by-Book Distribution Toggle & Interactive Grid */}
            {queryResult.bookBreakdown.length > 0 && (
              <div className="pt-3 border-t border-gray-200/70 dark:border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBookBreakdown((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B3A6B] dark:text-[#E4C765] hover:underline cursor-pointer"
                  >
                    <BarChart3 className="w-4 h-4" />
                    <span>
                      Book-by-Book Breakdown ({queryResult.bookBreakdown.length}{' '}
                      {queryResult.bookBreakdown.length === 1 ? 'book' : 'books'})
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${showBookBreakdown ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {bookFilter !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setBookFilter('All')}
                      className="text-xs font-semibold text-[#C9A227] hover:underline cursor-pointer"
                    >
                      Show all books
                    </button>
                  )}
                </div>

                {showBookBreakdown && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                    {queryResult.bookBreakdown.map((bk) => {
                      const isSelected = bookFilter === bk.book;
                      return (
                        <button
                          key={bk.book}
                          type="button"
                          onClick={() => setBookFilter(isSelected ? 'All' : bk.book)}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] border-transparent font-bold'
                              : 'bg-gray-50/80 dark:bg-white/5 border-gray-200/70 dark:border-white/10 text-[#0E1B33] dark:text-slate-200 hover:border-[#C9A227]'
                          }`}
                        >
                          <span className="text-xs truncate">{bk.book}</span>
                          <span
                            className={`text-xs tabular-nums shrink-0 ${
                              isSelected
                                ? 'text-white/90 dark:text-[#0E1B33]'
                                : 'text-gray-500 dark:text-slate-400'
                            }`}
                          >
                            {bk.occurrences}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Exact Verse Concordance List */}
          {queryResult.matches.length === 0 ? (
            <div className="bg-white/80 dark:bg-[#0E2240]/80 border border-dashed border-gray-300 dark:border-white/15 rounded-3xl p-10 text-center space-y-3">
              <BookOpen className="w-7 h-7 text-gray-400 mx-auto" />
              <div className="space-y-1">
                <p className="font-serif text-base font-bold text-[#0E1B33] dark:text-white">
                  No exact matches found for “{queryResult.query}”
                </p>
                <p className="text-xs text-gray-500 dark:text-slate-400 max-w-md mx-auto">
                  {matchMode === 'exact'
                    ? 'Try switching to Word Family mode to include related forms, or clear Testament/Book filters.'
                    : 'Check the spelling, try a shorter root word, or switch Bible translations above.'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                {matchMode === 'exact' && !queryResult.normalizedQuery.includes(' ') && (
                  <button
                    type="button"
                    onClick={() => setMatchMode('prefix')}
                    className="px-3.5 py-2 rounded-xl bg-[#1B3A6B] text-white text-xs font-bold cursor-pointer"
                  >
                    Try Word Family Search
                  </button>
                )}
                {(bookFilter !== 'All' || testamentFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setBookFilter('All');
                      setTestamentFilter('all');
                    }}
                    className="px-3.5 py-2 rounded-xl border border-[#E2DED2] dark:border-white/15 text-xs font-semibold text-[#0E1B33] dark:text-white cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white/85 dark:bg-[#0E2240]/85 backdrop-blur-xl border border-[#E2DED2] dark:border-white/15 rounded-3xl overflow-hidden divide-y divide-gray-200/70 dark:divide-white/10 shadow-sm">
              {queryResult.matches.slice(0, resultsVisibleCount).map((m) => (
                <button
                  key={m.verseId}
                  type="button"
                  onClick={() => onNavigateToVerse(m.book, m.chapter, m.verse)}
                  className="w-full text-left p-4 sm:p-5 hover:bg-[#C9A227]/[0.07] active:bg-[#C9A227]/[0.14] transition-colors cursor-pointer group block"
                >
                  <div className="flex items-baseline justify-between gap-2 mb-1.5">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="font-serif text-sm sm:text-base font-bold text-[#1B3A6B] dark:text-[#E4C765] group-hover:underline truncate">
                        {getBookDisplayName(m.book, m.cebBook, m.tagBook)} {m.chapter}:{m.verse}
                      </span>
                      {m.matchCount > 1 && (
                        <span className="text-[11px] text-gray-500 dark:text-slate-400 tabular-nums shrink-0">
                          · {m.matchCount}× in verse
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C9A227] shrink-0">
                      Read
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>

                  {/* Active Translation Verse Text */}
                  <p className="text-sm leading-relaxed text-[#202D42] dark:text-slate-200">
                    {renderHighlightedVerse(m.primaryText)}
                  </p>

                  {/* Optional Parallel Translations */}
                  {showParallelText && (
                    <div className="mt-2.5 pt-2.5 border-t border-gray-200/60 dark:border-white/10 space-y-1.5 text-xs text-gray-600 dark:text-slate-300">
                      {language !== 'english' && m.enText && (
                        <p className="leading-relaxed">
                          <span className="font-bold text-[#C9A227] mr-1.5">KJV</span>
                          {m.enText}
                        </p>
                      )}
                      {language !== 'cebuano' && m.cebText && (
                        <p className="leading-relaxed">
                          <span className="font-bold text-[#C9A227] mr-1.5">CEB</span>
                          {m.cebText}
                        </p>
                      )}
                      {language !== 'tagalog' && m.tagText && (
                        <p className="leading-relaxed">
                          <span className="font-bold text-[#C9A227] mr-1.5">ADB</span>
                          {m.tagText}
                        </p>
                      )}
                    </div>
                  )}
                </button>
              ))}

              {/* Pagination Controls */}
              {resultsVisibleCount < queryResult.matches.length && (
                <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-gray-50/60 dark:bg-white/[0.02]">
                  <span className="text-xs text-gray-500 dark:text-slate-400 tabular-nums">
                    Showing {Math.min(resultsVisibleCount, queryResult.matches.length).toLocaleString()} of{' '}
                    {queryResult.matches.length.toLocaleString()} matching verses
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setResultsVisibleCount((c) => c + RESULTS_PAGE_SIZE)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] text-xs font-bold cursor-pointer"
                    >
                      Load {Math.min(RESULTS_PAGE_SIZE, queryResult.matches.length - resultsVisibleCount)} More
                    </button>
                    {queryResult.matches.length - resultsVisibleCount <= 300 && (
                      <button
                        type="button"
                        onClick={() => setResultsVisibleCount(queryResult.matches.length)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2DED2] dark:border-white/15 text-xs font-semibold text-[#0E1B33] dark:text-white cursor-pointer"
                      >
                        Show All
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ================= 5. COMPLETE A–Z WORD DIRECTORY VIEW ================= */
        index && (
          <div className="space-y-4">
            {/* Corpus Scope Summary Line (unboxed editorial metadata) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-gray-500 dark:text-slate-400 tabular-nums">
              <span>
                {index.uniqueWordCount.toLocaleString()} unique words · {index.totalVerses.toLocaleString()} verses · 66 books
              </span>
              <span>{index.totalWordTokens.toLocaleString()} total words</span>
            </div>

            {/* Key Scriptural Terms Quick-Jump */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-gray-600 dark:text-slate-300 px-1">
                Quick Concordance Lookups
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CONCORDANCE_TERMS[language].map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() =>
                      handleSelectWordOrPhrase(term, term.includes(' ') ? 'phrase' : 'exact')
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#0E2240]/80 border border-[#E2DED2] dark:border-white/15 hover:border-[#C9A227] text-xs font-semibold text-[#1B3A6B] dark:text-[#E4C765] transition-colors cursor-pointer"
                  >
                    {formatHeadword(term)}
                  </button>
                ))}
              </div>
            </div>

            {/* A–Z Exhaustive Index Grid */}
            <div className="bg-white/85 dark:bg-[#0E2240]/85 backdrop-blur-xl border border-[#E2DED2] dark:border-white/15 rounded-3xl p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="font-serif text-base sm:text-lg font-bold text-[#0E1B33] dark:text-white">
                    Complete A–Z Word Index
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-slate-400 tabular-nums">
                    Letter {selectedLetter} · {directoryWords.length.toLocaleString()}{' '}
                    {directoryWords.length === 1 ? 'word' : 'words'}
                    {bookFilter !== 'All'
                      ? ` in ${bookFilter}`
                      : testamentFilter !== 'all'
                        ? ` in ${testamentFilter} Testament`
                        : ''}
                  </p>
                </div>

                {/* Sort Toggle */}
                <div className="flex p-1 bg-gray-100/90 dark:bg-white/5 border border-gray-200/70 dark:border-white/10 rounded-xl gap-1">
                  <button
                    type="button"
                    onClick={() => setSortMode('alpha')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      sortMode === 'alpha'
                        ? 'bg-white dark:bg-[#1B3A6B] text-[#0E1B33] dark:text-white shadow-2xs'
                        : 'text-gray-500 dark:text-slate-400'
                    }`}
                  >
                    <SortAsc className="w-3.5 h-3.5" />
                    A–Z
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortMode('freq')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      sortMode === 'freq'
                        ? 'bg-white dark:bg-[#1B3A6B] text-[#0E1B33] dark:text-white shadow-2xs'
                        : 'text-gray-500 dark:text-slate-400'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    Frequency
                  </button>
                </div>
              </div>

              {/* 26-Letter Touch Grid */}
              <div className="grid grid-cols-7 sm:grid-cols-13 gap-1.5">
                {ALPHABET.map((letter) => {
                  const isActive = selectedLetter === letter;
                  const letterTotal = index.wordsByLetter[letter]?.length || 0;
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={letterTotal === 0}
                      onClick={() => setSelectedLetter(letter)}
                      className={`min-h-[38px] rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-30 ${
                        isActive
                          ? 'bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] shadow-xs'
                          : 'bg-gray-100/80 dark:bg-white/5 text-[#0E1B33] dark:text-slate-200 hover:bg-[#C9A227]/15'
                      }`}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>

              {/* Exhaustive Word Rows */}
              {directoryWords.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-500 dark:text-slate-400">
                  No words starting with “{selectedLetter}” found in the selected filter.
                </div>
              ) : (
                <div className="border-t border-gray-200/70 dark:border-white/10 divide-y divide-gray-200/60 dark:divide-white/10 -mx-4 sm:-mx-5">
                  {directoryWords.slice(0, directoryVisibleCount).map((entry) => (
                    <button
                      key={entry.word}
                      type="button"
                      onClick={() => handleSelectWordOrPhrase(entry.word, 'exact')}
                      className="w-full min-h-[54px] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#C9A227]/[0.07] active:bg-[#C9A227]/[0.14] transition-colors cursor-pointer group"
                    >
                      <div className="min-w-0">
                        <div className="font-serif text-sm sm:text-base font-bold text-[#0E1B33] dark:text-white group-hover:text-[#1B3A6B] dark:group-hover:text-[#E4C765] truncate">
                          {formatHeadword(entry.word)}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-slate-400 tabular-nums">
                          {entry.verseCount.toLocaleString()}{' '}
                          {entry.verseCount === 1 ? 'verse' : 'verses'}
                          {testamentFilter === 'all' && bookFilter === 'All' && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>
                                OT {entry.otOccurrences.toLocaleString()} / NT{' '}
                                {entry.ntOccurrences.toLocaleString()}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs sm:text-sm font-bold text-[#1B3A6B] dark:text-[#E4C765] tabular-nums">
                          {entry.totalOccurrences.toLocaleString()}×
                        </span>
                        <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                      </div>
                    </button>
                  ))}

                  {/* Load More Directory Words */}
                  {directoryVisibleCount < directoryWords.length && (
                    <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-2 bg-gray-50/60 dark:bg-white/[0.02]">
                      <span className="text-xs text-gray-500 dark:text-slate-400 tabular-nums">
                        Showing {Math.min(directoryVisibleCount, directoryWords.length).toLocaleString()} of{' '}
                        {directoryWords.length.toLocaleString()} words starting with {selectedLetter}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDirectoryVisibleCount((c) => c + DIRECTORY_PAGE_SIZE)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] text-xs font-bold cursor-pointer"
                      >
                        Show {Math.min(DIRECTORY_PAGE_SIZE, directoryWords.length - directoryVisibleCount)} More Words
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
};

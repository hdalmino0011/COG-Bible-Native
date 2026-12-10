import React, { useState, useRef, useLayoutEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, ArrowLeft, ExternalLink, BookOpen, BookMarked } from 'lucide-react';
import { DICTIONARY_DATA } from '../data/dictionary';
import { BookChapters, DictionaryEntry } from '../types';
import { ConcordanceScreen } from './ConcordanceScreen';

export type ReferenceSubTab = 'dictionary' | 'concordance';

interface DictionaryScreenProps {
  onNavigateToVerse: (verseRef: string) => void;
  onOpenExactVerse: (book: string, chapter: number, verse?: number) => void;
  getBookData: (bookName: string) => Promise<BookChapters | null>;
  useOriginalDivineName: boolean;
  activeSubTab: ReferenceSubTab;
  onSubTabChange: (tab: ReferenceSubTab) => void;
}

/**
 * Extracts a clean lookup term from a Dictionary entry title for Concordance cross-linking.
 * e.g. "Sabbath (Shabbat)" -> "Sabbath", "The Church of God" -> "Church of God"
 */
function extractConcordanceTermFromEntry(entry: DictionaryEntry): string {
  let clean = entry.term
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .split('/')[0]
    .replace(/^The\s+/i, '')
    .trim();
  // Limit very long doctrinal article titles to first 3 words for phrase search
  const words = clean.split(/\s+/);
  if (words.length > 3) {
    clean = words.slice(0, 3).join(' ');
  }
  return clean;
}

export const DictionaryScreen: React.FC<DictionaryScreenProps> = ({
  onNavigateToVerse,
  onOpenExactVerse,
  getBookData,
  useOriginalDivineName,
  activeSubTab,
  onSubTabChange
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeArticle, setActiveArticle] = useState<DictionaryEntry | null>(null);
  const [hasOpenedConcordance, setHasOpenedConcordance] = useState(activeSubTab === 'concordance');
  const [pendingConcordanceQuery, setPendingConcordanceQuery] = useState<string | undefined>(undefined);

  // Preserve scroll position when reading an article and returning to list
  const listScrollRef = useRef<HTMLDivElement>(null);
  const articleScrollRef = useRef<HTMLDivElement>(null);
  const savedScrollPos = useRef<number>(0);

  const handleSwitchSubTab = useCallback(
    (tab: ReferenceSubTab) => {
      if (tab === 'concordance') {
        setHasOpenedConcordance(true);
      }
      onSubTabChange(tab);
    },
    [onSubTabChange]
  );

  const handleLookupTermInConcordance = useCallback(
    (entry: DictionaryEntry) => {
      const term = extractConcordanceTermFromEntry(entry);
      setActiveArticle(null);
      setHasOpenedConcordance(true);
      setPendingConcordanceQuery(term);
      onSubTabChange('concordance');
    },
    [onSubTabChange]
  );

  const categories = [
    'All',
    'Divine Name',
    'False God',
    'False Belief',
    'Doctrine',
    'Feast',
    'Title',
    'Place',
    'Object',
    'Concept'
  ];

  const filteredEntries = DICTIONARY_DATA.filter((entry) => {
    const matchesSearch =
      entry.term.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.shortDefinition.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.category.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesCategory = selectedCategory === 'All' || entry.category === selectedCategory;

    return matchesSearch && matchesCategory;
  });

  const getCategoryBadgeClass = (category: string) => {
    switch (category) {
      case 'Divine Name':
        return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300';
      case 'False God':
        return 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 font-bold';
      case 'False Belief':
        return 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-400 font-bold';
      case 'Title':
        return 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-300';
      case 'Place':
        return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300';
      case 'Object':
        return 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-300';
      case 'Doctrine':
        return 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300';
      default:
        return 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-300';
    }
  };

  const handleOpenArticle = (entry: DictionaryEntry) => {
    if (listScrollRef.current) {
      savedScrollPos.current = listScrollRef.current.scrollTop;
    }
    setActiveArticle(entry);
    // Ensure article view starts at top
    requestAnimationFrame(() => {
      if (articleScrollRef.current) {
        articleScrollRef.current.scrollTop = 0;
      }
    });
  };

  const handleCloseArticle = () => {
    setActiveArticle(null);
    // Restore exact scroll position
    requestAnimationFrame(() => {
      if (listScrollRef.current) {
        listScrollRef.current.scrollTop = savedScrollPos.current;
      }
    });
  };

  // Double-check restore on layout effect when article is dismissed
  useLayoutEffect(() => {
    if (!activeArticle && activeSubTab === 'dictionary' && listScrollRef.current) {
      listScrollRef.current.scrollTop = savedScrollPos.current;
    }
  }, [activeArticle, activeSubTab]);

  return (
    <div className="flex-1 relative min-h-0 flex flex-col bg-[var(--ivory)] overflow-hidden">
      {/* ================= REFERENCE HUB SEGMENTED SWITCHER ================= */}
      <div className="shrink-0 px-3 sm:px-6 pt-3 pb-1 max-w-4xl mx-auto w-full">
        <div className="flex p-1 bg-white/75 dark:bg-white/5 backdrop-blur-md border border-[#E2DED2] dark:border-white/10 rounded-2xl shadow-2xs gap-1">
          <button
            type="button"
            onClick={() => handleSwitchSubTab('dictionary')}
            className={`flex-1 min-h-[40px] py-1.5 px-3 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeSubTab === 'dictionary'
                ? 'bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] shadow-xs'
                : 'text-gray-600 dark:text-slate-300 hover:text-[#0E1B33] dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Dictionary</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchSubTab('concordance')}
            className={`flex-1 min-h-[40px] py-1.5 px-3 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeSubTab === 'concordance'
                ? 'bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] shadow-xs'
                : 'text-gray-600 dark:text-slate-300 hover:text-[#0E1B33] dark:hover:text-white'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5 shrink-0" />
            <span>Concordance</span>
          </button>
        </div>
      </div>

      {/* ================= TAB A: COMPLETE BIBLE CONCORDANCE ================= */}
      {(hasOpenedConcordance || activeSubTab === 'concordance') && (
        <div className={`flex-1 min-h-0 flex flex-col ${activeSubTab === 'concordance' ? '' : 'hidden'}`}>
          <ConcordanceScreen
            getBookData={getBookData}
            useOriginalDivineName={useOriginalDivineName}
            onNavigateToVerse={onOpenExactVerse}
            initialQuery={pendingConcordanceQuery}
            onConsumeInitialQuery={() => setPendingConcordanceQuery(undefined)}
          />
        </div>
      )}

      {/* ================= TAB B: BIBLE DICTIONARY ================= */}
      <div className={`flex-1 relative min-h-0 flex flex-col overflow-hidden ${activeSubTab === 'dictionary' ? '' : 'hidden'}`}>
      {/* ================= 1. DICTIONARY LIST VIEW (always mounted to preserve scroll) ================= */}
      <div
        ref={listScrollRef}
        onScroll={(e) => {
          savedScrollPos.current = e.currentTarget.scrollTop;
        }}
        className="flex-1 overflow-y-auto px-3 sm:px-6 py-3 max-w-4xl mx-auto w-full pb-28 space-y-4"
      >
        {/* Search Input */}
        <div className="relative">
          <input
            id="dict-search-input"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Biblical terms, definitions, YHWH, Christmas, Halloween..."
            className="w-full pl-10 pr-4 py-3 bg-white/80 dark:bg-[#0E2240]/80 backdrop-blur-md border border-[#E2DED2] dark:border-white/15 rounded-2xl text-sm text-[#0E1B33] dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A227] shadow-sm"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-all border cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#1B3A6B] dark:bg-[#C9A227] text-white border-transparent shadow-xs'
                  : 'bg-white/80 dark:bg-[#0E2240]/80 backdrop-blur-md text-gray-600 dark:text-gray-300 border-[#E2DED2] dark:border-white/15 hover:border-[#C9A227]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Dictionary List */}
        <div className="space-y-3 pt-1">
          {filteredEntries.length === 0 ? (
            <div className="text-center py-16 bg-white/80 dark:bg-[#0E2240]/80 backdrop-blur-xl rounded-3xl border border-dashed border-gray-300 dark:border-slate-700">
              <p className="font-serif text-sm italic text-gray-500">
                No dictionary entries found matching "{searchTerm}".
              </p>
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                onClick={() => handleOpenArticle(entry)}
                className="bg-white/80 dark:bg-[#0E2240]/80 backdrop-blur-xl border border-[#E2DED2] dark:border-white/15 hover:border-[#C9A227] rounded-3xl p-4 sm:p-5 shadow-md hover:shadow-lg transition-all cursor-pointer group"
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <h3 className="font-serif text-base sm:text-lg font-bold text-[#1B3A6B] dark:text-[#E4C765] group-hover:text-[#C9A227] transition-colors">
                    {entry.term}
                  </h3>
                  <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full border ${getCategoryBadgeClass(entry.category)}`}>
                    {entry.category}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 line-clamp-2 leading-relaxed">
                  {entry.shortDefinition}
                </p>

                <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-100 dark:border-slate-700/60 text-[11px] text-gray-500 dark:text-gray-400">
                  <span>Ref: {entry.references}</span>
                  <span className="text-[#C9A227] font-semibold group-hover:translate-x-1 transition-transform">
                    Read article &rarr;
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ================= 2. ARTICLE DETAIL VIEW (Overlay preserving list scroll) ================= */}
      <AnimatePresence>
        {activeArticle && (
          <motion.div
            key="article-view"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            ref={articleScrollRef}
            className="absolute inset-0 z-20 overflow-y-auto px-3 sm:px-6 py-4 bg-[var(--ivory)] max-w-4xl mx-auto w-full pb-28 space-y-6"
          >
            {/* Article Top Action Bar */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleCloseArticle}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[#1B3A6B] text-white hover:bg-[#10203D] shadow-xs transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Dictionary
              </button>

              <button
                type="button"
                onClick={() => handleLookupTermInConcordance(activeArticle)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-white/90 dark:bg-[#0E2240] text-[#1B3A6B] dark:text-[#E4C765] border border-[#E2DED2] dark:border-white/15 hover:border-[#C9A227] shadow-xs transition-colors cursor-pointer"
                title="Find all occurrences of this term in the Bible Concordance"
              >
                <BookMarked className="w-3.5 h-3.5" />
                Find in Concordance
              </button>
            </div>

            {/* Article Content Card */}
            <div className="bg-white dark:bg-[#142036] border border-[#E2DED2] dark:border-[#22314E] rounded-2xl p-5 sm:p-7 shadow-md space-y-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`text-[11px] uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${getCategoryBadgeClass(activeArticle.category)}`}>
                    {activeArticle.category}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    Origin: {activeArticle.origin}
                  </span>
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold" style={{ color: 'var(--ink)' }}>
                  {activeArticle.term}
                </h2>
                <p className="text-sm italic text-gray-600 dark:text-gray-300 mt-2 border-l-2 border-[#C9A227] pl-3">
                  {activeArticle.shortDefinition}
                </p>
              </div>

              {/* Sections */}
              <div className="space-y-5">
                {activeArticle.article.sections.map((section, idx) => (
                  <div key={idx} className="space-y-2">
                    <h3 className="font-serif text-lg font-bold text-[#1B3A6B] dark:text-[#E4C765] border-b border-[#E2DED2] dark:border-[#22314E] pb-1">
                      {section.heading}
                    </h3>
                    <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                      {section.content}
                    </p>
                  </div>
                ))}
              </div>

              {/* Clickable Bible Cross-References */}
              {activeArticle.article.bibleReferences.length > 0 && (
                <div className="pt-2 border-t border-gray-100 dark:border-slate-700">
                  <h4 className="font-serif text-sm font-bold text-[#1B3A6B] dark:text-[#E4C765] mb-2 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4" />
                    Scripture Cross-References:
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {activeArticle.article.bibleReferences.map((ref, idx) => (
                      <button
                        key={idx}
                        onClick={() => onNavigateToVerse(ref)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-gray-50 dark:bg-slate-800 text-[#1B3A6B] dark:text-[#E4C765] border border-[#E2DED2] dark:border-slate-700 hover:border-[#C9A227] hover:bg-[#C9A227]/10 transition-colors cursor-pointer"
                        title={`Open ${ref} in Bible`}
                      >
                        {ref}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* External research links */}
              {activeArticle.article.externalLinks && activeArticle.article.externalLinks.length > 0 && (
                <div className="pt-2 border-t border-gray-100 dark:border-slate-700">
                  <h4 className="font-serif text-sm font-bold text-[#1B3A6B] dark:text-[#E4C765] mb-2">
                    External Resources:
                  </h4>
                  <div className="space-y-1.5">
                    {activeArticle.article.externalLinks.map((link, idx) => (
                      <a
                        key={idx}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
};


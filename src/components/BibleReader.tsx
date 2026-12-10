import React, { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
  Loader2,
  Library,
  Volume2,
  Square
} from 'lucide-react';
import { BIBLE_BOOKS, getBookInfo } from '../data/books';
import { BibleData, ReadingLayout, SavedHighlight, VerseItem } from '../types';
import { formatVerseText } from '../utils/divineName';

interface BibleReaderProps {
  bibleData: BibleData;
  isLoading: boolean;
  currentBook: string;
  currentChapter: number;
  onBookChange: (book: string) => void;
  onChapterChange: (chapter: number) => void;
  onOpenBooksList?: () => void;
  readingLayout: ReadingLayout;
  selectedVerse: {
    book: string;
    chapter: number;
    verse: number;
    verseData: VerseItem;
  } | null;
  onSelectVerse: (verse: { book: string; chapter: number; verse: number; verseData: VerseItem }) => void;
  highlights: Record<string, SavedHighlight>;
  bookmarkedVerses: Set<number>;
  notesVerses: Set<number>;
  onOpenNoteForVerse: (verseNum: number) => void;
  targetVerseToScroll?: number | null;
  scrollRequestNonce?: number;
  isVisible?: boolean;
  isSpeaking?: boolean;
  speakingVerse?: number | null;
  speakingLanguage?: 'english' | 'tagalog';
  onToggleContinuousReading?: (startVerse?: number, lang?: 'english' | 'tagalog') => void;
  useOriginalDivineName?: boolean;
}

interface VerseRowItemProps {
  verse: VerseItem;
  book: string;
  chapter: number;
  readingLayout: ReadingLayout;
  isSelected: boolean;
  isBeingSpoken: boolean;
  highlightColor?: string;
  isBookmarked: boolean;
  hasNote: boolean;
  useOriginalDivineName?: boolean;
  onSelectVerse: (verse: { book: string; chapter: number; verse: number; verseData: VerseItem }) => void;
}

const VerseRowItem = React.memo<VerseRowItemProps>(({
  verse,
  book,
  chapter,
  readingLayout,
  isSelected,
  isBeingSpoken,
  highlightColor,
  isBookmarked,
  hasNote,
  useOriginalDivineName = false,
  onSelectVerse
}) => {
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    // Only primary clicks/touches
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    startPosRef.current = { x: e.clientX, y: e.clientY };

    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }

    // Long press threshold: 450ms
    longPressTimerRef.current = setTimeout(() => {
      try {
        if (typeof window !== 'undefined' && window.getSelection) {
          window.getSelection()?.removeAllRanges();
        }
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate(35);
        }
      } catch {}

      onSelectVerse({
        book,
        chapter,
        verse: verse.v,
        verseData: verse
      });
    }, 450);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (startPosRef.current) {
      const dx = Math.abs(e.clientX - startPosRef.current.x);
      const dy = Math.abs(e.clientY - startPosRef.current.y);
      // Cancel long press if user is scrolling or moving finger
      if (dx > 8 || dy > 8) {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }
    }
  };

  const handlePointerCancelOrUp = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const isParallel =
    readingLayout === 'parallel' ||
    readingLayout === 'parallel-ceb-tag' ||
    readingLayout === 'parallel-eng-tag';

  const leftLang: 'cebuano' | 'english' | 'tagalog' = readingLayout === 'parallel-eng-tag' ? 'english' : 'cebuano';
  const rightLang: 'cebuano' | 'english' | 'tagalog' = readingLayout === 'parallel' ? 'english' : 'tagalog';
  const singleLang: 'cebuano' | 'english' | 'tagalog' =
    readingLayout === 'cebuano' ? 'cebuano' : readingLayout === 'english' ? 'english' : 'tagalog';

  const rawLeft = readingLayout === 'parallel-eng-tag' ? verse.en : verse.ceb;
  const rawRight = readingLayout === 'parallel' ? verse.en : (verse.tag || '');
  const rawSingle =
    readingLayout === 'cebuano'
      ? verse.ceb
      : readingLayout === 'english'
      ? verse.en
      : (verse.tag || '');

  const leftText = formatVerseText(rawLeft, leftLang, useOriginalDivineName);
  const rightText = formatVerseText(rawRight, rightLang, useOriginalDivineName);
  const singleText = formatVerseText(rawSingle, singleLang, useOriginalDivineName);

  return (
    <div
      id={`verse-row-${verse.v}`}
      data-verse={verse.v}
      data-book={book}
      data-chapter={chapter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerCancelOrUp}
      onPointerCancel={handlePointerCancelOrUp}
      onPointerLeave={handlePointerCancelOrUp}
      onContextMenu={(e) => {
        // Prevent default browser menu on long-press
        e.preventDefault();
      }}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
        touchAction: 'pan-y'
      }}
      className={`verse-row select-none relative transition-all border-b border-dashed border-[var(--line)] ${
        isParallel ? 'grid grid-cols-2' : 'flex flex-col'
      } ${isSelected ? 'selected' : ''} ${
        isBeingSpoken ? 'bg-[#C9A227]/20 border-l-4 border-l-[#C9A227] shadow-xs' : ''
      } ${highlightColor ? `highlight-${highlightColor}` : ''}`}
    >
      {/* Indicators for bookmark and notes */}
      {(isBookmarked || hasNote) && (
        <div className="absolute top-1.5 right-2 flex items-center gap-1 z-10 pointer-events-none select-none">
          {isBookmarked && (
            <Bookmark className="w-3.5 h-3.5 text-[#C9A227] fill-[#C9A227]" />
          )}
          {hasNote && (
            <span className="w-2 h-2 rounded-full bg-[#1B3A6B] ring-1 ring-[#C9A227]" />
          )}
        </div>
      )}

      {isParallel ? (
        <>
          {/* Left Parallel Cell */}
          <div
            style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
            className="verse-cell verse-cell-left select-none flex items-start gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 leading-relaxed text-[var(--slate)] min-w-0 border-r border-[var(--line)]"
          >
            <span className="verse-num inline-block min-w-[24px] sm:min-w-[26px] text-[#C9A227] font-bold text-xs sm:text-sm flex-shrink-0 text-right select-none pt-0.5">
              {verse.v}
            </span>
            <span
              style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
              className="verse-text select-none flex-1 min-w-0 break-words font-normal"
            >
              {leftText}
            </span>
          </div>

          {/* Right Parallel Cell */}
          <div
            style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
            className="verse-cell verse-cell-right select-none flex items-start gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 leading-relaxed text-[var(--slate)] min-w-0"
          >
            <span className="verse-num inline-block min-w-[24px] sm:min-w-[26px] text-[#C9A227] font-bold text-xs sm:text-sm flex-shrink-0 text-right select-none pt-0.5">
              {verse.v}
            </span>
            <span
              style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
              className="verse-text select-none flex-1 min-w-0 break-words font-normal"
            >
              {rightText}
            </span>
          </div>
        </>
      ) : (
        /* Standalone Single Cell */
        <div
          style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
          className="verse-cell verse-cell-single select-none flex items-start gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 leading-relaxed text-[var(--slate)] min-w-0"
        >
          <span className="verse-num inline-block min-w-[24px] sm:min-w-[26px] text-[#C9A227] font-bold text-xs sm:text-sm flex-shrink-0 text-right select-none pt-0.5">
            {verse.v}
          </span>
          <span
            style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
            className="verse-text select-none flex-1 min-w-0 break-words font-normal"
          >
            {singleText}
          </span>
        </div>
      )}
    </div>
  );
});

export const BibleReader: React.FC<BibleReaderProps> = ({
  bibleData,
  isLoading,
  currentBook,
  currentChapter,
  onBookChange,
  onChapterChange,
  onOpenBooksList,
  readingLayout,
  selectedVerse,
  onSelectVerse,
  highlights,
  bookmarkedVerses,
  notesVerses,
  targetVerseToScroll,
  scrollRequestNonce = 0,
  isVisible = true,
  isSpeaking = false,
  speakingVerse = null,
  speakingLanguage = 'english',
  onToggleContinuousReading,
  useOriginalDivineName = false
}) => {
  const currentBookInfo = getBookInfo(currentBook);
  const totalChapters = currentBookInfo?.chapters || 1;
  const chapterVerses: VerseItem[] = bibleData[currentBook]?.[currentChapter] || [];
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto scroll to target verse reliably (including cold-start notification taps & tab switches)
  useEffect(() => {
    if (!isVisible || !targetVerseToScroll || chapterVerses.length === 0 || !containerRef.current) {
      return;
    }

    let highlightTimer: ReturnType<typeof setTimeout> | null = null;
    let rafId = 0;

    const timer = setTimeout(() => {
      rafId = window.requestAnimationFrame(() => {
        const el = document.getElementById(`verse-row-${targetVerseToScroll}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('bg-[#C9A227]/25', 'ring-1', 'ring-[#C9A227]/70');
          highlightTimer = setTimeout(() => {
            el.classList.remove('bg-[#C9A227]/25', 'ring-1', 'ring-[#C9A227]/70');
          }, 3000);
        }
      });
    }, 120);

    return () => {
      clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (highlightTimer) clearTimeout(highlightTimer);
    };
  }, [targetVerseToScroll, scrollRequestNonce, isVisible, currentBook, currentChapter, chapterVerses.length]);

  // Smoothly follow active verse during wise man audio narration
  useEffect(() => {
    if (isSpeaking && speakingVerse && containerRef.current) {
      const el = document.getElementById(`verse-row-${speakingVerse}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [isSpeaking, speakingVerse]);

  const handlePrevChapter = () => {
    if (currentChapter > 1) {
      onChapterChange(currentChapter - 1);
    } else {
      const bookIndex = BIBLE_BOOKS.findIndex(b => b.name === currentBook);
      if (bookIndex > 0) {
        const prevBook = BIBLE_BOOKS[bookIndex - 1];
        onBookChange(prevBook.name);
        onChapterChange(prevBook.chapters);
      }
    }
  };

  const handleNextChapter = () => {
    if (currentChapter < totalChapters) {
      onChapterChange(currentChapter + 1);
    } else {
      const bookIndex = BIBLE_BOOKS.findIndex(b => b.name === currentBook);
      if (bookIndex < BIBLE_BOOKS.length - 1) {
        const nextBook = BIBLE_BOOKS[bookIndex + 1];
        onBookChange(nextBook.name);
        onChapterChange(1);
      }
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--ivory)] text-[var(--slate)]">
      {/* Selectors Bar */}
      <div className="selectors flex items-center justify-between gap-1.5 sm:gap-3 px-2 sm:px-4 py-2 sm:py-2.5 bg-[var(--paper)] border-b border-[var(--line)] shadow-xs flex-shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2.5 flex-1 min-w-0 max-w-xl">
          {onOpenBooksList && (
            <button
              onClick={onOpenBooksList}
              className="mt-3.5 sm:mt-4 p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[#C9A227] hover:text-[#C9A227] active:scale-95 transition-all shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
              title="All Books (Genesis to Revelation)"
              aria-label="All Books"
            >
              <Library className="w-4 h-4 text-[#C9A227]" />
              <span className="hidden sm:inline text-xs font-bold">Books</span>
            </button>
          )}

          {/* Book Select */}
          <div className="select-wrap relative flex-1 min-w-[85px] sm:min-w-[130px]">
            <span className="select-label block text-[10px] sm:text-[11px] font-semibold text-[var(--slate-soft)] uppercase tracking-wider pl-1 mb-0.5">
              Book
            </span>
            <div className="relative">
              <select
                id="book-select"
                value={currentBook}
                onChange={(e) => onBookChange(e.target.value)}
                className="select-control w-full appearance-none pl-2 sm:pl-3 pr-6 sm:pr-8 py-1.5 sm:py-2 bg-[var(--paper)] border border-[var(--line)] rounded-xl text-xs sm:text-sm font-semibold text-[var(--ink)] focus:outline-none focus:border-[#C9A227] shadow-xs cursor-pointer truncate"
              >
                <optgroup label="Old Testament">
                  {BIBLE_BOOKS.filter(b => b.testament === 'Old').map(b => (
                    <option key={b.name} value={b.name}>
                      {b.name} ({b.cebName})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="New Testament">
                  {BIBLE_BOOKS.filter(b => b.testament === 'New').map(b => (
                    <option key={b.name} value={b.name}>
                      {b.name} ({b.cebName})
                    </option>
                  ))}
                </optgroup>
              </select>
              <ChevronDown className="select-caret w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C9A227] absolute right-1.5 sm:right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Chapter Select */}
          <div className="select-wrap relative w-[68px] sm:w-28 shrink-0">
            <span className="select-label block text-[10px] sm:text-[11px] font-semibold text-[var(--slate-soft)] uppercase tracking-wider pl-1 mb-0.5">
              Chapter
            </span>
            <div className="relative">
              <select
                id="chapter-select"
                value={currentChapter}
                onChange={(e) => onChapterChange(Number(e.target.value))}
                className="select-control w-full appearance-none pl-2 sm:pl-3 pr-5 sm:pr-7 py-1.5 sm:py-2 bg-[var(--paper)] border border-[var(--line)] rounded-xl text-xs sm:text-sm font-semibold text-[var(--ink)] focus:outline-none focus:border-[#C9A227] shadow-xs cursor-pointer"
              >
                {Array.from({ length: totalChapters }, (_, i) => i + 1).map(num => (
                  <option key={num} value={num}>
                    Ch. {num}
                  </option>
                ))}
              </select>
              <ChevronDown className="select-caret w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C9A227] absolute right-1.5 sm:right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Audio continuous read trigger & Prev / Next chapter controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 pt-3.5 sm:pt-4 shrink-0">
          {onToggleContinuousReading && (
            <>
              {readingLayout === 'parallel-eng-tag' ? (
                <div className="flex items-center rounded-xl border border-[var(--line)] bg-[var(--paper)] p-0.5 shadow-xs shrink-0">
                  <button
                    onClick={() => onToggleContinuousReading(undefined, 'english')}
                    className={`px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-lg transition-all flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs font-semibold cursor-pointer ${
                      isSpeaking && speakingLanguage === 'english'
                        ? 'bg-rose-500 text-white ring-2 ring-rose-400/40 animate-pulse'
                        : 'text-[var(--ink)] hover:text-[#C9A227] active:scale-95'
                    }`}
                    title={isSpeaking && speakingLanguage === 'english' ? 'Stop KJV Audio' : 'Listen to Chapter in English (KJV)'}
                    aria-label="Toggle English KJV Audio"
                  >
                    {isSpeaking && speakingLanguage === 'english' ? (
                      <Square className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
                    ) : (
                      <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#C9A227]" />
                    )}
                    <span>KJV</span>
                  </button>
                  <button
                    onClick={() => onToggleContinuousReading(undefined, 'tagalog')}
                    className={`px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-lg transition-all flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs font-semibold cursor-pointer ${
                      isSpeaking && speakingLanguage === 'tagalog'
                        ? 'bg-rose-500 text-white ring-2 ring-rose-400/40 animate-pulse'
                        : 'text-[var(--ink)] hover:text-[#C9A227] active:scale-95'
                    }`}
                    title={isSpeaking && speakingLanguage === 'tagalog' ? 'Stop Tagalog Audio' : 'Listen to Chapter in Filipino (ADB 1905)'}
                    aria-label="Toggle Filipino Tagalog Audio"
                  >
                    {isSpeaking && speakingLanguage === 'tagalog' ? (
                      <Square className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
                    ) : (
                      <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#C9A227]" />
                    )}
                    <span>TAG</span>
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => onToggleContinuousReading(undefined, readingLayout === 'tagalog' || readingLayout === 'parallel-ceb-tag' ? 'tagalog' : 'english')}
                  className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border transition-all shadow-xs flex items-center gap-1 text-xs font-semibold cursor-pointer shrink-0 ${
                    isSpeaking
                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 ring-2 ring-rose-400/40 animate-pulse'
                      : 'border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[#C9A227] active:scale-95'
                  }`}
                  title={
                    isSpeaking
                      ? 'Stop Chapter Audio'
                      : `Listen to Chapter (${readingLayout === 'tagalog' || readingLayout === 'parallel-ceb-tag' ? 'Tagalog ADB 1905' : 'English KJV'})`
                  }
                  aria-label="Toggle Continuous Audio Reading"
                >
                  {isSpeaking ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span className="hidden sm:inline">Stop</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C9A227]" />
                      <span className="hidden sm:inline">
                        {readingLayout === 'tagalog' || readingLayout === 'parallel-ceb-tag' ? 'Read (TAG)' : 'Read (KJV)'}
                      </span>
                    </>
                  )}
                </button>
              )}
            </>
          )}

          <button
            onClick={handlePrevChapter}
            className="p-1.5 sm:p-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[#C9A227] active:scale-95 transition-all shadow-xs cursor-pointer shrink-0"
            title="Previous Chapter"
            aria-label="Previous Chapter"
          >
            <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            onClick={handleNextChapter}
            className="p-1.5 sm:p-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[#C9A227] active:scale-95 transition-all shadow-xs cursor-pointer shrink-0"
            title="Next Chapter"
            aria-label="Next Chapter"
          >
            <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      {/* Floating Active Continuous Reading Banner if speaking */}
      {isSpeaking && (
        <div className="bg-gradient-to-r from-[#1B3A6B] to-[#2C548F] text-white px-3 sm:px-4 py-2 flex items-center justify-between shadow-md z-20 text-xs animate-fadeIn">
          <div className="flex items-center gap-2 min-w-0">
            <Volume2 className="w-4 h-4 text-[#E4C765] animate-pulse shrink-0" />
            <span className="truncate">
              Reading aloud <strong>{currentBook} {currentChapter}:{speakingVerse || 1}</strong> ({speakingLanguage === 'tagalog' ? 'Filipino ADB 1905' : 'English KJV'})
            </span>
          </div>
          {onToggleContinuousReading && (
            <button
              onClick={() => onToggleContinuousReading()}
              className="flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer shadow-xs active:scale-95"
            >
              <Square className="w-3 h-3 fill-white" />
              <span>Stop Audio</span>
            </button>
          )}
        </div>
      )}

      {/* Reading Pane Area */}
      <div
        ref={containerRef}
        id="reading-pane"
        className="reading-pane flex-1 min-h-0 overflow-y-auto px-2 sm:px-3 pb-20 scroll-smooth"
      >
        {/* Sticky Header Row */}
        <div className="reading-header-row sticky top-0 z-10 bg-[var(--ivory)] border-b-2 border-[#C9A227] mb-1 pt-2 pb-1">
          {(() => {
            const isParallel =
              readingLayout === 'parallel' ||
              readingLayout === 'parallel-ceb-tag' ||
              readingLayout === 'parallel-eng-tag';

            if (isParallel) {
              const leftFlag = readingLayout === 'parallel-eng-tag' ? 'ENG' : 'CEB';
              const leftName = readingLayout === 'parallel-eng-tag' ? 'English' : 'Cebuano';
              const leftSub = readingLayout === 'parallel-eng-tag' ? '(KJV)' : '(Bugna)';

              const rightFlag = readingLayout === 'parallel' ? 'ENG' : 'TAG';
              const rightName = readingLayout === 'parallel' ? 'English' : 'Filipino (Tagalog)';
              const rightSub = readingLayout === 'parallel' ? '(KJV)' : '(ADB 1905)';

              return (
                <div className="grid grid-cols-2 items-center">
                  <div className="reading-col-header flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-0.5 min-w-0 overflow-hidden border-r border-[var(--line)]">
                    <span className="col-flag font-sans text-[9px] sm:text-[10px] font-bold text-white bg-[#1B3A6B] px-1 sm:px-1.5 py-0.5 rounded flex-shrink-0">
                      {leftFlag}
                    </span>
                    <span className="font-serif font-bold text-[11px] sm:text-xs md:text-sm text-[var(--ink)] truncate whitespace-nowrap">
                      {leftName} <em className="font-normal font-sans text-[10px] sm:text-xs text-[var(--slate-soft)]">{leftSub}</em>
                    </span>
                  </div>
                  <div className="reading-col-header flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-0.5 min-w-0 overflow-hidden">
                    <span className="col-flag font-sans text-[9px] sm:text-[10px] font-bold text-white bg-[#1B3A6B] px-1 sm:px-1.5 py-0.5 rounded flex-shrink-0">
                      {rightFlag}
                    </span>
                    <span className="font-serif font-bold text-[11px] sm:text-xs md:text-sm text-[var(--ink)] truncate whitespace-nowrap">
                      {rightName} <em className="font-normal font-sans text-[10px] sm:text-xs text-[var(--slate-soft)]">{rightSub}</em>
                    </span>
                  </div>
                </div>
              );
            }

            const flag = readingLayout === 'cebuano' ? 'CEB' : readingLayout === 'english' ? 'ENG' : 'TAG';
            const name = readingLayout === 'cebuano' ? 'Cebuano' : readingLayout === 'english' ? 'English' : 'Filipino (Tagalog)';
            const sub = readingLayout === 'cebuano' ? '(Bugna)' : readingLayout === 'english' ? '(KJV)' : '(Ang Dating Biblia 1905)';

            return (
              <div className="grid grid-cols-1 items-center">
                <div className="reading-col-header flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-0.5 min-w-0 overflow-hidden">
                  <span className="col-flag font-sans text-[9px] sm:text-[10px] font-bold text-white bg-[#1B3A6B] px-1 sm:px-1.5 py-0.5 rounded flex-shrink-0">
                    {flag}
                  </span>
                  <span className="font-serif font-bold text-[11px] sm:text-xs md:text-sm text-[var(--ink)] truncate whitespace-nowrap">
                    {name} <em className="font-normal font-sans text-[10px] sm:text-xs text-[var(--slate-soft)]">{sub}</em>
                  </span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Verses List */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 text-gray-400">
            <Loader2 className="w-8 h-8 animate-spin text-[#C9A227] mb-3" />
            <p className="text-sm font-serif">Loading scriptures...</p>
          </div>
        ) : chapterVerses.length === 0 ? (
          <div className="text-center py-20 px-4">
            <p className="text-sm font-serif italic text-[var(--slate-soft)]">
              Text for {currentBook} {currentChapter} is loading...
            </p>
          </div>
        ) : (
          <div id="verse-rows" className="verse-rows flex flex-col relative z-[1]">
            {chapterVerses.map((verse) => {
              const isSelected =
                selectedVerse?.book === currentBook &&
                selectedVerse?.chapter === currentChapter &&
                selectedVerse?.verse === verse.v;

              const isBeingSpoken = isSpeaking && speakingVerse === verse.v;

              const highlightKey = `${currentBook}|${currentChapter}|${verse.v}`;
              const highlightData = highlights[highlightKey];
              const isBookmarked = bookmarkedVerses.has(verse.v);
              const hasNote = notesVerses.has(verse.v);

              return (
                <VerseRowItem
                  key={verse.v}
                  verse={verse}
                  book={currentBook}
                  chapter={currentChapter}
                  readingLayout={readingLayout}
                  isSelected={isSelected}
                  isBeingSpoken={isBeingSpoken}
                  highlightColor={highlightData?.color}
                  isBookmarked={isBookmarked}
                  hasNote={hasNote}
                  useOriginalDivineName={useOriginalDivineName}
                  onSelectVerse={onSelectVerse}
                />
              );
            })}
          </div>
        )}

        {/* Bottom Chapter Navigation Bar */}
        {chapterVerses.length > 0 && (
          <div className="pt-3 pb-2 flex items-center justify-between border-t border-[var(--line)] mt-3 px-2">
            <button
              onClick={handlePrevChapter}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-[var(--paper)] border border-[var(--line)] text-[var(--ink)] hover:border-[#C9A227] flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>

            <span className="font-serif text-xs sm:text-sm font-bold text-[var(--ink)]">
              {currentBook} {currentChapter}
            </span>

            <button
              onClick={handleNextChapter}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-[var(--paper)] border border-[var(--line)] text-[var(--ink)] hover:border-[#C9A227] flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

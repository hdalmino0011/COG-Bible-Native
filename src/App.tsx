/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Splash } from './components/Splash';
import { Header } from './components/Header';
import { BooksLandingScreen } from './components/BooksLandingScreen';
import { BookDetailView } from './components/BookDetailView';
import { BibleReader } from './components/BibleReader';
import { QuizScreen } from './components/QuizScreen';
import { LessonsScreen } from './components/LessonsScreen';
import { DictionaryScreen, ReferenceSubTab } from './components/DictionaryScreen';
import { SavedScreen } from './components/SavedScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { BottomNav } from './components/BottomNav';
import { VerseToolbar } from './components/VerseToolbar';
import { NoteModal } from './components/NoteModal';
import { SearchModal } from './components/SearchModal';
import { NotificationPermissionModal } from './components/NotificationPermissionModal';
import { InstallLandingPage } from './components/InstallLandingPage';
import { UpdatePromptModal } from './components/UpdatePromptModal';
import { usePWAInstall } from './hooks/usePWAInstall';
import { syncAllScripturesOffline } from './utils/offlineSync';
import {
  applySilentLiveUpdate,
  checkForAppUpdate,
  needsLegacyStandaloneReinstallPrompt,
  RemoteVersionInfo
} from './utils/appUpdater';
import { APP_RELEASE_NOTES, APP_VERSION } from './data/appVersion';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

import {
  BibleData,
  BookChapters,
  HighlightColor,
  NoteItem,
  QuizStats,
  ReadingLayout,
  SavedHighlight,
  ScreenType,
  UserPreferences,
  VerseItem
} from './types';

import {
  getLastReadPosition,
  getStoredBookmarks,
  getStoredHighlights,
  getStoredNotes,
  getStoredPreferences,
  getStoredQuizStats,
  removeStoredBookmark,
  removeStoredHighlight,
  removeStoredNote,
  saveLastReadPosition,
  saveStoredBookmark,
  saveStoredHighlight,
  saveStoredNote,
  saveStoredPreferences,
  saveStoredQuizStats
} from './utils/storage';

import {
  getBookFromIndexedDB,
  saveBookToIndexedDB,
  isValidBookChapters,
  saveBookToCacheStorage
} from './utils/offlineDb';

import { BIBLE_BOOKS, normalizeBookName } from './data/books';
import { BOOK_LOADERS } from './data/bookModules';
import { getVerseForDate } from './data/dailyVerses';
import {
  sendDailyVerseNotification,
  requestNotificationPermission,
  shouldPromptForNotifications,
  recordNotificationDecision,
  checkHasNotificationPermission,
  scheduleNativeDailyRecurringNotification,
  cancelNativeDailyRecurringNotification,
  extractVerseTargetFromNotification,
  parseTimeString
} from './utils/notifications';
import { speakVerseText, stopSpeakingVerse, readChapterContinuously } from './utils/speech';
import { formatVerseText } from './utils/divineName';

export default function App() {
  const pwa = usePWAInstall();
  const [showInstallLanding, setShowInstallLanding] = useState<boolean>(() => {
    if (Capacitor.isNativePlatform()) return false;
    if (typeof window === 'undefined') return false;
    const isStandaloneNow =
      (typeof window.matchMedia === 'function' &&
        (window.matchMedia('(display-mode: standalone)').matches ||
          window.matchMedia('(display-mode: fullscreen)').matches)) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandaloneNow) return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('app') === '1' || window.location.hash.startsWith('#bible')) {
      return false;
    }
    return true;
  });

  const [showSplash, setShowSplash] = useState(() => !showInstallLanding);
  const [bibleData, setBibleData] = useState<BibleData>({});
  const bibleDataRef = useRef<BibleData>({});
  bibleDataRef.current = bibleData;
  const [isLoadingBible, setIsLoadingBible] = useState(true);

  // Navigation & Reading State
  const [currentScreen, setCurrentScreen] = useState<ScreenType>('books');
  const [selectedBookForDetail, setSelectedBookForDetail] = useState<string | null>(null);
  const [currentBook, setCurrentBook] = useState<string>('Genesis');
  const [currentChapter, setCurrentChapter] = useState<number>(1);
  const [targetVerseToScroll, setTargetVerseToScroll] = useState<number | null>(null);
  const [scrollRequestNonce, setScrollRequestNonce] = useState<number>(0);
  const openedViaDeepLinkRef = useRef<boolean>(false);
  const [referenceSubTab, setReferenceSubTab] = useState<ReferenceSubTab>('dictionary');
  const [hasVisitedReference, setHasVisitedReference] = useState(false);

  // Reading layout and preferences
  const [preferences, setPreferences] = useState<UserPreferences>(getStoredPreferences);
  const [readingLayout, setReadingLayout] = useState<ReadingLayout>(getStoredPreferences().readingLayout || 'parallel');

  // User Saved Data
  const [highlights, setHighlights] = useState<Record<string, SavedHighlight>>(getStoredHighlights);
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; book: string; chapter: number; verse?: number; title: string; timestamp: number }>>(getStoredBookmarks);
  const [notes, setNotes] = useState<NoteItem[]>(getStoredNotes);
  const [quizStats, setQuizStats] = useState<QuizStats>(getStoredQuizStats);

  // Selected Verse & Modals
  const [selectedVerse, setSelectedVerse] = useState<{
    book: string;
    chapter: number;
    verse: number;
    verseData: VerseItem;
  } | null>(null);

  const [activeNoteVerse, setActiveNoteVerse] = useState<number | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [showNotificationPrompt, setShowNotificationPrompt] = useState(false);
  const [booksScrollTop, setBooksScrollTop] = useState(0);
  const [updateModalState, setUpdateModalState] = useState<{
    isOpen: boolean;
    currentVersion: string;
    latestVersion: string;
    remote: RemoteVersionInfo | null;
    isLegacyReinstallNotice: boolean;
  } | null>(null);
  const lastUpdateCheckAtRef = useRef<number>(0);
  const isCheckingUpdatesRef = useRef<boolean>(false);

  // Speech TTS state
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingVerse, setSpeakingVerse] = useState<number | null>(null);
  const [speakingLanguage, setSpeakingLanguage] = useState<'english' | 'tagalog'>('english');

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Helper to construct candidate asset URLs regardless of deployment subdirectory
  const getBookCandidateUrls = (name: string) => {
    const encoded = encodeURIComponent(name);
    const urls: string[] = [];

    if (typeof window !== 'undefined') {
      try {
        const baseHref = document.baseURI || window.location.href;
        const resolved = new URL(`data/${encoded}.json`, baseHref).href;
        urls.push(resolved);
      } catch {
        // Fallback
      }

      const pathname = window.location.pathname;
      const dir = pathname.substring(0, pathname.lastIndexOf('/') + 1) || '/';
      urls.push(`${window.location.origin}${dir}data/${encoded}.json`);
    }

    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    urls.push(`${prefix}data/${encoded}.json`);
    urls.push(`./data/${encoded}.json`);
    urls.push(`data/${encoded}.json`);

    return Array.from(new Set(urls));
  };

  // Multi-tiered ultra-reliable book loader:
  // 1. In-memory state cache
  // 2. Local IndexedDB on device disk (0ms offline persistence)
  // 3. Bundled ES module chunk (100% offline self-contained package)
  // 4. Candidate static asset URLs (Cache-First / Service Worker)
  const loadSingleBook = useCallback(async (bookName: string): Promise<BookChapters | null> => {
    if (!bookName) return null;

    // 0. Immediate in-memory cache check (0ms Instant)
    if (bibleDataRef.current[bookName] && isValidBookChapters(bibleDataRef.current[bookName])) {
      return bibleDataRef.current[bookName];
    }

    // 1. Check local IndexedDB phone storage first
    try {
      const dbContent = await getBookFromIndexedDB(bookName);
      if (isValidBookChapters(dbContent)) {
        bibleDataRef.current[bookName] = dbContent;
        setBibleData(prev => ({ ...prev, [bookName]: dbContent }));
        return dbContent;
      }
    } catch {
      // Continue to bundled loader
    }

    // 2. Load from compiled offline ES module package
    if (BOOK_LOADERS[bookName]) {
      try {
        const mod = await BOOK_LOADERS[bookName]();
        const content = (mod && (mod.default || mod)) as BookChapters;
        if (isValidBookChapters(content)) {
          bibleDataRef.current[bookName] = content;
          setBibleData(prev => ({ ...prev, [bookName]: content }));
          saveBookToIndexedDB(bookName, content).catch(() => {});
          saveBookToCacheStorage(bookName, content).catch(() => {});
          return content;
        }
      } catch (modErr) {
        console.warn(`[Module Loader] Fallback to asset URL for ${bookName}:`, modErr);
      }
    }

    // 3. Fetch from candidate asset URLs (Service Worker Cache / Network)
    const urls = getBookCandidateUrls(bookName);

    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      try {
        let res = await fetch(url);
        if (!res.ok) continue;

        let rawText = await res.text();
        let trimmed = rawText.trim();

        // If returned HTML (e.g. 404/SPA index.html fallback), retry with cache-busting
        if (trimmed.startsWith('<') || !trimmed.startsWith('{')) {
          const freshRes = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
          if (!freshRes.ok) continue;
          rawText = await freshRes.text();
          trimmed = rawText.trim();
        }

        if (!trimmed.startsWith('{')) continue;

        let bookContent = JSON.parse(trimmed) as BookChapters;
        if (isValidBookChapters(bookContent)) {
          setBibleData(prev => ({ ...prev, [bookName]: bookContent }));
          // Persist in phone IndexedDB & CacheStorage so it's permanently stored on device
          saveBookToIndexedDB(bookName, bookContent).catch(() => {});
          saveBookToCacheStorage(bookName, bookContent).catch(() => {});
          return bookContent;
        }
      } catch {
        // Try next candidate URL
      }
    }

    return null;
  }, []);

  // 1. Initial startup: Load active book immediately
  useEffect(() => {
    let isCancelled = false;

    async function initializeScriptures() {
      const last = getLastReadPosition();
      const initialBookName = last?.book && BIBLE_BOOKS.some(b => b.name === last.book) ? last.book : 'Genesis';
      const initialChapterNum = last?.chapter || 1;

      if (last?.book && !openedViaDeepLinkRef.current) {
        setCurrentBook(initialBookName);
        setCurrentChapter(initialChapterNum);
      }

      // Load the active book right away from local DB or bundled modules
      await loadSingleBook(initialBookName);
      if (!isCancelled) {
        setIsLoadingBible(false);
      }

      // When launched as an installed iPhone/Android Home Screen app, quietly sync all 66 books
      // into IndexedDB in the background so every book works 100% offline in Airplane Mode.
      if (!isCancelled && pwa.isStandalone && !pwa.isCapacitorNative) {
        syncAllScripturesOffline(loadSingleBook).catch(() => {});
      }
    }

    initializeScriptures();

    return () => {
      isCancelled = true;
    };
  }, [loadSingleBook, pwa.isStandalone, pwa.isCapacitorNative]);

  // If app transitions to installed standalone mode, exit the web install landing page automatically
  useEffect(() => {
    if (pwa.isInstalledApp && showInstallLanding) {
      setShowInstallLanding(false);
    }
  }, [pwa.isInstalledApp, showInstallLanding]);

  // 2. Apply theme & font classes to document body + sync OS status bar & root canvas color
  useEffect(() => {
    const body = document.body;
    const isLandingVisible = showInstallLanding && !pwa.isInstalledApp;
    body.className = `theme-${preferences.theme} font-${preferences.font} size-${preferences.fontSize}${
      Capacitor.isNativePlatform() ? ' is-capacitor' : ''
    }`;

    const rootEl = document.documentElement;
    if (preferences.theme === 'light') {
      rootEl.classList.remove('dark');
    } else {
      rootEl.classList.add('dark');
    }

    const canvasColor = isLandingVisible
      ? '#060D1E'
      : showSplash
        ? '#000000'
        : preferences.theme === 'light'
          ? '#F8FAFC'
          : preferences.theme === 'dark'
            ? '#121316'
            : '#071326';

    rootEl.style.backgroundColor = canvasColor;

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', canvasColor);
    }
  }, [preferences, showInstallLanding, showSplash, pwa.isInstalledApp]);

  // 2b. Sync universal viewport mode classes on <html> so the landing website scrolls natively
  // while the installed/active Bible app shell adapts cleanly with zero dead space
  useEffect(() => {
    const rootEl = document.documentElement;
    const isNative = Capacitor.isNativePlatform();
    const isLandingVisible = showInstallLanding && !pwa.isInstalledApp;
    const isIOSStandalone = pwa.isIOS && pwa.isStandalone && !isNative;

    rootEl.classList.toggle('is-app-shell', !isLandingVisible);
    rootEl.classList.toggle('is-capacitor', isNative);
    rootEl.classList.toggle('is-ios-standalone', isIOSStandalone && !isLandingVisible);
    rootEl.classList.remove('is-landing-scroll');

    if (isLandingVisible) {
      window.scrollTo(0, 0);
    }
  }, [pwa.isIOS, pwa.isStandalone, pwa.isInstalledApp, showInstallLanding]);

  // 3. Save last read position whenever book or chapter changes
  useEffect(() => {
    if (currentBook && currentChapter) {
      saveLastReadPosition(currentBook, currentChapter);
    }
  }, [currentBook, currentChapter]);

  // Handle Capacitor native platform setup (safe area insets, status bar styling)
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      document.documentElement.classList.add('is-capacitor');
      document.body.classList.add('is-capacitor');
      try {
        SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => {});
      } catch {
        // Fallback if not supported
      }
    }
  }, []);

  // Automatic online & resume update checker:
  // 1. Applies live updates directly inside the app automatically when possible (Android OTA & iOS/Web SW)
  // 2. Displays the Update Modal automatically whenever the user is online and a download/reinstall is required
  useEffect(() => {
    const isLandingVisible = showInstallLanding && !pwa.isInstalledApp;
    if (showSplash || isLandingVisible) {
      return;
    }

    let cancelled = false;

    const runAutoUpdateCheck = async (trigger: 'startup' | 'online' | 'resume') => {
      if (cancelled || isCheckingUpdatesRef.current) return;

      const now = Date.now();
      if (trigger === 'resume' && now - lastUpdateCheckAtRef.current < 180000) {
        return;
      }

      // Check legacy pre-v1.3.2 standalone Home Screen installs once per session
      let dismissedThisSession = false;
      try {
        dismissedThisSession = sessionStorage.getItem('cog_update_modal_dismissed_session') === '1';
      } catch {
        // Ignore storage error
      }

      if (trigger === 'startup' && !dismissedThisSession && needsLegacyStandaloneReinstallPrompt(pwa.isStandalone)) {
        if (!cancelled) {
          setUpdateModalState({
            isOpen: true,
            currentVersion: APP_VERSION,
            latestVersion: APP_VERSION,
            remote: {
              version: APP_VERSION,
              buildNumber: 0,
              buildId: '',
              apkUrl: '',
              notes: APP_RELEASE_NOTES,
              requiresReinstall: true
            },
            isLegacyReinstallNotice: true
          });
        }
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }

      isCheckingUpdatesRef.current = true;
      lastUpdateCheckAtRef.current = now;

      try {
        const result = await checkForAppUpdate();
        if (cancelled || result.error || !result.hasUpdate) {
          return;
        }

        // Attempt automatic in-app direct update first when compatible
        if (result.updateKind === 'live-auto' && result.remote) {
          const outcome = await applySilentLiveUpdate(result.remote, {
            applyImmediately: trigger === 'startup'
          });
          if (cancelled) return;

          if (outcome.applied) {
            if (!outcome.reloaded) {
              showToast(`Updated to v${result.latestVersion} automatically — ready on next launch`);
            }
            return;
          }
          // If silent live update could not complete, fall through to modal when online
        }

        // Requires manual download / native APK / reinstall — show modal when connected
        if (!dismissedThisSession && !cancelled) {
          setUpdateModalState({
            isOpen: true,
            currentVersion: result.currentVersion,
            latestVersion: result.latestVersion,
            remote: result.remote,
            isLegacyReinstallNotice: false
          });
        }
      } finally {
        isCheckingUpdatesRef.current = false;
      }
    };

    const startupTimer = setTimeout(() => {
      runAutoUpdateCheck('startup');
    }, 900);

    const handleOnline = () => {
      runAutoUpdateCheck('online');
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runAutoUpdateCheck('resume');
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearTimeout(startupTimer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [showSplash, showInstallLanding, pwa.isInstalledApp, pwa.isStandalone, showToast]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        setSelectedVerse(null);
        setActiveNoteVerse(null);
        setIsSearchOpen(false);
        stopSpeakingVerse();
        setIsSpeaking(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Bookmarks and Notes sets for fast lookup
  const currentChapterBookmarks = new Set(
    bookmarks
      .filter(b => b.book === currentBook && b.chapter === currentChapter && b.verse)
      .map(b => b.verse as number)
  );

  const currentChapterNotes = new Set(
    notes
      .filter(n => n.book === currentBook && n.chapter === currentChapter)
      .map(n => n.verse)
  );

  // Handlers for reading navigation
  const handleBookChange = (book: string) => {
    stopSpeakingVerse();
    setIsSpeaking(false);
    setSpeakingVerse(null);
    setCurrentBook(book);
    setCurrentChapter(1);
    setSelectedVerse(null);
    setTargetVerseToScroll(null);
    if (!bibleData[book]) {
      loadSingleBook(book);
    }
  };

  const handleChapterChange = (chapter: number) => {
    stopSpeakingVerse();
    setIsSpeaking(false);
    setSpeakingVerse(null);
    setCurrentChapter(chapter);
    setSelectedVerse(null);
    setTargetVerseToScroll(null);
  };

  const handleNavigateToVerse = useCallback(
    (
      bookName: string,
      chapter: number,
      verse?: number,
      options?: { fromDeepLink?: boolean }
    ) => {
      stopSpeakingVerse();
      setIsSpeaking(false);
      setSpeakingVerse(null);

      const matchedBook = normalizeBookName(bookName) || bookName;
      const safeChapter = Math.max(1, Math.floor(Number(chapter) || 1));
      const safeVerse =
        verse !== undefined && verse !== null && Number.isFinite(Number(verse))
          ? Math.max(1, Math.floor(Number(verse)))
          : undefined;

      if (options?.fromDeepLink) {
        openedViaDeepLinkRef.current = true;
        setShowInstallLanding(false);
        setShowSplash(false);
      }

      setCurrentBook(matchedBook);
      setCurrentChapter(safeChapter);
      setTargetVerseToScroll(safeVerse ?? null);
      setScrollRequestNonce((n) => n + 1);

      if (!bibleDataRef.current[matchedBook]) {
        loadSingleBook(matchedBook);
      }

      setSelectedBookForDetail(null);
      setIsSearchOpen(false);
      setActiveNoteVerse(null);
      setSelectedVerse(null);
      setCurrentScreen('bible');
      showToast(`Opened ${matchedBook} ${safeChapter}${safeVerse ? `:${safeVerse}` : ''}`);
    },
    [loadSingleBook, showToast]
  );

  const navigateToVerseRef = useRef(handleNavigateToVerse);
  navigateToVerseRef.current = handleNavigateToVerse;

  const handleNavigateFromRefString = (refString: string) => {
    const match = refString.match(/^(\d?\s*[a-zA-ZÀ-ÿ\s-]+?)\s+(\d+)(?::(\d+))?/i);
    if (!match) {
      showToast(`Cannot parse reference "${refString}"`);
      return;
    }
    const bookName = match[1].trim();
    const chapter = parseInt(match[2], 10);
    const verse = match[3] ? parseInt(match[3], 10) : undefined;
    handleNavigateToVerse(bookName, chapter, verse);
  };

  // Notification & deep-link routing listeners (Web hash, CustomEvent, ServiceWorker, and Native Capacitor)
  useEffect(() => {
    const parseAndRouteHash = () => {
      const hash = window.location.hash;
      if (!hash) return;
      const match = hash.match(/book=([^&]+)(?:&chapter=(\d+))?(?:&verse=(\d+))?/i);
      if (match) {
        const book = decodeURIComponent(match[1]);
        const chapter = match[2] ? parseInt(match[2], 10) : 1;
        const verse = match[3] ? parseInt(match[3], 10) : 1;
        navigateToVerseRef.current(book, chapter, verse, { fromDeepLink: true });
      }
    };

    parseAndRouteHash();
    window.addEventListener('hashchange', parseAndRouteHash);

    const handleCustomNav = (e: Event) => {
      const customEvent = e as CustomEvent<{ book: string; chapter: number; verse?: number }>;
      if (customEvent.detail?.book) {
        const { book, chapter, verse } = customEvent.detail;
        navigateToVerseRef.current(book, Number(chapter) || 1, Number(verse) || 1, {
          fromDeepLink: true
        });
      }
    };
    window.addEventListener('cog-navigate-verse', handleCustomNav);

    const handleSWMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NAVIGATE_TO_VERSE') {
        const { book, chapter, verse } = event.data;
        if (book) {
          navigateToVerseRef.current(book, Number(chapter) || 1, Number(verse) || 1, {
            fromDeepLink: true
          });
        }
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSWMessage);
    }

    // Native Capacitor notification tap listener (registered once on mount so cold-start retained taps are never dropped)
    let nativeListenerHandle: { remove: () => Promise<void> } | null = null;
    let isDisposed = false;

    if (Capacitor.isNativePlatform()) {
      LocalNotifications.addListener('localNotificationActionPerformed', (notificationAction) => {
        const target = extractVerseTargetFromNotification(notificationAction?.notification);
        if (target) {
          navigateToVerseRef.current(target.book, target.chapter, target.verse, {
            fromDeepLink: true
          });
        }
      })
        .then((handle) => {
          if (isDisposed) {
            handle.remove().catch(() => {});
          } else {
            nativeListenerHandle = handle;
          }
        })
        .catch((err) => {
          console.error('Error attaching native notification tap listener:', err);
        });
    }

    return () => {
      isDisposed = true;
      window.removeEventListener('hashchange', parseAndRouteHash);
      window.removeEventListener('cog-navigate-verse', handleCustomNav);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSWMessage);
      }
      if (nativeListenerHandle) {
        nativeListenerHandle.remove().catch(() => {});
      }
    };
  }, []);

  // Check permissions and keep exact 30-day rolling native schedule synced on launch & resume
  useEffect(() => {
    if (showSplash) return;

    const syncNativeSchedule = async () => {
      if (Capacitor.isNativePlatform()) {
        if (shouldPromptForNotifications()) {
          try {
            const state = await requestNotificationPermission();
            if (state === 'granted') {
              handleUpdatePreferences({ dailyVerseNotification: true });
              await scheduleNativeDailyRecurringNotification(preferences.notificationTime || '07:00');
            }
          } catch (e) {
            console.error('Error requesting native permissions:', e);
          }
        } else {
          const hasPerm = await checkHasNotificationPermission();
          if (hasPerm && preferences.dailyVerseNotification) {
            await scheduleNativeDailyRecurringNotification(preferences.notificationTime || '07:00');
          } else if (!preferences.dailyVerseNotification) {
            await cancelNativeDailyRecurringNotification();
          }
        }
      } else {
        if (shouldPromptForNotifications()) {
          setShowNotificationPrompt(true);
        }
      }
    };

    const timer = setTimeout(() => {
      syncNativeSchedule();
    }, 600);

    // Re-top-up the rolling 30-day schedule whenever the native app returns to foreground
    const handleVisibilityResume = () => {
      if (
        document.visibilityState === 'visible' &&
        Capacitor.isNativePlatform() &&
        preferences.dailyVerseNotification
      ) {
        checkHasNotificationPermission().then((hasPerm) => {
          if (hasPerm) {
            scheduleNativeDailyRecurringNotification(preferences.notificationTime || '07:00');
          }
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityResume);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
    };
  }, [showSplash, preferences.dailyVerseNotification, preferences.notificationTime]);

  const handleAllowNotifications = async () => {
    const granted = await requestNotificationPermission();
    if (granted === 'granted') {
      handleUpdatePreferences({ dailyVerseNotification: true });
      showToast('🔔 Daily Scripture notifications enabled!');
      if (Capacitor.isNativePlatform()) {
        await scheduleNativeDailyRecurringNotification(preferences.notificationTime || '07:00');
      }
    } else {
      showToast('You can enable notifications anytime in Settings.');
    }
    setShowNotificationPrompt(false);
  };

  const handleDismissNotificationPrompt = () => {
    recordNotificationDecision('later');
    setShowNotificationPrompt(false);
  };

  // Web / PWA exact-minute daily verse trigger (Native Android/iOS uses OS AlarmManager directly)
  useEffect(() => {
    if (
      Capacitor.isNativePlatform() ||
      !preferences.dailyVerseNotification ||
      typeof window === 'undefined'
    ) {
      return;
    }

    const checkAndTriggerDailyVerse = () => {
      try {
        const lastSlotKey = 'cog_daily_verse_last_slot';
        const targetTime = preferences.notificationTime || '07:00';
        const { hour: targetHour, minute: targetMin } = parseTimeString(targetTime);
        const now = new Date();
        const currentHour = now.getHours();
        const currentMin = now.getMinutes();

        if (currentHour === targetHour && currentMin === targetMin) {
          const yyyy = now.getFullYear();
          const mm = String(now.getMonth() + 1).padStart(2, '0');
          const dd = String(now.getDate()).padStart(2, '0');
          const hh = String(targetHour).padStart(2, '0');
          const min = String(targetMin).padStart(2, '0');
          const currentSlot = `${yyyy}-${mm}-${dd}|${hh}:${min}`;

          if (localStorage.getItem(lastSlotKey) !== currentSlot) {
            localStorage.setItem(lastSlotKey, currentSlot);
            checkHasNotificationPermission().then((hasPerm) => {
              if (hasPerm) {
                const verse = getVerseForDate(now);
                sendDailyVerseNotification(
                  verse,
                  `📖 Daily Verse: ${verse.book} ${verse.chapter}:${verse.verse}`
                );
              }
            });
          }
        }
      } catch (err) {
        console.error('Error checking daily verse notification', err);
      }
    };

    // Poll every 5 seconds so Web/PWA fires right at the exact preferred minute
    const intervalTimer = setInterval(checkAndTriggerDailyVerse, 5000);
    checkAndTriggerDailyVerse();

    return () => {
      clearInterval(intervalTimer);
    };
  }, [preferences.dailyVerseNotification, preferences.notificationTime]);

  // Preference updates
  const handleUpdatePreferences = (updated: Partial<UserPreferences>) => {
    const newPrefs = { ...preferences, ...updated };
    setPreferences(newPrefs);
    saveStoredPreferences(newPrefs);
  };

  const handleLayoutChange = (layout: ReadingLayout) => {
    setReadingLayout(layout);
    handleUpdatePreferences({ readingLayout: layout });
  };

  // Highlight actions
  const handleApplyHighlight = (color: HighlightColor | 'none') => {
    if (!selectedVerse) return;

    if (color === 'none') {
      removeStoredHighlight(selectedVerse.book, selectedVerse.chapter, selectedVerse.verse);
      setHighlights(getStoredHighlights());
      showToast('Highlight removed');
    } else {
      const item: SavedHighlight = {
        id: `${selectedVerse.book}_${selectedVerse.chapter}_${selectedVerse.verse}`,
        book: selectedVerse.book,
        chapter: selectedVerse.chapter,
        verse: selectedVerse.verse,
        color,
        timestamp: Date.now(),
        cebText: selectedVerse.verseData.ceb,
        enText: selectedVerse.verseData.en,
        tagText: selectedVerse.verseData.tag
      };
      saveStoredHighlight(item);
      setHighlights(getStoredHighlights());
      showToast(`Highlighted in ${color}`);
    }
    setSelectedVerse(null);
  };

  // Copy actions
  const handleCopyVerse = (mode: 'cebuano' | 'english' | 'tagalog' | 'both') => {
    if (!selectedVerse) return;

    const ref = `${selectedVerse.book} ${selectedVerse.chapter}:${selectedVerse.verse}`;
    let text = '';

    const cebFormatted = formatVerseText(selectedVerse.verseData.ceb, 'cebuano', preferences.useOriginalDivineName);
    const enFormatted = formatVerseText(selectedVerse.verseData.en, 'english', preferences.useOriginalDivineName);
    const tagFormatted = formatVerseText(selectedVerse.verseData.tag || '', 'tagalog', preferences.useOriginalDivineName);

    if (mode === 'cebuano') {
      text = `${ref} (Cebuano - Bugna)\n${cebFormatted}`;
    } else if (mode === 'english') {
      text = `${ref} (English - KJV)\n${enFormatted}`;
    } else if (mode === 'tagalog') {
      text = `${ref} (Filipino - Ang Dating Biblia 1905)\n${tagFormatted}`;
    } else {
      if (readingLayout === 'parallel-eng-tag') {
        text = `${ref}\n\n[English - KJV]\n${enFormatted}\n\n[Filipino - ADB 1905]\n${tagFormatted}`;
      } else if (readingLayout === 'parallel-ceb-tag') {
        text = `${ref}\n\n[Cebuano - Bugna]\n${cebFormatted}\n\n[Filipino - ADB 1905]\n${tagFormatted}`;
      } else {
        text = `${ref}\n\n[Cebuano - Bugna]\n${cebFormatted}\n\n[English - KJV]\n${enFormatted}`;
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      showToast(`Copied ${ref} to clipboard`);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(`Copied ${ref} to clipboard`);
    }
  };

  // Bookmark toggle
  const isSelectedVerseBookmarked = selectedVerse
    ? currentChapterBookmarks.has(selectedVerse.verse)
    : false;

  const handleToggleBookmark = () => {
    if (!selectedVerse) return;

    const id = `${selectedVerse.book}_${selectedVerse.chapter}_${selectedVerse.verse}`;
    if (isSelectedVerseBookmarked) {
      removeStoredBookmark(id);
      setBookmarks(getStoredBookmarks());
      showToast(`Removed bookmark for ${selectedVerse.book} ${selectedVerse.chapter}:${selectedVerse.verse}`);
    } else {
      saveStoredBookmark({
        book: selectedVerse.book,
        chapter: selectedVerse.chapter,
        verse: selectedVerse.verse,
        title: `${selectedVerse.book} ${selectedVerse.chapter}:${selectedVerse.verse}`
      });
      setBookmarks(getStoredBookmarks());
      showToast(`Saved bookmark for ${selectedVerse.book} ${selectedVerse.chapter}:${selectedVerse.verse}`);
    }
  };

  // Continuous Audio Reading with Male Voice
  const handleToggleContinuousReading = async (
    startVerseNum?: number,
    targetLanguage?: 'english' | 'tagalog'
  ) => {
    const chapterVerses = bibleData[currentBook]?.[currentChapter] || [];

    if (isSpeaking) {
      await stopSpeakingVerse();
      setIsSpeaking(false);
      setSpeakingVerse(null);
      showToast('Audio reading stopped');
      return;
    }

    if (chapterVerses.length === 0) {
      showToast('Scripture text is still loading...');
      return;
    }

    const startV = startVerseNum || selectedVerse?.verse || 1;
    // Determine language: explicit choice or fallback based on current reading layout
    const lang: 'english' | 'tagalog' = targetLanguage || (
      readingLayout === 'tagalog' || readingLayout === 'parallel-ceb-tag' ? 'tagalog' : 'english'
    );
    setSpeakingLanguage(lang);

    setIsSpeaking(true);
    setSpeakingVerse(startV);
    showToast(
      `Reading ${currentBook} ${currentChapter} aloud (${
        lang === 'tagalog' ? 'Filipino ADB 1905' : 'English KJV'
      }) from verse ${startV}...`
    );

    const formattedVerses: VerseItem[] = chapterVerses.map(v => ({
      v: v.v,
      ceb: formatVerseText(v.ceb, 'cebuano', preferences.useOriginalDivineName),
      en: formatVerseText(v.en, 'english', preferences.useOriginalDivineName),
      tag: v.tag ? formatVerseText(v.tag, 'tagalog', preferences.useOriginalDivineName) : undefined
    }));

    await readChapterContinuously(
      formattedVerses,
      startV,
      lang,
      (currentV) => {
        setSpeakingVerse(currentV);
        const el = document.getElementById(`verse-row-${currentV}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      },
      () => {
        setIsSpeaking(false);
        setSpeakingVerse(null);
        showToast(`Finished reading ${currentBook} ${currentChapter}`);
      },
      (errMsg) => {
        setIsSpeaking(false);
        setSpeakingVerse(null);
        showToast(errMsg);
      }
    );
  };

  // Note actions
  const activeNoteForVerse = notes.find(
    n => n.book === currentBook && n.chapter === currentChapter && n.verse === (activeNoteVerse || selectedVerse?.verse)
  );

  const handleSaveNote = (text: string) => {
    const verseNum = activeNoteVerse || selectedVerse?.verse;
    if (!verseNum) return;

    saveStoredNote(currentBook, currentChapter, verseNum, text);
    setNotes(getStoredNotes());
    showToast(`Study note saved for verse ${verseNum}`);
    setActiveNoteVerse(null);
    setSelectedVerse(null);
  };

  const handleDeleteNote = (id?: string) => {
    const noteId = id || activeNoteForVerse?.id;
    if (noteId) {
      removeStoredNote(noteId);
      setNotes(getStoredNotes());
      showToast('Note deleted');
    }
    setActiveNoteVerse(null);
  };

  // Quiz Stats Update
  const handleUpdateQuizStats = (newStats: QuizStats) => {
    setQuizStats(newStats);
    saveStoredQuizStats(newStats);
  };

  if (showInstallLanding && !pwa.isInstalledApp) {
    return (
      <InstallLandingPage
        pwa={pwa}
        loadSingleBook={loadSingleBook}
        onOpenWebApp={() => {
          setShowInstallLanding(false);
          setShowSplash(false);
        }}
      />
    );
  }

  return (
    <div
      style={{ backgroundColor: 'var(--ivory)' }}
      className="app-shell flex flex-col w-full max-w-5xl mx-auto overflow-hidden shadow-2xl relative"
    >
      {/* Background Ambient iOS Light Glows */}
      <div className="ambient-glow-navy -top-24 -left-20" />
      <div className="ambient-glow-gold top-1/3 -right-24" />
      <div className="ambient-glow-navy bottom-24 -left-16" />

      {/* 1. Splash Screen on first load */}
      {showSplash && (
        <Splash
          onComplete={() => {
            setShowSplash(false);
            if (!openedViaDeepLinkRef.current) {
              setCurrentScreen('books');
              setSelectedBookForDetail(null);
            }
          }}
        />
      )}

      {/* 2. Top Header Bar */}
      <Header
        currentScreen={currentScreen}
        referenceSubTab={referenceSubTab}
        readingLayout={readingLayout}
        onLayoutChange={handleLayoutChange}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenBookmarks={() => setCurrentScreen('bookmarks')}
        bookmarkCount={bookmarks.length}
        notesCount={notes.length}
        currentBook={selectedBookForDetail || currentBook}
        currentChapter={currentChapter}
        onGoToBible={() => {
          setCurrentScreen('books');
          setSelectedBookForDetail(null);
        }}
      />

      {/* 3. Main Body Screen Views */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        {/* View A: Books Catalog & Book Detail */}
        <div className={`flex flex-col flex-1 min-h-0 ${currentScreen === 'books' ? '' : 'hidden'}`}>
          <div className={`flex flex-col flex-1 min-h-0 ${selectedBookForDetail ? 'hidden' : ''}`}>
            <BooksLandingScreen
              onSelectBook={(bookName) => setSelectedBookForDetail(bookName)}
              onOpenDirectVerse={(bookName, ch, v) => handleNavigateToVerse(bookName, ch, v)}
              getBookData={loadSingleBook}
              savedScrollPosition={booksScrollTop}
              onSaveScrollPosition={(pos) => setBooksScrollTop(pos)}
            />
          </div>
          {selectedBookForDetail && (
            <BookDetailView
              bookName={selectedBookForDetail}
              onBack={() => setSelectedBookForDetail(null)}
              onOpenChapterVerse={(book, ch, v) => handleNavigateToVerse(book, ch, v)}
            />
          )}
        </div>

        {/* View B: Bible Scripture Reader */}
        <div className={`flex flex-col flex-1 min-h-0 ${currentScreen === 'bible' ? '' : 'hidden'}`}>
          <BibleReader
            bibleData={bibleData}
            isLoading={isLoadingBible}
            currentBook={currentBook}
            currentChapter={currentChapter}
            onBookChange={handleBookChange}
            onChapterChange={handleChapterChange}
            onOpenBooksList={() => {
              setCurrentScreen('books');
              setSelectedBookForDetail(null);
            }}
            readingLayout={readingLayout}
            selectedVerse={selectedVerse}
            onSelectVerse={setSelectedVerse}
            highlights={highlights}
            bookmarkedVerses={currentChapterBookmarks}
            notesVerses={currentChapterNotes}
            onOpenNoteForVerse={(vNum) => setActiveNoteVerse(vNum)}
            targetVerseToScroll={targetVerseToScroll}
            scrollRequestNonce={scrollRequestNonce}
            isVisible={currentScreen === 'bible'}
            isSpeaking={isSpeaking}
            speakingVerse={speakingVerse}
            speakingLanguage={speakingLanguage}
            onToggleContinuousReading={(startV, lang) => handleToggleContinuousReading(startV, lang)}
            useOriginalDivineName={preferences.useOriginalDivineName}
          />
        </div>

        {currentScreen === 'lessons' && (
          <LessonsScreen onShowToast={showToast} />
        )}

        {currentScreen === 'quiz' && (
          <QuizScreen
            quizStats={quizStats}
            onUpdateStats={handleUpdateQuizStats}
            onNavigateToVerse={handleNavigateFromRefString}
          />
        )}

        {(hasVisitedReference || currentScreen === 'dictionary') && (
          <div className={`flex flex-col flex-1 min-h-0 ${currentScreen === 'dictionary' ? '' : 'hidden'}`}>
            <DictionaryScreen
              onNavigateToVerse={handleNavigateFromRefString}
              onOpenExactVerse={handleNavigateToVerse}
              getBookData={loadSingleBook}
              useOriginalDivineName={preferences.useOriginalDivineName}
              activeSubTab={referenceSubTab}
              onSubTabChange={setReferenceSubTab}
            />
          </div>
        )}

        {currentScreen === 'bookmarks' && (
          <SavedScreen
            highlights={highlights}
            bookmarks={bookmarks}
            notes={notes}
            useOriginalDivineName={preferences.useOriginalDivineName}
            onNavigateToVerse={handleNavigateToVerse}
            onDeleteHighlight={(b, ch, v) => {
              removeStoredHighlight(b, ch, v);
              setHighlights(getStoredHighlights());
              showToast('Highlight deleted');
            }}
            onDeleteBookmark={(id) => {
              removeStoredBookmark(id);
              setBookmarks(getStoredBookmarks());
              showToast('Bookmark removed');
            }}
            onDeleteNote={(id) => {
              removeStoredNote(id);
              setNotes(getStoredNotes());
              showToast('Note deleted');
            }}
          />
        )}

        {currentScreen === 'settings' && (
          <SettingsScreen
            preferences={preferences}
            onUpdatePreferences={handleUpdatePreferences}
            bibleData={bibleData}
            loadSingleBook={loadSingleBook}
            onShowToast={showToast}
            onOpenInstallPage={!pwa.isInstalledApp ? () => setShowInstallLanding(true) : undefined}
          />
        )}
      </main>

      {/* 4. Verse Interaction Toolbar (Float at bottom) */}
      <VerseToolbar
        selectedVerse={selectedVerse}
        readingLayout={readingLayout}
        onClose={() => {
          setSelectedVerse(null);
        }}
        onHighlight={handleApplyHighlight}
        onCopy={handleCopyVerse}
        onToggleBookmark={handleToggleBookmark}
        isBookmarked={isSelectedVerseBookmarked}
        onOpenNoteModal={() => setActiveNoteVerse(selectedVerse?.verse || null)}
        onSpeak={(lang) => handleToggleContinuousReading(selectedVerse?.verse, lang)}
        isSpeaking={isSpeaking}
        speakingLanguage={speakingLanguage}
      />

      {/* 5. Study Note Modal */}
      {activeNoteVerse && (
        <NoteModal
          isOpen={true}
          onClose={() => setActiveNoteVerse(null)}
          book={currentBook}
          chapter={currentChapter}
          verse={activeNoteVerse}
          cebText={
            formatVerseText(
              bibleData[currentBook]?.[currentChapter]?.find(v => v.v === activeNoteVerse)?.ceb || '',
              'cebuano',
              preferences.useOriginalDivineName
            )
          }
          enText={
            formatVerseText(
              bibleData[currentBook]?.[currentChapter]?.find(v => v.v === activeNoteVerse)?.en || '',
              'english',
              preferences.useOriginalDivineName
            )
          }
          tagText={
            formatVerseText(
              bibleData[currentBook]?.[currentChapter]?.find(v => v.v === activeNoteVerse)?.tag || '',
              'tagalog',
              preferences.useOriginalDivineName
            )
          }
          initialNote={activeNoteForVerse?.text || ''}
          onSaveNote={handleSaveNote}
          onDeleteNote={activeNoteForVerse ? () => handleDeleteNote(activeNoteForVerse.id) : undefined}
        />
      )}

      {/* 6. Fast Search Modal */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        bibleData={bibleData}
        useOriginalDivineName={preferences.useOriginalDivineName}
        onNavigateToVerse={handleNavigateToVerse}
      />

      {/* 7. Daily Scripture Notification Permission Modal */}
      <NotificationPermissionModal
        isOpen={showNotificationPrompt}
        onAllow={handleAllowNotifications}
        onDismiss={handleDismissNotificationPrompt}
      />

      {/* 7b. Outdated Version / Reinstall Required Modal */}
      {updateModalState && (
        <UpdatePromptModal
          isOpen={updateModalState.isOpen}
          isIOS={pwa.isIOS}
          currentVersion={updateModalState.currentVersion}
          latestVersion={updateModalState.latestVersion}
          remote={updateModalState.remote}
          isLegacyReinstallNotice={updateModalState.isLegacyReinstallNotice}
          loadSingleBook={loadSingleBook}
          onDismiss={() => {
            try {
              sessionStorage.setItem('cog_update_modal_dismissed_session', '1');
            } catch {
              // Ignore storage error
            }
            setUpdateModalState((prev) => (prev ? { ...prev, isOpen: false } : null));
          }}
        />
      )}

      {/* 8. Toast Feedback Message */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 15, scale: 0.9 }}
            style={{
              bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px) * 0.55)'
            }}
            className="absolute left-1/2 -translate-x-1/2 z-50 bg-[#10203D] dark:bg-[#1B3A6B] text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-2xl border border-[#C9A227]/40 flex items-center gap-2 pointer-events-none whitespace-nowrap max-w-[92%]"
          >
            <span className="w-2 h-2 rounded-full bg-[#E4C765] shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 9. Bottom Navigation Bar */}
      <BottomNav
        currentScreen={currentScreen}
        onSelectScreen={(screen) => {
          setCurrentScreen(screen);
          if (screen === 'dictionary') {
            setHasVisitedReference(true);
          }
          if (screen === 'books') {
            setSelectedBookForDetail(null);
          }
          setSelectedVerse(null);
          if (isSpeaking) {
            stopSpeakingVerse();
            setIsSpeaking(false);
          }
        }}
        savedCount={Object.keys(highlights).length + bookmarks.length + notes.length}
      />
    </div>
  );
}


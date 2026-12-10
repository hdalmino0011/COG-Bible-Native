/**
 * Complete Offline Scripture Sync Engine
 * Ensures all 66 Bible books (31,102 verses across English KJV, Cebuano Bugna,
 * and Filipino ADB 1905) are stored persistently in IndexedDB (~16 MB total)
 * so iPhone and Android Home Screen installations work 100% offline.
 */

import { BIBLE_BOOKS } from '../data/books';
import { BookChapters } from '../types';
import {
  getAllStoredBookNamesFromIndexedDB,
  requestPersistentStorage,
  saveBookToIndexedDB
} from './offlineDb';

export interface OfflineSyncProgress {
  savedCount: number;
  totalCount: number;
  isComplete: boolean;
  isSyncing: boolean;
  currentBook?: string;
}

let activeSyncPromise: Promise<OfflineSyncProgress> | null = null;

/**
 * Checks how many of the 66 books are currently stored locally in IndexedDB.
 */
export async function getOfflineReadiness(): Promise<OfflineSyncProgress> {
  const stored = await getAllStoredBookNamesFromIndexedDB();
  const totalCount = BIBLE_BOOKS.length;
  const savedCount = Math.min(stored.length, totalCount);
  return {
    savedCount,
    totalCount,
    isComplete: savedCount >= totalCount,
    isSyncing: Boolean(activeSyncPromise)
  };
}

/**
 * Downloads and persists all missing Bible books into IndexedDB in smooth
 * 4-book batches so the UI stays fluid and iOS Safari stays well under its
 * storage quota. Safe to call repeatedly; deduplicates concurrent runs.
 */
export async function syncAllScripturesOffline(
  loadSingleBook: (bookName: string) => Promise<BookChapters | null>,
  onProgress?: (progress: OfflineSyncProgress) => void
): Promise<OfflineSyncProgress> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const totalCount = BIBLE_BOOKS.length;

    // Ask iOS Safari / Android Chrome to protect our offline Bible from eviction
    requestPersistentStorage().catch(() => {});

    const alreadyStored = new Set(await getAllStoredBookNamesFromIndexedDB());
    let savedCount = alreadyStored.size;

    const missingBooks = BIBLE_BOOKS.map((b) => b.name).filter(
      (name) => !alreadyStored.has(name)
    );

    onProgress?.({
      savedCount,
      totalCount,
      isComplete: missingBooks.length === 0,
      isSyncing: missingBooks.length > 0
    });

    if (missingBooks.length === 0) {
      return {
        savedCount: totalCount,
        totalCount,
        isComplete: true,
        isSyncing: false
      };
    }

    const BATCH_SIZE = 4;
    for (let i = 0; i < missingBooks.length; i += BATCH_SIZE) {
      const batch = missingBooks.slice(i, i + BATCH_SIZE);

      await Promise.all(
        batch.map(async (bookName) => {
          try {
            const data = await loadSingleBook(bookName);
            if (data) {
              const committed = await saveBookToIndexedDB(bookName, data);
              if (committed) {
                savedCount = Math.min(savedCount + 1, totalCount);
              }
            }
          } catch {
            // Continue syncing remaining books even if one transient error occurs
          }
        })
      );

      onProgress?.({
        savedCount,
        totalCount,
        isComplete: savedCount >= totalCount,
        isSyncing: i + BATCH_SIZE < missingBooks.length,
        currentBook: batch[batch.length - 1]
      });

      // Yield briefly to keep mobile animations and scrolling at 60fps
      await new Promise((resolve) => setTimeout(resolve, 15));
    }

    const finalStored = await getAllStoredBookNamesFromIndexedDB();
    const finalCount = Math.min(finalStored.length, totalCount);

    const finalState: OfflineSyncProgress = {
      savedCount: finalCount,
      totalCount,
      isComplete: finalCount >= totalCount,
      isSyncing: false
    };

    onProgress?.(finalState);
    return finalState;
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}

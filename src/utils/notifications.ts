import { LocalNotifications, LocalNotificationSchema } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import { DailyVerse, getTodayVerse, getVerseForDate } from '../data/dailyVerses';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type ExactAlarmPermissionState = 'granted' | 'denied' | 'prompt';

export interface NotificationVerseTarget {
  book: string;
  chapter: number;
  verse: number;
}

const PROMPT_DECISION_KEY = 'cog_notifications_prompt_decision';

export const DAILY_VERSE_CHANNEL_ID = 'cog_daily_verse';
const LEGACY_DAILY_NOTIFICATION_ID = 777;
const DAILY_SCHEDULE_BASE_ID = 7700;
const DAILY_SCHEDULE_DAYS = 30;

let channelInitialized = false;
// Serialize schedule/cancel calls so rapid time changes or startup hooks never race
let nativeScheduleQueue: Promise<unknown> = Promise.resolve();

function enqueueNativeScheduleOp<T>(op: () => Promise<T>): Promise<T> {
  const next = nativeScheduleQueue.then(op, op);
  nativeScheduleQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function parseTimeString(timeStr?: string): { hour: number; minute: number } {
  const parts = (timeStr || '07:00').split(':');
  const rawHour = parseInt(parts[0] || '7', 10);
  const rawMinute = parseInt(parts[1] || '0', 10);
  const hour = Number.isNaN(rawHour) ? 7 : Math.min(Math.max(rawHour, 0), 23);
  const minute = Number.isNaN(rawMinute) ? 0 : Math.min(Math.max(rawMinute, 0), 59);
  return { hour, minute };
}

export function formatNotificationTimeDisplay(timeStr?: string): string {
  const { hour, minute } = parseTimeString(timeStr);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  const displayMin = String(minute).padStart(2, '0');
  return `${displayHour}:${displayMin} ${suffix}`;
}

/**
 * Computes the next exact local trigger Date for the user's preferred HH:mm time.
 * If the chosen time is still ahead today (> 1 second from now), schedules today;
 * otherwise schedules for tomorrow at the exact hour:minute:00.000.
 */
export function getNextScheduledTriggerDate(timeStr?: string, fromDate: Date = new Date()): Date {
  const { hour, minute } = parseTimeString(timeStr);
  const candidate = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate(),
    hour,
    minute,
    0,
    0
  );
  if (candidate.getTime() <= fromDate.getTime() + 1000) {
    return new Date(
      fromDate.getFullYear(),
      fromDate.getMonth(),
      fromDate.getDate() + 1,
      hour,
      minute,
      0,
      0
    );
  }
  return candidate;
}

function buildVerseNotificationBody(v: DailyVerse): string {
  if (v.ceb && v.en && v.ceb !== v.en) {
    return `[Cebuano Bugna]\n${v.ceb}\n\n[KJV]\n${v.en}`;
  }
  return v.ceb || v.en || '';
}

function buildVerseHashTarget(book: string, chapter: number, verse: number): string {
  return `bible?book=${encodeURIComponent(book)}&chapter=${chapter}&verse=${verse}`;
}

/**
 * Safely extracts { book, chapter, verse } from a native or web notification payload,
 * handling numbers, stringified numbers, URL hash strings, or title/summary references.
 */
export function extractVerseTargetFromNotification(notification?: {
  extra?: Record<string, unknown>;
  title?: string;
  summaryText?: string;
}): NotificationVerseTarget | null {
  if (!notification) return null;

  const extra = notification.extra || {};
  const rawBook = typeof extra.book === 'string' ? extra.book.trim() : '';
  const rawChapter = Number(extra.chapter);
  const rawVerse = Number(extra.verse);

  if (rawBook && Number.isFinite(rawChapter) && rawChapter >= 1) {
    return {
      book: rawBook,
      chapter: Math.floor(rawChapter),
      verse: Number.isFinite(rawVerse) && rawVerse >= 1 ? Math.floor(rawVerse) : 1
    };
  }

  // Fallback 1: Parse extra.url query/hash parameters
  if (typeof extra.url === 'string') {
    const urlMatch = extra.url.match(/book=([^&#]+)(?:&chapter=(\d+))?(?:&verse=(\d+))?/i);
    if (urlMatch) {
      return {
        book: decodeURIComponent(urlMatch[1]),
        chapter: urlMatch[2] ? parseInt(urlMatch[2], 10) : 1,
        verse: urlMatch[3] ? parseInt(urlMatch[3], 10) : 1
      };
    }
  }

  // Fallback 2: Parse summaryText or title (e.g. "1 Timothy 3:15" or "Daily Verse: John 14:6")
  const textCandidates = [notification.summaryText, notification.title].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0
  );
  for (const text of textCandidates) {
    const cleaned = text.replace(/^.*?:\s*/, '').replace(/^📖\s*/, '').trim();
    const refMatch = cleaned.match(/^((?:[1-3]\s+)?[A-Za-z][A-Za-z\s]*?)\s+(\d+):(\d+)/);
    if (refMatch) {
      return {
        book: refMatch[1].trim(),
        chapter: parseInt(refMatch[2], 10),
        verse: parseInt(refMatch[3], 10)
      };
    }
  }

  return null;
}

/**
 * Ensures the dedicated high-importance Android NotificationChannel exists
 * so daily Bible verse notifications arrive on time with sound & heads-up visibility.
 */
export async function ensureNotificationChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  if (channelInitialized) return;
  try {
    await LocalNotifications.createChannel({
      id: DAILY_VERSE_CHANNEL_ID,
      name: 'Daily Bible Verse',
      description: 'Scheduled daily scripture notifications at your chosen time',
      importance: 4,
      visibility: 1,
      lights: true,
      lightColor: '#C9A227',
      vibration: true
    });
    channelInitialized = true;
  } catch (err) {
    console.warn('Could not create Android notification channel:', err);
  }
}

export async function checkExactAlarmPermission(): Promise<ExactAlarmPermissionState> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'granted';
  }
  try {
    const status = await LocalNotifications.checkExactNotificationSetting();
    if (status.exact_alarm === 'granted') return 'granted';
    if (status.exact_alarm === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'granted';
  }
}

export async function openExactAlarmSettings(): Promise<ExactAlarmPermissionState> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'granted';
  }
  try {
    const status = await LocalNotifications.changeExactNotificationSetting();
    if (status.exact_alarm === 'granted') return 'granted';
    if (status.exact_alarm === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'denied';
  }
}

export function isNotificationSupported(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return typeof window !== 'undefined' && ('Notification' in window || ('serviceWorker' in navigator && 'PushManager' in window));
}

export async function checkHasNotificationPermission(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      return perm.display === 'granted';
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    return Notification.permission === 'granted';
  }
  return false;
}

export function getNotificationPermissionStatus(): NotificationPermissionState {
  if (Capacitor.isNativePlatform()) {
    try {
      const decision = localStorage.getItem(PROMPT_DECISION_KEY);
      if (decision === 'granted') return 'granted';
      if (decision === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'default';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission as NotificationPermissionState;
}

export async function getAsyncNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') return 'granted';
      if (perm.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'default';
    }
  }
  return getNotificationPermissionStatus();
}

export function shouldPromptForNotifications(): boolean {
  if (!isNotificationSupported()) return false;
  try {
    const decision = localStorage.getItem(PROMPT_DECISION_KEY);
    if (decision !== null) return false;
  } catch {}

  const current = getNotificationPermissionStatus();
  return current === 'default';
}

export function recordNotificationDecision(decision: 'granted' | 'denied' | 'later'): void {
  try {
    localStorage.setItem(PROMPT_DECISION_KEY, decision);
  } catch {}
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNotificationChannel();
      const res = await LocalNotifications.requestPermissions();
      const state: NotificationPermissionState = res.display === 'granted' ? 'granted' : 'denied';
      recordNotificationDecision(state);
      return state;
    } catch (e) {
      console.error('Error requesting native local notification permission:', e);
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    let result: string;
    const requestResult = Notification.requestPermission();
    if (requestResult && typeof (requestResult as Promise<string>).then === 'function') {
      result = await requestResult;
    } else {
      result = await new Promise<string>((resolve) => {
        (Notification as unknown as { requestPermission: (cb: (perm: string) => void) => void }).requestPermission(
          (perm: string) => resolve(perm)
        );
      });
    }
    const state = (result || 'denied') as NotificationPermissionState;
    if (state === 'granted') {
      recordNotificationDecision('granted');
    } else if (state === 'denied') {
      recordNotificationDecision('denied');
    }
    return state;
  } catch (e) {
    console.error('Error requesting web notification permission:', e);
    return 'denied';
  }
}

export async function sendDailyVerseNotification(
  verse?: DailyVerse,
  customTitle?: string
): Promise<boolean> {
  if (!isNotificationSupported()) {
    return false;
  }

  const v = verse || getTodayVerse();
  const title = customTitle || `📖 ${v.book} ${v.chapter}:${v.verse}`;
  const bodyText = buildVerseNotificationBody(v);
  const hashTarget = buildVerseHashTarget(v.book, v.chapter, v.verse);

  // 1. Native Mobile (Capacitor Android / iOS)
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNotificationChannel();
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        const req = await LocalNotifications.requestPermissions();
        if (req.display !== 'granted') return false;
      }

      // Keep immediate/test notification IDs outside the 7700..7729 daily schedule block
      const notifId = 10000 + Math.floor(Date.now() % 80000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title,
            body: bodyText,
            largeBody: bodyText,
            summaryText: `${v.book} ${v.chapter}:${v.verse}`,
            channelId: DAILY_VERSE_CHANNEL_ID,
            smallIcon: 'ic_stat_cog_bible',
            iconColor: '#C9A227',
            autoCancel: true,
            foreground: true,
            extra: {
              book: v.book,
              chapter: v.chapter,
              verse: v.verse,
              url: `./#${hashTarget}`
            }
          }
        ]
      });
      return true;
    } catch (err) {
      console.error('Failed to schedule native local notification:', err);
    }
  }

  // 2. Web / PWA / ServiceWorker fallback
  if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    const perm = await requestNotificationPermission();
    if (perm !== 'granted') return false;
  }

  let iconUrl = './logo.png';
  let badgeUrl = './app-icon-192.png';
  if (typeof window !== 'undefined') {
    try {
      iconUrl = new URL('logo.png', window.location.href).href;
      badgeUrl = new URL('app-icon-192.png', window.location.href).href;
    } catch {}
  }

  const options: Record<string, unknown> = {
    body: bodyText,
    icon: iconUrl,
    badge: badgeUrl,
    tag: `cog-daily-verse-${Date.now()}`,
    renotify: true,
    data: {
      url: `./#${hashTarget}`,
      book: v.book,
      chapter: v.chapter,
      verse: v.verse
    },
    vibrate: [200, 100, 200]
  };

  // Try via active service worker registration first
  if ('serviceWorker' in navigator) {
    try {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg && navigator.serviceWorker.ready) {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<undefined>((res) => setTimeout(() => res(undefined), 1000))
        ]);
      }
      if (reg && reg.showNotification) {
        await reg.showNotification(title, options as NotificationOptions);
        return true;
      }
    } catch (e) {
      console.warn('SW notification fallback to window.Notification', e);
    }
  }

  // Fallback to standard window Notification constructor if supported
  if (typeof Notification !== 'undefined') {
    try {
      const n = new Notification(title, options as NotificationOptions);
      n.onclick = () => {
        window.focus();
        n.close();
        if (typeof window !== 'undefined') {
          window.location.hash = hashTarget;
          window.dispatchEvent(
            new CustomEvent('cog-navigate-verse', {
              detail: { book: v.book, chapter: v.chapter, verse: v.verse }
            })
          );
        }
      };
      return true;
    } catch (e) {
      console.error('Error creating Notification instance:', e);
      return false;
    }
  }

  return false;
}

async function cancelAllScheduledDailyIdsInternal(): Promise<void> {
  const idsToCancel = new Set<number>([LEGACY_DAILY_NOTIFICATION_ID]);
  for (let i = 0; i < DAILY_SCHEDULE_DAYS; i++) {
    idsToCancel.add(DAILY_SCHEDULE_BASE_ID + i);
  }

  try {
    const pending = await LocalNotifications.getPending();
    for (const item of pending.notifications || []) {
      if (
        item.id === LEGACY_DAILY_NOTIFICATION_ID ||
        (item.id >= DAILY_SCHEDULE_BASE_ID && item.id < DAILY_SCHEDULE_BASE_ID + 60)
      ) {
        idsToCancel.add(item.id);
      }
    }
  } catch {
    // Proceed with known IDs
  }

  try {
    await LocalNotifications.cancel({
      notifications: Array.from(idsToCancel).map((id) => ({ id }))
    });
  } catch (err) {
    console.warn('Error cancelling native local notifications:', err);
  }
}

/**
 * Cancels all existing scheduled daily verse notifications cleanly.
 */
export async function cancelNativeDailyRecurringNotification(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  return enqueueNativeScheduleOp(async () => {
    await cancelAllScheduledDailyIdsInternal();
  });
}

/**
 * Schedules a rolling 30-day batch of exact-timestamp native scripture notifications
 * (each at the exact user-chosen local hour:minute:00.000, with allowWhileIdle: true
 * and isExactNotification: true, delivering a fresh daily Bible verse each day).
 */
export async function scheduleNativeDailyRecurringNotification(
  timeStr: string,
  verse?: DailyVerse
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;

  return enqueueNativeScheduleOp(async () => {
    try {
      await ensureNotificationChannel();

      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;

      const { hour, minute } = parseTimeString(timeStr);
      const firstFire = getNextScheduledTriggerDate(timeStr);

      // Clear any previous daily alarms (legacy ID 777 + previous 30-day batch)
      await cancelAllScheduledDailyIdsInternal();

      const notifications: LocalNotificationSchema[] = [];

      for (let dayOffset = 0; dayOffset < DAILY_SCHEDULE_DAYS; dayOffset++) {
        // Construct via local (year, month, day + offset, hour, minute, 0, 0)
        // so clock time remains exact across month boundaries and DST changes
        const fireDate = new Date(
          firstFire.getFullYear(),
          firstFire.getMonth(),
          firstFire.getDate() + dayOffset,
          hour,
          minute,
          0,
          0
        );

        const v = dayOffset === 0 && verse ? verse : getVerseForDate(fireDate);
        const bodyText = buildVerseNotificationBody(v);
        const hashTarget = buildVerseHashTarget(v.book, v.chapter, v.verse);

        notifications.push({
          id: DAILY_SCHEDULE_BASE_ID + dayOffset,
          title: `📖 Daily Verse: ${v.book} ${v.chapter}:${v.verse}`,
          body: bodyText,
          largeBody: bodyText,
          summaryText: `${v.book} ${v.chapter}:${v.verse}`,
          channelId: DAILY_VERSE_CHANNEL_ID,
          smallIcon: 'ic_stat_cog_bible',
          iconColor: '#C9A227',
          autoCancel: true,
          foreground: true,
          isExactNotification: true,
          schedule: {
            at: fireDate,
            allowWhileIdle: true
          },
          extra: {
            book: v.book,
            chapter: v.chapter,
            verse: v.verse,
            url: `./#${hashTarget}`
          }
        });
      }

      await LocalNotifications.schedule({ notifications });
      return true;
    } catch (err) {
      console.error('Error scheduling exact daily notifications:', err);
      return false;
    }
  });
}

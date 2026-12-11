import React, { useState, useEffect } from 'react';
import {
  Sun,
  Moon,
  Droplets,
  Type,
  TextQuote,
  BellRing,
  ShieldCheck,
  Smartphone,
  Clock,
  Palette,
  Info,
  ChevronRight,
  ArrowLeft,
  Check,
  BookOpen,
  RefreshCw,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Copy
} from 'lucide-react';
import { AppTheme, BibleData, BookChapters, FontFamily, FontSize, UserPreferences } from '../types';
import { APP_BUILD_NUMBER, APP_VERSION, OFFICIAL_SITE_ORIGIN } from '../data/appVersion';
import {
  acknowledgeStandaloneInstallBuild,
  applyUpdateAndRestart,
  checkForAppUpdate,
  downloadAppUpdate,
  triggerUninstallOldApp,
  UpdateCheckResult,
  UpdateDownloadOutcome,
  UpdateDownloadProgress
} from '../utils/appUpdater';
import {
  getNotificationPermissionStatus,
  getAsyncNotificationPermissionStatus,
  checkHasNotificationPermission,
  requestNotificationPermission,
  sendDailyVerseNotification,
  isNotificationSupported,
  scheduleNativeDailyRecurringNotification,
  cancelNativeDailyRecurringNotification,
  checkExactAlarmPermission,
  openExactAlarmSettings,
  formatNotificationTimeDisplay,
  getNextScheduledTriggerDate,
  ExactAlarmPermissionState
} from '../utils/notifications';
import { getRandomDailyVerse } from '../data/dailyVerses';
import { Capacitor } from '@capacitor/core';
import { EMBEDDED_LOGO_DATA_URI } from '../data/logoAsset';

type SettingsSection = 'menu' | 'display' | 'notifications' | 'updates' | 'privacy' | 'about';

type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error';

interface SettingsScreenProps {
  preferences: UserPreferences;
  onUpdatePreferences: (updated: Partial<UserPreferences>) => void;
  bibleData?: BibleData;
  loadSingleBook?: (bookName: string) => Promise<BookChapters | null>;
  onShowToast?: (msg: string) => void;
  onOpenInstallPage?: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  preferences,
  onUpdatePreferences,
  bibleData,
  loadSingleBook,
  onShowToast,
  onOpenInstallPage
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSection>('menu');
  const [isTestingNotification, setIsTestingNotification] = useState(false);
  const [permStatus, setPermStatus] = useState(getNotificationPermissionStatus());
  const [exactAlarmStatus, setExactAlarmStatus] = useState<ExactAlarmPermissionState>('granted');

  // Software Update state
  const [updatePhase, setUpdatePhase] = useState<UpdatePhase>('idle');
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<UpdateDownloadProgress>({
    percent: 0,
    statusText: ''
  });
  const [updateApplyMode, setUpdateApplyMode] = useState<'native-apk' | 'native-ota' | 'pwa-reload'>('pwa-reload');
  const [updateOutcome, setUpdateOutcome] = useState<UpdateDownloadOutcome | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [restartHint, setRestartHint] = useState<string | null>(null);
  const [copiedUpdateUrl, setCopiedUpdateUrl] = useState(false);

  useEffect(() => {
    getAsyncNotificationPermissionStatus().then((status) => setPermStatus(status));
    checkExactAlarmPermission().then((status) => setExactAlarmStatus(status));
  }, []);

  useEffect(() => {
    if (activeSection === 'notifications') {
      getAsyncNotificationPermissionStatus().then((status) => setPermStatus(status));
      checkExactAlarmPermission().then((status) => setExactAlarmStatus(status));
    }
  }, [activeSection]);

  const handleCheckForUpdates = async () => {
    setUpdatePhase('checking');
    setUpdateError(null);
    setRestartHint(null);
    const result = await checkForAppUpdate();
    setUpdateCheck(result);
    if (result.error) {
      setUpdateError(result.error);
      setUpdatePhase('error');
    } else if (result.hasUpdate) {
      setUpdatePhase('available');
    } else {
      setUpdatePhase('up-to-date');
    }
  };

  const handleStartUpdateDownload = async () => {
    setUpdatePhase('downloading');
    setUpdateError(null);
    setRestartHint(null);
    setDownloadProgress({ percent: 0, statusText: 'Preparing download...' });
    try {
      const bookLoader = loadSingleBook || (async () => null);
      const outcome = await downloadAppUpdate(
        updateCheck?.remote || null,
        bookLoader,
        (prog) => setDownloadProgress(prog)
      );
      setUpdateApplyMode(outcome.mode);
      setUpdateOutcome(outcome);
      setUpdatePhase('ready');
    } catch (err) {
      setUpdateError(
        err instanceof Error
          ? err.message
          : 'Failed to download the update. Please try again.'
      );
      setUpdatePhase('error');
    }
  };

  const handleUninstallOldApp = () => {
    const opened = triggerUninstallOldApp();
    if (!opened) {
      setRestartHint(
        'Open your phone Settings → Apps → COG (T.J.R) Bible → Uninstall, then install COG-TJR-Bible-Latest.apk from your Downloads folder.'
      );
    }
  };

  const handleCopyOfficialUpdateSite = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(OFFICIAL_SITE_ORIGIN).catch(() => {});
    }
    setCopiedUpdateUrl(true);
    onShowToast?.('Copied cog-tjr-bible-app.online');
    setTimeout(() => setCopiedUpdateUrl(false), 2000);
  };

  const handleRestartToApply = () => {
    if (updateApplyMode === 'pwa-reload') {
      acknowledgeStandaloneInstallBuild();
    }
    applyUpdateAndRestart(updateApplyMode, (permMsg) => {
      setRestartHint(permMsg);
    });
  };

  const handleOpenUpdatesSection = () => {
    setActiveSection('updates');
    if (updatePhase === 'idle') {
      handleCheckForUpdates();
    }
  };

  const themes: Array<{ id: AppTheme; label: string; icon: React.ReactNode }> = [
    {
      id: 'light',
      label: 'Light',
      icon: <Sun className="w-4 h-4 text-amber-500" />
    },
    {
      id: 'dark',
      label: 'Dark',
      icon: <Moon className="w-4 h-4 text-indigo-300" />
    },
    {
      id: 'blue',
      label: 'Navy Blue',
      icon: <Droplets className="w-4 h-4 text-blue-400" />
    }
  ];

  const fonts: Array<{ id: FontFamily; label: string }> = [
    { id: 'PlusJakartaSans', label: 'Plus Jakarta Sans (iOS Modern)' },
    { id: 'Times', label: 'Times New Roman' },
    { id: 'ComicSans', label: 'Comic Sans' },
    { id: 'Arial', label: 'Arial' }
  ];

  const fontSizes: Array<{ id: FontSize; label: string; preview: string }> = [
    { id: 'small', label: 'Small', preview: '14px' },
    { id: 'medium', label: 'Medium', preview: '16px' },
    { id: 'large', label: 'Large', preview: '18px' },
    { id: 'xlarge', label: 'X-Large', preview: '20px' },
    { id: 'xxlarge', label: 'XX-Large', preview: '22px' }
  ];

  const formatNextDayLabel = (timeStr: string): string => {
    const nextDate = getNextScheduledTriggerDate(timeStr);
    const now = new Date();
    const isToday =
      nextDate.getFullYear() === now.getFullYear() &&
      nextDate.getMonth() === now.getMonth() &&
      nextDate.getDate() === now.getDate();
    return `${formatNotificationTimeDisplay(timeStr)} (${isToday ? 'Today' : 'Tomorrow'})`;
  };

  const handleToggleNotifications = async () => {
    const nextState = !preferences.dailyVerseNotification;
    if (nextState && isNotificationSupported()) {
      const hasPerm = await checkHasNotificationPermission();
      if (!hasPerm) {
        const granted = await requestNotificationPermission();
        setPermStatus(granted);
        if (granted !== 'granted') {
          onShowToast?.('Please allow notification permission in your device settings');
          return;
        }
      }
    }
    const scheduledTime = preferences.notificationTime || '07:00';
    onUpdatePreferences({ dailyVerseNotification: nextState });
    if (nextState) {
      await scheduleNativeDailyRecurringNotification(scheduledTime);
    } else {
      await cancelNativeDailyRecurringNotification();
    }
    const [currentStatus, exactStatus] = await Promise.all([
      getAsyncNotificationPermissionStatus(),
      checkExactAlarmPermission()
    ]);
    setPermStatus(currentStatus);
    setExactAlarmStatus(exactStatus);
    onShowToast?.(
      nextState
        ? `🔔 Daily verse set for ${formatNextDayLabel(scheduledTime)}`
        : 'Daily Scripture Notifications turned off'
    );
  };

  const handleTestNotification = async () => {
    setIsTestingNotification(true);
    const randomVerse = getRandomDailyVerse(bibleData);
    const success = await sendDailyVerseNotification(
      randomVerse,
      `📖 Daily Verse: ${randomVerse.book} ${randomVerse.chapter}:${randomVerse.verse}`
    );
    const currentStatus = await getAsyncNotificationPermissionStatus();
    setPermStatus(currentStatus);
    setIsTestingNotification(false);
    if (success) {
      onShowToast?.(`Sent notification for ${randomVerse.book} ${randomVerse.chapter}:${randomVerse.verse}!`);
    } else {
      onShowToast?.('Could not send notification. Please allow notifications for this app.');
    }
  };

  // Helper summary labels for the main menu cards
  const getThemeLabel = () => {
    const found = themes.find((t) => t.id === preferences.theme);
    return found ? found.label : 'Navy Blue';
  };

  const getFontSizeLabel = () => {
    const found = fontSizes.find((s) => s.id === preferences.fontSize);
    return found ? found.label : 'Medium';
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--ivory)] text-[var(--slate)] overflow-y-auto">
      {/* Sub-header when viewing a specific section */}
      {activeSection !== 'menu' && (
        <div className="sticky top-0 z-20 flex items-center justify-between px-3 sm:px-4 py-2.5 bg-[var(--paper)]/95 backdrop-blur-md border-b border-[var(--line)] shadow-xs">
          <button
            onClick={() => setActiveSection('menu')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold text-[#1B3A6B] dark:text-[#E4C765] hover:bg-[#C9A227]/10 active:scale-95 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Settings Menu</span>
          </button>
          <span className="text-xs font-bold uppercase tracking-wider text-[#C9A227]">
            {activeSection === 'display' && 'Display Settings'}
            {activeSection === 'notifications' && 'Notification Settings'}
            {activeSection === 'updates' && 'Software Update'}
            {activeSection === 'privacy' && 'Privacy & Policy'}
            {activeSection === 'about' && 'About COG Bible'}
          </span>
        </div>
      )}

      <div className="px-4 py-5 max-w-2xl mx-auto w-full pb-28 space-y-5">
        {/* ================= 1. SETTINGS MAIN MENU ================= */}
        {activeSection === 'menu' && (
          <div className="space-y-4">
            <div className="px-1">
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink)] tracking-tight">
                Settings
              </h2>
              <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                Manage reading display, daily notifications, privacy, and app information.
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Option 1: Display Settings */}
              <button
                onClick={() => setActiveSection('display')}
                className="w-full p-4 bg-[var(--paper)] hover:bg-[#C9A227]/5 border border-[var(--line)] rounded-2xl shadow-xs flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#1B3A6B]/10 dark:bg-white/10 text-[#1B3A6B] dark:text-[#E4C765] flex items-center justify-center shrink-0 group-hover:bg-[#C9A227]/20 transition-colors">
                    <Palette className="w-5 h-5 text-[#C9A227]" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                      Display Settings
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                      Visual theme, font style, and text sizing
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#C9A227]/10 text-[#C9A227] hidden sm:inline-block">
                    {getThemeLabel()} • {preferences.useOriginalDivineName ? 'Jehovah / Jehova' : 'Ginoo / Lord / Panginoon'}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--slate-soft)] group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>

              {/* Option 2: Notification Settings */}
              <button
                onClick={() => setActiveSection('notifications')}
                className="w-full p-4 bg-[var(--paper)] hover:bg-[#C9A227]/5 border border-[var(--line)] rounded-2xl shadow-xs flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#C9A227]/15 text-[#C9A227] flex items-center justify-center shrink-0 group-hover:bg-[#C9A227]/25 transition-colors">
                    <BellRing className="w-5 h-5 text-[#C9A227]" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                      Notification Settings
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                      Daily scripture notifications &amp; scheduled time
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    preferences.dailyVerseNotification
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300'
                  }`}>
                    {preferences.dailyVerseNotification
                      ? formatNotificationTimeDisplay(preferences.notificationTime || '07:00')
                      : 'Off'}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--slate-soft)] group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>

              {/* Option 3: Software Update */}
              <button
                onClick={handleOpenUpdatesSection}
                className="w-full p-4 bg-[var(--paper)] hover:bg-[#C9A227]/5 border border-[var(--line)] rounded-2xl shadow-xs flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 group-hover:bg-blue-500/20 transition-colors">
                    <RefreshCw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                      Software Update
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                      Check for the latest version and install updates
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[var(--slate-soft)] tabular-nums">
                    v{APP_VERSION}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--slate-soft)] group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>

              {/* Option 4: Privacy & Policy */}
              <button
                onClick={() => setActiveSection('privacy')}
                className="w-full p-4 bg-[var(--paper)] hover:bg-[#C9A227]/5 border border-[var(--line)] rounded-2xl shadow-xs flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 group-hover:bg-emerald-500/20 transition-colors">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                      Privacy &amp; Policy
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                      100% on-device storage &amp; zero tracking
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hidden sm:inline-block">
                    Private
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--slate-soft)] group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>

              {/* Option 5: About COG Bible */}
              <button
                onClick={() => setActiveSection('about')}
                className="w-full p-4 bg-[var(--paper)] hover:bg-[#C9A227]/5 border border-[var(--line)] rounded-2xl shadow-xs flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#142748] p-1 flex items-center justify-center shrink-0 border border-[#C9A227]/40">
                    <img
                      src={EMBEDDED_LOGO_DATA_URI || './logo.png'}
                      alt="Logo"
                      className="w-full h-full object-contain rounded-full"
                    />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                      About COG Bible
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                      The Church of God (Truth, Justice, and Righteousness)
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#1B3A6B]/10 dark:bg-white/10 text-[var(--slate-soft)]">
                    v{APP_VERSION}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--slate-soft)] group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>

              {/* Browser-Only Option: Install on iPhone or Android */}
              {onOpenInstallPage && (
                <button
                  onClick={onOpenInstallPage}
                  className="w-full p-4 bg-[var(--paper)] hover:bg-[#C9A227]/5 border border-[var(--line)] rounded-2xl shadow-xs flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center shrink-0 group-hover:bg-[#0A84FF]/25 transition-colors">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                        Install App on Phone
                      </h3>
                      <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                        iPhone (Safari Home Screen) &amp; Android APK setup
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--slate-soft)] group-hover:text-[#C9A227] group-hover:translate-x-0.5 transition-all" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================= 2. DISPLAY SETTINGS ================= */}
        {activeSection === 'display' && (
          <div className="space-y-5">
            {/* Jehovah Setting Card */}
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 pr-2">
                  <h3 className="font-serif font-bold text-base flex items-center gap-2 text-[var(--ink)]">
                    <BookOpen className="w-4 h-4 text-[#C9A227]" />
                    Use Jehovah / Jehova
                  </h3>
                  <p className="text-xs text-[var(--slate-soft)] leading-relaxed">
                    When ON: text displays &ldquo;Jehovah&rdquo; / &ldquo;Jehova&rdquo; as written in older editions. When OFF: replaced with &ldquo;Ginoo&rdquo; (Cebuano), &ldquo;Lord&rdquo; (English), and &ldquo;Panginoon&rdquo; (Tagalog) with appropriate grammatical corrections.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                  <input
                    type="checkbox"
                    checked={!!preferences.useOriginalDivineName}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onUpdatePreferences({ useOriginalDivineName: checked });
                      onShowToast?.(
                        checked
                          ? 'Using Jehovah / Jehova'
                          : 'Using Ginoo / Lord / Panginoon'
                      );
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-[#1B3A6B] dark:peer-checked:bg-[#C9A227]"></div>
                </label>
              </div>

              <div className="p-2.5 rounded-xl bg-[var(--ivory)] border border-[var(--line)] text-[11px] text-[var(--slate)] flex items-center justify-between">
                <span className="font-medium">Current Setting:</span>
                <span className="font-bold text-[#C9A227]">
                  {preferences.useOriginalDivineName
                    ? 'ON (Jehovah / Jehova)'
                    : 'OFF (Ginoo / Lord / Panginoon)'}
                </span>
              </div>
            </div>

            {/* Visual Theme Card */}
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-3">
              <h3 className="font-serif font-bold text-base flex items-center gap-2 text-[var(--ink)]">
                <Sun className="w-4 h-4 text-[#C9A227]" />
                Visual Theme
              </h3>
              <p className="text-xs text-[var(--slate-soft)]">
                High-contrast reading modes tailored for daylight and night scripture study.
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {themes.map((t) => {
                  const isSelected = preferences.theme === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => onUpdatePreferences({ theme: t.id })}
                      className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all text-xs font-semibold cursor-pointer ${
                        isSelected
                          ? 'border-[#C9A227] bg-[#C9A227]/15 text-[#C9A227] dark:text-[#F3DE8A] shadow-xs ring-1 ring-[#C9A227]'
                          : 'border-[var(--line)] text-[var(--slate)] hover:border-[#C9A227] bg-transparent'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scripture Font Style */}
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-3">
              <h3 className="font-serif font-bold text-base flex items-center gap-2 text-[var(--ink)]">
                <Type className="w-4 h-4 text-[#C9A227]" />
                Scripture Font Style
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {fonts.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => onUpdatePreferences({ font: f.id })}
                    className={`p-2.5 rounded-xl border text-left text-xs font-medium transition-all cursor-pointer ${
                      preferences.font === f.id
                        ? 'border-[#C9A227] bg-[#C9A227]/15 text-[var(--ink)] font-bold shadow-xs ring-1 ring-[#C9A227]'
                        : 'border-[var(--line)] text-[var(--slate)] hover:border-[#C9A227] bg-transparent'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Text Size */}
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-3">
              <div>
                <h3 className="font-serif font-bold text-base flex items-center gap-2 text-[var(--ink)]">
                  <TextQuote className="w-4 h-4 text-[#C9A227]" />
                  Text Size
                </h3>
                <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                  Select your preferred reading text size for Bible chapters and verses.
                </p>
              </div>

              <div className="flex flex-col space-y-2">
                {fontSizes.map((s) => {
                  const isSelected = preferences.fontSize === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => onUpdatePreferences({ fontSize: s.id })}
                      className={`w-full px-4 py-3 rounded-xl border flex items-center justify-between text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#C9A227] bg-[#C9A227]/15 text-[var(--ink)] font-bold shadow-xs ring-1 ring-[#C9A227]'
                          : 'border-[var(--line)] text-[var(--slate)] hover:border-[#C9A227]/60 bg-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center transition-all ${
                          isSelected
                            ? 'border-[#C9A227] bg-[#C9A227]'
                            : 'border-gray-300 dark:border-gray-600'
                        }`}>
                          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white dark:bg-[#0E1B33]" />}
                        </div>
                        <span className="text-sm">{s.label}</span>
                      </div>
                      <span className="text-xs opacity-70 font-mono">{s.preview}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================= 3. NOTIFICATION SETTINGS ================= */}
        {activeSection === 'notifications' && (
          <div className="space-y-4">
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-[#C9A227]/15 text-[#C9A227] shrink-0 mt-0.5">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-base text-[var(--ink)]">
                      Daily Scripture Notifications
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5 leading-relaxed">
                      Receive an inspiring verse directly on your phone every day
                    </p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                  <input
                    type="checkbox"
                    checked={!!preferences.dailyVerseNotification}
                    onChange={handleToggleNotifications}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-[#1B3A6B] dark:peer-checked:bg-[#C9A227]"></div>
                </label>
              </div>

              {preferences.dailyVerseNotification && (
                <div className="pt-3 border-t border-[var(--line)] space-y-3.5">
                  {/* Scheduled Time Row */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--ivory)] border border-[var(--line)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Clock className="w-4 h-4 text-[#C9A227] shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-[var(--slate)] whitespace-nowrap">
                        Scheduled Daily Time
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center">
                      <input
                        type="time"
                        value={preferences.notificationTime || '07:00'}
                        onChange={async (e) => {
                          const newTime = e.target.value;
                          if (!newTime || !/^\d{2}:\d{2}$/.test(newTime)) return;
                          onUpdatePreferences({ notificationTime: newTime });
                          if (preferences.dailyVerseNotification) {
                            await scheduleNativeDailyRecurringNotification(newTime);
                            const exactStatus = await checkExactAlarmPermission();
                            setExactAlarmStatus(exactStatus);
                            onShowToast?.(`🔔 Next daily verse: ${formatNextDayLabel(newTime)}`);
                          }
                        }}
                        className="w-24 sm:w-28 max-w-[120px] px-2 py-1.5 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] font-mono focus:outline-none focus:ring-1 focus:ring-[#C9A227] cursor-pointer text-center shadow-2xs"
                      />
                    </div>
                  </div>

                  {/* Next Scheduled Summary */}
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--ivory)] border border-[var(--line)] text-[11px] text-[var(--slate-soft)]">
                    <span>Next Scheduled Verse:</span>
                    <span className="font-semibold text-[var(--ink)] tabular-nums">
                      {formatNextDayLabel(preferences.notificationTime || '07:00')}
                    </span>
                  </div>

                  {/* Permission Status */}
                  <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--ivory)] border border-[var(--line)]">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-[#C9A227] shrink-0" />
                      <span className="text-xs text-[var(--slate-soft)] font-medium">
                        Device Permission:
                      </span>
                    </div>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                      permStatus === 'granted'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800'
                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300/60 dark:border-amber-800'
                    }`}>
                      {permStatus === 'granted' ? 'Active & Ready' : 'Permission Required'}
                    </span>
                  </div>

                  {/* Exact Alarm Setting Row (shown on Android only if exact alarms are restricted) */}
                  {Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && exactAlarmStatus !== 'granted' && (
                    <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                      <div className="text-xs text-[var(--slate)] leading-snug">
                        <p className="font-semibold text-[var(--ink)]">Exact Time Alarm Needed</p>
                        <p className="text-[11px] text-[var(--slate-soft)]">
                          Allow exact alarms so daily verses arrive on the exact minute.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = await openExactAlarmSettings();
                          setExactAlarmStatus(next);
                          if (next === 'granted') {
                            await scheduleNativeDailyRecurringNotification(preferences.notificationTime || '07:00');
                            onShowToast?.('Exact time alarms enabled!');
                          }
                        }}
                        className="shrink-0 px-3 py-1.5 rounded-lg bg-[#C9A227] text-[#0E1B33] text-[11px] font-bold cursor-pointer active:scale-95 transition-all"
                      >
                        Allow
                      </button>
                    </div>
                  )}

                  {/* Small Centered Test Notification Button */}
                  <div className="flex justify-center pt-1 pb-0.5">
                    <button
                      onClick={handleTestNotification}
                      disabled={isTestingNotification}
                      className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#C9A227] hover:bg-[#D4AF37] text-[#0E1B33] active:scale-95 transition-all shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {isTestingNotification ? 'Sending...' : 'Test Notification'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= 4. PRIVACY & POLICY ================= */}
        {activeSection === 'privacy' && (
          <div className="space-y-4">
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-[var(--line)]">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-base text-[var(--ink)]">
                    Privacy &amp; Policy
                  </h3>
                  <p className="text-[11px] text-[var(--slate-soft)]">
                    Your personal spiritual study remains 100% private and protected.
                  </p>
                </div>
              </div>

              <div className="space-y-3.5 text-xs text-[var(--slate)] leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <p>
                    <strong className="text-[var(--ink)]">Zero Data Collection:</strong> This application does not collect, record, track, monitor, or transmit any personal user information, device IDs, or usage statistics.
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <p>
                    <strong className="text-[var(--ink)]">Lessons &amp; Sermons Database (Supabase):</strong> The Church Lessons page connects to a secure Supabase cloud database to deliver official scripture lessons, study outlines, and sermon files uploaded by authorized Pastors and Ministers of The Church of God (Truth, Justice, and Righteousness). Browsing and downloading these lessons does not collect, track, or store any user data, personal identity, or reading activity.
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <p>
                    <strong className="text-[var(--ink)]">100% Local On-Device Storage:</strong> All your personal bookmarks, verse highlights, study notes, quiz scores, and reading preferences are stored exclusively on your device's local storage and never sent to external servers.
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <p>
                    <strong className="text-[var(--ink)]">No Third-Party Sharing:</strong> We do not distribute, sell, or share user activity with any third parties, advertisers, or telemetry networks.
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <p>
                    <strong className="text-[var(--ink)]">Offline Protection:</strong> The entire Bible, dictionary, and quiz engine work offline without requiring an account, sign-in, or internet connection.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= 5. ABOUT COG BIBLE ================= */}
        {activeSection === 'about' && (
          <div className="space-y-4">
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-[var(--line)]">
                <img
                  src={EMBEDDED_LOGO_DATA_URI}
                  alt="The Church of God Seal"
                  className="w-14 h-14 rounded-full border-2 border-[#C9A227] shadow-md object-contain bg-[#142748] p-1 flex-shrink-0"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (!target.dataset.triedJpg) {
                      target.dataset.triedJpg = 'true';
                      target.src = './logo.jpg';
                    } else if (!target.dataset.triedPng) {
                      target.dataset.triedPng = 'true';
                      target.src = './logo.png';
                    }
                  }}
                />
                <div>
                  <h3 className="font-serif font-bold text-base text-[var(--ink)]">
                    The Church of God
                  </h3>
                  <p className="text-xs text-[#C9A227] font-semibold">
                    (Truth, Justice, and Righteousness)
                  </p>
                  <p className="text-[10px] text-[var(--slate-soft)]">
                    Jerusalem, Israel • Anno Domini
                  </p>
                </div>
              </div>

              {/* App Overview */}
              <div className="space-y-2 text-xs text-[var(--slate)] leading-relaxed">
                <p>
                  <strong>COG (T.J.R) Bible</strong> is a comprehensive, offline-capable Holy Bible application crafted for deep scriptural study, personal devotion, and ministry.
                </p>
              </div>

              {/* Specifications Table */}
              <div className="space-y-2 text-xs border-t border-b border-[var(--line)] py-3">
                <div className="flex justify-between py-1 border-b border-[var(--line)]/50">
                  <span className="text-[var(--slate-soft)]">Application:</span>
                  <span className="font-semibold text-[var(--ink)]">COG (T.J.R) Bible</span>
                </div>
                <div className="flex justify-between py-1 border-b border-[var(--line)]/50">
                  <span className="text-[var(--slate-soft)]">Version:</span>
                  <span className="font-semibold text-[var(--ink)] tabular-nums">
                    {APP_VERSION} (Build {APP_BUILD_NUMBER})
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-[var(--line)]/50">
                  <span className="text-[var(--slate-soft)]">Included Translations:</span>
                  <span className="font-semibold text-[var(--ink)] text-right">
                    Cebuano (Bugna 1917)<br />
                    English (King James Version)<br />
                    Tagalog (Ang Dating Biblia 1905)
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-[var(--line)]/50">
                  <span className="text-[var(--slate-soft)]">Published By:</span>
                  <span className="font-semibold text-[var(--ink)] text-right">
                    The Church of God (T.J.R) with the help of God
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[var(--slate-soft)]">Availability:</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    100% Offline Capable
                  </span>
                </div>
              </div>

              {/* Features List */}
              <div className="space-y-2">
                <h4 className="font-serif font-bold text-xs uppercase tracking-wider text-[#C9A227]">
                  Key Study Features
                </h4>
                <ul className="text-xs text-[var(--slate)] space-y-1.5 list-disc pl-4 leading-relaxed">
                  <li><strong>Parallel &amp; Single Reader:</strong> Read Cebuano, English, and Tagalog side-by-side or individually.</li>
                  <li><strong>Divine Name Toggle:</strong> Accurately choose between &ldquo;Jehovah / Jehova&rdquo; and &ldquo;Ginoo / Lord / Panginoon&rdquo; with grammar-correct article adjustments.</li>
                  <li><strong>Church Lessons:</strong> Access official spiritual lessons and sermon resources shared by church ministers.</li>
                  <li><strong>Bible Dictionary:</strong> Comprehensive biblical definitions, divine names, doctrines, and historical places.</li>
                  <li><strong>Bible Quiz:</strong> Interactive knowledge challenges across Old and New Testaments.</li>
                  <li><strong>Personal Study Tools:</strong> Highlighting in multiple colors, bookmarks, and personal verse notes.</li>
                  <li><strong>Audio Scripture:</strong> Continuous reverent text-to-speech reading with dignified cadence.</li>
                  <li><strong>Daily Scripture Notifications:</strong> Daily inspirational verses delivered at your chosen time.</li>
                </ul>
              </div>

              {/* No Copyright / Public Domain Notice */}
              <div className="p-3 rounded-xl bg-[var(--ivory)] border border-[var(--line)] text-[11px] text-[var(--slate-soft)] leading-relaxed space-y-1">
                <p className="font-bold text-[var(--ink)]">Notice of No Copyright &amp; Christian Use</p>
                <p>
                  The scripture translations contained in this application (Cebuano Bugna 1917, King James Version, and Tagalog Ang Dating Biblia 1905) are in the public domain. This application is published by The Church of God (Truth, Justice, and Righteousness) with the help of God, and is distributed freely for Christian worship, discipleship, and spiritual study without commercial interest. All glory, honor, and praise belong to God.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ================= 6. SOFTWARE UPDATE ================= */}
        {activeSection === 'updates' && (
          <div className="space-y-4">
            <div className="bg-[var(--paper)] border border-[var(--line)] rounded-2xl p-5 shadow-xs space-y-5">
              {/* Installed Version Row */}
              <div className="flex items-center justify-between pb-4 border-b border-[var(--line)]">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#142748] p-1 flex items-center justify-center shrink-0 border border-[#C9A227]/40">
                    <img
                      src={EMBEDDED_LOGO_DATA_URI || './logo.png'}
                      alt="COG Bible"
                      className="w-full h-full object-contain rounded-full"
                    />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm sm:text-base text-[var(--ink)]">
                      COG (T.J.R) Bible
                    </h3>
                    <p className="text-xs text-[var(--slate-soft)] tabular-nums">
                      Installed: v{APP_VERSION} (Build {APP_BUILD_NUMBER})
                    </p>
                  </div>
                </div>
              </div>

              {/* Checking State */}
              {updatePhase === 'checking' && (
                <div className="py-6 flex flex-col items-center justify-center text-center gap-3">
                  <RefreshCw className="w-7 h-7 text-[#C9A227] animate-spin" />
                  <div>
                    <p className="text-sm font-semibold text-[var(--ink)]">
                      Checking for updates...
                    </p>
                    <p className="text-xs text-[var(--slate-soft)] mt-0.5">
                      Checking official COG (T.J.R) Bible release servers...
                    </p>
                  </div>
                </div>
              )}

              {/* Up-to-date State */}
              {updatePhase === 'up-to-date' && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-[var(--ink)]">
                        You have the latest version
                      </p>
                      <p className="text-xs text-[var(--slate-soft)] mt-0.5 tabular-nums">
                        COG (T.J.R) Bible v{APP_VERSION} (Build {APP_BUILD_NUMBER}) is up to date.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCheckForUpdates}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ivory)] hover:bg-[#C9A227]/10 border border-[var(--line)] text-xs sm:text-sm font-semibold text-[var(--ink)] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-[#C9A227]" />
                    <span>Check Again</span>
                  </button>
                </div>
              )}

              {/* Update Available State */}
              {updatePhase === 'available' && updateCheck && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#1B3A6B]/8 dark:bg-blue-500/10 border border-[#1B3A6B]/20 dark:border-blue-400/25 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--ink)]">
                        New Version Available
                      </span>
                      <span className="text-xs font-mono font-semibold text-[#C9A227] tabular-nums">
                        v{updateCheck.latestVersion}
                      </span>
                    </div>
                    {updateCheck.remote?.notes && (
                      <p className="text-xs text-[var(--slate)] leading-relaxed">
                        {updateCheck.remote.notes}
                      </p>
                    )}
                    <p className="text-[11px] text-[var(--slate-soft)]">
                      Your bookmarks, highlights, and notes will stay safely on your device.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartUpdateDownload}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#1B3A6B] dark:bg-[#C9A227] hover:opacity-95 text-white dark:text-[#0E1B33] text-sm font-bold shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Update (v{updateCheck.latestVersion})</span>
                  </button>
                </div>
              )}

              {/* Downloading State with Live Progress Bar */}
              {updatePhase === 'downloading' && (
                <div className="space-y-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--ink)]">
                      {downloadProgress.statusText || 'Downloading update...'}
                    </span>
                    <span className="font-mono font-bold text-[#C9A227] tabular-nums">
                      {downloadProgress.percent}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#1B3A6B] to-[#C9A227] dark:from-[#0A84FF] dark:to-[#E4C765] transition-all duration-200"
                      style={{ width: `${downloadProgress.percent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[var(--slate-soft)]">
                    Please keep the app open until the download finishes.
                  </p>
                </div>
              )}

              {/* Ready to Uninstall & Reinstall / Restart Prompt */}
              {updatePhase === 'ready' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <p className="text-sm font-bold text-[var(--ink)]">
                        Latest Version Ready
                      </p>
                    </div>
                    <p className="text-xs text-[var(--slate)] leading-relaxed">
                      {updateApplyMode === 'native-ota'
                        ? 'The latest update has been installed directly inside the app. Restart now to apply immediately.'
                        : updateApplyMode === 'native-apk'
                          ? updateOutcome?.savedToDownloads
                            ? `Saved "${updateOutcome.fileName || 'COG-TJR-Bible-Latest.apk'}" in your phone's Downloads folder. Uninstall the old app first, then open Downloads to install the new version cleanly.`
                            : 'The latest Android APK has finished downloading. Uninstall the old app or install directly now.'
                          : 'Latest app files are ready. Tap Restart App Now to apply immediately, or reinstall fresh from Safari if needed.'}
                    </p>
                    {restartHint && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 pt-1 font-medium">
                        {restartHint}
                      </p>
                    )}
                  </div>

                  {updateApplyMode === 'native-ota' ? (
                    <button
                      type="button"
                      onClick={handleRestartToApply}
                      className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Restart App to Apply Update</span>
                    </button>
                  ) : updateApplyMode === 'native-apk' ? (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleUninstallOldApp}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Step 1: Uninstall Old App</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRestartToApply}
                        className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Or Install Update &amp; Restart Now</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleCopyOfficialUpdateSite}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] text-sm font-bold shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                      >
                        {copiedUpdateUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>
                          {copiedUpdateUrl ? 'Copied cog-tjr-bible-app.online!' : 'Copy Official Site Link to Reinstall'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRestartToApply}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Restart App Now</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Error / Offline State */}
              {updatePhase === 'error' && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25">
                    <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-[var(--slate)] leading-relaxed">
                      {updateError || 'Unable to check for updates right now.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleCheckForUpdates}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B3A6B] dark:bg-[#C9A227] text-white dark:text-[#0E1B33] text-xs sm:text-sm font-semibold transition-all cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Try Again</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

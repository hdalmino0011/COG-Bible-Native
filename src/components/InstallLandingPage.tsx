import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDriveDownload,
  BookOpen,
  ChevronRight,
  Compass,
  Smartphone
} from 'lucide-react';
import { BookChapters } from '../types';
import { PWAEnvironment } from '../hooks/usePWAInstall';
import {
  getOfflineReadiness,
  OfflineSyncProgress,
  syncAllScripturesOffline
} from '../utils/offlineSync';
import { EMBEDDED_LOGO_DATA_URI } from '../data/logoAsset';

type PlatformTab = 'ios' | 'android';

const OFFICIAL_DOMAIN_URL = 'https://cog-tjr-bible-app.online';
const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/cog-tjr-bible-offline.apk';

interface InstallLandingPageProps {
  pwa: PWAEnvironment;
  loadSingleBook: (bookName: string) => Promise<BookChapters | null>;
  onOpenWebApp: () => void;
}

/** Exact Apple iOS Safari Share glyph (rounded box with upward arrow) */
const IOSShareGlyph: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5'
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 3v12" />
    <path d="M7.5 7.5 12 3l4.5 4.5" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
);

/** Exact Apple iOS "Add to Home Screen" glyph (rounded square with centered plus) */
const IOSAddHomeGlyph: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5'
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.2" />
    <path d="M12 8v8" />
    <path d="M8 12h8" />
  </svg>
);

/** Clean Apple logo glyph */
const AppleGlyph: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4'
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
  </svg>
);

/** Clean Android glyph */
const AndroidGlyph: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4'
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M17.523 15.341a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm-11.046 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.13 8.95C15.612 8.257 13.865 7.87 12 7.87c-1.865 0-3.612.387-5.13 1.08L4.841 5.446a.416.416 0 0 0-.568-.152.416.416 0 0 0-.152.567l1.997 3.46C2.688 11.186.343 14.658 0 18.76h24c-.344-4.102-2.689-7.574-6.118-9.439z" />
  </svg>
);

export const InstallLandingPage: React.FC<InstallLandingPageProps> = ({
  pwa,
  loadSingleBook,
  onOpenWebApp
}) => {
  // Auto-select visitor's phone OS (defaults to iPhone on iOS/macOS, Android on Android)
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformTab>(() =>
    pwa.isAndroid ? 'android' : 'ios'
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [pwaInstallFeedback, setPwaInstallFeedback] = useState<string | null>(
    null
  );
  const [offlineState, setOfflineState] = useState<OfflineSyncProgress>({
    savedCount: 0,
    totalCount: 66,
    isComplete: false,
    isSyncing: false
  });

  useEffect(() => {
    let active = true;
    getOfflineReadiness().then((status) => {
      if (active) setOfflineState(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyDomain = async () => {
    const shareUrl =
      typeof window !== 'undefined' &&
      window.location.hostname.includes('cog-tjr-bible-app')
        ? OFFICIAL_DOMAIN_URL
        : typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : OFFICIAL_DOMAIN_URL;

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      // Fallback copy for older iOS WebViews
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2600);
      } catch {
        // Ignore
      }
      document.body.removeChild(textarea);
    }
  };

  const handlePreloadOffline = async () => {
    if (offlineState.isSyncing) return;
    setOfflineState((prev) => ({ ...prev, isSyncing: true }));
    await syncAllScripturesOffline(loadSingleBook, (progress) => {
      setOfflineState(progress);
    });
  };

  const handleAndroidPWAInstall = async () => {
    const outcome = await pwa.installPrompt();
    if (outcome === 'accepted') {
      setPwaInstallFeedback('Installed — open COG Bible from your Home Screen.');
    } else if (outcome === 'dismissed') {
      setPwaInstallFeedback('Install dismissed — you can tap again anytime.');
    }
  };

  const progressPercent = Math.round(
    (offlineState.savedCount / Math.max(offlineState.totalCount, 1)) * 100
  );

  return (
    <div
      className="ios-landing-font relative min-h-[100dvh] w-full overflow-x-hidden overflow-y-auto bg-[#060D1E] text-[#F5F7FA] selection:bg-[#C9A227]/30"
      style={{
        paddingTop:
          'max(var(--safe-area-inset-top, env(safe-area-inset-top, 0px)), 16px)',
        paddingBottom:
          'max(var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)), 32px)'
      }}
    >
      {/* Subtle Apple-inspired ambient depth layers (restrained sapphire + cathedral gold) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-36 left-1/2 -translate-x-1/2 w-[680px] h-[520px] rounded-full opacity-45"
          style={{
            background:
              'radial-gradient(circle, rgba(37, 99, 235, 0.34) 0%, rgba(14, 34, 72, 0.14) 50%, rgba(6, 13, 30, 0) 75%)',
            filter: 'blur(72px)'
          }}
        />
        <div
          className="absolute top-[42%] -right-28 w-[420px] h-[420px] rounded-full opacity-35"
          style={{
            background:
              'radial-gradient(circle, rgba(201, 162, 39, 0.24) 0%, rgba(201, 162, 39, 0) 70%)',
            filter: 'blur(80px)'
          }}
        />
        <div
          className="absolute -bottom-32 -left-24 w-[460px] h-[460px] rounded-full opacity-35"
          style={{
            background:
              'radial-gradient(circle, rgba(29, 78, 216, 0.28) 0%, rgba(6, 13, 30, 0) 72%)',
            filter: 'blur(84px)'
          }}
        />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 pt-4 sm:pt-8 lg:pt-12 pb-12">
        {/* Clean 3-Zone Top Bar */}
        <header className="flex items-center justify-between gap-4 pb-8 sm:pb-12">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[10px] overflow-hidden shadow-md border border-white/20 shrink-0 bg-[#101F3C]">
              <img
                src="./app-icon-maskable.png"
                alt="COG Bible App Icon"
                className="w-full h-full object-cover scale-[1.26]"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.classList.remove('scale-[1.26]');
                  e.currentTarget.src = EMBEDDED_LOGO_DATA_URI;
                }}
              />
            </div>
            <span className="text-[15px] font-semibold tracking-[-0.015em] text-white whitespace-nowrap truncate">
              COG (T.J.R) Bible
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenWebApp}
            className="ios-glass-button inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-[13px] font-medium text-white/90 hover:text-white transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#E4C765]" />
            <span>Open Web App</span>
          </button>
        </header>

        {/* Primary 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* LEFT COLUMN: App Identity, Value Proposition & Offline Capabilities */}
          <section className="lg:col-span-5 flex flex-col items-center lg:items-start text-center lg:text-left pt-1 lg:pt-4">
            {/* Authentic iOS App Icon Squircle with Specular Rim */}
            <div className="relative mb-6">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-[24px] bg-[#C9A227]/25 blur-2xl scale-90"
              />
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-[22px] sm:rounded-[26px] overflow-hidden border border-white/25 shadow-[0_20px_45px_-12px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.35)] bg-[#101F3C]">
                <img
                  src="./app-icon-maskable.png"
                  alt="The Church of God (T.J.R) Bible Icon"
                  className="w-full h-full object-cover scale-[1.26]"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.classList.remove('scale-[1.26]');
                    e.currentTarget.src = EMBEDDED_LOGO_DATA_URI;
                  }}
                />
              </div>
            </div>

            <p className="text-[13px] font-medium tracking-[-0.005em] text-[#E4C765] mb-2">
              The Church of God (Truth, Justice, and Righteousness)
            </p>

            <h1
              className="text-[32px] sm:text-[42px] lg:text-[44px] font-bold tracking-[-0.03em] leading-[1.08] text-white max-w-md"
              style={{ textWrap: 'balance' }}
            >
              Install the Offline Bible on Your Phone
            </h1>

            <p className="mt-4 text-[15px] sm:text-[16px] leading-[1.58] text-white/70 max-w-md">
              Read all 66 books anytime without internet. Choose your phone
              below to add COG Bible directly to your Home Screen with full
              offline scripture, concordance, and study tools.
            </p>

            {/* Clean unboxed typographic metadata (Zero-Pill Discipline) */}
            <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-x-2.5 gap-y-1 text-[13px] text-white/55 tabular-nums">
              <span>66 Books · 31,102 Verses</span>
              <span aria-hidden="true">·</span>
              <span>KJV · Bugna · ADB 1905</span>
              <span aria-hidden="true">·</span>
              <span>100% Free</span>
            </div>

            {/* Clean Hairline Feature List (Desktop & Tablet) */}
            <div className="mt-8 w-full max-w-md border-t border-white/10 divide-y divide-white/[0.08] text-left">
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <span className="text-[14px] font-medium text-white/95">
                  Full Offline Reading
                </span>
                <span className="text-[13px] text-white/55 text-right">
                  English, Cebuano &amp; Filipino parallel
                </span>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <span className="text-[14px] font-medium text-white/95">
                  Complete Concordance
                </span>
                <span className="text-[13px] text-white/55 text-right">
                  Instant A–Z word &amp; phrase index
                </span>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-4">
                <span className="text-[14px] font-medium text-white/95">
                  Dictionary, Quiz &amp; Lessons
                </span>
                <span className="text-[13px] text-white/55 text-right">
                  Private on-device bookmarks &amp; notes
                </span>
              </div>
            </div>

            {/* Secondary action: Open directly in browser */}
            <div className="mt-7 w-full max-w-md flex flex-col sm:flex-row items-center lg:items-start gap-3">
              <button
                type="button"
                onClick={onOpenWebApp}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-2xl text-[14px] font-medium text-white/85 hover:text-white bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] transition-all active:scale-[0.985] cursor-pointer whitespace-nowrap"
              >
                <span>Read in Browser Without Installing</span>
                <ChevronRight className="w-4 h-4 text-white/50" />
              </button>
            </div>
          </section>

          {/* RIGHT COLUMN: Signature iOS Liquid Frosted Glass Device Installer */}
          <section className="lg:col-span-7 w-full">
            <div className="ios-liquid-glass rounded-[28px] sm:rounded-[32px] p-5 sm:p-7">
              {/* Header inside glass panel */}
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-white">
                    Choose Your Device
                  </h2>
                  <p className="text-[13px] text-white/55 mt-0.5">
                    {pwa.isIOS
                      ? 'iPhone detected · Native full-screen offline setup'
                      : pwa.isAndroid
                        ? 'Android detected · Direct APK or instant install'
                        : 'Select iPhone or Android to view install steps'}
                  </p>
                </div>
                <Smartphone
                  className="w-5 h-5 text-white/35 shrink-0"
                  aria-hidden="true"
                />
              </div>

              {/* Apple iOS Segmented Control (iPhone vs Android) */}
              <div
                role="tablist"
                aria-label="Select your phone platform"
                className="relative grid grid-cols-2 p-1 rounded-[16px] bg-black/35 border border-white/[0.10] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]"
              >
                {(
                  [
                    {
                      id: 'ios' as PlatformTab,
                      label: 'iPhone (iOS)',
                      icon: <AppleGlyph className="w-4 h-4 shrink-0" />
                    },
                    {
                      id: 'android' as PlatformTab,
                      label: 'Android',
                      icon: <AndroidGlyph className="w-4 h-4 shrink-0" />
                    }
                  ] as const
                ).map((tab) => {
                  const active = selectedPlatform === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedPlatform(tab.id)}
                      className={`relative z-10 flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-[12px] text-[14px] font-semibold tracking-[-0.01em] transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'text-white'
                          : 'text-white/55 hover:text-white/85'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="ios-platform-segment"
                          transition={{
                            type: 'spring',
                            stiffness: 480,
                            damping: 36
                          }}
                          className="absolute inset-0 -z-10 rounded-[12px] bg-white/[0.16] border border-white/[0.22] shadow-[0_6px_20px_-6px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.28)]"
                        />
                      )}
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Animated Platform Panel */}
              <AnimatePresence mode="wait">
                {selectedPlatform === 'ios' ? (
                  <motion.div
                    key="panel-ios"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-6 space-y-5"
                  >
                    {/* Smart iOS In-App Browser / Non-Safari Helper */}
                    {(pwa.isInAppBrowser || pwa.isNonSafariIOS) && (
                      <div className="rounded-2xl bg-amber-400/[0.11] border border-amber-300/25 p-4 space-y-3">
                        <div className="flex items-start gap-3">
                          <Compass className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold text-amber-100 leading-snug">
                              Open in Safari First to Install
                            </p>
                            <p className="text-[13px] text-amber-100/75 mt-1 leading-relaxed">
                              {pwa.isInAppBrowser
                                ? 'In-app browsers like Messenger or Facebook hide the Add to Home Screen option. Tap the menu (··· or compass icon) and select Open in Safari, or copy the link below.'
                                : 'Safari gives the cleanest full-screen iPhone install. Copy the link below and open it in Safari.'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyDomain}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-300/20 hover:bg-amber-300/30 border border-amber-200/30 text-[13px] font-semibold text-amber-50 transition-all active:scale-[0.985] cursor-pointer"
                        >
                          {copiedLink ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-300" />
                              <span>Copied cog-tjr-bible-app.online</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              <span>Copy Website Link for Safari</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Step-by-Step Native iPhone Home Screen Installation */}
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-white/55 mb-3">
                        Installs directly in Safari · No App Store or Apple ID
                        needed · Never expires
                      </p>

                      <ol className="divide-y divide-white/[0.08] border-y border-white/[0.09]">
                        {/* Step 1 */}
                        <li className="py-4 flex items-start gap-4">
                          <div className="w-10 h-10 rounded-[12px] bg-[#0A84FF]/20 border border-[#0A84FF]/35 text-[#64B5FF] flex items-center justify-center shrink-0 mt-0.5">
                            <IOSShareGlyph className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-[12px] font-semibold text-[#E4C765] tabular-nums">
                                01
                              </span>
                              <h3 className="text-[15px] font-semibold text-white">
                                Tap the Share button in Safari
                              </h3>
                            </div>
                            <p className="text-[13.5px] text-white/65 mt-1 leading-relaxed">
                              At the bottom center of your iPhone screen (or top
                              right on iPad), tap the{' '}
                              <span className="text-white/95 font-medium">
                                Share
                              </span>{' '}
                              icon showing a square with an arrow pointing up.
                            </p>
                          </div>
                        </li>

                        {/* Step 2 */}
                        <li className="py-4 flex items-start gap-4">
                          <div className="w-10 h-10 rounded-[12px] bg-white/[0.09] border border-white/[0.16] text-white flex items-center justify-center shrink-0 mt-0.5">
                            <IOSAddHomeGlyph className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-[12px] font-semibold text-[#E4C765] tabular-nums">
                                02
                              </span>
                              <h3 className="text-[15px] font-semibold text-white">
                                Choose &ldquo;Add to Home Screen&rdquo;
                              </h3>
                            </div>
                            <p className="text-[13.5px] text-white/65 mt-1 leading-relaxed">
                              Scroll down the Share sheet, tap{' '}
                              <span className="text-white/95 font-medium">
                                Add to Home Screen
                              </span>
                              , then tap{' '}
                              <span className="text-white/95 font-medium">
                                Add
                              </span>{' '}
                              in the top-right corner.
                            </p>
                          </div>
                        </li>

                        {/* Step 3 */}
                        <li className="py-4 flex items-start gap-4">
                          <div className="w-10 h-10 rounded-[12px] overflow-hidden border border-[#E4C765]/45 shadow-sm shrink-0 mt-0.5 bg-[#101F3C]">
                            <img
                              src="./app-icon-maskable.png"
                              alt="COG Bible Home Screen Icon"
                              className="w-full h-full object-cover scale-[1.26]"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.classList.remove('scale-[1.26]');
                                e.currentTarget.src = EMBEDDED_LOGO_DATA_URI;
                              }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-[12px] font-semibold text-[#E4C765] tabular-nums">
                                03
                              </span>
                              <h3 className="text-[15px] font-semibold text-white">
                                Open COG Bible from your Home Screen
                              </h3>
                            </div>
                            <p className="text-[13.5px] text-white/65 mt-1 leading-relaxed">
                              Tap the new{' '}
                              <span className="text-white/95 font-medium">
                                COG Bible
                              </span>{' '}
                              icon once while connected to Wi-Fi or data. It
                              launches full-screen like a native iOS app and
                              automatically saves all 66 Bible books offline.
                            </p>
                          </div>
                        </li>
                      </ol>
                    </div>

                    {/* Quick Copy Link Utility for Sharing / Opening in Safari */}
                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={handlePreloadOffline}
                        disabled={offlineState.isSyncing}
                        className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-[15px] bg-[#0A84FF] hover:bg-[#1E90FF] disabled:opacity-75 text-white text-[14px] font-semibold tracking-[-0.01em] shadow-[0_10px_28px_-8px_rgba(10,132,255,0.65),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all active:scale-[0.985] cursor-pointer whitespace-nowrap"
                      >
                        {offlineState.isComplete ? (
                          <>
                            <Check className="w-4 h-4 shrink-0" />
                            <span>All 66 Books Saved Offline</span>
                          </>
                        ) : offlineState.isSyncing ? (
                          <>
                            <HardDriveDownload className="w-4 h-4 shrink-0 animate-bounce" />
                            <span className="tabular-nums">
                              Saving Offline ({offlineState.savedCount}/
                              {offlineState.totalCount})
                            </span>
                          </>
                        ) : (
                          <>
                            <HardDriveDownload className="w-4 h-4 shrink-0" />
                            <span>Preload All 66 Books Offline</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyDomain}
                        className="sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-[15px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-white/90 text-[14px] font-medium transition-all active:scale-[0.985] cursor-pointer whitespace-nowrap"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                            <span>Link Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 text-white/70 shrink-0" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="panel-android"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-6 space-y-5"
                  >
                    {/* Option 1: Direct Native Android APK Download */}
                    <div className="space-y-3.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-[15px] font-semibold text-white">
                          Native Android App (.apk)
                        </h3>
                        <span className="text-[12px] text-[#E4C765]">
                          Recommended
                        </span>
                      </div>
                      <p className="text-[13.5px] text-white/65 leading-relaxed">
                        Download the standalone offline Android package built
                        for COG (T.J.R) Bible. Works completely offline with
                        native notifications and audio reading.
                      </p>

                      <a
                        href={ANDROID_APK_DOWNLOAD_URL}
                        download="cog-tjr-bible-offline.apk"
                        className="w-full min-h-[50px] inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-[15px] bg-gradient-to-b from-[#DFBC49] to-[#C49A1F] hover:from-[#E8C758] hover:to-[#CFA424] text-[#091326] text-[15px] font-semibold tracking-[-0.01em] shadow-[0_12px_30px_-8px_rgba(201,162,39,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all active:scale-[0.985] cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-4.5 h-4.5 shrink-0" />
                        <span>Download Android APK</span>
                      </a>

                      {/* Compact 3-Step APK Install Guide */}
                      <ol className="divide-y divide-white/[0.08] border-y border-white/[0.09] text-[13.5px]">
                        <li className="py-3 flex items-baseline gap-3">
                          <span className="text-[12px] font-semibold text-[#E4C765] tabular-nums shrink-0">
                            01
                          </span>
                          <span className="text-white/75">
                            Tap <strong className="text-white font-medium">Download Android APK</strong> above and wait for the file to finish downloading.
                          </span>
                        </li>
                        <li className="py-3 flex items-baseline gap-3">
                          <span className="text-[12px] font-semibold text-[#E4C765] tabular-nums shrink-0">
                            02
                          </span>
                          <span className="text-white/75">
                            Open <strong className="text-white font-medium">cog-tjr-bible-offline.apk</strong> from your Downloads notification or Files app.
                          </span>
                        </li>
                        <li className="py-3 flex items-baseline gap-3">
                          <span className="text-[12px] font-semibold text-[#E4C765] tabular-nums shrink-0">
                            03
                          </span>
                          <span className="text-white/75">
                            If prompted, tap <strong className="text-white font-medium">Settings → Allow from this source</strong>, then tap <strong className="text-white font-medium">Install</strong>.
                          </span>
                        </li>
                      </ol>
                    </div>

                    {/* Option 2: Instant Chrome Web App Install (PWA) */}
                    <div className="pt-1 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-white/90">
                          Or Install Instant Offline Web App
                        </h3>
                        <span className="text-[12px] text-white/45">
                          No APK needed
                        </span>
                      </div>

                      {pwa.isInstallable ? (
                        <button
                          type="button"
                          onClick={handleAndroidPWAInstall}
                          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[14px] bg-white/[0.11] hover:bg-white/[0.16] border border-white/[0.18] text-white text-[14px] font-semibold transition-all active:scale-[0.985] cursor-pointer whitespace-nowrap"
                        >
                          <ExternalLink className="w-4 h-4 text-[#64B5FF]" />
                          <span>Install Instant App in 1 Tap</span>
                        </button>
                      ) : (
                        <p className="text-[13px] text-white/60 leading-relaxed">
                          In Chrome, tap the{' '}
                          <span className="text-white/90 font-medium">
                            ⋮ menu
                          </span>{' '}
                          in the top-right corner and select{' '}
                          <span className="text-white/90 font-medium">
                            Install app
                          </span>{' '}
                          or{' '}
                          <span className="text-white/90 font-medium">
                            Add to Home screen
                          </span>
                          .
                        </p>
                      )}

                      {pwaInstallFeedback && (
                        <p className="text-[12.5px] text-emerald-300">
                          {pwaInstallFeedback}
                        </p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Live Offline Readiness Progress Bar (when syncing or already cached) */}
              {(offlineState.isSyncing || offlineState.savedCount > 0) && (
                <div className="mt-5 pt-4 border-t border-white/[0.09] space-y-2">
                  <div className="flex items-center justify-between text-[12.5px] tabular-nums">
                    <span className="text-white/70">
                      {offlineState.isComplete
                        ? 'Offline scripture storage verified on this browser'
                        : offlineState.isSyncing
                          ? `Saving ${offlineState.currentBook || 'scriptures'} for offline reading...`
                          : 'Offline scripture storage'}
                    </span>
                    <span
                      className={
                        offlineState.isComplete
                          ? 'font-semibold text-emerald-300'
                          : 'font-semibold text-[#E4C765]'
                      }
                    >
                      {offlineState.savedCount}/{offlineState.totalCount} books
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        offlineState.isComplete
                          ? 'bg-emerald-400'
                          : 'bg-gradient-to-r from-[#0A84FF] to-[#E4C765]'
                      }`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Quiet Footer */}
        <footer className="mt-12 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3 text-[12.5px] text-white/45">
          <span>
            The Church of God (Truth, Justice, and Righteousness) ·{' '}
            cog-tjr-bible-app.online
          </span>
          <span>100% Private · Zero Ads · Full Offline Access</span>
        </footer>
      </div>
    </div>
  );
};

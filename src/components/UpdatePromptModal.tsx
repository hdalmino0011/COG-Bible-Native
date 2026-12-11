import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Download,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  X,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { BookChapters } from '../types';
import {
  ANDROID_APK_DOWNLOAD_URL,
  OFFICIAL_SITE_ORIGIN
} from '../data/appVersion';
import {
  RemoteVersionInfo,
  UpdateDownloadOutcome,
  UpdateDownloadProgress,
  acknowledgeStandaloneInstallBuild,
  applyUpdateAndRestart,
  downloadAppUpdate,
  triggerUninstallOldApp
} from '../utils/appUpdater';

interface UpdatePromptModalProps {
  isOpen: boolean;
  isIOS: boolean;
  currentVersion: string;
  latestVersion: string;
  remote: RemoteVersionInfo | null;
  isLegacyReinstallNotice?: boolean;
  loadSingleBook: (bookName: string) => Promise<BookChapters | null>;
  onDismiss: () => void;
}

type ModalPhase = 'prompt' | 'downloading' | 'ready' | 'error';

export const UpdatePromptModal: React.FC<UpdatePromptModalProps> = ({
  isOpen,
  isIOS,
  currentVersion,
  latestVersion,
  remote,
  isLegacyReinstallNotice = false,
  loadSingleBook,
  onDismiss
}) => {
  const [phase, setPhase] = useState<ModalPhase>('prompt');
  const [progress, setProgress] = useState<UpdateDownloadProgress>({
    percent: 0,
    statusText: ''
  });
  const [outcome, setOutcome] = useState<UpdateDownloadOutcome | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permissionHint, setPermissionHint] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  const handleStartDownload = async () => {
    setPhase('downloading');
    setErrorMsg(null);
    setPermissionHint(null);
    setProgress({ percent: 0, statusText: 'Preparing latest version...' });

    try {
      const result = await downloadAppUpdate(remote, loadSingleBook, (prog) => {
        setProgress(prog);
      });
      setOutcome(result);
      setPhase('ready');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not download the latest version. Please check your connection and try again.'
      );
      setPhase('error');
    }
  };

  const handleCopyOfficialSite = () => {
    const url = OFFICIAL_SITE_ORIGIN;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleUninstallOld = () => {
    const opened = triggerUninstallOldApp();
    if (!opened) {
      setPermissionHint(
        'Open your phone Settings → Apps → COG (T.J.R) Bible → Uninstall, then install the downloaded file from your Downloads folder.'
      );
    }
  };

  const handleInstallNow = () => {
    if (outcome?.mode === 'native-ota') {
      applyUpdateAndRestart('native-ota');
    } else if (outcome?.mode === 'native-apk') {
      applyUpdateAndRestart('native-apk', (msg) => {
        setPermissionHint(msg);
      });
    } else {
      acknowledgeStandaloneInstallBuild();
      applyUpdateAndRestart('pwa-reload');
    }
  };

  const handleDismiss = () => {
    if (isLegacyReinstallNotice && phase === 'ready') {
      acknowledgeStandaloneInstallBuild();
    }
    onDismiss();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.22 }}
            className="w-full max-w-md rounded-3xl bg-[#0D1E3A] border border-white/15 shadow-2xl overflow-hidden text-white"
          >
            {/* Header */}
            <div className="px-5 pt-5 pb-3.5 border-b border-white/10 flex items-start justify-between gap-3 bg-gradient-to-b from-[#16305A]/80 to-transparent">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#C9A227]/20 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5 text-[#E4C765]" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="update-modal-title"
                    className="font-serif text-base sm:text-lg font-bold text-white leading-tight"
                  >
                    New Version Required
                  </h2>
                  <p className="text-xs text-[#E4C765] font-mono mt-0.5 tabular-nums">
                    {isLegacyReinstallNotice
                      ? `Latest: v${latestVersion}`
                      : `v${currentVersion} → v${latestVersion}`}
                  </p>
                </div>
              </div>

              {phase !== 'downloading' && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Close update notice"
                  className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto">
              {/* PROMPT PHASE */}
              {phase === 'prompt' && (
                <>
                  <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-400/30 space-y-1.5">
                    <p className="text-xs sm:text-sm font-semibold text-amber-200">
                      Please download the latest version, uninstall the old app, and install it again.
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {remote?.notes ||
                        'This update fixes full-screen mobile display spacing on iPhone & Android, improves Software Updates, and delivers exact-time Daily Bible Verse notifications.'}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2 text-xs text-slate-200 leading-relaxed">
                    <p className="font-bold text-white uppercase tracking-wider text-[10px] text-[#E4C765]">
                      How to update cleanly ({isNativeAndroid ? 'Android' : isIOS ? 'iPhone' : 'Mobile'})
                    </p>
                    {isNativeAndroid ? (
                      <ol className="list-decimal pl-4 space-y-1.5 text-slate-200">
                        <li>
                          Tap <strong className="text-white">Download Latest Version</strong> below (the APK will be saved safely in your phone&rsquo;s <strong className="text-white">Downloads</strong> folder).
                        </li>
                        <li>
                          Tap <strong className="text-white">Uninstall Old App</strong> once downloaded.
                        </li>
                        <li>
                          Open your <strong className="text-white">Downloads</strong> folder and tap <strong className="text-white">COG-TJR-Bible-Latest.apk</strong> to install the fresh version.
                        </li>
                      </ol>
                    ) : (
                      <ol className="list-decimal pl-4 space-y-1.5 text-slate-200">
                        <li>
                          Tap <strong className="text-white">Download Latest Version</strong> below to refresh all offline Bible files.
                        </li>
                        <li>
                          Press &amp; hold the old <strong className="text-white">COG Bible</strong> icon on your Home Screen and tap <strong className="text-white">Remove App</strong> (uninstall).
                        </li>
                        <li>
                          Open <strong className="text-white">Safari</strong>, go to <strong className="text-[#E4C765]">cog-tjr-bible-app.online</strong>, and tap <strong className="text-white">Share → Add to Home Screen</strong> to install again.
                        </li>
                      </ol>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleStartDownload}
                      className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[#C9A227] hover:bg-[#D8B238] text-[#091529] font-bold text-sm shadow-lg transition-all active:scale-[0.99] cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Latest Version (v{latestVersion})</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDismiss}
                      className="w-full py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      Remind Me Later
                    </button>
                  </div>
                </>
              )}

              {/* DOWNLOADING PHASE */}
              {phase === 'downloading' && (
                <div className="space-y-4 py-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">
                      {progress.statusText || 'Downloading latest version...'}
                    </span>
                    <span className="font-mono font-bold text-[#E4C765] tabular-nums">
                      {progress.percent}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#2C548F] via-[#C9A227] to-[#E4C765] transition-all duration-200"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-300 text-center">
                    Please keep the app open until the download reaches 100%.
                  </p>
                </div>
              )}

              {/* READY PHASE — UNINSTALL & INSTALL AGAIN */}
              {phase === 'ready' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">
                        Latest Version Downloaded (v{latestVersion})
                      </p>
                      <p className="text-xs text-slate-200 leading-relaxed">
                        {outcome?.mode === 'native-apk'
                          ? outcome.savedToDownloads
                            ? `Saved "${outcome.fileName || 'COG-TJR-Bible-Latest.apk'}" in your Downloads folder so it stays safe when you uninstall the old app.`
                            : 'The latest Android APK is downloaded and ready to install.'
                          : 'Latest app files are ready. Now remove the old Home Screen icon and install fresh from Safari so all display fixes apply cleanly.'}
                      </p>
                    </div>
                  </div>

                  {permissionHint && (
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200 leading-relaxed">
                      {permissionHint}
                    </div>
                  )}

                  {outcome?.mode === 'native-apk' ? (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleUninstallOld}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow-md transition-all active:scale-[0.99] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Step 1: Uninstall Old App</span>
                      </button>

                      <p className="text-[11px] text-slate-300 text-center leading-relaxed px-1">
                        After uninstalling, open your phone&rsquo;s <strong className="text-white">Downloads</strong> folder and tap <strong className="text-[#E4C765]">{outcome.fileName || 'COG-TJR-Bible-Latest.apk'}</strong> to install again.
                      </p>

                      <button
                        type="button"
                        onClick={handleInstallNow}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-md transition-all active:scale-[0.99] cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Or Install Update Directly Now</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2 text-xs text-slate-200 leading-relaxed">
                        <p className="font-bold text-[#E4C765]">
                          Uninstall &amp; Reinstall on {isIOS ? 'iPhone' : 'Your Phone'}:
                        </p>
                        <ol className="list-decimal pl-4 space-y-1.5">
                          <li>
                            Press &amp; hold the old <strong className="text-white">COG Bible</strong> icon on your Home Screen → tap <strong className="text-white">Remove App</strong>.
                          </li>
                          <li>
                            Open <strong className="text-white">{isIOS ? 'Safari' : 'Chrome'}</strong> and go to <strong className="text-[#E4C765]">cog-tjr-bible-app.online</strong>.
                          </li>
                          <li>
                            Tap <strong className="text-white">{isIOS ? 'Share → Add to Home Screen' : 'Install App'}</strong> to install v{latestVersion} cleanly.
                          </li>
                        </ol>
                      </div>

                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={handleCopyOfficialSite}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#C9A227] hover:bg-[#D8B238] text-[#091529] font-bold text-sm shadow-md transition-all active:scale-[0.99] cursor-pointer"
                        >
                          {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>
                            {copiedUrl ? 'Copied cog-tjr-bible-app.online!' : 'Copy Official Site Link'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleInstallNow}
                          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs sm:text-sm transition-all cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Restart App Now</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ERROR PHASE */}
              {phase === 'error' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {errorMsg || 'Unable to download the update right now.'}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleStartDownload}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#C9A227] text-[#091529] font-bold text-sm cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Try Downloading Again</span>
                    </button>

                    <a
                      href={isNativeAndroid ? remote?.apkUrl || ANDROID_APK_DOWNLOAD_URL : OFFICIAL_SITE_ORIGIN}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-white/10 border border-white/15 text-white font-semibold text-xs cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Download via Browser Instead</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

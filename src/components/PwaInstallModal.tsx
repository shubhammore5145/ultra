import { useState } from 'react';
import { Download, Smartphone, Share, MoreVertical, PlusSquare, CheckCircle2, X, ExternalLink } from 'lucide-react';
import { Button } from './ui/button';
import { usePwaInstall } from '../lib/pwaInstall';

interface PwaInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PwaInstallModal({ isOpen, onClose }: PwaInstallModalProps) {
  const { canNativePrompt, isInstalled, isIOS, isInAppBrowser, promptInstall } = usePwaInstall();
  const [installing, setInstalling] = useState(false);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    setInstalling(true);
    const result = await promptInstall();
    setInstalling(false);
    if (result === 'accepted') {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div
        className="bg-card text-card-foreground border border-border rounded-t-3xl sm:rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#0C831F] to-emerald-700 p-5 text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Smartphone className="h-6 w-6 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-black leading-tight">Install MartGPT App</h3>
              <p className="text-xs text-emerald-100 mt-0.5">
                Use full POS, camera scanner &amp; offline billing from your phone home screen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isInstalled ? (
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-4 flex items-center gap-3 text-emerald-700 dark:text-emerald-300 text-sm font-bold">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>MartGPT is already installed on your phone!</span>
            </div>
          ) : canNativePrompt ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-3.5 text-xs text-foreground space-y-1.5">
                <p className="font-bold text-emerald-700 dark:text-emerald-300">Ready for 1-Tap Phone Installation:</p>
                <ul className="space-y-1 text-muted-foreground list-disc pl-4">
                  <li>Full-screen mobile app icon on your home screen</li>
                  <li>Works offline for cash/UPI/udhar billing</li>
                  <li>Rear camera barcode &amp; handwritten parchi scanner</li>
                </ul>
              </div>
              <Button
                type="button"
                onClick={handleInstallClick}
                disabled={installing}
                className="w-full h-12 rounded-2xl bg-[#0C831F] hover:bg-emerald-700 text-white font-black text-base shadow-lg cursor-pointer"
              >
                <Download className="h-5 w-5 mr-2" />
                {installing ? 'Opening Installer...' : 'Install App on Phone Now'}
              </Button>
            </div>
          ) : isInAppBrowser ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-xs space-y-2">
                <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <ExternalLink className="h-4 w-4" /> Open in Chrome or Safari First
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  You opened this link inside an in-app browser (like WhatsApp or Instagram). Tap the top menu{' '}
                  <strong className="text-foreground">⋮</strong> and choose{' '}
                  <strong className="text-foreground">&quot;Open in Chrome&quot;</strong> (Android) or{' '}
                  <strong className="text-foreground">&quot;Open in Safari&quot;</strong> (iPhone) to install the app.
                </p>
              </div>
            </div>
          ) : isIOS ? (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">iPhone / iPad Safari Steps</p>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-muted/50 border border-border">
                  <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground font-black flex items-center justify-center shrink-0">1</span>
                  <div>
                    <p className="font-bold text-foreground flex items-center gap-1.5">
                      Tap the Share icon <Share className="h-3.5 w-3.5 text-primary" />
                    </p>
                    <p className="text-muted-foreground mt-0.5">Look at the bottom bar of Safari on your iPhone.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-muted/50 border border-border">
                  <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground font-black flex items-center justify-center shrink-0">2</span>
                  <div>
                    <p className="font-bold text-foreground flex items-center gap-1.5">
                      Tap &quot;Add to Home Screen&quot; <PlusSquare className="h-3.5 w-3.5 text-primary" />
                    </p>
                    <p className="text-muted-foreground mt-0.5">Scroll down in the Share menu, tap Add, and launch MartGPT like a native iOS app.</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Android Chrome Install Steps</p>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-muted/50 border border-border">
                  <span className="h-6 w-6 rounded-full bg-[#0C831F] text-white font-black flex items-center justify-center shrink-0">1</span>
                  <div>
                    <p className="font-bold text-foreground flex items-center gap-1.5">
                      Tap Chrome Menu <MoreVertical className="h-3.5 w-3.5 text-foreground" /> (top-right)
                    </p>
                    <p className="text-muted-foreground mt-0.5">Make sure you are using Google Chrome or Edge browser.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-muted/50 border border-border">
                  <span className="h-6 w-6 rounded-full bg-[#0C831F] text-white font-black flex items-center justify-center shrink-0">2</span>
                  <div>
                    <p className="font-bold text-foreground">Tap &quot;Install app&quot; or &quot;Add to Home screen&quot;</p>
                    <p className="text-muted-foreground mt-0.5">MartGPT installs directly onto your Android phone with offline POS &amp; camera scanner support.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <Button type="button" variant="outline" onClick={onClose} className="w-full rounded-xl font-semibold">
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

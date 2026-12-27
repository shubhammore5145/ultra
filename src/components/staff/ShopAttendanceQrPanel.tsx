import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode,
  MapPin,
  RefreshCw,
  Printer,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  Navigation
} from 'lucide-react';
import { api } from '../../lib/api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  SHOP_ATTENDANCE_RADIUS_METERS,
  parseLatLngFromText,
  requestCurrentGpsPosition
} from '../../lib/attendanceGeo';
import type { ShopAttendanceConfig } from '../../types';

interface ShopAttendanceQrPanelProps {
  shopName?: string;
  onConfigUpdated?: (cfg: ShopAttendanceConfig) => void;
}

export function ShopAttendanceQrPanel({ shopName, onConfigUpdated }: ShopAttendanceQrPanelProps) {
  const [config, setConfig] = useState<(ShopAttendanceConfig & { qrPayload?: string | null }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [addressLabel, setAddressLabel] = useState('');
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const qrSvgWrapRef = useRef<HTMLDivElement>(null);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await api.staffAttendance.getConfig();
      setConfig(res);
      if (res?.latitude !== null && res?.latitude !== undefined) {
        setLatInput(String(res.latitude));
      }
      if (res?.longitude !== null && res?.longitude !== undefined) {
        setLngInput(String(res.longitude));
      }
      setAddressLabel(res?.addressLabel || '');
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load shop QR config.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleCaptureGps = async () => {
    setLocating(true);
    setBanner(null);
    try {
      const fix = await requestCurrentGpsPosition(15000);
      setLatInput(String(fix.latitude));
      setLngInput(String(fix.longitude));
      setGpsAccuracy(fix.accuracy);
      if (fix.accuracy !== null && fix.accuracy > 150) {
        const km = (fix.accuracy / 1000).toFixed(1);
        setBanner({
          type: 'error',
          text: `Warning: This device gave rough Wi-Fi/ISP location (±${fix.accuracy}m ≈ ${km} km), NOT true phone GPS! On a PC/laptop, do NOT rely on browser GPS for a 50m fence. Either open this page on your Mobile Phone inside your shop, or copy your exact shop pin from Google Maps and paste below.`
        });
      } else {
        setBanner({
          type: 'success',
          text: `Shop GPS captured (${fix.latitude}, ${fix.longitude})${fix.accuracy !== null ? ` • Accuracy ±${fix.accuracy}m` : ''}. Now click Save & Generate QR.`
        });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not detect GPS location.' });
    } finally {
      setLocating(false);
    }
  };

  const handleApplyPastedLocation = () => {
    const parsed = parseLatLngFromText(pasteInput);
    if (!parsed) {
      setBanner({
        type: 'error',
        text: 'Could not read coordinates. Paste Google Maps link or numbers like "19.0760, 72.8777".'
      });
      return;
    }
    setLatInput(String(parsed.lat));
    setLngInput(String(parsed.lng));
    setGpsAccuracy(null);
    setPasteInput('');
    setBanner({
      type: 'success',
      text: `Parsed coordinates: ${parsed.lat}, ${parsed.lng}. Click Save & Generate QR to lock location.`
    });
  };

  const saveAttendanceSetup = async (regenerateQr: boolean) => {
    if (gpsAccuracy !== null && gpsAccuracy > 200) {
      const proceedWithCoarse = window.confirm(
        `Warning: Your current coordinates came from a coarse PC/IP signal (±${gpsAccuracy}m), which can be several kilometers away from your shop!\n\nFor a 50m range, it is strongly recommended to paste your exact Google Maps pin or capture GPS from your mobile phone.\n\nSave anyway?`
      );
      if (!proceedWithCoarse) return;
    }

    if (regenerateQr && config?.hasQr) {
      const confirmed = window.confirm(
        'Generate a new Shop Attendance QR? Any previously printed QR poster will stop working immediately.'
      );
      if (!confirmed) return;
    }

    const latNum = Number(latInput);
    const lngNum = Number(lngInput);
    if (
      !latInput.trim() ||
      !lngInput.trim() ||
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      setBanner({
        type: 'error',
        text: 'Please set valid Shop GPS Location (Capture Current GPS or enter Latitude & Longitude) before generating QR.'
      });
      return;
    }

    setSaving(true);
    setBanner(null);
    try {
      const res = await api.staffAttendance.saveConfig({
        latitude: latNum,
        longitude: lngNum,
        radiusMeters: SHOP_ATTENDANCE_RADIUS_METERS,
        addressLabel: addressLabel.trim(),
        regenerateQr
      });
      setConfig(res);
      onConfigUpdated?.(res);
      setBanner({
        type: 'success',
        text: regenerateQr || !config?.hasQr
          ? `Single Shop QR Generated & 50m GPS Lock Active (${latNum.toFixed(5)}, ${lngNum.toFixed(5)})!`
          : `Shop Attendance Location updated (${latNum.toFixed(5)}, ${lngNum.toFixed(5)}) • Range: 50m`
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to save attendance QR configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadQrPng = () => {
    const svgEl = qrSvgWrapRef.current?.querySelector('svg');
    if (!svgEl) return;

    const svgData = new XMLSerializer().serializeToString(svgEl);
    const img = new Image();
    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 840;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#111827';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(config?.shopName || shopName || 'Store Attendance', 360, 56);

      ctx.fillStyle = '#059669';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('STAFF ATTENDANCE QR • 50m GPS LOCKED', 360, 92);

      ctx.drawImage(img, 110, 125, 500, 500);

      ctx.fillStyle = '#374151';
      ctx.font = '18px sans-serif';
      ctx.fillText('Scan inside shop using Staff Login on MartGPT App', 360, 680);

      if (addressLabel) {
        ctx.fillStyle = '#6b7280';
        ctx.font = '16px sans-serif';
        ctx.fillText(addressLabel.slice(0, 48), 360, 718);
      }

      const link = document.createElement('a');
      link.download = `Shop_Attendance_QR_${(config?.shopName || 'Store').replace(/[^a-zA-Z0-9]/g, '_')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handlePrintPoster = () => {
    const svgEl = qrSvgWrapRef.current?.querySelector('svg');
    if (!svgEl) return;
    const svgMarkup = svgEl.outerHTML;
    const printWin = window.open('', '', 'width=520,height=720');
    if (!printWin) return;

    printWin.document.write(`
      <html>
        <head>
          <title>Shop Attendance QR - ${config?.shopName || shopName || 'Store'}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 28px; text-align: center; color: #111; }
            .card { border: 3px solid #111827; border-radius: 20px; padding: 28px 20px; max-width: 380px; margin: 0 auto; }
            .badge { display: inline-block; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; padding: 6px 14px; border-radius: 999px; font-weight: 800; font-size: 12px; margin-bottom: 14px; }
            .qr-box { margin: 14px auto; display: inline-block; padding: 14px; border: 2px dashed #d1d5db; border-radius: 16px; background: #fff; }
            .qr-box svg { width: 240px; height: 240px; display: block; }
            h1 { margin: 0 0 6px; font-size: 22px; }
            p { margin: 6px 0; font-size: 13px; color: #4b5563; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="badge">STAFF ATTENDANCE QR • 50m GPS ZONE</div>
            <h1>${config?.shopName || shopName || 'Our Store'}</h1>
            <p>${addressLabel || 'Scan at shop counter to mark daily attendance'}</p>
            <div class="qr-box">${svgMarkup}</div>
            <p><strong>Instructions for Staff:</strong></p>
            <p>1. Open MartGPT App on your phone<br/>2. Go to Attendance &amp; turn ON Live GPS<br/>3. Scan this single shop QR within 50m</p>
          </div>
          <script>
            window.onload = function() { window.print(); window.close(); };
          </script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const hasValidCoords =
    Boolean(latInput.trim() && lngInput.trim()) &&
    Number.isFinite(Number(latInput)) &&
    Number.isFinite(Number(lngInput));

  return (
    <div className="rounded-2xl border-2 border-primary/25 bg-gradient-to-br from-primary/5 via-card to-emerald-500/5 p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3">
        <div>
          <h3 className="font-bold text-base text-foreground flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            Single Shop Attendance QR &amp; 50m Live Location Lock
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-extrabold uppercase">
              Admin Only
            </span>
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Only <strong>one shop QR code</strong> exists for your entire store. Staff must be physically within{' '}
            <strong>{SHOP_ATTENDANCE_RADIUS_METERS}m</strong> of your saved shop GPS location to mark attendance.
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold shrink-0 self-start sm:self-auto">
          <ShieldCheck className="h-4 w-4" />
          Strict Range: {config?.radiusMeters || SHOP_ATTENDANCE_RADIUS_METERS}m
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-start justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{banner.text}</span>
          </div>
          {banner.type === 'error' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadConfig}
              disabled={loading}
              className="h-7 text-[11px] shrink-0 bg-background"
            >
              <RefreshCw className="h-3 w-3 mr-1" /> Retry
            </Button>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" /> Loading Shop QR &amp; Location settings...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Shop GPS Location Setup */}
          <div className="lg:col-span-7 space-y-3 bg-card/80 border rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-rose-500" />
                Step 1: Set Shop Attendance GPS Location (50m Range)
              </Label>
              <Button
                type="button"
                size="sm"
                onClick={handleCaptureGps}
                disabled={locating}
                className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {locating ? (
                  <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Detecting GPS...</>
                ) : (
                  <><Navigation className="h-3.5 w-3.5 mr-1.5" /> Use Current Shop GPS Location</>
                )}
              </Button>
            </div>

            {gpsAccuracy !== null && (
              <p
                className={`text-[11px] font-semibold ${
                  gpsAccuracy <= 50
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : gpsAccuracy <= 150
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {gpsAccuracy <= 50
                  ? `Live GPS Accuracy: ±${gpsAccuracy}m (High Precision Phone GPS ✅)`
                  : gpsAccuracy <= 150
                    ? `Live GPS Accuracy: ±${gpsAccuracy}m (Moderate — stand near shop door for tighter lock)`
                    : `Inaccurate Device Location: ±${gpsAccuracy}m (${(gpsAccuracy / 1000).toFixed(1)} km — PC/ISP location!). Use mobile phone GPS at the shop OR paste your exact Google Maps pin below.`}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <Label>Latitude *</Label>
                <Input
                  type="number"
                  step="any"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="e.g. 19.076090"
                  className="font-mono h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>Longitude *</Label>
                <Input
                  type="number"
                  step="any"
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  placeholder="e.g. 72.877426"
                  className="font-mono h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <Label>Shop Spot Label (Optional)</Label>
                <Input
                  value={addressLabel}
                  onChange={(e) => setAddressLabel(e.target.value)}
                  placeholder="e.g. Billing Counter / Main Gate"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>Or Paste Google Maps Link / Coords</Label>
                <div className="flex gap-1.5">
                  <Input
                    value={pasteInput}
                    onChange={(e) => setPasteInput(e.target.value)}
                    placeholder="Paste Maps URL or lat, lng"
                    className="h-9 text-xs"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={handleApplyPastedLocation} className="h-9 text-xs shrink-0">
                    Parse
                  </Button>
                </div>
              </div>
            </div>

            {hasValidCoords && (
              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                <span>
                  Allowed Radius: <strong className="text-foreground">50 Meters</strong> around pinned shop coordinates
                </span>
                <a
                  href={`https://www.google.com/maps?q=${Number(latInput)},${Number(lngInput)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline font-semibold inline-flex items-center gap-1"
                >
                  Check Pin on Google Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t">
              <Button
                type="button"
                size="sm"
                disabled={saving || !hasValidCoords}
                onClick={() => saveAttendanceSetup(!config?.hasQr)}
                className="text-xs font-bold bg-primary hover:bg-primary/90"
              >
                {saving ? (
                  <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Saving...</>
                ) : config?.hasQr ? (
                  <><MapPin className="h-3.5 w-3.5 mr-1.5" /> Save Location (Keep Same Shop QR)</>
                ) : (
                  <><QrCode className="h-3.5 w-3.5 mr-1.5" /> Generate Single Shop QR &amp; Save Location</>
                )}
              </Button>

              {config?.hasQr && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={saving || !hasValidCoords}
                  onClick={() => saveAttendanceSetup(true)}
                  className="text-xs font-semibold text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Regenerate Shop QR
                </Button>
              )}
            </div>
          </div>

          {/* Right: Single Active Shop QR Display */}
          <div className="lg:col-span-5 bg-card border rounded-xl p-4 flex flex-col items-center text-center space-y-3">
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Step 2: Shop Attendance QR
              </span>
              {config?.isConfigured ? (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold">
                  ● Active (1 Shop QR)
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-bold">
                  Not Generated Yet
                </span>
              )}
            </div>

            {config?.qrPayload ? (
              <>
                <div
                  ref={qrSvgWrapRef}
                  className="p-4 bg-white rounded-2xl border-2 border-slate-200 shadow-sm inline-flex items-center justify-center"
                >
                  <QRCodeSVG
                    value={config.qrPayload}
                    size={176}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-foreground">
                    {config.shopName || shopName || 'Store'} • Attendance QR
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Staff can only scan this QR when inside <strong>50m</strong> of your shop location.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
                  <Button type="button" size="sm" variant="outline" onClick={handlePrintPoster} className="text-xs h-8 font-semibold">
                    <Printer className="h-3.5 w-3.5 mr-1.5" /> Print Poster
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={handleDownloadQrPng} className="text-xs h-8 font-semibold">
                    <Download className="h-3.5 w-3.5 mr-1.5" /> Download PNG
                  </Button>
                </div>
              </>
            ) : (
              <div className="py-8 px-4 border border-dashed rounded-xl w-full space-y-2 text-muted-foreground">
                <QrCode className="h-10 w-10 mx-auto opacity-30" />
                <p className="text-xs font-semibold text-foreground">No Attendance QR Generated Yet</p>
                <p className="text-[11px]">
                  Capture your Shop GPS Location on the left and click <strong>"Generate Single Shop QR"</strong>.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

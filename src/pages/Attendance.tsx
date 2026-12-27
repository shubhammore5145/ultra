import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  MapPin,
  Navigation,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  Calendar,
  Clock,
  ShieldCheck,
  RefreshCw,
  Users
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { CameraScanner } from '../components/CameraScanner';
import { ShopAttendanceQrPanel } from '../components/staff/ShopAttendanceQrPanel';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  SHOP_ATTENDANCE_RADIUS_METERS,
  calculateDistanceMeters,
  formatGeolocationError,
  formatIstTime,
  formatTime24To12,
  formatWorkDuration,
  getIstDateKey,
  requestCurrentGpsPosition,
  type GpsFix
} from '../lib/attendanceGeo';
import type { ShopAttendanceConfig, StaffAttendance } from '../types';

export default function Attendance() {
  const { userData, shopData } = useAuth();
  const isAdmin = userData?.role === 'admin';

  const [config, setConfig] = useState<ShopAttendanceConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [configError, setConfigError] = useState('');

  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [gpsError, setGpsError] = useState<string>('');
  const [gpsRefreshing, setGpsRefreshing] = useState(false);

  const [showScanner, setShowScanner] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInBanner, setCheckInBanner] = useState<{
    type: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => getIstDateKey().slice(0, 7));
  const [myAttendance, setMyAttendance] = useState<StaffAttendance[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const todayIst = getIstDateKey();

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    setConfigError('');
    try {
      const res = await api.staffAttendance.getConfig();
      setConfig(res);
    } catch (err: any) {
      console.error('Failed to load attendance config:', err);
      setConfigError(err?.message || 'Unable to connect to backend server.');
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  const loadMyAttendance = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const rows = await api.staffAttendance.list({ month: selectedMonth, mine: true });
      setMyAttendance(Array.isArray(rows) ? rows : []);
    } catch (err) {
      console.error('Failed to load attendance history:', err);
      setMyAttendance([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig, shopData?.shopId]);

  useEffect(() => {
    loadMyAttendance();
  }, [loadMyAttendance, shopData?.shopId]);

  // Live GPS tracking while on Attendance page (fast initial fix + continuous watch)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Live GPS Geolocation is not supported on this device/browser.');
      return;
    }

    let cancelled = false;
    let hasFix = false;
    setGpsRefreshing(true);

    requestCurrentGpsPosition(10000)
      .then((fix) => {
        if (cancelled) return;
        hasFix = true;
        setGpsFix(fix);
        setGpsError('');
        setGpsRefreshing(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (!hasFix) {
          setGpsError(err?.message || 'Unable to read live GPS location.');
        }
        setGpsRefreshing(false);
      });

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        hasFix = true;
        setGpsFix({
          latitude: Number(pos.coords.latitude.toFixed(7)),
          longitude: Number(pos.coords.longitude.toFixed(7)),
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          timestamp: pos.timestamp || Date.now()
        });
        setGpsError('');
        setGpsRefreshing(false);
      },
      (err) => {
        if (cancelled) return;
        // Ignore transient timeouts if we already have an active GPS fix
        if (err?.code === 3 && hasFix) {
          setGpsRefreshing(false);
          return;
        }
        setGpsError(formatGeolocationError(err));
        setGpsRefreshing(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 25000,
        maximumAge: 10000
      }
    );

    return () => {
      cancelled = true;
      try {
        navigator.geolocation.clearWatch(watchId);
      } catch {}
    };
  }, []);

  const handleRefreshGps = async () => {
    setGpsRefreshing(true);
    setGpsError('');
    try {
      const fix = await requestCurrentGpsPosition(15000);
      setGpsFix(fix);
    } catch (err: any) {
      setGpsError(err?.message || 'Unable to read live GPS location.');
    } finally {
      setGpsRefreshing(false);
    }
  };

  const allowedRadius = config?.radiusMeters || SHOP_ATTENDANCE_RADIUS_METERS;

  const liveDistanceMeters = useMemo(() => {
    if (
      !gpsFix ||
      !config?.hasLocation ||
      config.latitude === null ||
      config.latitude === undefined ||
      config.longitude === null ||
      config.longitude === undefined
    ) {
      return null;
    }
    return Math.round(
      calculateDistanceMeters(
        Number(config.latitude),
        Number(config.longitude),
        gpsFix.latitude,
        gpsFix.longitude
      )
    );
  }, [gpsFix, config]);

  const isInsideRange = liveDistanceMeters !== null && liveDistanceMeters <= allowedRadius;
  const canOpenQrScanner = Boolean(config?.isConfigured && gpsFix && !gpsError && isInsideRange && !checkingIn);

  const todayRecord = useMemo(
    () => myAttendance.find((r) => r.date === todayIst) || null,
    [myAttendance, todayIst]
  );

  const monthStats = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let absent = 0;
    let qrVerified = 0;

    myAttendance.forEach((rec) => {
      if (rec.status === 'present' || rec.status === 'paid_leave') present += 1;
      else if (rec.status === 'half_day') halfDay += 1;
      else if (rec.status === 'absent') absent += 1;
      if (rec.method === 'qr_gps') qrVerified += 1;
    });

    return { present, halfDay, absent, qrVerified };
  }, [myAttendance]);

  const handleQrScanned = async (rawQr: string) => {
    setShowScanner(false);
    setCheckingIn(true);
    setCheckInBanner(null);

    try {
      // Capture a fresh live GPS reading right at scan time
      let liveFix = gpsFix;
      try {
        liveFix = await requestCurrentGpsPosition(12000);
        setGpsFix(liveFix);
        setGpsError('');
      } catch (freshErr: any) {
        if (!liveFix) {
          throw freshErr;
        }
      }

      if (!liveFix) {
        throw new Error('Live GPS location is required to mark attendance.');
      }

      const res = await api.staffAttendance.qrCheckin({
        qrCode: rawQr,
        latitude: liveFix.latitude,
        longitude: liveFix.longitude,
        accuracy: liveFix.accuracy
      });

      setCheckInBanner({
        type: 'success',
        title: res.adminTestVerified
          ? 'Admin Verification Successful ✅'
          : res.action === 'check_out'
            ? 'Checked OUT Successfully! ✅'
            : res.action === 'completed'
              ? 'Today Shift Completed ✅'
              : res.action === 'cooldown'
                ? 'Already Checked IN Recently'
                : 'Checked IN Successfully! ✅',
        message: res.message || `Verified within ${allowedRadius}m of shop location.`
      });

      await loadMyAttendance();
    } catch (err: any) {
      setCheckInBanner({
        type: 'error',
        title: err?.data?.code === 'OUT_OF_RANGE' ? 'Outside 50m Shop Range 🚫' : 'Attendance Failed',
        message: err?.message || 'Could not verify attendance QR and live location.'
      });
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <QrCode className="h-6 w-6 text-emerald-500" />
            QR Staff Attendance (50m Live GPS)
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Scan your shop&apos;s single attendance QR code while physically present within {allowedRadius} meters of the store.
          </p>
        </div>

        {isAdmin && (
          <Link to="/staff">
            <Button variant="outline" size="sm" className="text-xs font-bold">
              <Users className="h-3.5 w-3.5 mr-1.5" /> Open Staff &amp; Salary Management
            </Button>
          </Link>
        )}
      </div>

      {/* Admin-Only Single Shop QR & GPS Setup */}
      {isAdmin && (
        <ShopAttendanceQrPanel
          shopName={shopData?.name}
          onConfigUpdated={(updated) => setConfig(updated)}
        />
      )}

      {/* Check-in Result Banner */}
      {checkInBanner && (
        <div
          className={`p-4 rounded-2xl border-2 flex items-start gap-3 shadow-xs animate-in fade-in duration-200 ${
            checkInBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          {checkInBanner.type === 'success' ? (
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <h3 className="font-bold text-sm">{checkInBanner.title}</h3>
            <p className="text-xs">{checkInBanner.message}</p>
          </div>
        </div>
      )}

      {/* Staff QR Check-In & Live Location Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Live GPS & QR Action */}
        <div className="lg:col-span-7 rounded-2xl border bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base text-foreground flex items-center gap-2">
                <Navigation className="h-4 w-4 text-primary" />
                Live Shop Location Check
              </h2>
              <p className="text-xs text-muted-foreground">
                Staff: <strong className="text-foreground">{userData?.displayName || userData?.email}</strong> • Date: <strong className="font-mono text-foreground">{todayIst}</strong>
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefreshGps}
              disabled={gpsRefreshing}
              className="h-8 text-xs font-semibold"
            >
              {gpsRefreshing ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> GPS...</>
              ) : (
                <><RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh GPS</>
              )}
            </Button>
          </div>

          {loadingConfig ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" /> Checking shop attendance settings...
            </div>
          ) : configError ? (
            <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-rose-600" />
                <div>
                  <p className="font-bold">Could not load shop attendance settings</p>
                  <p className="mt-0.5">{configError}</p>
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={loadConfig} className="shrink-0 h-8 text-xs bg-background">
                <RefreshCw className="h-3.5 w-3.5 mr-1" /> Retry
              </Button>
            </div>
          ) : !config?.isConfigured ? (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
              <div className="space-y-1">
                <p className="font-bold">Shop QR &amp; Location Not Configured Yet</p>
                <p>
                  Ask the Shop Admin to open <strong>Staff &amp; Salary → Daily Attendance</strong>, capture the Shop GPS location, and generate the Single Shop QR code.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Live Distance Card */}
              <div
                className={`p-4 rounded-xl border-2 space-y-2 ${
                  gpsError
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
                    : !gpsFix
                      ? 'bg-muted/40 border-border text-muted-foreground'
                      : isInsideRange
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <MapPin className="h-4 w-4 shrink-0" />
                    {gpsError ? (
                      <span>Live GPS Location Required</span>
                    ) : !gpsFix ? (
                      <span>Getting Live GPS Location...</span>
                    ) : isInsideRange ? (
                      <span>Inside Shop Range ({liveDistanceMeters}m away) ✅</span>
                    ) : (
                      <span>Outside Shop Range ({liveDistanceMeters}m away) 🚫</span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-background/80 border">
                    Max Limit: {allowedRadius}m
                  </span>
                </div>

                {gpsError ? (
                  <p className="text-xs font-medium">{gpsError}</p>
                ) : !gpsFix ? (
                  <p className="text-xs">Allow browser/phone Location permission and keep GPS turned ON.</p>
                ) : isInsideRange ? (
                  <p className="text-xs">
                    Live GPS verified near <strong>{config.addressLabel || config.shopName}</strong> (Accuracy: ±{gpsFix.accuracy ?? '—'}m). You can scan the Shop QR now.
                  </p>
                ) : (
                  <div className="text-xs font-semibold space-y-1">
                    <p>
                      You are <strong>{liveDistanceMeters}m</strong> away from the shop ({config.addressLabel || config.shopName}). Come within <strong>{allowedRadius}m</strong> of the shop — attendance cannot be marked outside range.
                    </p>
                    {gpsFix.accuracy !== null && gpsFix.accuracy > 150 && (
                      <p className="text-[11px] font-medium opacity-90">
                        Device GPS accuracy is ±{gpsFix.accuracy}m ({(gpsFix.accuracy / 1000).toFixed(1)} km) — desktop/Wi-Fi location is rough. Scan attendance from a Mobile Phone with High-Accuracy GPS ON.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Assigned Shift Info for Staff */}
              {(config as any)?.myShiftStart && (config as any)?.myShiftEnd && (
                <div className="px-3 py-2 rounded-xl bg-muted/40 border text-xs flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-semibold">Your Assigned Shift:</span>
                  <span className="font-mono font-bold text-foreground">
                    {formatTime24To12((config as any).myShiftStart)} – {formatTime24To12((config as any).myShiftEnd)}
                  </span>
                </div>
              )}

              {/* Today Shift Status (IN / OUT / Hours) + Scan QR CTA */}
              {todayRecord?.checkInTime && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase">Check-In</p>
                    <p className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-300">
                      {formatIstTime(todayRecord.checkInTime)}
                    </p>
                    {Number(todayRecord.earlyOvertimeMinutes || 0) > 0 && (
                      <p className="text-[10px] font-bold text-blue-600 dark:text-blue-300 mt-0.5">
                        +{formatWorkDuration(todayRecord.earlyOvertimeMinutes)} Early OT
                      </p>
                    )}
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase">Check-Out</p>
                    <p className="text-sm font-mono font-black text-rose-700 dark:text-rose-300">
                      {todayRecord.checkOutTime ? formatIstTime(todayRecord.checkOutTime) : 'Pending'}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-center">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase">Total Time</p>
                    <p className="text-sm font-mono font-black text-blue-700 dark:text-blue-300">
                      {todayRecord.workMinutes !== undefined ? formatWorkDuration(todayRecord.workMinutes) : 'On Duty'}
                    </p>
                    {Number(todayRecord.overtimeMinutes || 0) > 0 && (
                      <p className="text-[10px] font-bold text-blue-600 dark:text-blue-300 mt-0.5">
                        OT: {formatWorkDuration(todayRecord.overtimeMinutes)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {todayRecord?.checkInTime && todayRecord?.checkOutTime ? (
                <div className="p-4 rounded-xl bg-emerald-600/10 border border-emerald-500/30 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-bold text-sm text-foreground">Today&apos;s Shift Completed</p>
                    <p className="text-xs text-muted-foreground">
                      IN <strong className="text-foreground">{formatIstTime(todayRecord.checkInTime)}</strong> • OUT{' '}
                      <strong className="text-foreground">{formatIstTime(todayRecord.checkOutTime)}</strong> •{' '}
                      <strong className="text-emerald-700 dark:text-emerald-300">{formatWorkDuration(todayRecord.workMinutes)}</strong>
                    </p>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  disabled={!canOpenQrScanner}
                  onClick={() => setShowScanner(true)}
                  className={`w-full h-12 font-extrabold text-sm text-white shadow-md disabled:opacity-50 ${
                    todayRecord?.checkInTime
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {checkingIn ? (
                    <><Loader2 className="h-5 w-5 mr-2 animate-spin" /> Verifying Location &amp; QR...</>
                  ) : !isInsideRange ? (
                    <><XCircle className="h-5 w-5 mr-2" /> Move Within {allowedRadius}m of Shop to Scan QR</>
                  ) : todayRecord?.checkInTime ? (
                    <><QrCode className="h-5 w-5 mr-2" /> Scan Shop QR to Check OUT</>
                  ) : (
                    <><QrCode className="h-5 w-5 mr-2" /> Scan Shop QR to Check IN</>
                  )}
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Right: Quick Attendance Summary */}
        <div className="lg:col-span-5 rounded-2xl border bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-foreground flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" /> Attendance Summary
            </h2>
            <Input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-36 h-8 text-xs font-mono font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <p className="text-[11px] font-semibold text-muted-foreground">Present Days</p>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{monthStats.present}</p>
            </div>
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
              <p className="text-[11px] font-semibold text-muted-foreground">QR + GPS Verified</p>
              <p className="text-2xl font-black text-blue-600 dark:text-blue-400">{monthStats.qrVerified}</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <p className="text-[11px] font-semibold text-muted-foreground">Half Days</p>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-400">{monthStats.halfDay}</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
              <p className="text-[11px] font-semibold text-muted-foreground">Absent Days</p>
              <p className="text-2xl font-black text-rose-600 dark:text-rose-400">{monthStats.absent}</p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border text-[11px] text-muted-foreground space-y-1">
            <p className="font-bold text-foreground">How Attendance Works:</p>
            <p>1. Stand at the shop (live GPS must be within <strong>{allowedRadius}m</strong>).</p>
            <p>2. Tap <strong>Scan Shop Attendance QR Code</strong> and scan the poster at your counter.</p>
            <p>3. Attendance is automatically marked Present and synced to your salary sheet.</p>
          </div>
        </div>
      </div>

      {/* Monthly Attendance History Table */}
      <div className="rounded-2xl border bg-card overflow-hidden shadow-xs">
        <div className="p-4 border-b bg-muted/30 flex items-center justify-between">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary" /> My Attendance Log ({selectedMonth})
          </h3>
          <span className="text-xs text-muted-foreground">{myAttendance.length} records</span>
        </div>

        {loadingHistory ? (
          <div className="p-10 flex items-center justify-center text-xs text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading records...
          </div>
        ) : myAttendance.length === 0 ? (
          <div className="p-10 text-center text-xs text-muted-foreground">
            No attendance records found for {selectedMonth}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold border-b">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Check-In</th>
                  <th className="px-4 py-3">Check-Out</th>
                  <th className="px-4 py-3">Total Time</th>
                  <th className="px-4 py-3">Method &amp; Distance</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {myAttendance.map((rec) => (
                  <tr key={rec.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono font-bold text-foreground">{rec.date}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          rec.status === 'present'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : rec.status === 'absent'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : rec.status === 'half_day'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}
                      >
                        {rec.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-muted-foreground whitespace-nowrap">
                      {rec.checkInTime ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold">
                          <Clock className="h-3 w-3" /> {formatIstTime(rec.checkInTime)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-muted-foreground whitespace-nowrap">
                      {rec.checkOutTime ? (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-bold">
                          <Clock className="h-3 w-3" /> {formatIstTime(rec.checkOutTime)}
                        </span>
                      ) : rec.checkInTime ? (
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">On Duty</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-foreground whitespace-nowrap">
                      {formatWorkDuration(rec.workMinutes)}
                    </td>
                    <td className="px-4 py-3">
                      {rec.method === 'qr_gps' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                          <QrCode className="h-3 w-3" /> IN {rec.distanceMeters ?? 0}m
                          {rec.checkOutDistanceMeters !== undefined && ` • OUT ${rec.checkOutDistanceMeters}m`}
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Manual by Admin</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{rec.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Live Camera QR Scanner Modal (Camera-Only, Square Crop, No Photo Upload) */}
      {showScanner && (
        <CameraScanner
          scanMode="qr"
          disableManualAndUpload={true}
          title="Scan Shop Attendance QR"
          subtitle={`Verifying live GPS within ${allowedRadius}m`}
          successLabel="QR Scanned! Checking 50m GPS lock..."
          onScan={handleQrScanned}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}

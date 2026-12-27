export const SHOP_ATTENDANCE_RADIUS_METERS = 50;

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
}

export function getIstDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
}

export function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusM = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusM * c;
}

export function parseLatLngFromText(raw: string): { lat: number; lng: number } | null {
  const text = String(raw || '').trim();
  if (!text) return null;

  // Match Google Maps @lat,lng or query ?q=lat,lng or raw "lat, lng"
  const patterns = [
    /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/,
    /[?&](?:q|ll|destination|center)=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/i,
    /(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)/
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return {
        lat: Number(lat.toFixed(7)),
        lng: Number(lng.toFixed(7))
      };
    }
  }
  return null;
}

export function formatGeolocationError(err: any): string {
  const isSecure =
    typeof window !== 'undefined' &&
    (window.isSecureContext ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  if (!isSecure) {
    return 'Live GPS requires HTTPS (or localhost). Open the app on HTTPS to enable live location.';
  }

  const code = err?.code;
  if (code === 1) {
    return 'Location permission denied. Allow GPS Location access in browser/phone settings and retry.';
  }
  if (code === 2) {
    return 'Location unavailable right now. Turn ON Phone GPS or Windows Location Services and retry.';
  }
  if (code === 3) {
    return 'GPS request timed out. Turn ON Phone GPS / Windows Location Services and tap Retry (or paste Google Maps coords on PC).';
  }
  return err?.message || 'Unable to fetch live GPS location.';
}

function readSinglePosition(options: PositionOptions): Promise<GpsFix> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(7)),
          longitude: Number(pos.coords.longitude.toFixed(7)),
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          timestamp: pos.timestamp || Date.now()
        });
      },
      (err) => reject(err),
      options
    );
  });
}

export async function requestCurrentGpsPosition(timeoutMs = 10000): Promise<GpsFix> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('GPS Geolocation is not supported on this device/browser.');
  }

  try {
    return await readSinglePosition({
      enableHighAccuracy: true,
      timeout: Math.min(timeoutMs, 8000),
      maximumAge: 5000
    });
  } catch (err: any) {
    // Permission denied must fail immediately
    if (err?.code === 1) {
      throw new Error(formatGeolocationError(err));
    }
    // Fallback to OS/Wi-Fi/Network location when indoor satellite GPS times out
    try {
      return await readSinglePosition({
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 20000
      });
    } catch (fallbackErr: any) {
      throw new Error(formatGeolocationError(fallbackErr));
    }
  }
}

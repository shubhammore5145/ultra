import { api } from './api';

export function cleanIndianPhone(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(-10);
}

export interface DispatchWhatsAppOptions {
  phone?: string | null;
  message: string;
  shopId?: string;
  billNo?: string;
  openFallback?: boolean;
}

export interface DispatchWhatsAppResult {
  method: 'auto' | 'wa_me' | 'invalid' | 'offline';
  success: boolean;
  phone: string;
  fallbackUrl?: string;
  error?: string;
}

/**
 * Automatically sends a WhatsApp message via the shop's connected bot / Green API first.
 * Falls back to opening a wa.me link only when `openFallback` is true and auto-send is unavailable.
 */
export async function sendOrFallbackWhatsApp(opts: DispatchWhatsAppOptions): Promise<DispatchWhatsAppResult> {
  const cleanPh = cleanIndianPhone(opts.phone);
  if (cleanPh.length !== 10) {
    return {
      method: 'invalid',
      success: false,
      phone: cleanPh,
      error: 'Valid 10-digit customer mobile number is required.'
    };
  }

  let autoError = '';
  try {
    const statusRes = await api.whatsapp.status(opts.shopId);
    if (statusRes?.status === 'CONNECTED' || statusRes?.status === 'AUTHENTICATED') {
      if (opts.billNo) {
        await api.whatsapp.sendBill(cleanPh, opts.message, opts.billNo, opts.shopId);
      } else {
        await api.whatsapp.send(cleanPh, opts.message, opts.shopId);
      }
      return { method: 'auto', success: true, phone: cleanPh };
    }
    autoError = statusRes?.error || `WhatsApp bot status: ${statusRes?.status || 'DISCONNECTED'}`;
  } catch (err: any) {
    autoError = err?.message || 'Automatic WhatsApp dispatch unavailable';
    console.warn('Automatic WhatsApp send failed:', autoError);
  }

  const fallbackUrl = `https://wa.me/91${cleanPh}?text=${encodeURIComponent(opts.message)}`;
  if (opts.openFallback !== false && typeof window !== 'undefined') {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    return { method: 'wa_me', success: true, phone: cleanPh, fallbackUrl, error: autoError };
  }

  return { method: 'offline', success: false, phone: cleanPh, fallbackUrl, error: autoError };
}

/**
 * Silent background auto-dispatch (never pops open external browser tabs).
 */
export async function tryAutoSendWhatsAppSilently(
  opts: Omit<DispatchWhatsAppOptions, 'openFallback'>
): Promise<DispatchWhatsAppResult> {
  return sendOrFallbackWhatsApp({ ...opts, openFallback: false });
}

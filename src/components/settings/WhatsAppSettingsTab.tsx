import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  CheckCircle,
  AlertCircle,
  Loader2,
  QrCode,
  Send,
  Clock,
  MessageSquare,
  RefreshCw,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

export interface WhatsAppTabSettingsState {
  summaryEnabled: boolean;
  summaryTime: string;
  summaryPhone: string;
  billDelaySeconds: number;
}

interface WhatsAppSettingsTabProps {
  whatsappStatus: any;
  startingWhatsapp: boolean;
  handleStartWhatsapp: () => void;
  handleLogoutWhatsapp: () => void;
  whatsappSettings: WhatsAppTabSettingsState;
  setWhatsappSettings: React.Dispatch<React.SetStateAction<WhatsAppTabSettingsState>>;
  testPhone: string;
  setTestPhone: (v: string) => void;
  handleSendTestMessage: () => void;
  testSending: boolean;
  testResult: string | null;
}

export function WhatsAppSettingsTab({
  whatsappStatus,
  startingWhatsapp,
  handleStartWhatsapp,
  handleLogoutWhatsapp,
  whatsappSettings,
  setWhatsappSettings,
  testPhone,
  setTestPhone,
  handleSendTestMessage,
  testSending,
  testResult
}: WhatsAppSettingsTabProps) {
  const isConnected = whatsappStatus?.status === 'AUTHENTICATED' || whatsappStatus?.status === 'CONNECTED';
  const isNeedsQr = whatsappStatus?.status === 'NEEDS_QR';
  const isConnecting =
    whatsappStatus?.status === 'PAIRING' ||
    whatsappStatus?.status === 'CONNECTING' ||
    whatsappStatus?.status === 'INITIALIZING';

  return (
    <>
      {/* ── WhatsApp QR Code Bot Section ── */}
      <div className="bg-card text-card-foreground border rounded-2xl shadow-sm mt-8 overflow-hidden">
        {/* Header Banner */}
        <div className="p-6 border-b bg-emerald-500/10 dark:bg-emerald-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <QrCode className="h-6 w-6" /> WhatsApp QR Code Bot
              </h2>
              <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-700">
                100% Free • Unlimited
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Send digital bills, receipts, and Udhar payment reminders directly from your store&apos;s own WhatsApp with zero third-party fees.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                isConnected
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : isNeedsQr
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                  : 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isConnected ? 'bg-emerald-500 animate-pulse' : isNeedsQr ? 'bg-amber-500' : 'bg-slate-400'
                }`}
              />
              {isConnected
                ? 'Active & Ready'
                : isNeedsQr
                ? 'Scan QR Code'
                : isConnecting
                ? 'Connecting...'
                : 'Disconnected'}
            </span>
          </div>
        </div>

        {/* Status Body */}
        <div className="p-6">
          {isConnected ? (
            /* ── STATE 1: CONNECTED ── */
            <div className="p-6 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-center space-y-4">
              <div className="h-16 w-16 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-300 rounded-full flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle className="h-9 w-9" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-emerald-800 dark:text-emerald-200">
                  WhatsApp Bot is Active & Connected! 🟢
                </h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                  Digital bill receipts will be sent automatically to your customers&apos; mobile numbers upon POS checkout.
                </p>
              </div>

              {whatsappStatus?.info?.phone && (
                <div className="inline-block bg-white dark:bg-slate-900 px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 font-mono font-bold text-emerald-800 dark:text-emerald-300 text-sm shadow-xs">
                  📞 Connected Number: +{whatsappStatus.info.phone}{' '}
                  {whatsappStatus.info.pushname && `(${whatsappStatus.info.pushname})`}
                </div>
              )}

              {/* Send Test WhatsApp Message Tool */}
              <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800 text-left space-y-2.5 max-w-md mx-auto mt-4">
                <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Send className="h-3.5 w-3.5 text-emerald-600" /> Send a Test Message:
                </Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="10-digit mobile number (e.g. 9876543210)"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    maxLength={10}
                    className="font-mono text-sm"
                  />
                  <Button
                    type="button"
                    onClick={handleSendTestMessage}
                    disabled={testSending || testPhone.length !== 10}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 text-xs px-4"
                  >
                    {testSending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send Test'}
                  </Button>
                </div>
                {testResult && (
                  <p
                    className={`text-xs font-medium ${
                      testResult.includes('successfully')
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-500'
                    }`}
                  >
                    {testResult}
                  </p>
                )}
              </div>

              <div className="pt-2">
                <Button
                  type="button"
                  onClick={handleLogoutWhatsapp}
                  variant="outline"
                  size="sm"
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 gap-1.5"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect Bot (Unlink Device)
                </Button>
              </div>
            </div>
          ) : isNeedsQr ? (
            /* ── STATE 2: NEEDS_QR ── */
            <div className="p-6 bg-amber-50/50 dark:bg-amber-950/20 rounded-2xl border-2 border-amber-300 dark:border-amber-700 text-center space-y-4">
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="text-lg font-bold text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2">
                  <QrCode className="h-5 w-5 text-amber-600" />
                  Scan this QR Code with your Mobile WhatsApp
                </h3>
                <p className="text-xs text-muted-foreground">
                  Open WhatsApp on your phone &gt; tap 3 dots (top right) &gt; <strong>Linked Devices</strong> &gt;{' '}
                  <strong>Link a Device</strong> and scan the QR code below.
                </p>
              </div>

              {whatsappStatus?.qr ? (
                <div className="inline-block p-4 bg-white rounded-2xl shadow-lg border-2 border-amber-300 dark:border-amber-600 mx-auto">
                  <img
                    src={whatsappStatus.qr}
                    alt="WhatsApp QR Code"
                    className="w-64 h-64 mx-auto block rounded-lg"
                  />
                  <p className="text-xs font-bold text-slate-600 mt-2 font-mono">
                    Scan with WhatsApp • Live QR Code
                  </p>
                </div>
              ) : whatsappStatus?.rawQr ? (
                <div className="inline-block p-4 bg-white rounded-2xl shadow-lg border-2 border-amber-300 dark:border-amber-600 mx-auto">
                  <QRCodeSVG
                    value={whatsappStatus.rawQr}
                    size={256}
                    className="mx-auto block rounded-lg"
                  />
                  <p className="text-xs font-bold text-slate-600 mt-2 font-mono">
                    Scan with WhatsApp • Live QR Code
                  </p>
                </div>
              ) : (
                <div className="py-12 flex flex-col items-center justify-center">
                  <Loader2 className="h-10 w-10 animate-spin text-amber-600 mb-2" />
                  <p className="text-sm font-semibold text-muted-foreground">Generating QR Code...</p>
                  <p className="text-xs text-muted-foreground mt-1">QR code will appear in a few seconds...</p>
                </div>
              )}

              <div className="flex justify-center gap-3 pt-1">
                <Button
                  type="button"
                  onClick={handleStartWhatsapp}
                  disabled={startingWhatsapp}
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${startingWhatsapp ? 'animate-spin' : ''}`} />
                  {startingWhatsapp ? 'Generating QR...' : 'Refresh'}
                </Button>
                <Button
                  type="button"
                  onClick={handleLogoutWhatsapp}
                  variant="outline"
                  size="sm"
                  className="text-slate-500 hover:text-red-600"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : isConnecting ? (
            /* ── STATE 3: CONNECTING / PAIRING ── */
            <div className="p-8 bg-blue-50/50 dark:bg-blue-950/20 rounded-2xl border border-blue-200 dark:border-blue-800 text-center space-y-3">
              <Loader2 className="h-10 w-10 animate-spin text-blue-600 mx-auto" />
              <h3 className="text-lg font-bold text-blue-800 dark:text-blue-200">
                {whatsappStatus?.status === 'PAIRING'
                  ? 'QR Scanned! Linking WhatsApp...'
                  : 'Starting WhatsApp Bot, please wait...'}
              </h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Your WhatsApp will be connected to the store in a few seconds.
              </p>
            </div>
          ) : (
            /* ── STATE 4: DISCONNECTED ── */
            <div className="p-8 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border-2 border-dashed text-center space-y-4 max-w-lg mx-auto">
              <div className="h-14 w-14 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto">
                <Smartphone className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-foreground">WhatsApp Bot is Currently Disconnected</h3>
                <p className="text-xs text-muted-foreground">
                  Click below to generate a QR code and scan it to send digital bills and Udhar reminders directly to customers.
                </p>
              </div>

              {whatsappStatus?.error && (
                <div className="bg-red-50 dark:bg-red-950/40 p-3 rounded-lg border border-red-200 dark:border-red-800 text-xs text-red-600 dark:text-red-400 font-mono text-left">
                  <p className="font-bold mb-0.5">Error:</p>
                  <p className="break-words">{whatsappStatus.error}</p>
                </div>
              )}

              <Button
                type="button"
                onClick={handleStartWhatsapp}
                disabled={startingWhatsapp}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2 shadow-sm px-6 py-2.5 mx-auto"
              >
                {startingWhatsapp ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Starting Bot...
                  </>
                ) : (
                  <>
                    <QrCode className="h-4 w-4" />
                    Show WhatsApp QR Code & Link
                  </>
                )}
              </Button>

              <div className="flex items-center justify-center gap-2 text-[11px] text-muted-foreground pt-1">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>100% Free • Your Own Number • No Quota Limits</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── WhatsApp Bill & Summary Settings ── */}
      <div className="bg-card text-card-foreground border rounded-2xl shadow-sm mt-8 overflow-hidden">
        <div className="p-6 border-b bg-blue-500/10 dark:bg-blue-950/20">
          <h2 className="text-xl font-bold flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Clock className="h-6 w-6" /> WhatsApp Bill & Daily Summary Settings
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Configure automatic bill sending delay and daily evening sales summary reports.
          </p>
        </div>

        <div className="p-6 space-y-6">
          {/* Bill Delay Setting */}
          <div className="space-y-3">
            <Label className="flex items-center gap-2 text-base font-semibold">
              <Send className="h-4 w-4 text-emerald-600" /> Auto Bill Dispatch Delay (Seconds)
            </Label>
            <p className="text-xs text-muted-foreground -mt-1">
              Delay in seconds before sending the WhatsApp message after POS checkout (0 = instant):
            </p>
            <div className="flex items-center gap-3">
              <Input
                type="number"
                min="0"
                max="30"
                className="w-28 font-bold"
                value={whatsappSettings.billDelaySeconds}
                onChange={(e) =>
                  setWhatsappSettings((prev) => ({
                    ...prev,
                    billDelaySeconds: parseInt(e.target.value) || 0
                  }))
                }
              />
              <span className="text-sm font-medium text-muted-foreground">seconds</span>
            </div>
          </div>

          <hr className="border-border" />

          {/* Daily Summary Schedule */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="flex items-center gap-2 text-base font-semibold cursor-pointer">
                  <MessageSquare className="h-4 w-4 text-blue-600" /> Daily Nightly Sales & Udhar Summary
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Receive a daily evening summary of total sales, cash, UPI, and Udhar on your WhatsApp.
                </p>
              </div>
              <input
                type="checkbox"
                checked={whatsappSettings.summaryEnabled}
                onChange={(e) =>
                  setWhatsappSettings((prev) => ({ ...prev, summaryEnabled: e.target.checked }))
                }
                className="h-5 w-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
            </div>

            {whatsappSettings.summaryEnabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Delivery Time</Label>
                  <Input
                    type="time"
                    value={whatsappSettings.summaryTime}
                    onChange={(e) =>
                      setWhatsappSettings((prev) => ({ ...prev, summaryTime: e.target.value }))
                    }
                  />
                  <p className="text-[11px] text-muted-foreground">Default: 21:00 (9:00 PM)</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Owner WhatsApp Number</Label>
                  <Input
                    type="tel"
                    placeholder="10-digit mobile number"
                    value={whatsappSettings.summaryPhone}
                    onChange={(e) =>
                      setWhatsappSettings((prev) => ({
                        ...prev,
                        summaryPhone: e.target.value.replace(/\D/g, '').slice(0, 10)
                      }))
                    }
                    maxLength={10}
                    className="font-mono"
                  />
                  <p className="text-[11px] text-muted-foreground">Daily sales summary will be sent to this number</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

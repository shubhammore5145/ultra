import React, { useEffect, useState } from 'react';
import {
  Database,
  ShieldCheck,
  Download,
  Upload,
  Loader2,
  HardDrive,
  RefreshCw,
  CloudUpload,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  Clock
} from 'lucide-react';
import { api } from '../../lib/api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { getShopJson } from '../../lib/shopStorage';

const APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    // Optional: set a matching secret token below
    var EXPECTED_SECRET = '';
    if (EXPECTED_SECRET && body.secret !== EXPECTED_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized secret' })).setMimeType(ContentService.MimeType.JSON);
    }
    var folderName = body.folderName || 'MartGPT Backups';
    var folders = DriveApp.getFoldersByName(folderName);
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
    var fileName = body.fileName || ('MartGPT_Backup_' + new Date().toISOString().slice(0, 10) + '.json');
    var file = folder.createFile(fileName, body.content || '{}', 'application/json');
    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      fileId: file.getId(),
      fileName: file.getName(),
      fileUrl: file.getUrl()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message })).setMimeType(ContentService.MimeType.JSON);
  }
}`;

interface DataVaultSettingsTabProps {
  isExporting: boolean;
  handleExportShopBackup: () => void;
  isImporting: boolean;
  handleImportShopBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  offlinePendingCount: number;
  handleManualSyncOffline: () => void;
  isSyncingOffline: boolean;
  handleClearCorruptCache: () => void;
  shopData: any;
}

export function DataVaultSettingsTab({
  isExporting,
  handleExportShopBackup,
  isImporting,
  handleImportShopBackup,
  fileInputRef,
  offlinePendingCount,
  handleManualSyncOffline,
  isSyncingOffline,
  handleClearCorruptCache,
  shopData
}: DataVaultSettingsTabProps) {
  const lastBackupIso = shopData?.shopId
    ? getShopJson<string>('shop_last_backup_at', '', shopData.shopId)
    : '';
  const daysSinceBackup = lastBackupIso
    ? Math.floor((Date.now() - new Date(lastBackupIso).getTime()) / (1000 * 60 * 60 * 24))
    : null;

  // Daily Google Drive Auto-Backup state
  const [driveLoading, setDriveLoading] = useState(true);
  const [driveSaving, setDriveSaving] = useState(false);
  const [driveUploading, setDriveUploading] = useState(false);
  const [driveCopied, setDriveCopied] = useState(false);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [driveBanner, setDriveBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [driveConfig, setDriveConfig] = useState<any>({
    enabled: false,
    mode: 'apps_script',
    time: '22:00',
    folderName: 'MartGPT Backups',
    folderId: '',
    webhookUrl: '',
    hasWebhookSecret: false,
    hasServiceAccount: false,
    lastBackupAt: null,
    lastBackupFileName: null,
    lastBackupFileUrl: null,
    lastBackupStatus: null,
    lastBackupError: null,
    lastBackupSizeBytes: null
  });
  const [webhookSecretInput, setWebhookSecretInput] = useState('');
  const [serviceAccountInput, setServiceAccountInput] = useState('');

  useEffect(() => {
    let cancelled = false;
    setDriveLoading(true);
    api.shopBackup
      .getDriveConfig()
      .then((res) => {
        if (!cancelled && res) setDriveConfig((prev: any) => ({ ...prev, ...res }));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDriveLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shopData?.shopId]);

  const handleSaveDriveConfig = async () => {
    setDriveSaving(true);
    setDriveBanner(null);
    try {
      const res = await api.shopBackup.saveDriveConfig({
        enabled: Boolean(driveConfig.enabled),
        mode: driveConfig.mode === 'service_account' ? 'service_account' : 'apps_script',
        time: driveConfig.time || '22:00',
        folderName: driveConfig.folderName || 'MartGPT Backups',
        folderId: driveConfig.folderId || '',
        webhookUrl: driveConfig.webhookUrl || '',
        ...(webhookSecretInput.trim() ? { webhookSecret: webhookSecretInput.trim() } : {}),
        ...(serviceAccountInput.trim() ? { serviceAccountJson: serviceAccountInput.trim() } : {})
      });
      if (res?.config) setDriveConfig((prev: any) => ({ ...prev, ...res.config }));
      setWebhookSecretInput('');
      setServiceAccountInput('');
      setDriveBanner({
        type: 'success',
        text: res?.config?.enabled
          ? `Daily Google Drive Auto-Backup ON — uploads every day at ${res.config.time} IST.`
          : 'Google Drive backup settings saved.'
      });
    } catch (err: any) {
      setDriveBanner({ type: 'error', text: err?.message || 'Failed to save Google Drive backup settings.' });
    } finally {
      setDriveSaving(false);
    }
  };

  const handleRunDriveBackupNow = async () => {
    setDriveUploading(true);
    setDriveBanner(null);
    try {
      const res = await api.shopBackup.runDriveBackupNow();
      if (res?.config) setDriveConfig((prev: any) => ({ ...prev, ...res.config }));
      setDriveBanner({
        type: 'success',
        text: `Uploaded ${res.fileName} (${((res.sizeBytes || 0) / 1024).toFixed(1)} KB) to Google Drive!`
      });
    } catch (err: any) {
      setDriveBanner({ type: 'error', text: err?.message || 'Google Drive upload failed.' });
    } finally {
      setDriveUploading(false);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setDriveCopied(true);
      setTimeout(() => setDriveCopied(false), 2500);
    } catch {}
  };

  return (
    <div className="bg-card text-card-foreground border rounded-xl shadow-sm mt-8 overflow-hidden">
      <div className="p-6 border-b bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2 text-foreground">
            <Database className="h-6 w-6 text-blue-600" /> Shop Data Vault & Security
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Keep all your products, customers, bills, and ledger safe. Download backups in 1 click or restore to another computer.
          </p>
        </div>
        <span className="text-xs px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30 font-semibold self-start sm:self-auto flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4" /> Cloud & Local Vault
        </span>
      </div>

      <div className="p-6 space-y-6">
        {/* Backup & Restore Action Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Export Backup Card */}
          <div className="p-5 rounded-xl border bg-muted/20 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center gap-2.5 text-foreground font-bold text-base mb-1">
                <Download className="h-5 w-5 text-emerald-600" /> 1-Click Full Backup
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Export all products, customer ledgers, credit, invoices, and settings instantly into a secure <code>.json</code> backup file.
              </p>
            </div>

            <div className="pt-2">
              <Button
                type="button"
                onClick={handleExportShopBackup}
                disabled={isExporting}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2"
              >
                {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {isExporting ? 'Generating backup...' : 'Download Full Shop Backup (.json)'}
              </Button>
              <p className="text-[11px] text-muted-foreground text-center mt-2">
                🔒 Data is encrypted and saved securely to your personal device.
              </p>
            </div>
          </div>

          {/* Import / Restore Backup Card */}
          <div className="p-5 rounded-xl border bg-muted/20 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center gap-2.5 text-foreground font-bold text-base mb-1">
                <Upload className="h-5 w-5 text-blue-600" /> Restore from Backup
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Switching to a new laptop, phone, or computer? Select your backup file to restore your entire store in seconds.
              </p>
            </div>

            <div className="pt-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleImportShopBackup}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
                className="w-full border-blue-600/40 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 font-semibold text-xs flex items-center justify-center gap-2"
              >
                {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {isImporting ? 'Restoring data...' : 'Choose Backup File to Restore (.json)'}
              </Button>
              <p className="text-[11px] text-muted-foreground text-center mt-2">
                ⚡ Existing product and customer databases will be updated.
              </p>
            </div>
          </div>
        </div>

        {/* Daily Automatic Google Drive Backup */}
        <div className="p-5 rounded-xl border-2 border-emerald-500/25 bg-gradient-to-br from-emerald-500/5 via-card to-blue-500/5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <CloudUpload className="h-5 w-5 text-emerald-600" />
                Daily Automatic Google Drive Backup
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold uppercase border ${
                    driveConfig.enabled
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {driveConfig.enabled ? `Auto ON • ${driveConfig.time} IST` : 'Off'}
                </span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Automatically uploads 1 full store backup <code>.json</code> file to your Google Drive every day (products, bills, udhar, staff, attendance &amp; salary).
              </p>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-bold shrink-0">
              <input
                type="checkbox"
                checked={Boolean(driveConfig.enabled)}
                onChange={(e) => setDriveConfig((prev: any) => ({ ...prev, enabled: e.target.checked }))}
                className="h-4 w-4 rounded text-emerald-600"
              />
              Enable Daily Upload
            </label>
          </div>

          {driveBanner && (
            <div
              className={`p-3 rounded-lg border text-xs font-semibold flex items-start gap-2 ${
                driveBanner.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              {driveBanner.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{driveBanner.text}</span>
            </div>
          )}

          {driveLoading ? (
            <div className="py-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading Google Drive backup settings...
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label>Upload Method</Label>
                  <select
                    value={driveConfig.mode}
                    onChange={(e) => setDriveConfig((prev: any) => ({ ...prev, mode: e.target.value }))}
                    className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                  >
                    <option value="apps_script">Google Apps Script (Free &amp; Easiest)</option>
                    <option value="service_account">Google Drive Service Account API</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Daily Backup Time (IST)
                  </Label>
                  <Input
                    type="time"
                    value={driveConfig.time || '22:00'}
                    onChange={(e) => setDriveConfig((prev: any) => ({ ...prev, time: e.target.value }))}
                    className="h-9 font-mono font-bold bg-background"
                  />
                </div>

                {driveConfig.mode === 'service_account' ? (
                  <div className="space-y-1">
                    <Label>Google Drive Folder ID</Label>
                    <Input
                      value={driveConfig.folderId || ''}
                      onChange={(e) => setDriveConfig((prev: any) => ({ ...prev, folderId: e.target.value }))}
                      placeholder="Paste shared folder ID"
                      className="h-9 font-mono bg-background"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label>Drive Folder Name</Label>
                    <Input
                      value={driveConfig.folderName || 'MartGPT Backups'}
                      onChange={(e) => setDriveConfig((prev: any) => ({ ...prev, folderName: e.target.value }))}
                      placeholder="MartGPT Backups"
                      className="h-9 bg-background"
                    />
                  </div>
                )}
              </div>

              {driveConfig.mode === 'apps_script' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <Label>Google Apps Script Web App URL *</Label>
                      <Input
                        value={driveConfig.webhookUrl || ''}
                        onChange={(e) => setDriveConfig((prev: any) => ({ ...prev, webhookUrl: e.target.value }))}
                        placeholder="https://script.google.com/macros/s/...../exec"
                        className="h-9 font-mono bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Secret Token (Optional)</Label>
                      <Input
                        type="password"
                        value={webhookSecretInput}
                        onChange={(e) => setWebhookSecretInput(e.target.value)}
                        placeholder={driveConfig.hasWebhookSecret ? 'Saved (enter to replace)' : 'Optional secret'}
                        className="h-9 bg-background"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowScriptGuide((p) => !p)}
                      className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                    >
                      {showScriptGuide ? 'Hide 2-Minute Setup Script' : 'Show 2-Minute Google Drive Setup Script'}
                    </button>
                  </div>

                  {showScriptGuide && (
                    <div className="p-3.5 rounded-xl border bg-background space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold text-foreground">
                          1. Open script.google.com → New Project → Paste code below → Deploy → Web App (Execute as: Me, Access: Anyone) → Copy URL above:
                        </p>
                        <Button type="button" size="sm" variant="outline" onClick={handleCopyScript} className="h-7 text-[11px] shrink-0">
                          {driveCopied ? <><Check className="h-3 w-3 mr-1 text-emerald-600" /> Copied</> : <><Copy className="h-3 w-3 mr-1" /> Copy Code</>}
                        </Button>
                      </div>
                      <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-100 text-[10px] overflow-x-auto max-h-40 font-mono">
                        {APPS_SCRIPT_TEMPLATE}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <Label>
                    Google Service Account JSON{' '}
                    {driveConfig.hasServiceAccount && (
                      <span className="text-emerald-600 font-bold">(Configured ✓)</span>
                    )}
                  </Label>
                  <textarea
                    rows={3}
                    value={serviceAccountInput}
                    onChange={(e) => setServiceAccountInput(e.target.value)}
                    placeholder={driveConfig.hasServiceAccount ? 'Already saved — paste new JSON only to replace' : 'Paste Service Account JSON key (or set GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON on Render)'}
                    className="w-full rounded-md border border-input bg-background p-2 font-mono text-[11px]"
                  />
                </div>
              )}

              {/* Last Uploaded Status */}
              {driveConfig.lastBackupAt && (
                <div className="p-3 rounded-lg bg-muted/40 border flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="space-y-0.5">
                    <p className="font-bold text-foreground">
                      Last Drive Backup:{' '}
                      <span className={driveConfig.lastBackupStatus === 'success' ? 'text-emerald-600' : 'text-rose-600'}>
                        {driveConfig.lastBackupStatus === 'success' ? 'Success' : 'Failed'}
                      </span>{' '}
                      • {new Date(driveConfig.lastBackupAt).toLocaleString('en-IN')}
                    </p>
                    {driveConfig.lastBackupFileName && (
                      <p className="text-muted-foreground font-mono">
                        {driveConfig.lastBackupFileName}
                        {driveConfig.lastBackupSizeBytes ? ` (${(driveConfig.lastBackupSizeBytes / 1024).toFixed(1)} KB)` : ''}
                      </p>
                    )}
                    {driveConfig.lastBackupError && (
                      <p className="text-rose-600 font-medium">{driveConfig.lastBackupError}</p>
                    )}
                  </div>
                  {driveConfig.lastBackupFileUrl && (
                    <a
                      href={driveConfig.lastBackupFileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary font-bold hover:underline inline-flex items-center gap-1"
                    >
                      Open in Drive <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveDriveConfig}
                  disabled={driveSaving}
                  className="bg-primary hover:bg-primary/90 font-bold text-xs"
                >
                  {driveSaving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
                  Save Drive Settings
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRunDriveBackupNow}
                  disabled={driveUploading || (driveConfig.mode === 'apps_script' && !driveConfig.webhookUrl)}
                  className="border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 font-bold text-xs"
                >
                  {driveUploading ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5 mr-1.5" />}
                  {driveUploading ? 'Uploading...' : 'Backup to Google Drive Now'}
                </Button>
              </div>
            </div>
          )}
        </div>

        <hr className="border-border" />

        {/* Offline Resilience & Local Cache Health */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-primary" /> Offline Resilience & Storage Health
          </h3>

          <div className="p-4 rounded-xl border bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={`inline-block w-2.5 h-2.5 rounded-full ${offlinePendingCount > 0 ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                <span className="text-xs font-bold text-foreground">
                  {offlinePendingCount > 0
                    ? `${offlinePendingCount} bills stored offline (Pending Cloud Sync)`
                    : 'All bills safely synced to cloud (All Synced)'}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Bills created when offline or disconnected from Wi-Fi are securely cached in browser storage.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {offlinePendingCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={handleManualSyncOffline}
                  disabled={isSyncingOffline}
                  className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1.5"
                >
                  {isSyncingOffline ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Sync Now
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleClearCorruptCache}
                className="h-8 text-xs text-muted-foreground hover:text-foreground border-border"
              >
                Clear Corrupt Cache
              </Button>
            </div>
          </div>
        </div>

        {/* Security & Isolation Notice */}
        <div className="p-4 rounded-xl border border-blue-500/20 bg-blue-500/5 text-xs text-muted-foreground space-y-2">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-foreground mb-0.5">Data Safety &amp; Zero-Cost Backup Checklist:</p>
              <p>
                Your store data (Shop ID: <span className="font-mono font-bold text-foreground">{shopData?.shopId}</span>) is stored in MongoDB Atlas Cloud and cached offline in your browser.
                Last Downloaded Backup:{' '}
                <strong className={daysSinceBackup !== null && daysSinceBackup <= 7 ? 'text-emerald-600' : 'text-amber-600'}>
                  {lastBackupIso ? `${new Date(lastBackupIso).toLocaleDateString('en-IN')} (${daysSinceBackup}d ago)` : 'Not downloaded yet — download one today!'}
                </strong>
              </p>
              <p className="mt-1">
                Tip: Download a backup JSON once a week and save it in Google Drive or a USB pendrive for 100% free disaster protection.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

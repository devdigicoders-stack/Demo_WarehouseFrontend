import React, { useState, useEffect, useRef } from 'react';
import {
  Database, HardDrive, Clock, Download, RotateCcw, Upload, Save, RefreshCw, CheckCircle2, AlertTriangle, FolderOpen, Plus, Trash2
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { API_BASE_URL } from '../utils/constants';
import MasterPinModal from '../components/common/MasterPinModal';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export default function BackupSystem() {
  const [config, setConfig] = useState({
    backupDir: '',
    dailyEnabled: true,
    dailyTime: '23:00',
    lastAutoBackupDate: '',
  });
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [restoringFile, setRestoringFile] = useState(null);
  const [confirmRestore, setConfirmRestore] = useState(null);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [toast, setToast] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const fileInputRef = useRef(null);

  const totalPages = Math.max(1, Math.ceil(backups.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedBackups = backups.slice(startIndex, startIndex + pageSize);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [cfgRes, listRes] = await Promise.all([
        apiRequest('/backup/config'),
        apiRequest('/backup/list'),
      ]);
      if (cfgRes) setConfig(cfgRes);
      if (listRes && Array.isArray(listRes.backups)) setBackups(listRes.backups);
    } catch (err) {
      showToast(err.message || 'Failed to load backup data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const updated = await apiRequest('/backup/config', {
        method: 'PUT',
        body: JSON.stringify({
          backupDir: config.backupDir,
          dailyEnabled: config.dailyEnabled,
          dailyTime: config.dailyTime,
        }),
      });
      setConfig(updated);
      showToast('Backup location & daily schedule saved!');
      loadData();
    } catch (err) {
      showToast(err.message || 'Failed to save settings', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      const created = await apiRequest('/backup/create', { method: 'POST' });
      showToast(`Backup created: ${created.fileName} (${created.totalRecords} records)`);
      loadData();
    } catch (err) {
      showToast(err.message || 'Failed to create backup', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRestore = async (fileName) => {
    setRestoringFile(fileName);
    setConfirmRestore(null);
    try {
      const res = await apiRequest(`/backup/restore/${encodeURIComponent(fileName)}`, {
        method: 'POST',
      });
      showToast(res.message || `Database restored from ${fileName}`);
    } catch (err) {
      showToast(err.message || 'Restore failed', 'error');
    } finally {
      setRestoringFile(null);
    }
  };

  const handleDeleteBackup = (fileName) => {
    setDeleteTarget(fileName);
  };

  const executeDeleteBackup = async () => {
    if (!deleteTarget) return;
    const fileName = deleteTarget;
    setDeleteTarget(null);
    try {
      await apiRequest(`/backup/${encodeURIComponent(fileName)}`, { method: 'DELETE' });
      showToast(`Deleted ${fileName}`);
      loadData();
    } catch (err) {
      showToast(err.message || 'Failed to delete backup', 'error');
    }
  };

  const handleUploadRestore = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!window.confirm(`Restore entire database from "${file.name}"? Current data will be replaced with this backup.`)) {
      return;
    }

    setRestoringFile(file.name);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await apiRequest('/backup/restore-upload', {
        method: 'POST',
        body: JSON.stringify(json),
      });
      showToast(res.message || 'Database restored from uploaded JSON!');
    } catch (err) {
      showToast(err.message || 'Invalid JSON backup file or restore failed', 'error');
    } finally {
      setRestoringFile(null);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <MasterPinModal
        isOpen={!!deleteTarget}
        title="Master PIN Required to Delete Backup"
        message={`Enter Master PIN to permanently delete "${deleteTarget || ''}".`}
        onClose={() => setDeleteTarget(null)}
        onVerified={executeDeleteBackup}
      />
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold text-white flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {confirmRestore && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 text-amber-600">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">डेटाबेस रिस्टोर पुष्टि (Restore Confirmation)</h3>
                <p className="text-xs text-slate-500">Selected Backup: <span className="font-mono font-semibold text-slate-700">{confirmRestore}</span></p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm leading-relaxed space-y-1.5">
              <p className="font-bold text-amber-900">अस्वीकरण (Disclaimer):</p>
              <p>
                अगर आप इसे रिस्टोर करते हैं, तो वर्तमान डेटाबेस का पूरा डेटा हटकर इस बैकअप (<span className="font-mono font-semibold break-all">{confirmRestore}</span>) के डेटा पर ट्रांसफर हो जाएगा।
              </p>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer select-none hover:bg-slate-100/70 transition-colors">
              <input
                type="checkbox"
                checked={disclaimerAccepted}
                onChange={(e) => setDisclaimerAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
              />
              <span className="text-xs font-semibold text-slate-800 leading-snug">
                मैं सहमत हूँ — हाँ, पूरा डेटा इस बैकअप पर ट्रांसफर कर दें।
              </span>
            </label>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => {
                  setConfirmRestore(null);
                  setDisclaimerAccepted(false);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={!disclaimerAccepted}
                onClick={() => handleRestore(confirmRestore)}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
              >
                Restore Database
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Database Backup &amp; Restore</h1>
            <p className="text-sm text-slate-500">
              Daily automated JSON backups, custom save location &amp; one-click database restore.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleUploadRestore}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={!!restoringFile}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            Upload &amp; Restore JSON
          </button>
          <button
            onClick={handleCreateBackup}
            disabled={creating}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Creating Backup...' : 'Take Backup Now'}
          </button>
        </div>
      </div>

      {/* Location & Daily Auto-Backup Settings */}
      <form onSubmit={handleSaveConfig} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Backup Folder &amp; Daily Schedule</h2>
          </div>
          {config.lastAutoBackupDate && (
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
              Last Auto-Backup: {config.lastAutoBackupDate}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              JSON Backup Folder Path (on Server PC)
            </label>
            <div className="relative">
              <FolderOpen className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={config.backupDir}
                onChange={(e) => setConfig({ ...config, backupDir: e.target.value })}
                placeholder="e.g. D:\WarehouseBackups"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Daily Auto-Backup</label>
            <button
              type="button"
              onClick={() => setConfig({ ...config, dailyEnabled: !config.dailyEnabled })}
              className={`w-full py-2.5 px-3 rounded-xl text-sm font-bold border transition-colors ${
                config.dailyEnabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
            >
              {config.dailyEnabled ? 'ON (Daily)' : 'OFF'}
            </button>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Daily Time</label>
            <div className="relative">
              <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="time"
                value={config.dailyTime}
                onChange={(e) => setConfig({ ...config, dailyTime: e.target.value })}
                disabled={!config.dailyEnabled}
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingConfig}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {savingConfig ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </form>

      {/* Saved Backups List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
          <div>
            <h2 className="text-base font-bold text-slate-900">Saved JSON Backups ({backups.length})</h2>
            <p className="text-xs text-slate-500">
              Naming format: <span className="font-mono">Backup_1_YYYY-MM-DD_HH-mm-ss.json</span>
            </p>
          </div>
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5">Backup File Name</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Records</th>
                <th className="py-3 px-4">Size</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Loading backups...
                  </td>
                </tr>
              ) : backups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No backups found yet. Click &ldquo;Take Backup Now&rdquo; to create your first backup!
                  </td>
                </tr>
              ) : (
                paginatedBackups.map((b) => (
                  <tr key={b.fileName} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5 font-mono text-xs font-semibold text-slate-800">{b.fileName}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          b.trigger === 'daily-auto'
                            ? 'bg-emerald-50 text-emerald-700'
                            : b.trigger === 'login-auto'
                            ? 'bg-sky-50 text-sky-700'
                            : b.trigger === 'logout-auto'
                            ? 'bg-purple-50 text-purple-700'
                            : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {b.trigger === 'daily-auto'
                          ? 'Daily Auto'
                          : b.trigger === 'login-auto'
                          ? 'Login Auto'
                          : b.trigger === 'logout-auto'
                          ? 'Logout Auto'
                          : 'Manual'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 text-xs">{formatDateTime(b.createdAt)}</td>
                    <td className="py-3.5 px-4 text-slate-700 font-semibold">
                      {b.totalRecords !== null ? b.totalRecords : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-xs">{formatBytes(b.sizeBytes)}</td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={`${API_BASE_URL}/backup/download/${encodeURIComponent(b.fileName)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition-colors"
                          title="Download JSON"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </a>
                        <button
                          onClick={() => {
                            setDisclaimerAccepted(false);
                            setConfirmRestore(b.fileName);
                          }}
                          disabled={restoringFile === b.fileName}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {restoringFile === b.fileName ? 'Restoring...' : 'Restore'}
                        </button>
                        <button
                          onClick={() => handleDeleteBackup(b.fileName)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 text-xs font-semibold transition-colors"
                          title="Delete Backup"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {!loading && backups.length > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span>
                Showing <span className="font-semibold text-slate-900">{startIndex + 1}</span>–
                <span className="font-semibold text-slate-900">{Math.min(startIndex + pageSize, backups.length)}</span> of{' '}
                <span className="font-semibold text-slate-900">{backups.length}</span> backups
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Prev
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                .reduce((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) acc.push('...');
                  acc.push(p);
                  return acc;
                }, [])
                .map((item, idx) =>
                  item === '...' ? (
                    <span key={`dots-${idx}`} className="px-2 text-xs text-slate-400">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`min-w-[30px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        safePage === item
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

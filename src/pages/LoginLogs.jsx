import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck, CheckCircle2, XCircle, Clock, Search, RefreshCw, Monitor, KeyRound, Plus, Trash2, Lock, Users, X
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useApp } from '../hooks/useApp';
import MasterPinModal from '../components/common/MasterPinModal';
import Pagination, { paginateArray } from '../components/common/Pagination';

function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

const EXPIRY_OPTIONS = [
  { value: '1', label: '1 Hour' },
  { value: '4', label: '4 Hours' },
  { value: '8', label: '8 Hours (1 Shift)' },
  { value: '24', label: '24 Hours (1 Day)' },
  { value: '168', label: '7 Days' },
  { value: '720', label: '30 Days' },
  { value: '0', label: 'Never Expires' },
];

export default function LoginLogs() {
  const { user } = useApp();
  const isMasterLogin = Boolean(user?.isMaster || user?.authMethod === 'Master PIN');
  const [activeTab, setActiveTab] = useState('logs'); // 'logs' | 'pins'
  const [logs, setLogs] = useState([]);
  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [logsPage, setLogsPage] = useState(1);
  const [logsPageSize, setLogsPageSize] = useState(10);
  const [pinsPage, setPinsPage] = useState(1);
  const [pinsPageSize, setPinsPageSize] = useState(10);
  const [toast, setToast] = useState(null);

  // Create Temporary PIN Modal
  const [showCreatePinModal, setShowCreatePinModal] = useState(false);
  const [pinForm, setPinForm] = useState({
    label: '',
    pin: '',
    expiryHours: '24',
    masterPin: '',
  });
  const [creatingPin, setCreatingPin] = useState(false);

  // Master PIN Modal for deleting a temporary PIN
  const [pinToDelete, setPinToDelete] = useState(null);

  // Change Master PIN Modal (only for Master PIN login)
  const [showChangeMasterModal, setShowChangeMasterModal] = useState(false);
  const [masterPinForm, setMasterPinForm] = useState({
    currentMasterPin: '',
    newMasterPin: '',
    confirmNewMasterPin: '',
  });
  const [changingMasterPin, setChangingMasterPin] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [logsData, pinsData] = await Promise.all([
        apiRequest('/auth/login-logs'),
        isMasterLogin ? apiRequest('/auth/pins') : Promise.resolve([]),
      ]);
      if (Array.isArray(logsData)) setLogs(logsData);
      if (Array.isArray(pinsData)) setPins(pinsData);
    } catch (err) {
      console.error('Failed to fetch login logs / pins:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [isMasterLogin]);

  const stats = useMemo(() => {
    const todayStr = new Date().toDateString();
    let success = 0;
    let failed = 0;
    let today = 0;
    for (const l of logs) {
      if (l.status === 'Success') success += 1;
      else failed += 1;
      if (l.loginAt && new Date(l.loginAt).toDateString() === todayStr) today += 1;
    }
    return { total: logs.length, success, failed, today };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (l.pinLabel || '').toLowerCase().includes(q) ||
        (l.userName || '').toLowerCase().includes(q) ||
        (l.userId || '').toLowerCase().includes(q) ||
        (l.ipAddress || '').toLowerCase().includes(q) ||
        (l.authMethod || '').toLowerCase().includes(q) ||
        (l.reason || '').toLowerCase().includes(q)
      );
    });
  }, [logs, statusFilter, searchQuery]);

  const handleCreatePin = async (e) => {
    e.preventDefault();
    if (!pinForm.label.trim()) {
      showToast('Please enter User / Description name', 'error');
      return;
    }
    if (!/^\d{4}$/.test(pinForm.pin)) {
      showToast('Temporary PIN must be 4 digits', 'error');
      return;
    }
    if (!/^\d{4}$/.test(pinForm.masterPin)) {
      showToast('Master PIN must be 4 digits', 'error');
      return;
    }
    setCreatingPin(true);
    try {
      const created = await apiRequest('/auth/pins', {
        method: 'POST',
        body: JSON.stringify({
          label: pinForm.label.trim(),
          pin: pinForm.pin,
          expiryHours: Number(pinForm.expiryHours),
          masterPin: pinForm.masterPin,
        }),
      });
      setPins((prev) => [created, ...prev]);
      setShowCreatePinModal(false);
      setPinForm({ label: '', pin: '', expiryHours: '24', masterPin: '' });
      showToast(`Temporary PIN created for "${created.label}"`);
    } catch (err) {
      showToast(err.message || 'Failed to create temporary PIN', 'error');
    } finally {
      setCreatingPin(false);
    }
  };

  const handleConfirmDeletePin = async (verifiedMasterPin) => {
    if (!pinToDelete) return;
    try {
      await apiRequest(`/auth/pins/${pinToDelete._id}`, {
        method: 'DELETE',
        body: JSON.stringify({ masterPin: verifiedMasterPin }),
      });
      setPins((prev) => prev.filter((p) => p._id !== pinToDelete._id));
      showToast(`Deleted temporary PIN for "${pinToDelete.label}"`);
    } catch (err) {
      showToast(err.message || 'Failed to delete PIN', 'error');
    } finally {
      setPinToDelete(null);
    }
  };

  const handleChangeMasterPin = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(masterPinForm.currentMasterPin)) {
      showToast('Current Master PIN must be 4 digits', 'error');
      return;
    }
    if (!/^\d{4}$/.test(masterPinForm.newMasterPin)) {
      showToast('New Master PIN must be 4 digits', 'error');
      return;
    }
    if (masterPinForm.newMasterPin !== masterPinForm.confirmNewMasterPin) {
      showToast('New Master PIN and Confirm PIN do not match', 'error');
      return;
    }
    setChangingMasterPin(true);
    try {
      const res = await apiRequest('/auth/change-master-pin', {
        method: 'POST',
        body: JSON.stringify({
          currentMasterPin: masterPinForm.currentMasterPin,
          newMasterPin: masterPinForm.newMasterPin,
        }),
      });
      setShowChangeMasterModal(false);
      setMasterPinForm({ currentMasterPin: '', newMasterPin: '', confirmNewMasterPin: '' });
      showToast(res.message || 'Master PIN updated successfully');
    } catch (err) {
      showToast(err.message || 'Failed to change Master PIN', 'error');
    } finally {
      setChangingMasterPin(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold text-white ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.msg}
        </div>
      )}

      <MasterPinModal
        isOpen={!!pinToDelete}
        title="Delete Temporary PIN"
        message={`Enter Master PIN to delete access PIN for "${pinToDelete?.label || ''}".`}
        onClose={() => setPinToDelete(null)}
        onVerified={handleConfirmDeletePin}
      />

      {/* Change Master PIN Modal (Master Login Only) */}
      {isMasterLogin && showChangeMasterModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Change Master PIN</h3>
                <p className="text-xs text-slate-500">Update the 4-digit Admin Master PIN</p>
              </div>
              <button
                type="button"
                onClick={() => setShowChangeMasterModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangeMasterPin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Current Master PIN <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={masterPinForm.currentMasterPin}
                  onChange={(e) =>
                    setMasterPinForm({ ...masterPinForm, currentMasterPin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                  }
                  placeholder="Enter current 4-digit Master PIN"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Master PIN (4 Digits) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={masterPinForm.newMasterPin}
                  onChange={(e) =>
                    setMasterPinForm({ ...masterPinForm, newMasterPin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                  }
                  placeholder="Enter new 4-digit PIN"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm New Master PIN <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={masterPinForm.confirmNewMasterPin}
                  onChange={(e) =>
                    setMasterPinForm({
                      ...masterPinForm,
                      confirmNewMasterPin: e.target.value.replace(/\D/g, '').slice(0, 4),
                    })
                  }
                  placeholder="Re-enter new 4-digit PIN"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangeMasterModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changingMasterPin}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {changingMasterPin ? 'Updating...' : 'Update Master PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Temporary PIN Modal */}
      {showCreatePinModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Create Temporary User PIN</h3>
                <p className="text-xs text-slate-500">Requires Master PIN authorization</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreatePinModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  User Name / Description <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={pinForm.label}
                  onChange={(e) => setPinForm({ ...pinForm, label: e.target.value })}
                  placeholder="e.g. Ram (Storekeeper), Shyam (Night Shift)"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    New 4-Digit PIN <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={pinForm.pin}
                    onChange={(e) => setPinForm({ ...pinForm, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                    placeholder="••••"
                    className="w-full px-3.5 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    PIN Expiry
                  </label>
                  <select
                    value={pinForm.expiryHours}
                    onChange={(e) => setPinForm({ ...pinForm, expiryHours: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {EXPIRY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                <label className="block text-xs font-bold text-amber-900">
                  Master PIN Authorization <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={pinForm.masterPin}
                  onChange={(e) => setPinForm({ ...pinForm, masterPin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  placeholder="Enter 4-digit Master PIN"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-amber-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePinModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingPin}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {creatingPin ? 'Creating...' : 'Create Temporary PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Login Audit Logs &amp; Access PINs</h1>
            <p className="text-sm text-slate-500">
              View login history by PIN description and manage temporary expiring operator PINs using Master PIN.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          {isMasterLogin ? (
            <>
              <button
                onClick={() => setShowChangeMasterModal(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                Change Master PIN
              </button>
              <button
                onClick={() => setShowCreatePinModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                New Temp PIN
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              Master PIN Login Required to Create PINs
            </span>
          )}
          <button
            onClick={fetchAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Total Login Attempts</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
          <div className="text-xs font-semibold text-emerald-700">Successful Logins</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{stats.success}</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm">
          <div className="text-xs font-semibold text-rose-700">Failed Attempts</div>
          <div className="text-2xl font-black text-rose-600 mt-1">{stats.failed}</div>
        </div>
        {isMasterLogin ? (
          <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
            <div className="text-xs font-semibold text-indigo-700">Active Temp PINs</div>
            <div className="text-2xl font-black text-indigo-600 mt-1">
              {pins.filter((p) => !p.expiresAt || new Date(p.expiresAt) > new Date()).length}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
            <div className="text-xs font-semibold text-indigo-700">Today&apos;s Logins</div>
            <div className="text-2xl font-black text-indigo-600 mt-1">{stats.today}</div>
          </div>
        )}
      </div>

      {/* Tab Switcher */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setActiveTab('logs')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'logs' || !isMasterLogin
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Login Audit Logs ({logs.length})
        </button>
        {isMasterLogin && (
          <button
            onClick={() => setActiveTab('pins')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'pins'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Users className="w-4 h-4" />
            Temporary User PINs ({pins.length})
          </button>
        )}
      </div>

      {isMasterLogin && activeTab === 'pins' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Temporary User Access PINs</h2>
              <p className="text-xs text-slate-500">
                Actual PIN numbers are encrypted and never displayed. Only Master PIN can create or delete PINs.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-lg">
              <Lock className="w-3.5 h-3.5" />
              Master PIN Protected
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Description / Assigned To</th>
                  <th className="py-3 px-4">Created At</th>
                  <th className="py-3 px-4">Expires At</th>
                  <th className="py-3 px-4">Last Used</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pins.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No temporary user PINs created yet. Click &ldquo;New Temp PIN&rdquo; to create one.
                    </td>
                  </tr>
                ) : (
                  paginateArray(pins, pinsPage, pinsPageSize).map((p, idx) => {
                    const isExpired = p.expiresAt && new Date(p.expiresAt) < new Date();
                    return (
                      <tr key={p._id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-xs text-slate-400 font-medium">{(pinsPage - 1) * pinsPageSize + idx + 1}</td>
                        <td className="py-3 px-4 font-bold text-slate-800 text-xs">{p.label}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">{formatDateTime(p.createdAt)}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {p.expiresAt ? formatDateTime(p.expiresAt) : 'Never Expires'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500">{formatDateTime(p.lastUsedAt)}</td>
                        <td className="py-3 px-4">
                          {isExpired ? (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700">
                              Expired
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => setPinToDelete(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={pinsPage}
            totalItems={pins.length}
            pageSize={pinsPageSize}
            onPageChange={setPinsPage}
            onPageSizeChange={setPinsPageSize}
            itemLabel="PINs"
          />
        </div>
      ) : (
        /* Logs Table */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
            <div className="flex items-center gap-2">
              {['ALL', 'Success', 'Failed'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {st === 'ALL' ? 'All Logs' : st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search user, PIN description, IP..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Login Using (PIN Description)</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">IP Address</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Loading login logs...
                    </td>
                  </tr>
                ) : filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No login logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  paginateArray(filteredLogs, logsPage, logsPageSize).map((log, idx) => (
                    <tr key={log._id || idx} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 text-slate-400 text-xs font-medium">{(logsPage - 1) * logsPageSize + idx + 1}</td>
                      <td className="py-3 px-4 text-xs text-slate-700 font-medium whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {formatDateTime(log.loginAt)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 text-xs">
                          {log.pinLabel || log.userName || 'Unknown'}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {log.role || 'Operator'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">
                          <KeyRound className="w-3 h-3" />
                          {log.authMethod || 'PIN'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Monitor className="w-3.5 h-3.5 text-slate-400" />
                          {log.ipAddress || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {log.status === 'Success' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Success
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-bold">
                            <XCircle className="w-3.5 h-3.5" />
                            Failed
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{log.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={logsPage}
            totalItems={filteredLogs.length}
            pageSize={logsPageSize}
            onPageChange={setLogsPage}
            onPageSizeChange={setLogsPageSize}
            itemLabel="logs"
          />
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect, useMemo } from 'react';
import {
  Sliders, Plus, Edit3, Trash2, Check, X, Truck, Tag, Package, Layers, Scale, ArrowLeftRight, Search, RefreshCw
} from 'lucide-react';
import { apiRequest } from '../services/api';
import MasterPinModal from '../components/common/MasterPinModal';
import Pagination, { paginateArray } from '../components/common/Pagination';

const OPTION_TYPES = [
  { key: 'vehicle_type', label: 'Vehicle Types', icon: Truck, hint: 'Used in Vehicle Entry / Gate Entry' },
  { key: 'category', label: 'Product Categories', icon: Tag, hint: 'Used in Product Entry & Stock Search' },
  { key: 'main_unit', label: 'Main Units (Inward)', icon: Package, hint: 'Used in Product Entry (Bulk Pack)' },
  { key: 'base_unit', label: 'Base Units (Outward)', icon: Layers, hint: 'Used in Product Entry (Loose Piece)' },
  { key: 'sub_unit', label: 'Sub-Units', icon: Scale, hint: 'Used in Product Entry (e.g. g, ml, Kg)' },
  { key: 'movement_type', label: 'Movement Categories', icon: ArrowLeftRight, hint: 'Used in Stock Movement' },
];

export default function MasterSetup() {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('vehicle_type');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Add modal state
  const [showAddModal, setShowAddModal] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newValue, setNewValue] = useState('')
  const [saving, setSaving] = useState(false)

  // Edit state
  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState('');
  const [editValue, setEditValue] = useState('');

  const [toast, setToast] = useState(null);
  const [pinAction, setPinAction] = useState(null); // { type: 'edit' | 'delete', id, opt }

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const fetchOptions = async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/master-options');
      if (Array.isArray(data)) {
        setOptions(data);
      }
    } catch (err) {
      showToast(err.message || 'Failed to load master options', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOptions();
  }, []);

  const currentTabMeta = OPTION_TYPES.find((t) => t.key === activeTab) || OPTION_TYPES[0];

  const filteredOptions = useMemo(() => {
    return options.filter((o) => {
      if (o.type !== activeTab) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (o.label || '').toLowerCase().includes(q) || (o.value || '').toLowerCase().includes(q);
    });
  }, [options, activeTab, searchQuery]);

  const countsByType = useMemo(() => {
    const counts = {};
    for (const t of OPTION_TYPES) counts[t.key] = 0;
    for (const o of options) {
      if (counts[o.type] !== undefined) counts[o.type] += 1;
    }
    return counts;
  }, [options]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const labelTrimmed = newLabel.trim();
    const valueTrimmed = (newValue.trim() || labelTrimmed);
    if (!labelTrimmed) {
      showToast('Please enter a display label', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await apiRequest('/master-options', {
        method: 'POST',
        body: JSON.stringify({
          type: activeTab,
          value: valueTrimmed,
          label: labelTrimmed,
        }),
      });
      setOptions((prev) => [...prev, created]);
      setNewLabel('');
      setNewValue('');
      setShowAddModal(false);
      showToast('Option added successfully');
    } catch (err) {
      showToast(err.message || 'Failed to add option', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (opt) => {
    setPinAction({ type: 'edit', opt });
  };

  const executeAuthorizedAction = () => {
    if (!pinAction) return;
    if (pinAction.type === 'edit') {
      const opt = pinAction.opt;
      setEditingId(opt._id);
      setEditLabel(opt.label);
      setEditValue(opt.value);
    } else if (pinAction.type === 'delete') {
      executeDelete(pinAction.id);
    }
    setPinAction(null);
  };

  const executeDelete = async (id) => {
    try {
      await apiRequest(`/master-options/${id}`, { method: 'DELETE' });
      setOptions((prev) => prev.filter((o) => o._id !== id));
      showToast('Option deleted');
    } catch (err) {
      showToast(err.message || 'Failed to delete option', 'error');
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditLabel('');
    setEditValue('');
  };

  const handleSaveEdit = async (id) => {
    if (!editLabel.trim()) {
      showToast('Label cannot be empty', 'error');
      return;
    }
    try {
      const updated = await apiRequest(`/master-options/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          label: editLabel.trim(),
          value: (editValue.trim() || editLabel.trim()),
        }),
      });
      setOptions((prev) => prev.map((o) => (o._id === id ? updated : o)));
      cancelEdit();
      showToast('Option updated');
    } catch (err) {
      showToast(err.message || 'Failed to update option', 'error');
    }
  };

  const handleDelete = (id) => {
    setPinAction({ type: 'delete', id });
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <MasterPinModal
        isOpen={!!pinAction}
        title={pinAction?.type === 'delete' ? 'Master PIN Required to Delete' : 'Master PIN Required to Edit'}
        message="Enter Master PIN to authorize editing or deleting this dropdown option."
        onClose={() => setPinAction(null)}
        onVerified={executeAuthorizedAction}
      />
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold text-white transition-all ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Add Option Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Add {currentTabMeta.label}</h3>
                <p className="text-xs text-slate-500">{currentTabMeta.hint}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setNewLabel('');
                  setNewValue('');
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Display Label <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={`Enter new ${currentTabMeta.label.toLowerCase()} label...`}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Stored Value <span className="text-slate-400 font-normal">(optional, defaults to label)</span>
                </label>
                <input
                  type="text"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="e.g. Carton, Kg, DD Vehicle..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setNewLabel('');
                    setNewValue('');
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Option'}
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
            <Sliders className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Dropdown Master Setup</h1>
            <p className="text-sm text-slate-500">
              Manage dynamic dropdown options across Vehicle Entry, Product Entry, Stock Movement &amp; Stock Search.
            </p>
          </div>
        </div>
        <button
          onClick={fetchOptions}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {OPTION_TYPES.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => {
                setActiveTab(tab.key);
                cancelEdit();
              }}
              className={`text-left p-3.5 rounded-2xl border transition-all ${
                isActive
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-indigo-600'}`} />
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {countsByType[tab.key] || 0}
                </span>
              </div>
              <div className="font-semibold text-sm leading-tight">{tab.label}</div>
            </button>
          );
        })}
      </div>

      {/* Main Content Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/60">
          <div>
            <h2 className="text-base font-bold text-slate-900">{currentTabMeta.label}</h2>
            <p className="text-xs text-slate-500">{currentTabMeta.hint}</p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search options..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setNewLabel('');
                setNewValue('');
                setShowAddModal(true);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add {currentTabMeta.label}
            </button>
          </div>
        </div>

        {/* Options Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5 w-16">#</th>
                <th className="py-3 px-5">Display Label</th>
                <th className="py-3 px-5">Stored Value</th>
                <th className="py-3 px-5 text-right w-40">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    Loading options...
                  </td>
                </tr>
              ) : filteredOptions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-400">
                      No options found for {currentTabMeta.label}. Add one above!
                    </td>
                  </tr>
                ) : (
                paginateArray(filteredOptions, currentPage, pageSize).map((opt, idx) => {
                  const isEditing = editingId === opt._id;
                  return (
                    <tr key={opt._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-5 text-slate-400 font-medium">{(currentPage - 1) * pageSize + idx + 1}</td>
                      <td className="py-3 px-5 font-medium text-slate-800">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                        ) : (
                          opt.label
                        )}
                      </td>
                      <td className="py-3 px-5 text-slate-600 font-mono text-xs">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">{opt.value}</span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleSaveEdit(opt._id)}
                              className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors"
                              title="Save"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={cancelEdit}
                              className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
                              title="Cancel"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => startEdit(opt)}
                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDelete(opt._id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <Pagination
            currentPage={currentPage}
            totalItems={filteredOptions.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="options"
          />
        )}
      </div>
    </div>
  );
}

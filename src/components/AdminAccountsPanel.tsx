import React, { useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  History,
  AlertCircle,
  CheckCircle2,
  Crown,
  Calendar,
  Globe,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import { AdminAccount, AdminRole, Event } from '../types';
import { getAdminRoleLabel, PRIMARY_OWNER_EMAIL, useAdminAuth } from '../lib/adminAuth';

interface AdminAccountsPanelProps {
  events: Event[];
}

export function AdminAccountsPanel({ events }: AdminAccountsPanelProps) {
  const {
    admins,
    auditLog,
    currentAdmin,
    isSuperAdmin,
    addAdmin,
    removeAdmin,
    updateAdminRole,
  } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<AdminRole>('event_admin');
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>(() =>
    events.length > 0 ? [events[0].id] : []
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState('');

  // Inline edit state for changing an existing admin's role & allowed events
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AdminRole>('admin');
  const [editEventIds, setEditEventIds] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const eventMap = new Map(events.map((ev) => [ev.id, ev.name]));

  const toggleCreateEvent = (eventId: string) => {
    setSelectedEventIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  const toggleEditEvent = (eventId: string) => {
    setEditEventIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  const startEditing = (acc: AdminAccount) => {
    setError('');
    setSuccess('');
    setConfirmRemoveEmail(null);
    setEditingEmail(acc.email);
    setEditRole(acc.role);
    setEditEventIds(
      acc.allowedEventIds && acc.allowedEventIds.length > 0
        ? acc.allowedEventIds
        : events.length > 0
          ? [events[0].id]
          : []
    );
  };

  const handleSaveEdit = async (targetEmail: string) => {
    setError('');
    setSuccess('');
    setSavingEdit(true);
    try {
      await updateAdminRole(targetEmail, editRole, editRole === 'event_admin' ? editEventIds : []);
      setEditingEmail(null);
      setSuccess(`Adgangsniveau opdateret for ${targetEmail}.`);
    } catch (err: any) {
      setError(err.message || 'Kunne ikke opdatere adgangsniveau.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await addAdmin(email, name, role, role === 'event_admin' ? selectedEventIds : []);
      setSuccess(
        `${getAdminRoleLabel(role)}-adgang oprettet for ${email.trim().toLowerCase()}. De kan nu logge ind med deres Google-konto.`
      );
      setEmail('');
      setName('');
      setRole('event_admin');
    } catch (err: any) {
      setError(err.message || 'Kunne ikke tilføje admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRemove = async (targetEmail: string) => {
    setError('');
    setSuccess('');
    try {
      await removeAdmin(targetEmail);
      setConfirmRemoveEmail(null);
      setSuccess(`Admin-adgang fjernet for ${targetEmail}.`);
    } catch (err: any) {
      setError(err.message || 'Kunne ikke fjerne admin.');
    }
  };

  const filteredLog = auditLog.filter((entry) => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.actorName.toLowerCase().includes(q) ||
      entry.actorEmail.toLowerCase().includes(q) ||
      entry.action.toLowerCase().includes(q) ||
      (entry.target || '').toLowerCase().includes(q)
    );
  });

  const renderRoleBadge = (accRole: AdminRole) => {
    if (accRole === 'superadmin') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-900 bg-yellow-100 border border-yellow-300 px-2 py-0.5 rounded-md">
          <Crown className="w-3 h-3 text-amber-600" /> Superadmin
        </span>
      );
    }
    if (accRole === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
          <Globe className="w-3 h-3" /> Global Admin
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
        <Calendar className="w-3 h-3" /> Arrangements-admin
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Admin Role Levels Legend */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-blue-950">
            <Crown className="w-4 h-4 text-amber-600" />
            <span>Superadmin</span>
          </div>
          <p className="text-xs text-slate-600">
            Fuld adgang til alle arrangementer, vagtplaner, AI-rettelser, admin-konti, roller og aktivitetslog.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-blue-900">
            <Globe className="w-4 h-4 text-blue-700" />
            <span>Global Admin</span>
          </div>
          <p className="text-xs text-slate-600">
            Kan administrere alle arrangementer, vagter, deltagere, beskeder og AI-rettelser, men ikke oprette/slette admin-konti.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span>Arrangements-admin</span>
          </div>
          <p className="text-xs text-slate-600">
            Har kun adgang til det eller de udvalgte arrangementer du tildeler. Kan ikke se eller ændre andre arrangementer.
          </p>
        </div>
      </div>

      {/* Admin Accounts Management */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-800" />
              Admin-konti & rettigheder ({admins.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Administrer hvem der har adgang med Google-login, og om de er Superadmin, Global Admin eller kun har adgang til udvalgte arrangementer.
            </p>
          </div>
        </div>

        {/* Add new admin form (Superadmin only) */}
        {isSuperAdmin && (
          <form onSubmit={handleAddAdmin} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5">
            <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-blue-800" />
              <span>Tilføj ny admin</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Navn (f.eks. Mette Jensen)"
                className="sm:col-span-3 border border-slate-300 bg-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Google e-mail (f.eks. navn@fcskanderborg.dk)"
                className="sm:col-span-4 border border-slate-300 bg-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as AdminRole;
                  setRole(nextRole);
                  if (nextRole === 'event_admin' && selectedEventIds.length === 0 && events.length > 0) {
                    setSelectedEventIds([events[0].id]);
                  }
                }}
                className="sm:col-span-3 border border-slate-300 bg-white rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="event_admin">Arrangements-admin (udvalgt)</option>
                <option value="admin">Global Admin (alle)</option>
                <option value="superadmin">Superadmin (fuld adgang)</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="sm:col-span-2 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold px-3 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {submitting ? 'Gemmer...' : 'Giv adgang'}
              </button>
            </div>

            {role === 'event_admin' && (
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  Vælg hvilke arrangementer denne admin må få adgang til:
                </div>
                {events.length === 0 ? (
                  <p className="text-xs text-amber-700">
                    Opret et arrangement først for at kunne tildele det til en Arrangements-admin.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {events.map((ev) => {
                      const checked = selectedEventIds.includes(ev.id);
                      return (
                        <label
                          key={ev.id}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                            checked
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCreateEvent(ev.id)}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                          />
                          <span>{ev.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </form>
        )}

        {error && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-3.5 py-2.5 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="flex items-start gap-2 bg-green-50 border border-green-200 text-green-800 text-xs font-medium px-3.5 py-2.5 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        {/* Admins Table */}
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {admins.map((acc) => {
            const isOwner = acc.email.toLowerCase() === PRIMARY_OWNER_EMAIL;
            const isSelf = currentAdmin?.email.toLowerCase() === acc.email.toLowerCase();
            const isEditing = editingEmail === acc.email;
            const assignedEventNames = (acc.allowedEventIds || [])
              .map((id) => eventMap.get(id))
              .filter(Boolean) as string[];

            return (
              <div key={acc.email} className="px-4 py-3.5 bg-white hover:bg-slate-50/60 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 flex flex-wrap items-center gap-2">
                      <span className="truncate">{acc.name}</span>
                      {renderRoleBadge(acc.role)}
                      {isOwner && (
                        <span className="text-[11px] font-semibold text-slate-500">(Primær)</span>
                      )}
                      {isSelf && (
                        <span className="text-[11px] font-semibold text-green-700">(Dig)</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span className="font-mono">{acc.email}</span>
                      {acc.addedBy && acc.addedBy !== 'system' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Tilføjet af {acc.addedBy}</span>
                        </>
                      )}
                    </div>
                    {acc.role === 'event_admin' && !isEditing && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-slate-500 font-medium">Kun adgang til:</span>
                        {assignedEventNames.length > 0 ? (
                          assignedEventNames.map((evName) => (
                            <span
                              key={evName}
                              className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-md font-semibold"
                            >
                              {evName}
                            </span>
                          ))
                        ) : (
                          <span className="text-amber-700 font-medium">Ingen arrangementer valgt</span>
                        )}
                      </div>
                    )}
                  </div>

                  {isSuperAdmin && !isOwner && !isSelf && !isEditing && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditing(acc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-900 rounded-lg cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Redigér adgang
                      </button>

                      {confirmRemoveEmail === acc.email ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleConfirmRemove(acc.email)}
                            className="px-2.5 py-1.5 bg-red-600 text-white text-xs font-bold rounded-lg cursor-pointer"
                          >
                            Fjern
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveEmail(null)}
                            className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Fortryd
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveEmail(acc.email)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          title="Fjern admin-adgang"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Inline Access Editor */}
                {isEditing && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-bold text-slate-700">Admin-niveau:</label>
                        <select
                          value={editRole}
                          onChange={(e) => setEditRole(e.target.value as AdminRole)}
                          className="border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                        >
                          <option value="event_admin">Arrangements-admin (kun udvalgt)</option>
                          <option value="admin">Global Admin (alle arrangementer)</option>
                          <option value="superadmin">Superadmin (fuld adgang)</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => handleSaveEdit(acc.email)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> {savingEdit ? 'Gemmer...' : 'Gem adgang'}
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => setEditingEmail(null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Annuller
                        </button>
                      </div>
                    </div>

                    {editRole === 'event_admin' && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-600">
                          Tildelte arrangementer:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {events.map((ev) => {
                            const checked = editEventIds.includes(ev.id);
                            return (
                              <label
                                key={ev.id}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                                  checked
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleEditEvent(ev.id)}
                                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                                />
                                <span>{ev.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Activity / Audit Log */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-800" />
              Aktivitetslog (hvem ændrede hvad)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Viser de seneste {auditLog.length} handlinger udført af vagtledere og administratorer.
            </p>
          </div>
          <input
            type="text"
            value={logFilter}
            onChange={(e) => setLogFilter(e.target.value)}
            placeholder="Filtrer log (navn eller handling)..."
            className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-full sm:w-64 focus:ring-2 focus:ring-blue-600 outline-none"
          />
        </div>

        {filteredLog.length === 0 ? (
          <p className="text-sm text-slate-500 italic py-6 text-center">
            Ingen registrerede handlinger i loggen endnu.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[420px] overflow-y-auto">
            {filteredLog.map((entry) => (
              <div
                key={entry.id}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs bg-white"
              >
                <div>
                  <span className="font-bold text-slate-900">{entry.actorName}</span>{' '}
                  <span className="text-slate-700">{entry.action}</span>
                  {entry.target && (
                    <span className="text-blue-900 font-medium"> — {entry.target}</span>
                  )}
                </div>
                <span className="text-slate-400 font-mono tabular-nums shrink-0">
                  {new Date(entry.timestamp).toLocaleString('da-DK', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

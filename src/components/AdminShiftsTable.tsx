import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Day, Event, Shift, Task } from '../types';
import { formatDanishDate, getShiftCapacityStats } from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';
import {
  Table2,
  Save,
  RotateCcw,
  Search,
  Lock,
  Unlock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  SlidersHorizontal,
  Users,
  Loader2,
} from 'lucide-react';

interface AdminShiftsTableProps {
  activeEvent?: Event;
  eventDays: Day[];
  eventShifts: Shift[];
  tasksByShiftId: Map<string, Task[]>;
}

interface ShiftDraft {
  dayId: string;
  name: string;
  description: string;
  startTime: string;
  endTime: string;
  maxHelpers: string;
  maxYouth: string;
  disableSelfSignup: boolean;
}

function shiftToDraft(shift: Shift): ShiftDraft {
  return {
    dayId: shift.dayId,
    name: shift.name || '',
    description: shift.description || '',
    startTime: shift.startTime || '',
    endTime: shift.endTime || '',
    maxHelpers: shift.maxHelpers != null ? String(shift.maxHelpers) : '',
    maxYouth: shift.maxYouth != null ? String(shift.maxYouth) : '',
    disableSelfSignup: Boolean(shift.disableSelfSignup),
  };
}

function isDraftDirty(shift: Shift, draft?: ShiftDraft): boolean {
  if (!draft) return false;
  const orig = shiftToDraft(shift);
  return (
    draft.dayId !== orig.dayId ||
    draft.name.trim() !== orig.name.trim() ||
    draft.description.trim() !== orig.description.trim() ||
    draft.startTime.trim() !== orig.startTime.trim() ||
    draft.endTime.trim() !== orig.endTime.trim() ||
    draft.maxHelpers.trim() !== orig.maxHelpers.trim() ||
    draft.maxYouth.trim() !== orig.maxYouth.trim() ||
    draft.disableSelfSignup !== orig.disableSelfSignup
  );
}

export function AdminShiftsTable({
  activeEvent,
  eventDays,
  eventShifts,
  tasksByShiftId,
}: AdminShiftsTableProps) {
  const { logAdminAction } = useAdminAuth();

  const [drafts, setDrafts] = useState<Record<string, ShiftDraft>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [savingAll, setSavingAll] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState('');
  const [bannerError, setBannerError] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [dayFilter, setDayFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open_spots' | 'full' | 'missing_limits' | 'locked'>('all');

  // Bulk capacity helper
  const [showBulkTools, setShowBulkTools] = useState(false);
  const [bulkMaxHelpers, setBulkMaxHelpers] = useState('24');
  const [bulkMaxYouth, setBulkMaxYouth] = useState('8');

  const dayMap = useMemo(() => new Map(eventDays.map((d) => [d.id, d])), [eventDays]);

  const sortedRows = useMemo(() => {
    return eventShifts
      .map((shift) => {
        const day = dayMap.get(shift.dayId);
        const shiftTasks = tasksByShiftId.get(shift.id) || [];
        const stats = getShiftCapacityStats(shift, shiftTasks);
        return { shift, day, stats };
      })
      .sort((a, b) => {
        const dateCmp = (a.day?.date || '').localeCompare(b.day?.date || '');
        if (dateCmp !== 0) return dateCmp;
        const startCmp = (a.shift.startTime || '').localeCompare(b.shift.startTime || '');
        if (startCmp !== 0) return startCmp;
        return (a.shift.name || '').localeCompare(b.shift.name || '', 'da-DK');
      });
  }, [eventShifts, dayMap, tasksByShiftId]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedRows.filter(({ shift, day, stats }) => {
      if (dayFilter !== 'all' && shift.dayId !== dayFilter) return false;
      if (statusFilter === 'open_spots' && stats.isFull) return false;
      if (statusFilter === 'full' && !stats.isFull) return false;
      if (statusFilter === 'missing_limits' && shift.maxHelpers != null && shift.maxYouth != null) return false;
      if (statusFilter === 'locked' && !shift.disableSelfSignup) return false;

      if (!q) return true;
      const dateStr = day ? formatDanishDate(day.date).toLowerCase() : '';
      return (
        (shift.name || '').toLowerCase().includes(q) ||
        (shift.description || '').toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        (day?.date || '').toLowerCase().includes(q) ||
        (shift.startTime || '').toLowerCase().includes(q) ||
        (shift.endTime || '').toLowerCase().includes(q)
      );
    });
  }, [sortedRows, searchQuery, dayFilter, statusFilter]);

  const dirtyShifts = useMemo(() => {
    return eventShifts.filter((s) => isDraftDirty(s, drafts[s.id]));
  }, [eventShifts, drafts]);

  const getDraft = (shift: Shift): ShiftDraft => {
    return drafts[shift.id] || shiftToDraft(shift);
  };

  const updateField = <K extends keyof ShiftDraft>(shift: Shift, field: K, value: ShiftDraft[K]) => {
    setBannerSuccess('');
    setBannerError('');
    setSavedIds((prev) => {
      if (!prev[shift.id]) return prev;
      const next = { ...prev };
      delete next[shift.id];
      return next;
    });
    setRowErrors((prev) => {
      if (!prev[shift.id]) return prev;
      const next = { ...prev };
      delete next[shift.id];
      return next;
    });
    setDrafts((prev) => ({
      ...prev,
      [shift.id]: {
        ...(prev[shift.id] || shiftToDraft(shift)),
        [field]: value,
      },
    }));
  };

  const resetRow = (shiftId: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[shiftId];
      return next;
    });
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[shiftId];
      return next;
    });
  };

  const resetAll = () => {
    setDrafts({});
    setRowErrors({});
    setBannerError('');
    setBannerSuccess('');
  };

  const validateDraft = (draft: ShiftDraft): { valid: true; payload: Partial<Shift> } | { valid: false; message: string } => {
    const cleanName = draft.name.trim();
    if (!cleanName) {
      return { valid: false, message: 'Vagtnavn må ikke være tomt.' };
    }
    const cleanStart = draft.startTime.trim();
    const cleanEnd = draft.endTime.trim();
    if (!cleanStart || !cleanEnd) {
      return { valid: false, message: 'Både starttid og sluttid skal udfyldes.' };
    }

    let parsedMaxHelpers: number | null = null;
    if (draft.maxHelpers.trim() !== '') {
      const n = Number(draft.maxHelpers.trim());
      if (!Number.isInteger(n) || n < 1) {
        return { valid: false, message: 'Max antal skal være et helt tal på mindst 1 (eller tomt).' };
      }
      parsedMaxHelpers = n;
    }

    let parsedMaxYouth: number | null = null;
    if (draft.maxYouth.trim() !== '') {
      const n = Number(draft.maxYouth.trim());
      if (!Number.isInteger(n) || n < 0) {
        return { valid: false, message: 'Max unge skal være 0 eller højere (eller tomt).' };
      }
      if (parsedMaxHelpers !== null && n > parsedMaxHelpers) {
        return { valid: false, message: 'Max unge kan ikke overstige max antal i alt.' };
      }
      parsedMaxYouth = n;
    }

    return {
      valid: true,
      payload: {
        dayId: draft.dayId,
        name: cleanName,
        description: draft.description.trim(),
        startTime: cleanStart,
        endTime: cleanEnd,
        maxHelpers: parsedMaxHelpers,
        maxYouth: parsedMaxYouth,
        disableSelfSignup: draft.disableSelfSignup,
      },
    };
  };

  const saveSingleRow = async (shift: Shift, silentLog = false): Promise<boolean> => {
    const draft = drafts[shift.id];
    if (!draft || !isDraftDirty(shift, draft)) return true;

    const validated = validateDraft(draft);
    if (validated.valid === false) {
      setRowErrors((prev) => ({ ...prev, [shift.id]: validated.message }));
      return false;
    }

    setSavingIds((prev) => ({ ...prev, [shift.id]: true }));
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[shift.id];
      return next;
    });

    try {
      await updateDoc(doc(db, 'shifts', shift.id), validated.payload);
      if (!silentLog) {
        const day = dayMap.get(validated.payload.dayId || shift.dayId);
        const dayLabel = day ? formatDanishDate(day.date) : '';
        await logAdminAction(
          'Opdaterede vagt via tabel',
          `${validated.payload.name} (${dayLabel} ${validated.payload.startTime}-${validated.payload.endTime})`
        );
      }

      setDrafts((prev) => {
        const next = { ...prev };
        delete next[shift.id];
        return next;
      });
      setSavedIds((prev) => ({ ...prev, [shift.id]: true }));
      setTimeout(() => {
        setSavedIds((prev) => {
          if (!prev[shift.id]) return prev;
          const next = { ...prev };
          delete next[shift.id];
          return next;
        });
      }, 2500);
      return true;
    } catch (err: unknown) {
      console.error('Kunne ikke gemme vagt:', err);
      setRowErrors((prev) => ({
        ...prev,
        [shift.id]: 'Kunne ikke gemme ændringerne i databasen. Prøv igen.',
      }));
      return false;
    } finally {
      setSavingIds((prev) => ({ ...prev, [shift.id]: false }));
    }
  };

  const saveAllDirty = async () => {
    if (dirtyShifts.length === 0) return;
    setSavingAll(true);
    setBannerError('');
    setBannerSuccess('');

    let savedCount = 0;
    let failedCount = 0;

    for (const shift of dirtyShifts) {
      const ok = await saveSingleRow(shift, true);
      if (ok) savedCount++;
      else failedCount++;
    }

    if (savedCount > 0) {
      await logAdminAction(
        'Masse-opdaterede vagter i tabel',
        `${savedCount} ${savedCount === 1 ? 'vagt' : 'vagter'}${activeEvent ? ` (${activeEvent.name})` : ''}`
      );
      setBannerSuccess(
        `Gemte ændringer på ${savedCount} ${savedCount === 1 ? 'vagt' : 'vagter'}.`
      );
    }
    if (failedCount > 0) {
      setBannerError(
        `${failedCount} ${failedCount === 1 ? 'vagt' : 'vagter'} kunne ikke gemmes — tjek fejlbeskederne i tabellen.`
      );
    }
    setSavingAll(false);
  };

  const applyBulkLimitsToVisible = () => {
    if (filteredRows.length === 0) return;
    setBannerSuccess('');
    setBannerError('');
    setDrafts((prev) => {
      const next = { ...prev };
      filteredRows.forEach(({ shift }) => {
        const current = next[shift.id] || shiftToDraft(shift);
        next[shift.id] = {
          ...current,
          maxHelpers: bulkMaxHelpers.trim(),
          maxYouth: bulkMaxYouth.trim(),
        };
      });
      return next;
    });
    setBannerSuccess(
      `Udfyldte grænser på ${filteredRows.length} synlige vagter som kladde. Klik "Gem alle ændringer" for at gemme.`
    );
  };

  if (!activeEvent) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">
        Vælg først et arrangement for at se og redigere vagtoversigten.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Header & Controls */}
      <div className="p-5 border-b border-slate-200 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Table2 className="w-5 h-5 text-blue-800" />
              Vagtoversigt – redigér alle vagter ({sortedRows.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ret vagtnavn, beskrivelse, dato, start-/sluttid, max antal frivillige, max unge (13–17 år) og selvtilmelding direkte i tabellen.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBulkTools((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                showBulkTools
                  ? 'bg-blue-50 border-blue-300 text-blue-900'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Masse-sæt grænser
            </button>

            {dirtyShifts.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={savingAll}
                  onClick={resetAll}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Fortryd ({dirtyShifts.length})
                </button>
                <button
                  type="button"
                  disabled={savingAll}
                  onClick={saveAllDirty}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingAll ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Gemmer...
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" /> Gem alle ændringer ({dirtyShifts.length})
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Bulk Capacity Bar */}
        {showBulkTools && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-bold text-blue-950 mb-1">
                  Max personer pr. vagt
                </label>
                <input
                  type="number"
                  min={1}
                  value={bulkMaxHelpers}
                  onChange={(e) => setBulkMaxHelpers(e.target.value)}
                  placeholder="24"
                  className="w-28 bg-white border border-blue-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-blue-950 mb-1">
                  Max unge (13–17 år)
                </label>
                <input
                  type="number"
                  min={0}
                  value={bulkMaxYouth}
                  onChange={(e) => setBulkMaxYouth(e.target.value)}
                  placeholder="8"
                  className="w-28 bg-white border border-blue-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={applyBulkLimitsToVisible}
                disabled={filteredRows.length === 0}
                className="px-3.5 py-2 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-40"
              >
                Anvend på {filteredRows.length} viste vagter
              </button>
            </div>
            <p className="text-[11px] text-blue-900">
              Lad et felt stå tomt for ubegrænset. Ændringer gemmes først når du klikker <strong>Gem</strong>.
            </p>
          </div>
        )}

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Søg vagtnavn, dato eller tidspunkt..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>

          <select
            value={dayFilter}
            onChange={(e) => setDayFilter(e.target.value)}
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
          >
            <option value="all">Alle datoer ({eventDays.length})</option>
            {eventDays.map((d) => (
              <option key={d.id} value={d.id}>
                {formatDanishDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
          >
            <option value="all">Alle vagter ({sortedRows.length})</option>
            <option value="open_spots">Kun med ledige pladser</option>
            <option value="full">Kun fyldte vagter</option>
            <option value="missing_limits">Mangler max antal / unge-grænse</option>
            <option value="locked">Kun med låst selvtilmelding</option>
          </select>
        </div>

        {bannerSuccess && (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold px-3.5 py-2.5 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerSuccess}</span>
          </div>
        )}
        {bannerError && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold px-3.5 py-2.5 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{bannerError}</span>
          </div>
        )}
      </div>

      {/* Table */}
      {filteredRows.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          {sortedRows.length === 0
            ? 'Der er endnu ikke oprettet vagter på dette arrangement.'
            : 'Ingen vagter matcher dine nuværende filtre.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1140px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <th className="py-3 px-3.5">Dato</th>
                <th className="py-3 px-3.5">Vagtnavn</th>
                <th className="py-3 px-3">Beskrivelse</th>
                <th className="py-3 px-3">Start</th>
                <th className="py-3 px-3">Slut</th>
                <th className="py-3 px-3">Max antal</th>
                <th className="py-3 px-3">Max unge</th>
                <th className="py-3 px-3">Bemanding</th>
                <th className="py-3 px-3">Selvtilmelding</th>
                <th className="py-3 px-3.5 text-right">Handling</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRows.map(({ shift, stats }) => {
                const draft = getDraft(shift);
                const dirty = isDraftDirty(shift, drafts[shift.id]);
                const saving = Boolean(savingIds[shift.id]);
                const saved = Boolean(savedIds[shift.id]);
                const rowErr = rowErrors[shift.id];

                const draftMaxNum = draft.maxHelpers.trim() ? Number(draft.maxHelpers) : null;
                const draftYouthNum = draft.maxYouth.trim() ? Number(draft.maxYouth) : null;
                const overCapacityWarning =
                  (draftMaxNum !== null && !isNaN(draftMaxNum) && stats.totalAssigned > draftMaxNum) ||
                  (draftYouthNum !== null && !isNaN(draftYouthNum) && stats.youthCount > draftYouthNum);

                return (
                  <React.Fragment key={shift.id}>
                    <tr
                      className={`transition-colors ${
                        dirty
                          ? 'bg-amber-50/50'
                          : saved
                            ? 'bg-emerald-50/40'
                            : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      {/* Date */}
                      <td className="py-2.5 px-3.5 align-middle">
                        <select
                          value={draft.dayId}
                          onChange={(e) => updateField(shift, 'dayId', e.target.value)}
                          aria-label={`Dato for ${shift.name}`}
                          className="w-full min-w-[130px] border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-600 outline-none"
                        >
                          {eventDays.map((d) => (
                            <option key={d.id} value={d.id}>
                              {formatDanishDate(d.date, {
                                weekday: 'short',
                                day: 'numeric',
                                month: 'short',
                              })}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Shift Name */}
                      <td className="py-2.5 px-3.5 align-middle">
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) => updateField(shift, 'name', e.target.value)}
                          aria-label="Vagtnavn"
                          className="w-full min-w-[140px] border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-blue-600 outline-none"
                        />
                      </td>

                      {/* Shift Description */}
                      <td className="py-2.5 px-3 align-middle">
                        <input
                          type="text"
                          value={draft.description}
                          onChange={(e) => updateField(shift, 'description', e.target.value)}
                          placeholder="Valgfri info til frivillige..."
                          aria-label="Vagtbeskrivelse"
                          className="w-full min-w-[180px] border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs text-slate-700 focus:ring-2 focus:ring-blue-600 outline-none"
                        />
                      </td>

                      {/* Start Time */}
                      <td className="py-2.5 px-3 align-middle">
                        <input
                          type="time"
                          value={draft.startTime}
                          onChange={(e) => updateField(shift, 'startTime', e.target.value)}
                          aria-label="Starttid"
                          className="w-[104px] border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs font-mono font-semibold text-slate-800 focus:ring-2 focus:ring-blue-600 outline-none"
                        />
                      </td>

                      {/* End Time */}
                      <td className="py-2.5 px-3 align-middle">
                        <input
                          type="time"
                          value={draft.endTime}
                          onChange={(e) => updateField(shift, 'endTime', e.target.value)}
                          aria-label="Sluttid"
                          className="w-[104px] border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs font-mono font-semibold text-slate-800 focus:ring-2 focus:ring-blue-600 outline-none"
                        />
                      </td>

                      {/* Max Helpers */}
                      <td className="py-2.5 px-3 align-middle">
                        <input
                          type="number"
                          min={1}
                          value={draft.maxHelpers}
                          onChange={(e) => updateField(shift, 'maxHelpers', e.target.value)}
                          placeholder="Fri"
                          aria-label="Max antal frivillige"
                          className="w-20 border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 outline-none"
                        />
                      </td>

                      {/* Max Youth */}
                      <td className="py-2.5 px-3 align-middle">
                        <input
                          type="number"
                          min={0}
                          value={draft.maxYouth}
                          onChange={(e) => updateField(shift, 'maxYouth', e.target.value)}
                          placeholder="Fri"
                          aria-label="Max antal unge"
                          className="w-20 border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 outline-none"
                        />
                      </td>

                      {/* Live Staffing Info */}
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                        <div className="flex flex-col text-xs tabular-nums">
                          <span
                            className={`font-bold inline-flex items-center gap-1 ${
                              overCapacityWarning
                                ? 'text-red-700'
                                : stats.isFull
                                  ? 'text-emerald-700'
                                  : 'text-slate-800'
                            }`}
                          >
                            <Users className="w-3.5 h-3.5" />
                            {stats.totalAssigned}
                            {draftMaxNum !== null && !isNaN(draftMaxNum) ? ` / ${draftMaxNum}` : ''}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Unge: {stats.youthCount}
                            {draftYouthNum !== null && !isNaN(draftYouthNum) ? `/${draftYouthNum}` : ''}
                            {stats.waitlistCount > 0 ? ` · Kø: ${stats.waitlistCount}` : ''}
                          </span>
                        </div>
                      </td>

                      {/* Self Signup Toggle */}
                      <td className="py-2.5 px-3 align-middle">
                        <button
                          type="button"
                          onClick={() => updateField(shift, 'disableSelfSignup', !draft.disableSelfSignup)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                            draft.disableSelfSignup
                              ? 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          {draft.disableSelfSignup ? (
                            <>
                              <Lock className="w-3.5 h-3.5" /> Låst
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" /> Åben
                            </>
                          )}
                        </button>
                      </td>

                      {/* Row Actions */}
                      <td className="py-2.5 px-3.5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {dirty ? (
                            <>
                              <button
                                type="button"
                                disabled={saving || savingAll}
                                onClick={() => saveSingleRow(shift)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {saving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Save className="w-3.5 h-3.5" />
                                )}
                                Gem
                              </button>
                              <button
                                type="button"
                                disabled={saving || savingAll}
                                onClick={() => resetRow(shift.id)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded-lg cursor-pointer"
                                title="Fortryd ændringer på denne vagt"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : saved ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 px-2">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Gemt
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 px-1">Uændret</span>
                          )}

                          <Link
                            to={`/vagt/${shift.id}`}
                            className="p-1.5 text-slate-400 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Åbn vagtens medhjælperliste"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>

                    {(rowErr || overCapacityWarning) && (
                      <tr className={rowErr ? 'bg-red-50/70' : 'bg-amber-50/60'}>
                        <td colSpan={10} className="py-1.5 px-4 text-xs font-medium">
                          {rowErr ? (
                            <span className="text-red-700 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              {rowErr}
                            </span>
                          ) : (
                            <span className="text-amber-800 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              Bemærk: Der er allerede flere tilmeldte på vagten end den valgte grænse (ingen eksisterende frivillige slettes).
                            </span>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

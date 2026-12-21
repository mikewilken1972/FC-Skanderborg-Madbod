import React, { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Day, Event, Shift, TicketHandoutRecord } from '../types';
import {
  formatDanishDate,
  VolunteerTicketSummary,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';
import {
  Ticket,
  CheckCircle2,
  Clock,
  Search,
  Download,
  Phone,
  Users,
  Calendar,
  Minus,
  Plus,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

interface AdminTicketsPanelProps {
  activeEvent?: Event;
  eventDays: Day[];
  eventShifts: Shift[];
  ticketSummaries: VolunteerTicketSummary[];
  onSelectVolunteerKey?: (volunteerKey: string) => void;
}

export function AdminTicketsPanel({
  activeEvent,
  eventDays,
  eventShifts,
  ticketSummaries,
  onSelectVolunteerKey,
}: AdminTicketsPanelProps) {
  const { currentAdmin, logAdminAction } = useAdminAuth();

  const [viewMode, setViewMode] = useState<'overview' | 'per_shift'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'earned' | 'pending' | 'completed' | 'close'>('earned');
  const [selectedDayId, setSelectedDayId] = useState<string>('all');
  const [selectedShiftId, setSelectedShiftId] = useState<string>('all');
  const [onlyPendingInShiftView, setOnlyPendingInShiftView] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const dayMap = useMemo(() => new Map(eventDays.map((d) => [d.id, d])), [eventDays]);

  const stats = useMemo(() => {
    let totalEarnedTickets = 0;
    let totalHandedOut = 0;
    let totalRemaining = 0;
    let earnedPeopleCount = 0;
    let pendingPeopleCount = 0;
    let oneTicketCount = 0;
    let twoTicketsCount = 0;
    let threeTicketsCount = 0;
    let closePeopleCount = 0;

    ticketSummaries.forEach((v) => {
      if (v.earnedTickets > 0) {
        earnedPeopleCount++;
        totalEarnedTickets += v.earnedTickets;
        totalHandedOut += Math.min(v.earnedTickets, v.handedOutCount);
        totalRemaining += v.remainingTickets;
        if (v.remainingTickets > 0) pendingPeopleCount++;
        if (v.earnedTickets === 1) oneTicketCount++;
        else if (v.earnedTickets === 2) twoTicketsCount++;
        else if (v.earnedTickets >= 3) threeTicketsCount++;
      } else if (v.shiftCount === 1) {
        closePeopleCount++;
      }
    });

    return {
      totalEarnedTickets,
      totalHandedOut,
      totalRemaining,
      earnedPeopleCount,
      pendingPeopleCount,
      oneTicketCount,
      twoTicketsCount,
      threeTicketsCount,
      closePeopleCount,
    };
  }, [ticketSummaries]);

  const filteredOverview = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ticketSummaries.filter((v) => {
      if (statusFilter === 'earned' && v.earnedTickets === 0) return false;
      if (statusFilter === 'pending' && v.remainingTickets === 0) return false;
      if (statusFilter === 'completed' && (v.earnedTickets === 0 || v.remainingTickets > 0)) return false;
      if (statusFilter === 'close' && v.shiftCount !== 1) return false;

      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        v.team.toLowerCase().includes(q)
      );
    });
  }, [ticketSummaries, searchQuery, statusFilter]);

  const shiftsForSelectedDay = useMemo(() => {
    if (selectedDayId === 'all') return eventShifts;
    return eventShifts.filter((s) => s.dayId === selectedDayId);
  }, [eventShifts, selectedDayId]);

  const perShiftGroups = useMemo(() => {
    const summariesByShiftId = new Map<string, VolunteerTicketSummary[]>();
    ticketSummaries.forEach((summary) => {
      if (summary.earnedTickets === 0) return;
      summary.shifts.forEach((sRef) => {
        const list = summariesByShiftId.get(sRef.shiftId) || [];
        list.push(summary);
        summariesByShiftId.set(sRef.shiftId, list);
      });
    });

    const filteredDays =
      selectedDayId === 'all' ? eventDays : eventDays.filter((d) => d.id === selectedDayId);

    return filteredDays.map((day) => {
      const dayShifts = eventShifts
        .filter((s) => s.dayId === day.id)
        .filter((s) => selectedShiftId === 'all' || s.id === selectedShiftId)
        .map((shift) => {
          const allEarnedOnShift = (summariesByShiftId.get(shift.id) || []).slice().sort((a, b) => {
            if (b.remainingTickets !== a.remainingTickets) return b.remainingTickets - a.remainingTickets;
            return a.name.localeCompare(b.name, 'da-DK');
          });
          const displayed = onlyPendingInShiftView
            ? allEarnedOnShift.filter((v) => v.remainingTickets > 0)
            : allEarnedOnShift;
          const pendingTicketsOnShift = allEarnedOnShift.reduce((acc, v) => acc + v.remainingTickets, 0);
          return {
            shift,
            allEarnedOnShift,
            displayed,
            pendingTicketsOnShift,
          };
        });

      return { day, shifts: dayShifts };
    });
  }, [ticketSummaries, eventDays, eventShifts, selectedDayId, selectedShiftId, onlyPendingInShiftView]);

  const handleSetHandedOutCount = async (
    summary: VolunteerTicketSummary,
    nextCount: number,
    shiftId?: string
  ) => {
    if (!activeEvent) return;
    const clamped = Math.max(0, Math.min(summary.earnedTickets, nextCount));
    setSavingKey(summary.volunteerKey);
    try {
      const record: TicketHandoutRecord = {
        volunteerKey: summary.volunteerKey,
        name: summary.name,
        handedOutCount: clamped,
        handedOutAt: clamped > 0 ? new Date().toISOString() : '',
        handedOutBy: clamped > 0 ? currentAdmin?.name || currentAdmin?.email || 'Admin' : '',
        ...(shiftId && clamped > 0 ? { handedOutShiftId: shiftId } : {}),
      };

      await updateDoc(doc(db, 'events', activeEvent.id), {
        [`ticketHandouts.${summary.volunteerKey}`]: record,
      });

      await logAdminAction(
        clamped >= summary.earnedTickets
          ? 'Udleverede søndagsbillet'
          : clamped === 0
            ? 'Nulstillede billetudlevering'
            : 'Opdaterede billetudlevering',
        `${summary.name} (${clamped}/${summary.earnedTickets} billetter)`
      );
    } catch (err) {
      console.error('Kunne ikke opdatere billetudlevering:', err);
    } finally {
      setSavingKey(null);
    }
  };

  const handleExportTicketsCSV = () => {
    if (!activeEvent) return;
    const escape = (val?: string | number | null) =>
      `"${String(val ?? '').replace(/"/g, '""').replace(/\n/g, ' ')}"`;

    let csv =
      'Navn,Telefon,Email,Hold/Årgang,Antal vagter,Optjente søndagsbilletter,Udleveret,Mangler udlevering,Udleveret af,Udleveret dato,Vagter\n';

    ticketSummaries
      .filter((v) => v.earnedTickets > 0)
      .forEach((v) => {
        const shiftsText = v.shifts
          .map((s) => `${formatDanishDate(s.dayDate)} ${s.shiftName} (${s.startTime}-${s.endTime})`)
          .join(' | ');
        const handedAt = v.handedOutAt
          ? new Date(v.handedOutAt).toLocaleString('da-DK')
          : '';
        csv +=
          [
            escape(v.name),
            escape(v.phone),
            escape(v.email),
            escape(v.team),
            escape(v.shiftCount),
            escape(v.earnedTickets),
            escape(v.handedOutCount),
            escape(v.remainingTickets),
            escape(v.handedOutBy || ''),
            escape(handedAt),
            escape(shiftsText),
          ].join(',') + '\n';
      });

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `soendagsbilletter-${activeEvent.name.replace(/\s+/g, '-').toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!activeEvent) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">
        Vælg først et arrangement for at se optjente søndagsbilletter.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Optjente søndagsbilletter</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums flex items-center gap-2">
            <Ticket className="w-5 h-5 text-blue-800" />
            {stats.totalEarnedTickets}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {stats.oneTicketCount}×1 · {stats.twoTicketsCount}×2 · {stats.threeTicketsCount}×3 billetter
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4">
          <div className="text-xs font-semibold text-amber-900">Mangler udlevering</div>
          <div className="text-2xl font-extrabold text-amber-900 mt-1 tabular-nums">
            {stats.totalRemaining}
          </div>
          <div className="text-xs text-amber-800 mt-0.5 tabular-nums">
            Fordelt på {stats.pendingPeopleCount}{' '}
            {stats.pendingPeopleCount === 1 ? 'frivillig' : 'frivillige'}
          </div>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
          <div className="text-xs font-semibold text-emerald-900">Udleveret i alt</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-1 tabular-nums">
            {stats.totalHandedOut}
            <span className="text-sm font-semibold text-emerald-600">
              {' '}
              / {stats.totalEarnedTickets}
            </span>
          </div>
          <div className="text-xs text-emerald-800 mt-0.5 tabular-nums">
            {stats.earnedPeopleCount} optjeningsberettigede i alt
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Optjeningsregel</div>
          <div className="text-sm font-extrabold text-blue-950 mt-1.5">
            2 vagter = 1 · 4 = 2 · 6 = 3
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.closePeopleCount} har 1 vagt (mangler 1 til billet)
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Ticket className="w-5 h-5 text-blue-800" />
                Smukfest Søndagsbilletter
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatisk optælling af vagter pr. frivillig på {activeEvent.name}. Markér udlevering enten samlet eller pr. vagt.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewMode('overview')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    viewMode === 'overview'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Samlet oversigt ({stats.earnedPeopleCount})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('per_shift')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    viewMode === 'per_shift'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Udlevering pr. vagt
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportTicketsCSV}
                disabled={stats.earnedPeopleCount === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
            </div>
          </div>

          {viewMode === 'overview' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative sm:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Søg frivillig på navn, telefon, e-mail eller hold..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="earned">Alle med optjent billet ({stats.earnedPeopleCount})</option>
                <option value="pending">Mangler udlevering ({stats.pendingPeopleCount})</option>
                <option value="completed">
                  Fuldt udleveret ({stats.earnedPeopleCount - stats.pendingPeopleCount})
                </option>
                <option value="close">1 vagt – tæt på billet ({stats.closePeopleCount})</option>
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedDayId}
                onChange={(e) => {
                  setSelectedDayId(e.target.value);
                  setSelectedShiftId('all');
                }}
                className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="all">Alle dage ({eventDays.length})</option>
                {eventDays.map((d) => (
                  <option key={d.id} value={d.id}>
                    {formatDanishDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </option>
                ))}
              </select>

              <select
                value={selectedShiftId}
                onChange={(e) => setSelectedShiftId(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="all">Alle vagter ({shiftsForSelectedDay.length})</option>
                {shiftsForSelectedDay.map((s) => {
                  const d = dayMap.get(s.dayId);
                  return (
                    <option key={s.id} value={s.id}>
                      {d ? `${formatDanishDate(d.date)} · ` : ''}
                      {s.name} ({s.startTime}–{s.endTime})
                    </option>
                  );
                })}
              </select>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer ml-auto">
                <input
                  type="checkbox"
                  checked={onlyPendingInShiftView}
                  onChange={(e) => setOnlyPendingInShiftView(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 w-4 h-4"
                />
                <span>Vis kun dem der mangler udlevering</span>
              </label>
            </div>
          )}
        </div>

        {/* VIEW 1: OVERALL TABLE */}
        {viewMode === 'overview' && (
          <>
            {filteredOverview.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Ingen frivillige matcher den valgte filtrering.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-3 px-4">Frivillig</th>
                      <th className="py-3 px-4">Tilmeldte vagter</th>
                      <th className="py-3 px-3 text-center">Optjent</th>
                      <th className="py-3 px-4">Udlevering</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredOverview.map((v) => {
                      const isSaving = savingKey === v.volunteerKey;
                      const fullyHandedOut = v.earnedTickets > 0 && v.remainingTickets === 0;

                      return (
                        <tr
                          key={v.volunteerKey}
                          className={
                            fullyHandedOut
                              ? 'bg-emerald-50/30 hover:bg-emerald-50/50'
                              : 'bg-white hover:bg-slate-50/70'
                          }
                        >
                          <td className="py-3 px-4 align-top">
                            {onSelectVolunteerKey ? (
                              <button
                                type="button"
                                onClick={() => onSelectVolunteerKey(v.volunteerKey)}
                                className="font-bold text-blue-950 hover:text-blue-700 hover:underline text-left cursor-pointer"
                                title="Se alle vagter og brugerdata"
                              >
                                {v.name}
                              </button>
                            ) : (
                              <div className="font-bold text-slate-900">{v.name}</div>
                            )}
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {v.phone && (
                                <a
                                  href={`tel:${v.phone}`}
                                  className="inline-flex items-center gap-1 text-blue-800 hover:underline font-mono"
                                >
                                  <Phone className="w-3 h-3" /> {v.phone}
                                </a>
                              )}
                              {v.team && <span>· {v.team}</span>}
                              {v.ageGroup === 'ung' && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 font-semibold text-[11px]">
                                  Ung
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="text-xs font-bold text-slate-800 mb-1 tabular-nums">
                              {v.shiftCount} {v.shiftCount === 1 ? 'vagt' : 'vagter'}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {v.shifts.map((s) => (
                                <span
                                  key={s.shiftId}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                    s.checkedIn
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                      : 'bg-slate-50 border-slate-200 text-slate-700'
                                  }`}
                                >
                                  {formatDanishDate(s.dayDate, { day: 'numeric', month: 'short' })} · {s.shiftName}
                                </span>
                              ))}
                            </div>
                          </td>

                          <td className="py-3 px-3 align-top text-center whitespace-nowrap">
                            {v.earnedTickets > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-yellow-100 border border-yellow-300 text-blue-950 font-extrabold text-xs tabular-nums">
                                <Ticket className="w-3.5 h-3.5 text-amber-700" />
                                {v.earnedTickets} {v.earnedTickets === 1 ? 'billet' : 'billetter'}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 font-medium">
                                Mangler 1 vagt
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            {v.earnedTickets === 0 ? (
                              <span className="text-xs text-slate-400">Ikke optjent endnu</span>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                                    <button
                                      type="button"
                                      disabled={isSaving || v.handedOutCount <= 0}
                                      onClick={() => handleSetHandedOutCount(v, v.handedOutCount - 1)}
                                      className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                      title="Træk 1 fra"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="px-2.5 text-xs font-extrabold tabular-nums text-slate-900">
                                      {v.handedOutCount} / {v.earnedTickets}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isSaving || v.handedOutCount >= v.earnedTickets}
                                      onClick={() => handleSetHandedOutCount(v, v.handedOutCount + 1)}
                                      className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                      title="Læg 1 til"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {fullyHandedOut ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold">
                                      <CheckCircle2 className="w-3.5 h-3.5" /> Udleveret
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => handleSetHandedOutCount(v, v.earnedTickets)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      {isSaving ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      )}
                                      Markér udleveret
                                    </button>
                                  )}
                                </div>

                                {v.handedOutBy && v.handedOutCount > 0 && (
                                  <div className="text-[11px] text-slate-500">
                                    Udleveret af {v.handedOutBy}
                                    {v.handedOutAt
                                      ? ` · ${new Date(v.handedOutAt).toLocaleDateString('da-DK', {
                                          day: 'numeric',
                                          month: 'short',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}`
                                      : ''}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* VIEW 2: PER-SHIFT HANDOUT CHECKLIST */}
        {viewMode === 'per_shift' && (
          <div className="p-5 space-y-6 bg-slate-50/50">
            {perShiftGroups.every((g) => g.shifts.length === 0) ? (
              <div className="text-center py-8 text-sm text-slate-500">
                Ingen vagter fundet for det valgte filter.
              </div>
            ) : (
              perShiftGroups.map(({ day, shifts }) => {
                if (shifts.length === 0) return null;
                return (
                  <div key={day.id} className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-200">
                      <h3 className="text-base font-extrabold text-slate-900 capitalize flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-blue-800" />
                        {formatDanishDate(day.date, {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                        })}
                      </h3>
                      {(day.dayManager?.name || day.committeeResponsible?.name) && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {day.dayManager?.name && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 font-semibold">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Dagsansvarlig: {day.dayManager.name}
                              {day.dayManager.phone ? ` (${day.dayManager.phone})` : ''}
                            </span>
                          )}
                          {day.committeeResponsible?.name && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-yellow-50 border border-yellow-300 text-amber-950 font-semibold">
                              <Users className="w-3.5 h-3.5" />
                              Smukfest-udvalg: {day.committeeResponsible.name}
                              {day.committeeResponsible.phone ? ` (${day.committeeResponsible.phone})` : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {shifts.map(({ shift, allEarnedOnShift, displayed, pendingTicketsOnShift }) => (
                        <div
                          key={shift.id}
                          className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                        >
                          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-sm text-slate-900">{shift.name}</div>
                              <div className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {shift.startTime}–{shift.endTime}
                              </div>
                            </div>
                            <div className="text-right">
                              {pendingTicketsOnShift > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-xs font-extrabold tabular-nums">
                                  <Ticket className="w-3.5 h-3.5" />
                                  {pendingTicketsOnShift}{' '}
                                  {pendingTicketsOnShift === 1 ? 'billet mangler' : 'billetter mangler'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {allEarnedOnShift.length > 0 ? 'Alle udleveret' : 'Ingen billetter'}
                                </span>
                              )}
                            </div>
                          </div>

                          {displayed.length === 0 ? (
                            <div className="p-4 text-xs text-slate-400 italic">
                              {allEarnedOnShift.length === 0
                                ? 'Ingen frivillige på denne vagt har optjent søndagsbillet (kræver min. 2 vagter).'
                                : 'Alle optjente søndagsbilletter på denne vagt er allerede udleveret.'}
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {displayed.map((v) => {
                                const isSaving = savingKey === v.volunteerKey;
                                const done = v.remainingTickets === 0;
                                return (
                                  <div
                                    key={v.volunteerKey}
                                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                                  >
                                    <div className="min-w-0">
                                      {onSelectVolunteerKey ? (
                                        <button
                                          type="button"
                                          onClick={() => onSelectVolunteerKey(v.volunteerKey)}
                                          className="font-bold text-sm text-blue-950 hover:text-blue-700 hover:underline truncate block max-w-full text-left cursor-pointer"
                                          title="Se alle vagter og brugerdata"
                                        >
                                          {v.name}
                                        </button>
                                      ) : (
                                        <div className="font-bold text-sm text-slate-900 truncate">
                                          {v.name}
                                        </div>
                                      )}
                                      <div className="text-xs text-slate-500 tabular-nums">
                                        {v.shiftCount} vagter ·{' '}
                                        <span className="font-semibold text-slate-700">
                                          {v.earnedTickets} optjent
                                        </span>
                                        {v.handedOutCount > 0 && ` · ${v.handedOutCount} udleveret`}
                                      </div>
                                    </div>

                                    {done ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold shrink-0">
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Udleveret
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() =>
                                          handleSetHandedOutCount(v, v.earnedTickets, shift.id)
                                        }
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                                      >
                                        {isSaving ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Ticket className="w-3.5 h-3.5 text-yellow-300" />
                                        )}
                                        Udlever {v.remainingTickets}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}

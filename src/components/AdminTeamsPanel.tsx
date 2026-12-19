import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, updateDoc } from 'firebase/firestore';
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Copy,
  Download,
  CheckCircle2,
  AlertCircle,
  Minus,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Event, Task, TeamQuota } from '../types';
import {
  DEFAULT_FCS_TEAMS,
  ResolvedVolunteer,
  buildTeamProgressSummaries,
  formatContactDescription,
  getEventTeams,
  normalizeTeamName,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';

interface AdminTeamsPanelProps {
  activeEvent?: Event;
  eventVolunteers: ResolvedVolunteer[];
  eventTasks: Task[];
}

export function AdminTeamsPanel({
  activeEvent,
  eventVolunteers,
  eventTasks,
}: AdminTeamsPanelProps) {
  const { logAdminAction } = useAdminAuth();

  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamQuota, setNewTeamQuota] = useState('10');
  const [saving, setSaving] = useState(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editQuota, setEditQuota] = useState('0');
  const [syncExistingVolunteers, setSyncExistingVolunteers] = useState(true);

  // 2-step delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const currentTeams = useMemo(() => getEventTeams(activeEvent), [activeEvent]);
  const isUsingDefaultFallback = Boolean(activeEvent && !Array.isArray(activeEvent.teams));

  const overview = useMemo(
    () => buildTeamProgressSummaries(eventVolunteers, activeEvent),
    [eventVolunteers, activeEvent]
  );

  const summaryById = useMemo(
    () => new Map(overview.teams.map((t) => [t.id, t])),
    [overview.teams]
  );

  const persistTeams = async (nextTeams: TeamQuota[], auditAction: string, auditTarget: string) => {
    if (!activeEvent) return;
    await updateDoc(doc(db, 'events', activeEvent.id), {
      teams: nextTeams,
    });
    await logAdminAction(auditAction, `${auditTarget} (${activeEvent.name})`);
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;
    setErrorMsg('');

    const trimmed = newTeamName.trim();
    if (!trimmed) {
      setErrorMsg('Indtast et holdnavn.');
      return;
    }

    const norm = normalizeTeamName(trimmed);
    if (currentTeams.some((t) => normalizeTeamName(t.name) === norm)) {
      setErrorMsg(`Holdet "${trimmed}" findes allerede på listen.`);
      return;
    }

    const parsedQuota = Math.max(0, parseInt(newTeamQuota, 10) || 0);
    const id = `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextTeams: TeamQuota[] = [...currentTeams, { id, name: trimmed, requiredShifts: parsedQuota }];

    setSaving(true);
    try {
      await persistTeams(nextTeams, 'Tilføjede hold til holdliste', `${trimmed} (krav: ${parsedQuota} vagter)`);
      setNewTeamName('');
      setNewTeamQuota('10');
    } catch (err) {
      console.error('Fejl ved oprettelse af hold:', err);
      setErrorMsg('Kunne ikke gemme det nye hold. Prøv igen.');
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (team: TeamQuota) => {
    setErrorMsg('');
    setEditingId(team.id);
    setEditName(team.name);
    setEditQuota(String(team.requiredShifts));
    setSyncExistingVolunteers(true);
  };

  const handleSaveEdit = async (originalTeam: TeamQuota) => {
    if (!activeEvent) return;
    setErrorMsg('');

    const trimmed = editName.trim();
    if (!trimmed) {
      setErrorMsg('Holdnavn må ikke være tomt.');
      return;
    }

    const norm = normalizeTeamName(trimmed);
    if (
      currentTeams.some(
        (t) => t.id !== originalTeam.id && normalizeTeamName(t.name) === norm
      )
    ) {
      setErrorMsg(`Et andet hold hedder allerede "${trimmed}".`);
      return;
    }

    const parsedQuota = Math.max(0, parseInt(editQuota, 10) || 0);
    const nameChanged = normalizeTeamName(originalTeam.name) !== norm;
    const nextTeams = currentTeams.map((t) =>
      t.id === originalTeam.id ? { ...t, name: trimmed, requiredShifts: parsedQuota } : t
    );

    setSavingRowId(originalTeam.id);
    try {
      await persistTeams(
        nextTeams,
        'Opdaterede hold i holdliste',
        `${trimmed} (krav: ${parsedQuota} vagter)`
      );

      // Optionally rename team label on existing tasks so historical registrations remain matched
      if (nameChanged && syncExistingVolunteers) {
        const oldNorm = normalizeTeamName(originalTeam.name);
        const tasksToUpdate = eventTasks.filter((task) => {
          const details = task.volunteerDetails || {};
          return Object.values(details).some((v) => normalizeTeamName(v.team) === oldNorm);
        });

        await Promise.all(
          tasksToUpdate.map((task) => {
            const nextDetails = { ...(task.volunteerDetails || {}) };
            Object.keys(nextDetails).forEach((key) => {
              if (normalizeTeamName(nextDetails[key].team) === oldNorm) {
                nextDetails[key] = { ...nextDetails[key], team: trimmed };
              }
            });
            const singleDetail =
              task.isDirectBooking && task.assignedTo ? nextDetails[task.assignedTo] : undefined;
            return updateDoc(doc(db, 'tasks', task.id), {
              volunteerDetails: nextDetails,
              ...(singleDetail ? { description: formatContactDescription(singleDetail) } : {}),
            });
          })
        );
      }

      setEditingId(null);
    } catch (err) {
      console.error('Fejl ved redigering af hold:', err);
      setErrorMsg('Kunne ikke gemme ændringer på holdet. Prøv igen.');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleQuickAdjustQuota = async (team: TeamQuota, delta: number) => {
    if (!activeEvent) return;
    const nextQuota = Math.max(0, (Number(team.requiredShifts) || 0) + delta);
    if (nextQuota === team.requiredShifts) return;

    const nextTeams = currentTeams.map((t) =>
      t.id === team.id ? { ...t, requiredShifts: nextQuota } : t
    );

    setSavingRowId(team.id);
    setErrorMsg('');
    try {
      await persistTeams(nextTeams, 'Ændrede vagtkrav for hold', `${team.name}: ${nextQuota} vagter`);
    } catch (err) {
      console.error('Fejl ved opdatering af vagtkrav:', err);
      setErrorMsg('Kunne ikke opdatere vagtkravet.');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleMoveTeam = async (index: number, direction: 'up' | 'down') => {
    if (!activeEvent) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= currentTeams.length) return;

    const nextTeams = [...currentTeams];
    [nextTeams[index], nextTeams[targetIdx]] = [nextTeams[targetIdx], nextTeams[index]];

    setSavingRowId(currentTeams[index].id);
    try {
      await persistTeams(nextTeams, 'Ændrede rækkefølge i holdliste', currentTeams[index].name);
    } catch (err) {
      console.error('Fejl ved flytning af hold:', err);
      setErrorMsg('Kunne ikke ændre rækkefølgen.');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDeleteTeam = async (team: TeamQuota) => {
    if (!activeEvent) return;
    if (confirmDeleteId !== team.id) {
      setConfirmDeleteId(team.id);
      setTimeout(() => {
        setConfirmDeleteId((prev) => (prev === team.id ? null : prev));
      }, 4500);
      return;
    }

    const nextTeams = currentTeams.filter((t) => t.id !== team.id);
    setSavingRowId(team.id);
    setErrorMsg('');
    try {
      await persistTeams(nextTeams, 'Fjernede hold fra holdliste', team.name);
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('Fejl ved sletning af hold:', err);
      setErrorMsg('Kunne ikke fjerne holdet.');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleAdoptLegacyTeam = async (legacyName: string) => {
    if (!activeEvent) return;
    const norm = normalizeTeamName(legacyName);
    if (currentTeams.some((t) => normalizeTeamName(t.name) === norm)) return;

    const id = `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextTeams: TeamQuota[] = [
      ...currentTeams,
      { id, name: legacyName.trim(), requiredShifts: 10 },
    ];
    setSaving(true);
    try {
      await persistTeams(nextTeams, 'Tilføjede eksisterende hold til holdliste', legacyName.trim());
    } catch (err) {
      console.error(err);
      setErrorMsg('Kunne ikke tilføje holdet.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadDefaults = async () => {
    if (!activeEvent) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await persistTeams(DEFAULT_FCS_TEAMS, 'Indlæste standard holdliste', `${DEFAULT_FCS_TEAMS.length} hold`);
    } catch (err) {
      console.error(err);
      setErrorMsg('Kunne ikke indlæse standard holdlisten.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPublicLink = async () => {
    if (!activeEvent) return;
    const url = `${window.location.origin}/event/${activeEvent.id}/hold`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleExportCSV = () => {
    if (!activeEvent) return;
    const escape = (val?: string | number | null) =>
      `"${String(val ?? '').replace(/"/g, '""').replace(/\n/g, ' ')}"`;

    let csv = 'Holdnavn,Krav (vagter),Tilmeldte vagter,Mangler,Opfyldelse (%),Unikke frivillige,Status\n';
    overview.teams.forEach((t) => {
      const statusLabel =
        t.requiredShifts === 0
          ? 'Ingen kvote'
          : t.remainingShifts === 0
            ? 'I mål'
            : `Mangler ${t.remainingShifts}`;
      csv +=
        [
          escape(t.name),
          escape(t.requiredShifts),
          escape(t.bookedShifts),
          escape(t.remainingShifts),
          escape(`${t.completionPercent}%`),
          escape(t.uniqueVolunteers),
          escape(statusLabel),
        ].join(',') + '\n';
    });

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `holdstatus-${activeEvent.name.replace(/\s+/g, '-').toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!activeEvent) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">
        Vælg først et arrangement for at administrere holdlisten og vagtkvoter.
      </div>
    );
  }

  const overallPercent =
    overview.totalRequired > 0
      ? Math.round((overview.totalBookedPredefined / overview.totalRequired) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Hold i listen</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {currentTeams.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {overview.quotaTeamsCount} hold med vagtkrav
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Samlet kvote-opfyldelse</div>
          <div className="text-2xl font-extrabold text-blue-900 mt-1 tabular-nums">
            {overview.totalBookedPredefined}
            <span className="text-sm font-semibold text-slate-400"> / {overview.totalRequired}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {overview.totalRequired > 0 ? `${overallPercent}% af holdenes samlede krav` : 'Intet krav sat endnu'}
          </div>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
          <div className="text-xs font-semibold text-emerald-900">Hold i mål</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-1 tabular-nums">
            {overview.fulfilledTeamsCount}
            <span className="text-sm font-semibold text-emerald-600"> / {overview.quotaTeamsCount}</span>
          </div>
          <div className="text-xs text-emerald-800 mt-0.5">Har besat deres vagtkrav</div>
        </div>

        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4">
          <div className="text-xs font-semibold text-amber-900">Mangler på tværs af hold</div>
          <div className="text-2xl font-extrabold text-amber-900 mt-1 tabular-nums">
            {overview.totalRemaining}
          </div>
          <div className="text-xs text-amber-800 mt-0.5 tabular-nums">
            {overview.unassignedShifts > 0
              ? `+ ${overview.unassignedShifts} tilmeldinger uden hold`
              : 'Alle tilmeldinger har et hold'}
          </div>
        </div>
      </div>

      {/* Main Management Card */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-800" />
                Holdliste & vagtkvoter
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Holdene herunder vises som valgmuligheder ved tilmelding, og status vises for de frivillige på den offentlige holdoversigt.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/event/${activeEvent.id}/hold`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Åbn holdoversigt
              </Link>
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Link kopieret!' : 'Kopiér link'}
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={currentTeams.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
            </div>
          </div>

          {isUsingDefaultFallback && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2.5 text-xs text-blue-950">
              Standard holdliste for FC Skanderborg er aktiv. Så snart du tilføjer, redigerer eller ændrer et vagtkrav, gemmes listen specifikt på{' '}
              <span className="font-bold">{activeEvent.name}</span>.
            </div>
          )}

          {/* Add new team form */}
          <form onSubmit={handleAddTeam} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1">
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nyt holdnavn</label>
              <input
                type="text"
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="f.eks. U15 Drenge, U14 Piger, Senior 1..."
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vagtkrav (antal vagter)
              </label>
              <input
                type="number"
                min={0}
                max={999}
                value={newTeamQuota}
                onChange={(e) => setNewTeamQuota(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={saving || !newTeamName.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Tilføj hold
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Teams Table */}
        {currentTeams.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600 font-medium">
              Der er ingen hold i den foruddefinerede liste på dette arrangement endnu.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={handleLoadDefaults}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Indlæs FC Skanderborg standardliste ({DEFAULT_FCS_TEAMS.length} hold)
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-3 w-16 text-center">Orden</th>
                  <th className="py-3 px-4">Holdnavn</th>
                  <th className="py-3 px-4 w-44">Vagtkrav</th>
                  <th className="py-3 px-4">Besat / Fremdrift</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Handlinger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {currentTeams.map((team, idx) => {
                  const summary = summaryById.get(team.id);
                  const booked = summary?.bookedShifts ?? 0;
                  const uniqueVols = summary?.uniqueVolunteers ?? 0;
                  const remaining = Math.max(0, team.requiredShifts - booked);
                  const pct =
                    team.requiredShifts > 0
                      ? Math.round((booked / team.requiredShifts) * 100)
                      : booked > 0
                        ? 100
                        : 0;
                  const barWidth = Math.min(100, pct);
                  const isEditing = editingId === team.id;
                  const isBusy = savingRowId === team.id;

                  return (
                    <tr
                      key={team.id}
                      className={
                        isEditing
                          ? 'bg-blue-50/40'
                          : team.requiredShifts > 0 && remaining === 0
                            ? 'bg-emerald-50/25 hover:bg-emerald-50/40'
                            : 'bg-white hover:bg-slate-50/70'
                      }
                    >
                      {/* Reorder */}
                      <td className="py-3 px-3 text-center align-middle">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0 || isBusy}
                            onClick={() => handleMoveTeam(idx, 'up')}
                            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 cursor-pointer"
                            title="Flyt op"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === currentTeams.length - 1 || isBusy}
                            onClick={() => handleMoveTeam(idx, 'down')}
                            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded disabled:opacity-25 cursor-pointer"
                            title="Flyt ned"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* Team Name */}
                      <td className="py-3 px-4 align-middle">
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full max-w-xs border border-blue-400 bg-white rounded-lg px-2.5 py-1.5 text-sm font-semibold focus:ring-2 focus:ring-blue-600 outline-none"
                            />
                            {normalizeTeamName(editName) !== normalizeTeamName(team.name) && booked > 0 && (
                              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={syncExistingVolunteers}
                                  onChange={(e) => setSyncExistingVolunteers(e.target.checked)}
                                  className="rounded border-slate-300 text-blue-700"
                                />
                                <span>Opdatér også holdnavn på {booked} eksisterende tilmeldinger</span>
                              </label>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div className="font-bold text-slate-900">{team.name}</div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {uniqueVols} {uniqueVols === 1 ? 'frivillig' : 'frivillige'}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Required Shifts Quota */}
                      <td className="py-3 px-4 align-middle">
                        {isEditing ? (
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={editQuota}
                            onChange={(e) => setEditQuota(e.target.value)}
                            className="w-24 border border-blue-400 bg-white rounded-lg px-2.5 py-1.5 text-sm font-mono tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
                          />
                        ) : (
                          <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
                            <button
                              type="button"
                              disabled={isBusy || team.requiredShifts <= 0}
                              onClick={() => handleQuickAdjustQuota(team, -1)}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              title="Sænk krav med 1"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-mono font-bold text-slate-900 tabular-nums min-w-[2.5rem] text-center">
                              {team.requiredShifts}
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickAdjustQuota(team, 1)}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              title="Øg krav med 1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>

                      {/* Booked & Progress Bar */}
                      <td className="py-3 px-4 align-middle">
                        <div className="space-y-1 max-w-[200px]">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-mono font-bold text-slate-900">
                              {booked}
                              {team.requiredShifts > 0 ? ` / ${team.requiredShifts}` : ' vagter'}
                            </span>
                            {team.requiredShifts > 0 && (
                              <span className="font-semibold text-slate-500">{pct}%</span>
                            )}
                          </div>
                          {team.requiredShifts > 0 && (
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  remaining === 0
                                    ? 'bg-emerald-600'
                                    : pct >= 50
                                      ? 'bg-blue-700'
                                      : 'bg-amber-500'
                                }`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Status Text (never color alone) */}
                      <td className="py-3 px-4 align-middle whitespace-nowrap text-xs font-semibold tabular-nums">
                        {team.requiredShifts === 0 ? (
                          <span className="text-slate-500">Ingen kvote</span>
                        ) : remaining === 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> I mål
                          </span>
                        ) : (
                          <span className="text-amber-800">
                            Mangler {remaining} {remaining === 1 ? 'vagt' : 'vagter'}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSaveEdit(team)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              Gem
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setEditingId(null)}
                              className="p-1.5 text-slate-500 hover:bg-slate-200 rounded-lg cursor-pointer"
                              title="Annuller"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEditing(team)}
                              className="p-1.5 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="Rediger holdnavn og krav"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteTeam(team)}
                              className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                confirmDeleteId === team.id
                                  ? 'bg-red-600 text-white'
                                  : 'text-slate-500 hover:text-red-600 hover:bg-red-50'
                              }`}
                              title="Fjern hold fra listen (sletter ikke eksisterende tilmeldinger)"
                            >
                              {confirmDeleteId === team.id ? 'Fjern?' : <Trash2 className="w-4 h-4" />}
                            </button>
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
      </div>

      {/* Legacy / unlisted team names found in existing volunteer registrations */}
      {overview.extraTeams.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-amber-950">
              Øvrige holdnavne fra tidligere tilmeldinger ({overview.extraTeams.length})
            </h3>
            <p className="text-xs text-amber-900 mt-0.5">
              Disse holdnavne står på eksisterende tilmeldinger, men er ikke i den foruddefinerede liste endnu. Ingen data er slettet — du kan tilføje dem til listen med et klik.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {overview.extraTeams.map((extra) => (
              <div
                key={extra.id}
                className="inline-flex items-center gap-2.5 bg-white border border-amber-300 rounded-xl px-3 py-2 text-xs"
              >
                <span className="font-bold text-slate-900">{extra.name}</span>
                <span className="text-slate-500 tabular-nums">
                  {extra.bookedShifts} {extra.bookedShifts === 1 ? 'vagt' : 'vagter'}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleAdoptLegacyTeam(extra.name)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3 h-3" /> Tilføj til liste
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

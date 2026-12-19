import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flag,
  Search,
  Users,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Day, Event, Shift, Task } from '../types';
import {
  ResolvedVolunteer,
  TeamProgressSummary,
  buildTeamProgressSummaries,
  extractTaskVolunteers,
  formatDanishDate,
  isRealEvent,
} from '../lib/volunteerUtils';

type StatusFilter = 'all' | 'missing' | 'fulfilled';
type SortMode = 'default' | 'most_missing' | 'most_booked';

export function TeamStatusView() {
  const { eventId: routeEventId } = useParams<{ eventId?: string }>();
  const navigate = useNavigate();

  const [events, setEvents] = useState<Event[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedEventId, setSelectedEventId] = useState<string>(routeEventId || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  useEffect(() => {
    if (routeEventId) {
      setSelectedEventId(routeEventId);
    }
  }, [routeEventId]);

  useEffect(() => {
    const unsubEvents = onSnapshot(
      query(collection(db, 'events')),
      (snap) => {
        const loaded: Event[] = [];
        snap.forEach((docSnap) => {
          const ev = { id: docSnap.id, ...docSnap.data() } as Event;
          if (isRealEvent(ev)) loaded.push(ev);
        });
        loaded.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });
        setEvents(loaded);
        setLoading(false);
      },
      (err) => {
        console.error(err);
        setLoading(false);
      }
    );

    const unsubDays = onSnapshot(query(collection(db, 'days')), (snap) => {
      const loaded: Day[] = [];
      snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Day));
      loaded.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      setDays(loaded);
    });

    const unsubShifts = onSnapshot(query(collection(db, 'shifts')), (snap) => {
      const loaded: Shift[] = [];
      snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Shift));
      loaded.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      setShifts(loaded);
    });

    const unsubTasks = onSnapshot(query(collection(db, 'tasks')), (snap) => {
      const loaded: Task[] = [];
      snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Task));
      setTasks(loaded);
    });

    return () => {
      unsubEvents();
      unsubDays();
      unsubShifts();
      unsubTasks();
    };
  }, []);

  useEffect(() => {
    if (events.length > 0 && (!selectedEventId || !events.some((e) => e.id === selectedEventId))) {
      setSelectedEventId(events[0].id);
    }
  }, [events, selectedEventId]);

  const activeEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId),
    [events, selectedEventId]
  );

  const eventVolunteers = useMemo(() => {
    if (!activeEvent) return [] as ResolvedVolunteer[];
    const eventDays = days.filter((d) => !d.eventId || d.eventId === activeEvent.id);
    const dayMap = new Map<string, Day>(eventDays.map((d) => [d.id, d]));
    const eventShifts = shifts.filter((s) => dayMap.has(s.dayId));
    const shiftMap = new Map<string, Shift>(eventShifts.map((s) => [s.id, s]));

    const result: ResolvedVolunteer[] = [];
    tasks.forEach((t) => {
      const shift = shiftMap.get(t.shiftId);
      if (!shift) return;
      const day = dayMap.get(shift.dayId);
      result.push(...extractTaskVolunteers(t, shift, day, activeEvent));
    });
    return result;
  }, [activeEvent, days, shifts, tasks]);

  const overview = useMemo(
    () => buildTeamProgressSummaries(eventVolunteers, activeEvent),
    [eventVolunteers, activeEvent]
  );

  const displayedTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = overview.teams.filter((t) => {
      if (statusFilter === 'missing' && (t.requiredShifts === 0 || t.remainingShifts === 0)) return false;
      if (statusFilter === 'fulfilled' && (t.requiredShifts === 0 || t.remainingShifts > 0)) return false;
      if (q && !t.name.toLowerCase().includes(q)) return false;
      return true;
    });

    if (sortMode === 'most_missing') {
      return [...list].sort(
        (a, b) => b.remainingShifts - a.remainingShifts || a.completionPercent - b.completionPercent
      );
    }
    if (sortMode === 'most_booked') {
      return [...list].sort(
        (a, b) => b.bookedShifts - a.bookedShifts || b.completionPercent - a.completionPercent
      );
    }
    return list;
  }, [overview.teams, searchQuery, statusFilter, sortMode]);

  const overallPercent =
    overview.totalRequired > 0
      ? Math.round((overview.totalBookedPredefined / overview.totalRequired) * 100)
      : 0;

  const missingTeamsCount = overview.teams.filter(
    (t) => t.requiredShifts > 0 && t.remainingShifts > 0
  ).length;

  const handleEventChange = (nextId: string) => {
    setSelectedEventId(nextId);
    setExpandedTeamId(null);
    if (routeEventId) {
      navigate(`/event/${nextId}/hold`, { replace: true });
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 h-32 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white border border-slate-200 rounded-2xl p-4 h-24 animate-pulse" />
          ))}
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-6 h-72 animate-pulse" />
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-3">
        <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
        <h1 className="text-lg font-bold text-slate-800">Ingen aktive arrangementer endnu</h1>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Når et arrangement er oprettet, kan du her følge hvor mange vagter hvert hold har besat.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Focused Header */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="text-xs font-semibold text-blue-800 flex items-center gap-1.5">
            <Flag className="w-3.5 h-3.5" />
            <span>FC Skanderborg · Holdstatus</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Holdoversigt & vagtstatus
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Se hvor mange vagter dit hold har besat, og hvor mange der mangler for at nå holdets mål. Klik på et hold for at se tilmeldte vagter.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {events.length > 1 && (
            <select
              value={selectedEventId}
              onChange={(e) => handleEventChange(e.target.value)}
              aria-label="Vælg arrangement"
              className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold bg-slate-50 text-slate-800 focus:ring-2 focus:ring-blue-600 outline-none"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          )}

          {activeEvent && (
            <Link
              to={`/event/${activeEvent.id}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Tilmeld vagt <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>
      </section>

      {/* 4-Column KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-medium text-slate-500">Samlet kvote-fremdrift</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {overview.totalBookedPredefined}
            <span className="text-sm font-semibold text-slate-400"> / {overview.totalRequired}</span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                overallPercent >= 100 ? 'bg-emerald-600' : 'bg-blue-800'
              }`}
              style={{ width: `${Math.min(100, overallPercent)}%` }}
            />
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {overview.totalRequired > 0 ? `${overallPercent}% af det samlede holdmål` : 'Ingen kvote sat'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Hold i mål</div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
            {overview.fulfilledTeamsCount}
            <span className="text-sm font-semibold text-slate-400"> / {overview.quotaTeamsCount}</span>
          </div>
          <div className="text-xs text-slate-500">Har besat alle krævede vagter</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Mangler i alt</div>
          <div className="text-2xl font-extrabold text-amber-800 tabular-nums">
            {overview.totalRemaining}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {missingTeamsCount === 0
              ? 'Alle hold har nået målet'
              : `Fordelt på ${missingTeamsCount} ${missingTeamsCount === 1 ? 'hold' : 'hold'}`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Tilmeldte vagter i alt</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {overview.totalBookedAll}
          </div>
          <div className="text-xs text-slate-500 truncate" title={activeEvent?.name}>
            {activeEvent?.name}
          </div>
        </div>
      </section>

      {/* Main Team Progress List */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Søg efter dit hold..."
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-600 outline-none bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Interactive segmented status filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {([
                { id: 'all', label: `Alle (${overview.teams.length})` },
                { id: 'missing', label: `Mangler (${missingTeamsCount})` },
                { id: 'fulfilled', label: `I mål (${overview.fulfilledTeamsCount})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sortér hold"
              className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-700 focus:ring-2 focus:ring-blue-600 outline-none"
            >
              <option value="default">Standard rækkefølge</option>
              <option value="most_missing">Mangler flest først</option>
              <option value="most_booked">Flest besatte først</option>
            </select>
          </div>
        </div>

        {/* Rows */}
        {displayedTeams.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-600">
              Ingen hold matcher din søgning eller det valgte filter.
            </p>
            {(searchQuery || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
              >
                Nulstil filter
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {/* Desktop column header */}
            <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3 bg-slate-50 text-xs font-semibold text-slate-500">
              <div className="col-span-4">Hold</div>
              <div className="col-span-2 text-right">Besatte / Krav</div>
              <div className="col-span-3">Fremdrift</div>
              <div className="col-span-3 text-right">Status</div>
            </div>

            {displayedTeams.map((team) => (
              <TeamStatusRow
                key={team.id}
                team={team}
                eventId={activeEvent?.id || ''}
                isExpanded={expandedTeamId === team.id}
                onToggle={() =>
                  setExpandedTeamId((prev) => (prev === team.id ? null : team.id))
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Legacy / unlisted team registrations note (if any exist) */}
      {(overview.extraTeams.length > 0 || overview.unassignedShifts > 0) && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-800">Øvrige tilmeldinger</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              Inkluderet i det samlede vagttal ({overview.totalBookedAll})
            </span>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600 tabular-nums">
            {overview.extraTeams.map((extra) => (
              <div key={extra.id} className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-800">{extra.name}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  {extra.bookedShifts} {extra.bookedShifts === 1 ? 'vagt' : 'vagter'}
                </span>
              </div>
            ))}
            {overview.unassignedShifts > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-800">Uden valgt hold</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  {overview.unassignedShifts}{' '}
                  {overview.unassignedShifts === 1 ? 'vagt' : 'vagter'}
                </span>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function TeamStatusRow({
  team,
  eventId,
  isExpanded,
  onToggle,
}: {
  team: TeamProgressSummary;
  eventId: string;
  isExpanded: boolean;
  onToggle: () => void;
  key?: React.Key;
}) {
  const barWidth = Math.min(100, team.completionPercent);

  const statusColorClass =
    team.status === 'fulfilled'
      ? 'text-emerald-700'
      : team.status === 'in_progress'
        ? 'text-blue-800'
        : team.status === 'needs_help'
          ? 'text-amber-800'
          : 'text-slate-500';

  const barColorClass =
    team.status === 'fulfilled'
      ? 'bg-emerald-600'
      : team.status === 'in_progress'
        ? 'bg-blue-700'
        : team.status === 'needs_help'
          ? 'bg-amber-500'
          : 'bg-slate-400';

  return (
    <div className={team.status === 'fulfilled' ? 'bg-emerald-50/20' : 'bg-white'}>
      <button
        type="button"
        onClick={onToggle}
        className="w-full text-left px-5 py-4 hover:bg-slate-50/80 transition-colors cursor-pointer"
        aria-expanded={isExpanded}
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center">
          {/* Team Name & Volunteers Count */}
          <div className="md:col-span-4 flex items-center justify-between md:justify-start gap-3">
            <div className="min-w-0">
              <div className="font-bold text-slate-900 text-sm sm:text-base truncate">
                {team.name}
              </div>
              <div className="text-xs text-slate-500 tabular-nums mt-0.5 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  {team.uniqueVolunteers}{' '}
                  {team.uniqueVolunteers === 1 ? 'frivillig tilmeldt' : 'frivillige tilmeldt'}
                </span>
              </div>
            </div>
            <span className="md:hidden text-slate-400 shrink-0">
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>

          {/* Booked / Required */}
          <div className="md:col-span-2 flex md:block items-center justify-between md:text-right tabular-nums">
            <span className="md:hidden text-xs text-slate-500">Besatte / krav</span>
            <div className="font-mono text-sm font-bold text-slate-900">
              {team.bookedShifts}
              {team.requiredShifts > 0 ? (
                <span className="text-slate-400 font-semibold"> / {team.requiredShifts}</span>
              ) : (
                <span className="text-xs font-sans font-normal text-slate-500"> vagter</span>
              )}
            </div>
          </div>

          {/* Progress Bar */}
          <div className="md:col-span-3 space-y-1">
            {team.requiredShifts > 0 ? (
              <>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-500 md:hidden">Fremdrift</span>
                  <span className="font-semibold text-slate-700 md:ml-auto">
                    {team.completionPercent}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${barColorClass}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </>
            ) : (
              <span className="text-xs text-slate-400">Ingen fast kvote</span>
            )}
          </div>

          {/* Explicit Status Text + Expand Affordance */}
          <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3">
            <span className={`text-xs font-bold tabular-nums inline-flex items-center gap-1 ${statusColorClass}`}>
              {team.status === 'fulfilled' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    I mål{team.bookedShifts > team.requiredShifts ? ` (+${team.bookedShifts - team.requiredShifts})` : ''}
                  </span>
                </>
              ) : team.requiredShifts > 0 ? (
                <span>
                  Mangler {team.remainingShifts}{' '}
                  {team.remainingShifts === 1 ? 'vagt' : 'vagter'}
                </span>
              ) : (
                <span>Frivillig deltagelse</span>
              )}
            </span>

            <span className="hidden md:inline-flex text-slate-400 shrink-0">
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>
      </button>

      {/* Expanded Public-Safe Details */}
      {isExpanded && (
        <div className="px-5 pb-5 pt-2 border-t border-slate-100 bg-slate-50/70 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-600 tabular-nums">
              {team.bookings.length === 0
                ? `Ingen tilmeldte vagter fra ${team.name} endnu.`
                : `Tilmeldte vagter fra ${team.name} (${team.bookings.length})`}
            </div>
            {eventId && (
              <Link
                to={`/event/${eventId}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-900 hover:underline whitespace-nowrap"
              >
                Book en vagt for {team.name} <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {team.bookings.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {team.bookings.map((b, i) => (
                <div
                  key={`${b.shiftId}-${b.volunteerName}-${i}`}
                  className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs space-y-0.5"
                >
                  <div className="font-bold text-slate-900 truncate">{b.volunteerName}</div>
                  <div className="text-slate-600 flex flex-wrap items-center gap-x-1.5 tabular-nums">
                    <span className="capitalize">
                      {b.dayDate ? formatDanishDate(b.dayDate, { weekday: 'short', day: 'numeric', month: 'short' }) : ''}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>{b.shiftName}</span>
                    {b.shiftStartTime && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono inline-flex items-center gap-0.5">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {b.shiftStartTime}–{b.shiftEndTime}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

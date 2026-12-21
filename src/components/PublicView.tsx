import React, { useState, useEffect, useMemo } from 'react';
import { collection, query, onSnapshot } from 'firebase/firestore';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Calendar, Search, ArrowRight, ArrowLeft, Clock, Users, ArrowLeftRight, LogIn } from 'lucide-react';
import { db } from '../lib/firebase';
import { Day, Shift, Event, Task } from '../types';
import { ShiftList } from './ShiftList';
import { extractTaskVolunteers, formatDanishDate, getShiftCapacityStats, isRealEvent } from '../lib/volunteerUtils';
import { useVolunteerAuth } from '../lib/volunteerAuth';

type PublicShiftFilter = 'all' | 'available' | 'youth_available';

export function PublicView() {
  const { eventId } = useParams<{ eventId?: string }>();
  const navigate = useNavigate();
  const { volunteerUser, displayName } = useVolunteerAuth();

  const [events, setEvents] = useState<Event[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [shiftFilter, setShiftFilter] = useState<PublicShiftFilter>('all');

  const selectedEventId = eventId || '';
  const [selectedDay, setSelectedDay] = useState<string | null>(localStorage.getItem('publicSelectedDay') || null);

  useEffect(() => {
    const qEvents = query(collection(db, 'events'));
    const unsubEvents = onSnapshot(
      qEvents,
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
      (error) => {
        console.error(error);
        setLoading(false);
      }
    );

    const qDays = query(collection(db, 'days'));
    const unsubDays = onSnapshot(qDays, (snap) => {
      const loaded: Day[] = [];
      snap.forEach((docSnap) => loaded.push({ id: docSnap.id, ...docSnap.data() } as Day));
      loaded.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      setDays(loaded);
    });

    const qShifts = query(collection(db, 'shifts'));
    const unsubShifts = onSnapshot(qShifts, (snap) => {
      const loaded: Shift[] = [];
      snap.forEach((docSnap) => loaded.push({ id: docSnap.id, ...docSnap.data() } as Shift));
      loaded.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      setShifts(loaded);
    });

    // Single centralized tasks listener instead of N per-shift listeners (saves Firestore quota for 300 users)
    const qTasks = query(collection(db, 'tasks'));
    const unsubTasks = onSnapshot(qTasks, (snap) => {
      const loaded: Task[] = [];
      snap.forEach((docSnap) => loaded.push({ id: docSnap.id, ...docSnap.data() } as Task));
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
    if (selectedDay) {
      localStorage.setItem('publicSelectedDay', selectedDay);
    }
  }, [selectedDay]);

  useEffect(() => {
    if (selectedEventId || events.length === 0) {
      const eventDays = days.filter((d) => !d.eventId || d.eventId === selectedEventId);
      setSelectedDay((currentDay) => {
        if (eventDays.length > 0 && !eventDays.some((d) => d.id === currentDay)) {
          return eventDays[0].id;
        } else if (eventDays.length === 0) {
          return null;
        }
        return currentDay;
      });
    }
  }, [selectedEventId, days, events.length]);

  const tasksByShiftId = useMemo(() => {
    const map = new Map<string, Task[]>();
    tasks.forEach((t) => {
      const arr = map.get(t.shiftId) || [];
      arr.push(t);
      map.set(t.shiftId, arr);
    });
    map.forEach((list) => {
      list.sort((a, b) => {
        const orderA = a.order ?? Number.MAX_SAFE_INTEGER;
        const orderB = b.order ?? Number.MAX_SAFE_INTEGER;
        if (orderA === orderB) return a.title.localeCompare(b.title);
        return orderA - orderB;
      });
    });
    return map;
  }, [tasks]);

  const activeSwapCount = useMemo(() => {
    let count = 0;
    tasks.forEach((t) => {
      extractTaskVolunteers(t).forEach((v) => {
        if (v.swapRequest?.active) count++;
      });
    });
    return count;
  }, [tasks]);

  const activeEvent = events.find((e) => e.id === selectedEventId);
  const activeEventDays = days.filter((d) => !d.eventId || d.eventId === selectedEventId);
  const activeDayObj = activeEventDays.find((d) => d.id === selectedDay);
  const activeDaysShifts = shifts.filter((s) => s.dayId === selectedDay);

  const filteredShifts = activeDaysShifts.filter((shift) => {
    if (shiftFilter === 'all') return true;
    const stats = getShiftCapacityStats(shift, tasksByShiftId.get(shift.id) || []);
    if (shiftFilter === 'available') return !stats.isFull && !shift.disableSelfSignup;
    if (shiftFilter === 'youth_available') return !stats.isYouthFull && !shift.disableSelfSignup;
    return true;
  });

  const filteredEvents = events.filter((event) =>
    event.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Home page: Event selection
  if (!selectedEventId) {
    return (
      <div className="space-y-8">
        {/* Focused Club Hero */}
        <section className="bg-blue-900 rounded-2xl p-6 sm:p-10 text-white border border-blue-950/30">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold text-yellow-300 tracking-wide">
              {volunteerUser
                ? `Velkommen tilbage, ${displayName || volunteerUser.email}`
                : 'FC Skanderborg · Frivillige i madboden'}
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Book din frivilligvagt i madboden
            </h1>
            <p className="text-blue-100 text-sm sm:text-base leading-relaxed">
              Vælg et arrangement nedenfor for at se ledige vagter og tilmelde dig. Både unge (13–17 år) og voksne kan melde sig på vagterne.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <Link
                to="/mine-vagter"
                className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-300 text-blue-950 font-bold text-sm px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap"
              >
                Se mine tilmeldte vagter <ArrowRight className="w-4 h-4" />
              </Link>
              {!volunteerUser && (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 bg-blue-800 hover:bg-blue-700 text-white border border-blue-700 font-semibold text-sm px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4 text-yellow-300" />
                  Log ind / Opret bruger
                </Link>
              )}
              {activeSwapCount > 0 && (
                <Link
                  to="/vagtbytte"
                  className="inline-flex items-center gap-2 bg-blue-800 hover:bg-blue-700 text-white border border-blue-700 font-semibold text-sm px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-4 h-4 text-yellow-300" />
                  {activeSwapCount} {activeSwapCount === 1 ? 'vagt søger afløser' : 'vagter søger afløser'}
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Event list */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-900">Vælg arrangement</h2>
            {events.length > 3 && (
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Søg efter arrangement..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600 text-sm bg-white"
                />
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2].map((n) => (
                <div key={n} className="bg-white border border-slate-200 rounded-2xl p-6 animate-pulse h-36" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="text-center py-14 bg-white rounded-2xl border border-dashed border-slate-300 space-y-2">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-lg font-bold text-slate-800">Ingen arrangementer endnu</h3>
              <p className="text-slate-500 max-w-md mx-auto text-sm">
                Der er ikke oprettet nogen arrangementer i systemet endnu. Kontakt en administrator.
              </p>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-300">
              <p className="text-sm text-slate-500">Ingen arrangementer matcher din søgning.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEvents.map((event) => {
                const eventDaysList = days.filter((d) => !d.eventId || d.eventId === event.id);
                const eventDaysIds = eventDaysList.map((d) => d.id);
                const eventShifts = shifts.filter((s) => eventDaysIds.includes(s.dayId));

                let totalAssigned = 0;
                let totalCapacity = 0;
                let allBounded = eventShifts.length > 0;
                eventShifts.forEach((s) => {
                  const st = getShiftCapacityStats(s, tasksByShiftId.get(s.id) || []);
                  totalAssigned += st.totalAssigned;
                  if (st.maxHelpers != null) totalCapacity += st.maxHelpers;
                  else allBounded = false;
                });

                const firstDate = eventDaysList[0]?.date;
                const lastDate = eventDaysList[eventDaysList.length - 1]?.date;
                const dateRangeText =
                  firstDate && lastDate && firstDate !== lastDate
                    ? `${formatDanishDate(firstDate, { day: 'numeric', month: 'short' })} – ${formatDanishDate(lastDate, { day: 'numeric', month: 'short' })}`
                    : firstDate
                      ? formatDanishDate(firstDate, { day: 'numeric', month: 'long' })
                      : 'Datoer afventer';

                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => navigate(`/event/${event.id}`)}
                    className="text-left bg-white p-6 rounded-2xl border border-slate-200 hover:border-blue-400 hover:shadow-sm cursor-pointer transition-all flex flex-col justify-between group"
                  >
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-500 flex items-center gap-2 tabular-nums">
                        <span>{dateRangeText}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {eventDaysList.length} {eventDaysList.length === 1 ? 'dag' : 'dage'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {eventShifts.length} {eventShifts.length === 1 ? 'vagt' : 'vagter'}
                        </span>
                      </div>
                      <h3 className="text-xl font-bold text-slate-900 group-hover:text-blue-800 transition-colors">
                        {event.name}
                      </h3>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm">
                      <span className="text-slate-600 tabular-nums flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-slate-400" />
                        {allBounded && totalCapacity > 0
                          ? `${totalAssigned} / ${totalCapacity} pladser besat`
                          : `${totalAssigned} tilmeldt`}
                      </span>
                      <span className="text-blue-800 font-semibold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                        Se vagtplan <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Event schedule view
  return (
    <div className="space-y-6">
      {/* Event Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Alle arrangementer
          </button>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {activeEvent ? activeEvent.name : 'Indlæser...'}
          </h1>
          <p className="text-sm text-slate-500">
            Vælg en dato nedenfor og klik på <span className="font-semibold text-slate-700">Tilmeld vagt</span> for at booke din plads.
          </p>
        </div>

        {/* Interactive Filter Segmented Control */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-center">
          {([
            { id: 'all', label: 'Alle vagter' },
            { id: 'available', label: 'Kun ledige' },
            { id: 'youth_available', label: 'Ledig for unge' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setShiftFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                shiftFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Day selector */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200">
        <div className="flex items-center justify-between mb-3 px-1">
          <h2 className="text-sm font-bold text-slate-700">Vælg dato</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {activeEventDays.length} {activeEventDays.length === 1 ? 'dag' : 'dage'}
          </span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {activeEventDays.length === 0 && (
            <p className="text-slate-500 italic text-sm px-1">Ingen dage oprettet for dette arrangement endnu.</p>
          )}
          {activeEventDays.map((day) => {
            const isSelected = selectedDay === day.id;
            const dayShifts = shifts.filter((s) => s.dayId === day.id);
            let dayAssigned = 0;
            let dayMax = 0;
            let dayHasCaps = dayShifts.length > 0;
            dayShifts.forEach((s) => {
              const st = getShiftCapacityStats(s, tasksByShiftId.get(s.id) || []);
              dayAssigned += st.totalAssigned;
              if (st.maxHelpers != null) dayMax += st.maxHelpers;
              else dayHasCaps = false;
            });

            return (
              <button
                key={day.id}
                type="button"
                onClick={() => setSelectedDay(day.id)}
                className={`flex-shrink-0 px-4 py-2.5 rounded-xl text-left transition-colors cursor-pointer border ${
                  isSelected
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="text-sm font-bold capitalize whitespace-nowrap">
                  {formatDanishDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                </div>
                <div
                  className={`text-xs tabular-nums mt-0.5 whitespace-nowrap ${
                    isSelected ? 'text-yellow-300 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {dayHasCaps && dayMax > 0
                    ? `${Math.max(0, dayMax - dayAssigned)} ledige`
                    : `${dayShifts.length} ${dayShifts.length === 1 ? 'vagt' : 'vagter'}`}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Shifts for Selected Day */}
      {selectedDay && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-lg font-bold text-slate-900 capitalize">
              {activeDayObj
                ? formatDanishDate(activeDayObj.date, { weekday: 'long', day: 'numeric', month: 'long' })
                : 'Vagter denne dag'}
            </h2>
            <span className="text-xs font-medium text-slate-500 tabular-nums flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {filteredShifts.length} {filteredShifts.length === 1 ? 'vagt' : 'vagter'} vist
            </span>
          </div>

          {(activeDayObj?.description?.trim() ||
            activeDayObj?.dayManager?.name?.trim() ||
            activeDayObj?.committeeResponsible?.name?.trim()) && (
            <div className="bg-blue-50/80 border border-blue-200 rounded-2xl px-4 py-3.5 text-sm text-blue-950 space-y-2">
              {(activeDayObj?.dayManager?.name?.trim() ||
                activeDayObj?.committeeResponsible?.name?.trim()) && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {activeDayObj?.dayManager?.name?.trim() && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-950 font-semibold">
                      <span className="text-blue-700">Dagsansvarlig:</span> {activeDayObj.dayManager.name}
                    </span>
                  )}
                  {activeDayObj?.committeeResponsible?.name?.trim() && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold">
                      <span className="text-amber-700">Smukfest-udvalg:</span>{' '}
                      {activeDayObj.committeeResponsible.name}
                    </span>
                  )}
                </div>
              )}
              {activeDayObj?.description?.trim() && (
                <div className="whitespace-pre-line">
                  <div className="text-xs font-bold uppercase tracking-wider text-blue-800 mb-0.5">
                    Info for dagen
                  </div>
                  {activeDayObj.description}
                </div>
              )}
            </div>
          )}

          {filteredShifts.length === 0 ? (
            <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-300 space-y-2">
              <p className="text-slate-600 text-sm font-medium">
                {activeDaysShifts.length === 0
                  ? 'Ingen vagter oprettet på denne dag endnu.'
                  : 'Ingen vagter matcher det valgte filter på denne dag.'}
              </p>
              {shiftFilter !== 'all' && activeDaysShifts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShiftFilter('all')}
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Vis alle vagter
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {filteredShifts.map((shift) => (
                <ShiftList
                  key={shift.id}
                  shift={shift}
                  day={activeDayObj}
                  event={activeEvent}
                  initialTasks={tasksByShiftId.get(shift.id)}
                  isAdmin={false}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

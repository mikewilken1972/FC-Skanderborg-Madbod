import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, getDoc, collection, query, where, onSnapshot, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Users,
  User,
  Phone,
  Mail,
  FileText,
  Clock,
  CheckCircle2,
  Search,
  UserPlus,
  Ghost,
  ExternalLink,
  ShieldAlert,
  ClipboardList,
  Shirt,
  ArrowLeftRight,
  Edit2,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Shift, Task, Day, Event } from '../types';
import {
  extractTaskVolunteers,
  formatDanishDate,
  getShiftCapacityStats,
  getTshirtSummary,
  ResolvedVolunteer,
} from '../lib/volunteerUtils';
import { VolunteerSignupModal } from './VolunteerSignupModal';
import { AdminEditVolunteerModal } from './AdminEditVolunteerModal';
import { useAdminAuth } from '../lib/adminAuth';

export function ShiftHelpersView() {
  const { shiftId } = useParams<{ shiftId: string }>();
  const { isAdmin: isAnyAdmin, isGlobalAdmin, canAccessEvent, currentAdmin, logAdminAction } = useAdminAuth();

  const [shift, setShift] = useState<Shift | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [event, setEvent] = useState<Event | null>(null);
  const isAdmin = isAnyAdmin && (event ? canAccessEvent(event.id) : isGlobalAdmin);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [ageFilter, setAgeFilter] = useState<'all' | 'voksen' | 'ung' | 'missing_checkin'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingVolunteer, setEditingVolunteer] = useState<ResolvedVolunteer | null>(null);

  const [handoverDraft, setHandoverDraft] = useState('');
  const [savingHandover, setSavingHandover] = useState(false);
  const [handoverSaved, setHandoverSaved] = useState(false);

  useEffect(() => {
    if (!shiftId) return;

    const unsubShift = onSnapshot(doc(db, 'shifts', shiftId), async (shiftSnap) => {
      if (shiftSnap.exists()) {
        const shiftData = { id: shiftSnap.id, ...shiftSnap.data() } as Shift;
        setShift(shiftData);
        setHandoverDraft(shiftData.handoverNote || '');

        try {
          const daySnap = await getDoc(doc(db, 'days', shiftData.dayId));
          if (daySnap.exists()) {
            const dayData = { id: daySnap.id, ...daySnap.data() } as Day;
            setDay(dayData);
            if (dayData.eventId) {
              const eventSnap = await getDoc(doc(db, 'events', dayData.eventId));
              if (eventSnap.exists()) {
                setEvent({ id: eventSnap.id, ...eventSnap.data() } as Event);
              }
            }
          }
        } catch (err) {
          console.error('Error fetching shift metadata:', err);
        }
      }
      setLoading(false);
    });

    const qTasks = query(collection(db, 'tasks'), where('shiftId', '==', shiftId));
    const unsubTasks = onSnapshot(qTasks, (snap) => {
      const loaded: Task[] = [];
      snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Task));
      setTasks(loaded);
    });

    return () => {
      unsubShift();
      unsubTasks();
    };
  }, [shiftId]);

  const stats = useMemo(() => (shift ? getShiftCapacityStats(shift, tasks) : null), [shift, tasks]);

  const volunteers = useMemo(() => {
    if (!shift) return [];
    return tasks.flatMap((t) => extractTaskVolunteers(t, shift, day || undefined, event || undefined));
  }, [tasks, shift, day, event]);

  const tshirtSummary = useMemo<Record<string, number>>(() => getTshirtSummary(volunteers), [volunteers]);
  const hasAnyTshirts = Object.values(tshirtSummary).some((n) => Number(n) > 0);

  const filteredVolunteers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return volunteers.filter((v) => {
      if (ageFilter === 'voksen' && v.ageGroup !== 'voksen') return false;
      if (ageFilter === 'ung' && v.ageGroup !== 'ung') return false;
      if (ageFilter === 'missing_checkin' && v.checkedIn) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.team || '').toLowerCase().includes(q) ||
        (v.taskTitle || '').toLowerCase().includes(q) ||
        (isAdmin && (v.phone || '').toLowerCase().includes(q)) ||
        (isAdmin && (v.email || '').toLowerCase().includes(q))
      );
    });
  }, [volunteers, searchQuery, ageFilter, isAdmin]);

  const handleToggleCheckIn = async (taskId: string, volunteerName: string, currentCheckedIn: boolean) => {
    if (!isAdmin) return;
    const task = tasks.find((t) => t.id === taskId);
    const resolved = volunteers.find((v) => v.taskId === taskId && v.name === volunteerName);
    if (!task) return;

    const existing = task.volunteerDetails?.[volunteerName];
    await updateDoc(doc(db, 'tasks', taskId), {
      volunteerDetails: {
        ...(task.volunteerDetails || {}),
        [volunteerName]: {
          name: volunteerName,
          ageGroup: existing?.ageGroup || resolved?.ageGroup || 'voksen',
          age: existing?.age || resolved?.age || '',
          phone: existing?.phone || resolved?.phone || '',
          email: existing?.email || resolved?.email || '',
          snapchat: existing?.snapchat || resolved?.snapchat || '',
          team: existing?.team || resolved?.team || '',
          tshirtSize: existing?.tshirtSize || resolved?.tshirtSize || '',
          emergencyContactName: existing?.emergencyContactName || resolved?.emergencyContactName || '',
          emergencyContactPhone: existing?.emergencyContactPhone || resolved?.emergencyContactPhone || '',
          note: existing?.note || resolved?.note || '',
          createdAt: existing?.createdAt || new Date().toISOString(),
          ...(existing?.swapRequest ? { swapRequest: existing.swapRequest } : {}),
          checkedIn: !currentCheckedIn,
        },
      },
    });
  };

  const handleSaveHandover = async () => {
    if (!isAdmin || !shift) return;
    setSavingHandover(true);
    try {
      await updateDoc(doc(db, 'shifts', shift.id), {
        handoverNote: handoverDraft.trim(),
        handoverUpdatedAt: new Date().toISOString(),
        handoverUpdatedBy: currentAdmin?.name || currentAdmin?.email || 'Admin',
      });
      await logAdminAction('Opdaterede overleveringsnote', shift.name);
      setHandoverSaved(true);
      setTimeout(() => setHandoverSaved(false), 2000);
    } finally {
      setSavingHandover(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-20 text-sm text-slate-500">
        Indlæser medhjælpere...
      </div>
    );
  }

  if (!shift || !stats) {
    return (
      <div className="text-center py-20 space-y-3">
        <h2 className="text-xl font-bold text-slate-800">Vagten blev ikke fundet</h2>
        <Link to="/" className="text-blue-800 hover:underline inline-flex items-center gap-1.5 text-sm font-semibold">
          <ArrowLeft className="w-4 h-4" /> Tilbage til oversigten
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to={isAdmin ? '/admin' : event ? `/event/${event.id}` : '/'}
          className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          Tilbage til {isAdmin ? 'Admin' : 'vagtplanen'}
        </Link>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" /> Tilføj frivillig
          </button>
        )}
      </div>

      {/* Shift Summary Header */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="bg-blue-900 px-6 py-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-yellow-300">
              {event?.name || 'FC Skanderborg Madbod'}
              {day ? ` · ${formatDanishDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">{shift.name}</h1>
            <div className="flex items-center gap-2 text-blue-100 text-sm font-mono tabular-nums">
              <Clock className="w-4 h-4" />
              {shift.startTime} – {shift.endTime}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:text-right tabular-nums">
            <div>
              <div className="text-xs text-blue-200">Tilmeldte</div>
              <div className="text-xl font-extrabold">
                {stats.totalAssigned}
                {stats.maxHelpers != null ? ` / ${stats.maxHelpers}` : ''}
              </div>
            </div>
            <div>
              <div className="text-xs text-blue-200">Unge (13–17)</div>
              <div className="text-xl font-extrabold">
                {stats.youthCount}
                {stats.maxYouth != null ? ` / ${stats.maxYouth}` : ''}
              </div>
            </div>
            <div>
              <div className="text-xs text-blue-200">{isAdmin ? 'Mødt op' : 'Voksne'}</div>
              <div className="text-xl font-extrabold">
                {isAdmin ? `${stats.checkedInCount} / ${stats.totalAssigned}` : stats.adultCount}
              </div>
            </div>
          </div>
        </div>

        {((day?.description && day.description.trim()) ||
          (shift.description && shift.description.trim()) ||
          day?.dayManager?.name?.trim() ||
          day?.committeeResponsible?.name?.trim()) && (
          <div className="px-6 py-4 bg-blue-50/50 border-b border-slate-200 space-y-2.5 text-sm text-slate-800">
            {(day?.dayManager?.name?.trim() || day?.committeeResponsible?.name?.trim()) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {day?.dayManager?.name?.trim() && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-950 font-semibold">
                    <span className="text-blue-700">Dagsansvarlig:</span> {day.dayManager.name}
                    {isAdmin && day.dayManager.phone && (
                      <a
                        href={`tel:${day.dayManager.phone.replace(/\s+/g, '')}`}
                        className="text-blue-700 hover:underline font-mono ml-1"
                      >
                        ({day.dayManager.phone})
                      </a>
                    )}
                  </span>
                )}
                {day?.committeeResponsible?.name?.trim() && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold">
                    <span className="text-amber-700">Smukfest-udvalg:</span>{' '}
                    {day.committeeResponsible.name}
                    {isAdmin && day.committeeResponsible.phone && (
                      <a
                        href={`tel:${day.committeeResponsible.phone.replace(/\s+/g, '')}`}
                        className="text-amber-800 hover:underline font-mono ml-1"
                      >
                        ({day.committeeResponsible.phone})
                      </a>
                    )}
                  </span>
                )}
              </div>
            )}
            {day?.description && day.description.trim() && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800 mb-0.5">
                  Info for dagen
                </div>
                <p className="whitespace-pre-line">{day.description}</p>
              </div>
            )}
            {shift.description && shift.description.trim() && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-0.5">
                  Om denne vagt
                </div>
                <p className="whitespace-pre-line">{shift.description}</p>
              </div>
            )}
          </div>
        )}

        {/* Admin Handover Note & T-shirt summary */}
        {isAdmin && (
          <div className="p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 text-blue-800" />
                  Vagtleder-overlevering (til næste vagthold)
                </label>
                <button
                  type="button"
                  disabled={savingHandover}
                  onClick={handleSaveHandover}
                  className="text-xs font-semibold px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {handoverSaved ? 'Gemt!' : savingHandover ? 'Gemmer...' : 'Gem note'}
                </button>
              </div>
              <textarea
                rows={2}
                value={handoverDraft}
                onChange={(e) => setHandoverDraft(e.target.value)}
                placeholder="Skriv overlevering til næste vagtleder (varer, rengøring, kasse, særlige opgaver)..."
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Shirt className="w-4 h-4 text-blue-800" />
                T-shirt oversigt på vagten
              </div>
              {hasAnyTshirts ? (
                <div className="grid grid-cols-3 gap-1.5 text-xs tabular-nums">
                  {(Object.entries(tshirtSummary) as [string, number][]).map(([size, count]) => (
                    <div
                      key={size}
                      className={`px-2 py-1 rounded-lg border text-center ${
                        count > 0 ? 'bg-blue-50 border-blue-200 text-blue-900 font-bold' : 'bg-slate-50 border-slate-100 text-slate-400'
                      }`}
                    >
                      {size}: {count}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">Ingen T-shirt størrelser angivet på denne vagt endnu.</p>
              )}
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={isAdmin ? 'Søg navn, hold, tlf. eller e-mail...' : 'Søg på navn eller hold...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
            {[
              { id: 'all', label: `Alle (${volunteers.length})` },
              { id: 'voksen', label: `Voksne (${stats.adultCount})` },
              { id: 'ung', label: `Unge (${stats.youthCount})` },
              ...(isAdmin ? [{ id: 'missing_checkin' as const, label: 'Ikke mødt' }] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAgeFilter(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  ageFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Roster Grid */}
        <div className="p-5">
          {filteredVolunteers.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              Ingen medhjælpere matcher din visning.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredVolunteers.map((v, idx) => (
                <div
                  key={`${v.taskId}-${v.name}-${idx}`}
                  className={`border rounded-xl p-4 text-sm transition-colors ${
                    isAdmin && v.checkedIn
                      ? 'bg-green-50/60 border-green-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="bg-blue-50 text-blue-800 p-2 rounded-lg shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span className="truncate">{v.name}</span>
                          {v.swapRequest?.active && (
                            <span className="text-[10px] font-bold text-amber-800 shrink-0 inline-flex items-center gap-0.5">
                              <ArrowLeftRight className="w-3 h-3" /> Bytte
                            </span>
                          )}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className={v.ageGroup === 'ung' ? 'text-blue-800 font-semibold' : ''}>
                            {v.ageGroup === 'ung' ? `Ung${v.age ? ` (${v.age} år)` : ' (13–17)'}` : 'Voksen'}
                          </span>
                          {' · '}
                          <span>{v.taskTitle}</span>
                        </p>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingVolunteer(v)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-800 hover:border-blue-300 transition-colors cursor-pointer"
                          title="Ret brugerdata"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCheckIn(v.taskId, v.name, Boolean(v.checkedIn))}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            v.checkedIn
                              ? 'bg-green-600 text-white border-green-600'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-green-400 hover:text-green-700'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {v.checkedIn ? 'Mødt' : 'Tjek ind'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Team is safe for all; Contact PII, T-shirt, Emergency Contact are strictly Admin-only */}
                  <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                    {v.team && <div className="text-slate-700 font-medium">Hold / Årgang: {v.team}</div>}

                    {isAdmin ? (
                      <>
                        {v.tshirtSize && (
                          <div className="text-slate-700 font-medium">
                            T-shirt størrelse: <span className="font-mono font-bold">{v.tshirtSize}</span>
                          </div>
                        )}
                        {v.phone && (
                          <div className="flex items-center gap-2 tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <a href={`tel:${v.phone.replace(/\s+/g, '')}`} className="text-blue-800 hover:underline font-medium">
                              {v.phone}
                            </a>
                          </div>
                        )}
                        {v.email && (
                          <div className="flex items-center gap-2 min-w-0">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <a href={`mailto:${v.email}`} className="text-blue-800 hover:underline truncate" title={v.email}>
                              {v.email}
                            </a>
                          </div>
                        )}
                        {v.snapchat && (
                          <div className="flex items-center gap-2">
                            <Ghost className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <a
                              href={`https://www.snapchat.com/add/${encodeURIComponent(v.snapchat)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-slate-800 hover:text-blue-800 hover:underline"
                            >
                              @{v.snapchat} <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                        {v.ageGroup === 'ung' && (v.emergencyContactName || v.emergencyContactPhone) && (
                          <div className="bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-amber-950 flex items-start gap-1.5 mt-1">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold">Nødkontakt:</span> {v.emergencyContactName}{' '}
                              {v.emergencyContactPhone && (
                                <a
                                  href={`tel:${v.emergencyContactPhone.replace(/\s+/g, '')}`}
                                  className="font-bold underline tabular-nums"
                                >
                                  {v.emergencyContactPhone}
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                        {v.note && (
                          <div className="flex items-start gap-2 pt-1 text-slate-600">
                            <FileText className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                            <span className="italic">{v.note}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-slate-400">Kontaktoplysninger er kun synlige for vagtledere.</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showAddModal && isAdmin && (
        <VolunteerSignupModal
          shift={shift}
          day={day || undefined}
          event={event || undefined}
          tasks={tasks}
          stats={stats}
          isAdminMode={true}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {editingVolunteer && isAdmin && (
        <AdminEditVolunteerModal
          volunteer={editingVolunteer}
          activeEvent={event || undefined}
          onClose={() => setEditingVolunteer(null)}
        />
      )}
    </div>
  );
}

import React, { useState, useEffect, useMemo } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  CalendarPlus,
  Search,
  Trash2,
  ArrowRight,
  CheckCircle2,
  ArrowLeftRight,
  Bell,
  Phone,
  MapPin,
  X,
  Ticket,
  LogIn,
  LogOut,
  User,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Day, Event, Shift, Task, WaitlistEntry } from '../types';
import {
  ResolvedVolunteer,
  calculateEarnedSundayTickets,
  cleanPhoneNumber,
  downloadShiftIcs,
  extractTaskVolunteers,
  formatDanishDate,
  getHoursUntilShift,
  getVolunteerTicketKey,
  isRealEvent,
} from '../lib/volunteerUtils';
import { useVolunteerAuth } from '../lib/volunteerAuth';

const PROFILE_STORAGE_KEY = 'fcsVolunteerProfile';
const BOOKINGS_STORAGE_KEY = 'fcsMyBookedTaskIds';
const WAITLIST_STORAGE_KEY = 'fcsMyWaitlistShiftIds';

interface MyWaitlistItem {
  shift: Shift;
  day?: Day;
  event?: Event;
  entry: WaitlistEntry;
  position: number;
}

export function MyShiftsView() {
  const { volunteerUser, displayName, providerLabel, signOutVolunteer } = useVolunteerAuth();

  const [events, setEvents] = useState<Event[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  const [lookupInput, setLookupInput] = useState('');
  const [activeLookup, setActiveLookup] = useState('');
  const [savedTaskIds, setSavedTaskIds] = useState<string[]>([]);
  const [savedWaitlistShiftIds, setSavedWaitlistShiftIds] = useState<string[]>([]);
  const [savedProfile, setSavedProfile] = useState<{ phone?: string; email?: string; name?: string } | null>(null);
  const [cancelingItem, setCancelingItem] = useState<ResolvedVolunteer | null>(null);
  const [swapModalItem, setSwapModalItem] = useState<ResolvedVolunteer | null>(null);
  const [swapReason, setSwapReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');

  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(BOOKINGS_STORAGE_KEY) || '[]');
      if (Array.isArray(ids)) setSavedTaskIds(ids);
      const wlIds = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || '[]');
      if (Array.isArray(wlIds)) setSavedWaitlistShiftIds(wlIds);
      const profileRaw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (profileRaw) {
        const parsed = JSON.parse(profileRaw);
        setSavedProfile(parsed);
        if (parsed.phone) {
          setLookupInput(parsed.phone);
          setActiveLookup(parsed.phone);
        } else if (parsed.email) {
          setLookupInput(parsed.email);
          setActiveLookup(parsed.email);
        }
      }
    } catch {
      // Ignore storage errors
    }

    const fetchAll = async () => {
      try {
        const [evSnap, daySnap, shiftSnap, taskSnap] = await Promise.all([
          getDocs(collection(db, 'events')),
          getDocs(collection(db, 'days')),
          getDocs(collection(db, 'shifts')),
          getDocs(collection(db, 'tasks')),
        ]);
        setEvents(
          evSnap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Event))
            .filter(isRealEvent)
        );
        setDays(daySnap.docs.map((d) => ({ id: d.id, ...d.data() } as Day)));
        setShifts(shiftSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Shift)));
        setTasks(taskSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Task)));
      } catch (err) {
        console.error('Kunne ikke hente dine vagter:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, []);

  const myBookings = useMemo(() => {
    const queryRaw = activeLookup.trim().toLowerCase();
    const queryPhone = cleanPhoneNumber(activeLookup);
    const hasQuery = queryRaw.length >= 5;
    const authEmail = volunteerUser?.email?.trim().toLowerCase() || '';
    const authUid = volunteerUser?.uid || '';

    if (!hasQuery && savedTaskIds.length === 0 && !authUid && !authEmail) return [];

    const results: ResolvedVolunteer[] = [];

    tasks.forEach((task) => {
      const shift = shifts.find((s) => s.id === task.shiftId);
      if (!shift) return;
      const day = days.find((d) => d.id === shift.dayId);
      const event = day?.eventId ? events.find((e) => e.id === day.eventId) : events[0];

      const resolved = extractTaskVolunteers(task, shift, day, event);
      resolved.forEach((v) => {
        const matchesAuthUid = Boolean(authUid && v.userId && v.userId === authUid);
        const matchesAuthEmail = Boolean(
          authEmail && v.email?.trim().toLowerCase() === authEmail
        );

        const matchesSavedTask =
          savedTaskIds.includes(task.id) &&
          (!savedProfile?.name || v.name.toLowerCase() === savedProfile.name.toLowerCase());

        const matchesEmail =
          hasQuery && queryRaw.includes('@') && v.email?.trim().toLowerCase() === queryRaw;

        const matchesPhone =
          hasQuery && queryPhone.length >= 8 && cleanPhoneNumber(v.phone) === queryPhone;

        if (matchesAuthUid || matchesAuthEmail || matchesSavedTask || matchesEmail || matchesPhone) {
          results.push(v);
        }
      });
    });

    results.sort((a, b) => {
      const dateCmp = (a.dayDate || '').localeCompare(b.dayDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.shiftStartTime || '').localeCompare(b.shiftStartTime || '');
    });

    return results;
  }, [tasks, shifts, days, events, activeLookup, savedTaskIds, savedProfile, volunteerUser]);

  const myWaitlist = useMemo<MyWaitlistItem[]>(() => {
    const queryRaw = activeLookup.trim().toLowerCase();
    const queryPhone = cleanPhoneNumber(activeLookup);
    const hasQuery = queryRaw.length >= 5;
    const authEmail = volunteerUser?.email?.trim().toLowerCase() || '';
    const authUid = volunteerUser?.uid || '';

    if (!hasQuery && savedWaitlistShiftIds.length === 0 && !authUid && !authEmail) return [];

    const items: MyWaitlistItem[] = [];
    shifts.forEach((shift) => {
      const list = shift.waitlist || [];
      if (list.length === 0) return;
      const day = days.find((d) => d.id === shift.dayId);
      const event = day?.eventId ? events.find((e) => e.id === day.eventId) : events[0];

      list.forEach((entry, idx) => {
        const matchesAuthUid = Boolean(authUid && entry.userId && entry.userId === authUid);
        const matchesAuthEmail = Boolean(
          authEmail && entry.email?.trim().toLowerCase() === authEmail
        );
        const matchesSaved =
          savedWaitlistShiftIds.includes(shift.id) &&
          (!savedProfile?.name || entry.name.toLowerCase() === savedProfile.name.toLowerCase());
        const matchesEmail =
          hasQuery && queryRaw.includes('@') && entry.email?.trim().toLowerCase() === queryRaw;
        const matchesPhone =
          hasQuery && queryPhone.length >= 8 && cleanPhoneNumber(entry.phone) === queryPhone;

        if (matchesAuthUid || matchesAuthEmail || matchesSaved || matchesEmail || matchesPhone) {
          items.push({ shift, day, event, entry, position: idx + 1 });
        }
      });
    });

    items.sort((a, b) => (a.day?.date || '').localeCompare(b.day?.date || ''));
    return items;
  }, [shifts, days, events, activeLookup, savedWaitlistShiftIds, savedProfile, volunteerUser]);

  // Shifts starting within 24 hours for an inline reminder banner
  const imminentBookings = useMemo(() => {
    return myBookings.filter((b) => {
      const hrs = getHoursUntilShift(b.dayDate, b.shiftStartTime);
      return hrs !== null && hrs > -1 && hrs <= 26;
    });
  }, [myBookings]);

  // Earned Smukfest Sunday tickets per event for this volunteer
  const myTicketCards = useMemo(() => {
    const byEvent = new Map<
      string,
      { event: Event; shiftIds: Set<string>; sampleVolunteer: ResolvedVolunteer }
    >();
    myBookings.forEach((b) => {
      const ev = events.find((e) => e.id === b.eventId) || events[0];
      if (!ev) return;
      let group = byEvent.get(ev.id);
      if (!group) {
        group = { event: ev, shiftIds: new Set(), sampleVolunteer: b };
        byEvent.set(ev.id, group);
      }
      group.shiftIds.add(b.shiftId);
    });

    return Array.from(byEvent.values()).map(({ event, shiftIds, sampleVolunteer }) => {
      const shiftCount = shiftIds.size;
      const earnedTickets = calculateEarnedSundayTickets(shiftCount);
      const key = getVolunteerTicketKey(sampleVolunteer);
      const handout = event.ticketHandouts?.[key];
      const handedOutCount = Math.min(earnedTickets, handout?.handedOutCount || 0);
      return {
        event,
        shiftCount,
        earnedTickets,
        handedOutCount,
      };
    });
  }, [myBookings, events]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveLookup(lookupInput.trim());
    setFeedbackMessage('');
  };

  const handleConfirmCancel = async () => {
    if (!cancelingItem) return;
    setActionBusy(true);
    try {
      const task = tasks.find((t) => t.id === cancelingItem.taskId);
      if (!task) return;

      const currentAssignees = task.assignees || (task.assignedTo ? [task.assignedTo] : []);
      const nextAssignees = currentAssignees.filter((n) => n !== cancelingItem.name);

      if (task.isDirectBooking && nextAssignees.length === 0) {
        await deleteDoc(doc(db, 'tasks', task.id));
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
      } else {
        const nextDetails = { ...(task.volunteerDetails || {}) };
        delete nextDetails[cancelingItem.name];
        const nextStatus = nextAssignees.length > 0 ? task.status || 'taget' : 'ledig';
        await updateDoc(doc(db, 'tasks', task.id), {
          assignees: nextAssignees,
          assignedTo: nextAssignees[0] || null,
          volunteerDetails: nextDetails,
          status: nextStatus,
        });
        setTasks((prev) =>
          prev.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  assignees: nextAssignees,
                  assignedTo: nextAssignees[0] || null,
                  volunteerDetails: nextDetails,
                  status: nextStatus,
                }
              : t
          )
        );
      }

      const nextIds = savedTaskIds.filter((id) => id !== task.id);
      setSavedTaskIds(nextIds);
      localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify(nextIds));
      setFeedbackMessage(`Din tilmelding til "${cancelingItem.shiftName}" er blevet afmeldt.`);
      setCancelingItem(null);
    } catch (err) {
      console.error('Fejl ved afmelding:', err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitSwapOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapModalItem) return;
    setActionBusy(true);
    try {
      const task = tasks.find((t) => t.id === swapModalItem.taskId);
      if (!task) return;

      const existing = task.volunteerDetails?.[swapModalItem.name];
      const updatedDetail = {
        name: swapModalItem.name,
        ageGroup: existing?.ageGroup || swapModalItem.ageGroup,
        age: existing?.age || swapModalItem.age || '',
        phone: existing?.phone || swapModalItem.phone || '',
        email: existing?.email || swapModalItem.email || '',
        snapchat: existing?.snapchat || swapModalItem.snapchat || '',
        team: existing?.team || swapModalItem.team || '',
        tshirtSize: existing?.tshirtSize || swapModalItem.tshirtSize || '',
        emergencyContactName: existing?.emergencyContactName || swapModalItem.emergencyContactName || '',
        emergencyContactPhone: existing?.emergencyContactPhone || swapModalItem.emergencyContactPhone || '',
        note: existing?.note || swapModalItem.note || '',
        checkedIn: Boolean(existing?.checkedIn),
        createdAt: existing?.createdAt || new Date().toISOString(),
        swapRequest: {
          active: true,
          reason: swapReason.trim(),
          requestedAt: new Date().toISOString(),
        },
      };

      const nextDetails = {
        ...(task.volunteerDetails || {}),
        [swapModalItem.name]: updatedDetail,
      };

      await updateDoc(doc(db, 'tasks', task.id), { volunteerDetails: nextDetails });
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, volunteerDetails: nextDetails } : t))
      );
      setFeedbackMessage(
        `Din vagt "${swapModalItem.shiftName}" er nu sat på Vagtbytte-børsen. Du beholder vagten indtil en anden overtager den.`
      );
      setSwapModalItem(null);
      setSwapReason('');
    } catch (err) {
      console.error('Fejl ved vagtbytte:', err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleWithdrawSwapOffer = async (booking: ResolvedVolunteer) => {
    const task = tasks.find((t) => t.id === booking.taskId);
    if (!task) return;
    const existing = task.volunteerDetails?.[booking.name];
    if (!existing) return;

    const { swapRequest: _removed, ...rest } = existing;
    const nextDetails = {
      ...(task.volunteerDetails || {}),
      [booking.name]: rest,
    };

    try {
      await updateDoc(doc(db, 'tasks', task.id), { volunteerDetails: nextDetails });
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, volunteerDetails: nextDetails } : t))
      );
      setFeedbackMessage(`Bytteanmodningen for "${booking.shiftName}" er trukket tilbage.`);
    } catch (err) {
      console.error('Kunne ikke trække bytte tilbage:', err);
    }
  };

  const handleLeaveWaitlist = async (item: MyWaitlistItem) => {
    try {
      const shiftRef = doc(db, 'shifts', item.shift.id);
      const snap = await getDoc(shiftRef);
      if (!snap.exists()) return;
      const current: WaitlistEntry[] = Array.isArray(snap.data().waitlist) ? snap.data().waitlist : [];
      const next = current.filter((w) => w.id !== item.entry.id);
      await updateDoc(shiftRef, { waitlist: next });

      setShifts((prev) => prev.map((s) => (s.id === item.shift.id ? { ...s, waitlist: next } : s)));
      const nextWlIds = savedWaitlistShiftIds.filter((id) => id !== item.shift.id);
      setSavedWaitlistShiftIds(nextWlIds);
      localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(nextWlIds));
      setFeedbackMessage(`Du er blevet fjernet fra ventelisten til "${item.shift.name}".`);
    } catch (err) {
      console.error('Kunne ikke forlade venteliste:', err);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Mine vagter</h1>
            <p className="text-sm text-slate-600 mt-1">
              {volunteerUser
                ? 'Dine vagter hentes automatisk ud fra din brugerkonto. Du kan også søge på et mobilnummer nedenfor.'
                : 'Log ind for at se alle dine vagter automatisk, eller søg med det mobilnummer eller den e-mail, du brugte ved tilmelding.'}
            </p>
          </div>

          {volunteerUser ? (
            <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 shrink-0 self-start sm:self-center">
              <User className="w-4 h-4 text-blue-800 shrink-0" />
              <div className="text-xs min-w-0">
                <div className="font-bold text-slate-900 truncate max-w-[160px]">
                  {displayName || volunteerUser.email}
                </div>
                <div className="text-slate-500 truncate max-w-[160px]">
                  {volunteerUser.email} · {providerLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={signOutVolunteer}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
                title="Log ud"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              <Link
                to="/login"
                state={{ from: '/mine-vagter' }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-xs rounded-xl transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" /> Log ind
              </Link>
              <Link
                to="/login?mode=register"
                state={{ from: '/mine-vagter' }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl transition-colors whitespace-nowrap"
              >
                Opret bruger
              </Link>
            </div>
          )}
        </div>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Søg ekstra på mobilnummer (f.eks. 12345678) eller e-mail..."
              className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            Find mine vagter
          </button>
        </form>
      </div>

      {/* 24-hour reminder banner for imminent shifts */}
      {imminentBookings.length > 0 && (
        <div className="bg-blue-900 text-white rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-yellow-300 text-xs font-bold">
            <Bell className="w-4 h-4" />
            <span>Påmindelse: Du har vagt inden for de næste 24 timer!</span>
          </div>
          {imminentBookings.map((b) => {
            const ev = events.find((e) => e.id === b.eventId);
            return (
              <div
                key={`imm-${b.taskId}-${b.name}`}
                className="bg-blue-950/50 border border-blue-700/60 rounded-xl px-4 py-3 text-sm space-y-1"
              >
                <div className="font-bold">
                  {b.shiftName} · kl. {b.shiftStartTime}–{b.shiftEndTime} ({b.dayDate ? formatDanishDate(b.dayDate) : ''})
                </div>
                <div className="text-xs text-blue-100 flex flex-wrap gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-yellow-300" />
                    Mødested: {ev?.meetingPoint || 'FC Skanderborg Madbod'} (mød gerne 10 min. før)
                  </span>
                  {ev?.coordinatorPhone && (
                    <a
                      href={`tel:${ev.coordinatorPhone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1 text-yellow-300 font-semibold hover:underline"
                    >
                      <Phone className="w-3.5 h-3.5" /> Vagtleder: {ev.coordinatorPhone}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {feedbackMessage && (
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-800 text-sm font-medium px-4 py-3 rounded-xl">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Smukfest Sunday Ticket Progress Banner */}
      {myTicketCards.length > 0 && (
        <div className="space-y-2.5">
          {myTicketCards.map(({ event, shiftCount, earnedTickets, handedOutCount }) => (
            <div
              key={`ticket-${event.id}`}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                earnedTickets > 0
                  ? 'bg-yellow-50 border-yellow-300 text-blue-950'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-white border border-yellow-200 text-amber-700 shrink-0">
                  <Ticket className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-extrabold">
                    {earnedTickets > 0
                      ? `Du har optjent ${earnedTickets} ${earnedTickets === 1 ? 'søndagsbillet' : 'søndagsbilletter'} til Smukfest!`
                      : 'Tæt på din første søndagsbillet til Smukfest'}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {event.name}: {shiftCount} {shiftCount === 1 ? 'vagt' : 'vagter'} tilmeldt (2 vagter = 1 billet, 4 = 2, 6 = 3).
                    {earnedTickets === 0 && ' Tag 1 vagt mere for at optjene din første billet.'}
                  </p>
                </div>
              </div>
              {earnedTickets > 0 && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 self-start sm:self-center ${
                    handedOutCount >= earnedTickets
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-white text-blue-950 border border-yellow-300'
                  }`}
                >
                  {handedOutCount >= earnedTickets ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Udleveret ({handedOutCount}/{earnedTickets})
                    </>
                  ) : (
                    <>
                      <Ticket className="w-3.5 h-3.5 text-amber-700" /> Udleveret: {handedOutCount} / {earnedTickets}
                    </>
                  )}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          Indlæser vagter...
        </div>
      ) : myBookings.length === 0 && myWaitlist.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-slate-800">Ingen tilmeldte vagter fundet</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {activeLookup
              ? 'Vi fandt ingen vagter eller ventelistepladser på det indtastede mobilnummer eller e-mail.'
              : 'Indtast dit mobilnummer eller din e-mail ovenfor, eller gå til vagtplanen for at booke en vagt.'}
          </p>
          <div className="pt-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors"
            >
              Gå til vagtplaner <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Confirmed Shifts */}
          {myBookings.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold text-slate-700 tabular-nums">
                  {myBookings.length} {myBookings.length === 1 ? 'tilmeldt vagt' : 'tilmeldte vagter'}
                </h2>
                <Link to="/vagtbytte" className="text-xs font-semibold text-blue-800 hover:underline">
                  Åbn vagtbytte-børs →
                </Link>
              </div>

              {myBookings.map((booking) => {
                const ev = events.find((e) => e.id === booking.eventId);
                const isOfferedForSwap = Boolean(booking.swapRequest?.active);
                return (
                  <div
                    key={`${booking.taskId}-${booking.name}`}
                    className={`bg-white border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isOfferedForSwap ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-blue-800">
                          {booking.eventName || 'FC Skanderborg Madbod'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{booking.ageGroup === 'ung' ? 'Ung (13–17 år)' : 'Voksen (18+)'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{booking.taskTitle}</span>
                        {isOfferedForSwap && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-800 font-bold">Sat til bytte</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 capitalize">
                        {booking.dayDate
                          ? formatDanishDate(booking.dayDate, { weekday: 'long', day: 'numeric', month: 'long' })
                          : ''}{' '}
                        — {booking.shiftName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {booking.shiftStartTime} – {booking.shiftEndTime}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Navn: {booking.name}</span>
                        {booking.tshirtSize && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>T-shirt: {booking.tshirtSize}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {booking.dayDate && booking.shiftName && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadShiftIcs({
                              eventName: booking.eventName || 'FC Skanderborg Madbod',
                              shiftName: booking.shiftName || 'Vagt',
                              date: booking.dayDate || '',
                              startTime: booking.shiftStartTime || '08:00',
                              endTime: booking.shiftEndTime || '12:00',
                              taskTitle: booking.taskTitle,
                              meetingPoint: ev?.meetingPoint,
                              coordinatorPhone: ev?.coordinatorPhone,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                          title="Indeholder påmindelse 24 timer før vagten"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" /> Kalender (.ics)
                        </button>
                      )}

                      {isOfferedForSwap ? (
                        <button
                          type="button"
                          onClick={() => handleWithdrawSwapOffer(booking)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" /> Træk bytte tilbage
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSwapReason('');
                            setSwapModalItem(booking);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" /> Sæt til bytte
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setCancelingItem(booking)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-red-700 hover:bg-red-50 border border-red-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Afmeld
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Waitlist Entries */}
          {myWaitlist.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-700 px-1 tabular-nums">
                Dine ventelistepladser ({myWaitlist.length})
              </h2>
              {myWaitlist.map((item) => (
                <div
                  key={`${item.shift.id}-${item.entry.id}`}
                  className="bg-amber-50/50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-800 flex items-center gap-2 tabular-nums">
                      <span>Venteliste · Nr. {item.position} i køen</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.event?.name || 'FC Skanderborg Madbod'}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 capitalize">
                      {item.day ? formatDanishDate(item.day.date, { weekday: 'long', day: 'numeric', month: 'long' }) : ''} —{' '}
                      {item.shift.name} ({item.shift.startTime}–{item.shift.endTime})
                    </h3>
                    <p className="text-xs text-slate-600">
                      Tilmeldt som {item.entry.name} ({item.entry.ageGroup === 'ung' ? 'Ung 13–17' : 'Voksen'}). Vagtlederen kontakter dig hvis der bliver en plads.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLeaveWaitlist(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-red-700 bg-white hover:bg-red-50 border border-red-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Fjern fra venteliste
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Offer Shift for Swap Modal */}
      {swapModalItem && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitSwapOffer}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-6 space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">Sæt vagt til bytte</h3>
              <p className="text-sm text-slate-600 mt-1">
                Din vagt <span className="font-semibold text-slate-900">{swapModalItem.shiftName}</span> ({swapModalItem.shiftStartTime}–{swapModalItem.shiftEndTime}) bliver vist på{' '}
                <span className="font-semibold">Vagtbytte</span>, så en anden frivillig kan overtage den direkte. Du står stadig på vagten, indtil en afløser overtager den.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kort besked til andre frivillige (valgfri)
              </label>
              <input
                type="text"
                value={swapReason}
                onChange={(e) => setSwapReason(e.target.value)}
                placeholder="f.eks. Blev forhindret pga. kamp – håber en kan overtage!"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setSwapModalItem(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Annuller
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="px-4 py-2 text-sm font-bold bg-blue-800 hover:bg-blue-900 text-white rounded-xl cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? 'Gemmer...' : 'Sæt på vagtbytte'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelingItem && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-6">
            <h3 className="text-lg font-bold text-slate-900">Afmeld vagt</h3>
            <p className="text-sm text-slate-600 mt-2">
              Er du sikker på, at du vil afmelde <span className="font-semibold text-slate-900">{cancelingItem.name}</span> fra{' '}
              <span className="font-semibold text-slate-900">{cancelingItem.shiftName}</span> ({cancelingItem.shiftStartTime}–{cancelingItem.shiftEndTime})?
            </p>
            <p className="text-xs text-slate-500 mt-2">
              Tip: Du kan også bruge “Sæt til bytte”, så en anden frivillig kan overtage vagten direkte.
            </p>
            <div className="flex justify-end gap-2.5 mt-6">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setCancelingItem(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Behold vagt
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmCancel}
                className="px-4 py-2 text-sm font-bold bg-red-600 hover:bg-red-700 text-white rounded-xl cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? 'Afmelder...' : 'Ja, afmeld'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

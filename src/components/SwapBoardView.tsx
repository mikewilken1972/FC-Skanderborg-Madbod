import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, query, updateDoc } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  Clock,
  CalendarPlus,
  CheckCircle2,
  X,
  User,
  ShieldAlert,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { AgeGroup, Day, Event, Shift, Task, TshirtSize, VolunteerContact } from '../types';
import {
  ResolvedVolunteer,
  TSHIRT_SIZES,
  cleanSnapchatHandle,
  downloadShiftIcs,
  extractTaskVolunteers,
  formatContactDescription,
  formatDanishDate,
  getShiftCapacityStats,
  isRealEvent,
} from '../lib/volunteerUtils';
import { useVolunteerAuth } from '../lib/volunteerAuth';

const PROFILE_STORAGE_KEY = 'fcsVolunteerProfile';
const BOOKINGS_STORAGE_KEY = 'fcsMyBookedTaskIds';

interface SwapOffer {
  volunteer: ResolvedVolunteer;
  shift: Shift;
  day?: Day;
  event?: Event;
  adultOnly: boolean;
}

export function SwapBoardView() {
  const [events, setEvents] = useState<Event[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOffer, setSelectedOffer] = useState<SwapOffer | null>(null);

  useEffect(() => {
    const unsubEvents = onSnapshot(query(collection(db, 'events')), (snap) => {
      const loaded: Event[] = [];
      snap.forEach((d) => {
        const ev = { id: d.id, ...d.data() } as Event;
        if (isRealEvent(ev)) loaded.push(ev);
      });
      setEvents(loaded);
      setLoading(false);
    });
    const unsubDays = onSnapshot(query(collection(db, 'days')), (snap) => {
      setDays(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Day)));
    });
    const unsubShifts = onSnapshot(query(collection(db, 'shifts')), (snap) => {
      setShifts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Shift)));
    });
    const unsubTasks = onSnapshot(query(collection(db, 'tasks')), (snap) => {
      setTasks(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Task)));
    });
    return () => {
      unsubEvents();
      unsubDays();
      unsubShifts();
      unsubTasks();
    };
  }, []);

  const swapOffers = useMemo<SwapOffer[]>(() => {
    const list: SwapOffer[] = [];
    tasks.forEach((task) => {
      const shift = shifts.find((s) => s.id === task.shiftId);
      if (!shift) return;
      const day = days.find((d) => d.id === shift.dayId);
      const event = day?.eventId ? events.find((e) => e.id === day.eventId) : events[0];
      const shiftTasks = tasks.filter((t) => t.shiftId === shift.id);
      const stats = getShiftCapacityStats(shift, shiftTasks);

      extractTaskVolunteers(task, shift, day, event).forEach((v) => {
        if (v.swapRequest?.active) {
          // If outgoing volunteer is an adult and youth quota is full, only an adult can take over
          const adultOnly = v.ageGroup === 'voksen' && stats.maxYouth != null && stats.youthCount >= stats.maxYouth;
          list.push({ volunteer: v, shift, day, event, adultOnly });
        }
      });
    });

    list.sort((a, b) => {
      const dateCmp = (a.day?.date || '').localeCompare(b.day?.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.shift.startTime || '').localeCompare(b.shift.startTime || '');
    });
    return list;
  }, [tasks, shifts, days, events]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 mb-1">
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Frivillig vagtbytte-børs</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Ledige byttevagter</h1>
          <p className="text-sm text-slate-600 mt-1">
            Her kan du overtage en vagt direkte fra en anden frivillig, der er blevet forhindret. Skal du selv af med en vagt, kan du sætte den til bytte under{' '}
            <Link to="/mine-vagter" className="text-blue-800 font-semibold hover:underline">
              Mine vagter
            </Link>
            .
          </p>
        </div>
        <Link
          to="/mine-vagter"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          Sæt min vagt til bytte <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          Indlæser byttevagter...
        </div>
      ) : swapOffers.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-3">
          <ArrowLeftRight className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-slate-800">Ingen vagter til bytte lige nu</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Alle tilmeldte regner med at kunne tage deres vagter. Du kan stadig se alle ledige vagter direkte på vagtplanen.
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
        <div className="space-y-3">
          <div className="px-1 text-xs font-bold text-slate-600 tabular-nums">
            {swapOffers.length} {swapOffers.length === 1 ? 'vagt søger afløser' : 'vagter søger afløser'}
          </div>

          {swapOffers.map((offer) => (
            <div
              key={`${offer.volunteer.taskId}-${offer.volunteer.name}`}
              className="bg-white border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-blue-800">
                    {offer.event?.name || 'FC Skanderborg Madbod'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{offer.volunteer.taskTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className={offer.adultOnly ? 'text-amber-700 font-semibold' : 'text-green-700 font-semibold'}>
                    {offer.adultOnly ? 'Kun voksen (18+)' : 'Åben for voksne & unge (13–17)'}
                  </span>
                </div>

                <h3 className="text-lg font-bold text-slate-900 capitalize">
                  {offer.day
                    ? formatDanishDate(offer.day.date, { weekday: 'long', day: 'numeric', month: 'long' })
                    : ''}{' '}
                  — {offer.shift.name}
                </h3>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {offer.shift.startTime}–{offer.shift.endTime}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-xs text-slate-500">
                    Sat til bytte af <span className="font-semibold text-slate-700">{offer.volunteer.name}</span>
                  </span>
                </div>

                {offer.volunteer.swapRequest?.reason && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5 inline-block mt-1">
                    “{offer.volunteer.swapRequest.reason}”
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedOffer(offer)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" /> Overtag vagt
              </button>
            </div>
          ))}
        </div>
      )}

      {selectedOffer && (
        <TakeoverSwapModal offer={selectedOffer} onClose={() => setSelectedOffer(null)} />
      )}
    </div>
  );
}

function TakeoverSwapModal({ offer, onClose }: { offer: SwapOffer; onClose: () => void }) {
  const { volunteerUser, displayName: authDisplayName } = useVolunteerAuth();
  const [name, setName] = useState('');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('voksen');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [snapchat, setSnapchat] = useState('');
  const [team, setTeam] = useState('');
  const [tshirtSize, setTshirtSize] = useState<TshirtSize>('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [doneName, setDoneName] = useState<string | null>(null);

  useEffect(() => {
    let savedName = '';
    let savedEmail = '';
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) {
        const p = JSON.parse(saved);
        if (p.name) {
          savedName = p.name;
          setName(p.name);
        }
        if (p.phone) setPhone(p.phone);
        if (p.email) {
          savedEmail = p.email;
          setEmail(p.email);
        }
        if (p.snapchat) setSnapchat(p.snapchat);
        if (p.team) setTeam(p.team);
        if (p.tshirtSize) setTshirtSize(p.tshirtSize);
        if (p.emergencyContactName) setEmergencyContactName(p.emergencyContactName);
        if (p.emergencyContactPhone) setEmergencyContactPhone(p.emergencyContactPhone);
        if (p.ageGroup === 'ung' && !offer.adultOnly) {
          setAgeGroup('ung');
          if (p.age) setAge(p.age);
        }
      }
    } catch {
      // ignore
    }
    if (volunteerUser) {
      if (!savedName && authDisplayName) setName(authDisplayName);
      if (volunteerUser.email && (!savedEmail || savedEmail !== volunteerUser.email)) {
        setEmail(volunteerUser.email);
      }
    }
  }, [offer.adultOnly, volunteerUser, authDisplayName]);

  const handleConfirmTakeover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Indtast venligst dit fulde navn.');
      return;
    }
    if (!phone.trim() || phone.replace(/[^0-9]/g, '').length < 8) {
      setError('Indtast et gyldigt dansk mobilnummer (mindst 8 cifre).');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Indtast venligst en gyldig e-mailadresse.');
      return;
    }
    if (offer.adultOnly && ageGroup === 'ung') {
      setError('Unge-kvoten på denne vagt er fyldt — kun voksne (18+) kan overtage denne vagt.');
      return;
    }
    if (ageGroup === 'ung') {
      if (!emergencyContactName.trim() || emergencyContactPhone.replace(/[^0-9]/g, '').length < 8) {
        setError('For unge (13–17 år) skal navn og telefonnummer på nødkontakt (forælder/værge) udfyldes.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const taskRef = doc(db, 'tasks', offer.volunteer.taskId);
      const snap = await getDoc(taskRef);
      if (!snap.exists()) {
        setError('Vagten blev ikke fundet (den er muligvis allerede overtaget).');
        setSubmitting(false);
        return;
      }

      const taskData = snap.data() as Task;
      const oldName = offer.volunteer.name;
      const oldDetail = taskData.volunteerDetails?.[oldName];

      if (!oldDetail?.swapRequest?.active) {
        setError('Denne byttevagt er netop blevet overtaget af en anden eller trukket tilbage.');
        setSubmitting(false);
        return;
      }

      const newContact: VolunteerContact = {
        ...(volunteerUser ? { userId: volunteerUser.uid } : {}),
        name: trimmedName,
        ageGroup,
        age: ageGroup === 'ung' ? age.trim() || '13-17' : age.trim() || '18+',
        phone: phone.trim(),
        email: email.trim(),
        snapchat: cleanSnapchatHandle(snapchat),
        team: team.trim(),
        tshirtSize,
        emergencyContactName: ageGroup === 'ung' ? emergencyContactName.trim() : '',
        emergencyContactPhone: ageGroup === 'ung' ? emergencyContactPhone.trim() : '',
        note: `Overtaget ved vagtbytte fra ${oldName}`,
        checkedIn: false,
        createdAt: new Date().toISOString(),
      };

      const existingAssignees = taskData.assignees || (taskData.assignedTo ? [taskData.assignedTo] : []);
      const nextAssignees = existingAssignees.map((n) => (n === oldName ? trimmedName : n));
      if (!nextAssignees.includes(trimmedName)) nextAssignees.push(trimmedName);

      const nextDetails = { ...(taskData.volunteerDetails || {}) };
      delete nextDetails[oldName];
      nextDetails[trimmedName] = newContact;

      await updateDoc(taskRef, {
        assignees: nextAssignees,
        assignedTo: nextAssignees[0] || trimmedName,
        volunteerDetails: nextDetails,
        description: taskData.isDirectBooking ? formatContactDescription(newContact) : taskData.description || '',
        status: 'taget',
      });

      // Save profile & booking locally
      try {
        localStorage.setItem(
          PROFILE_STORAGE_KEY,
          JSON.stringify({
            name: trimmedName,
            ageGroup,
            age: age.trim(),
            phone: phone.trim(),
            email: email.trim(),
            snapchat: cleanSnapchatHandle(snapchat),
            team: team.trim(),
            tshirtSize,
            emergencyContactName: emergencyContactName.trim(),
            emergencyContactPhone: emergencyContactPhone.trim(),
          })
        );
        const existingIds: string[] = JSON.parse(localStorage.getItem(BOOKINGS_STORAGE_KEY) || '[]');
        if (!existingIds.includes(offer.volunteer.taskId)) {
          localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify([...existingIds, offer.volunteer.taskId]));
        }
      } catch {
        // ignore
      }

      setDoneName(trimmedName);
    } catch (err) {
      console.error('Fejl ved vagtbytte:', err);
      setError('Der opstod en fejl ved overtagelse af vagten. Prøv igen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 my-auto overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Overtag byttevagt</h3>
            <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
              {offer.shift.name} · {offer.shift.startTime}–{offer.shift.endTime}
              {offer.day ? ` · ${formatDanishDate(offer.day.date, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {doneName ? (
          <div className="p-6 text-center space-y-5">
            <div className="w-12 h-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-xl font-bold text-slate-900">Vagten er nu din!</h4>
              <p className="text-sm text-slate-600 mt-1">
                Tusind tak <span className="font-semibold text-slate-900">{doneName}</span>! Du har overtaget{' '}
                <span className="font-semibold text-slate-900">{offer.shift.name}</span> fra {offer.volunteer.name}.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
              {offer.day && (
                <button
                  type="button"
                  onClick={() =>
                    downloadShiftIcs({
                      eventName: offer.event?.name || 'FC Skanderborg Madbod',
                      shiftName: offer.shift.name,
                      date: offer.day!.date,
                      startTime: offer.shift.startTime,
                      endTime: offer.shift.endTime,
                      taskTitle: offer.volunteer.taskTitle,
                      meetingPoint: offer.event?.meetingPoint,
                      coordinatorPhone: offer.event?.coordinatorPhone,
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" /> Tilføj til kalender (.ics)
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white font-semibold text-sm rounded-xl cursor-pointer"
              >
                Færdig
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmTakeover} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Aldersgruppe *</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAgeGroup('voksen')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer ${
                    ageGroup === 'voksen'
                      ? 'bg-blue-800 text-white border-blue-800'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <User className="w-4 h-4" /> Voksen (18+)
                </button>
                <button
                  type="button"
                  disabled={offer.adultOnly}
                  onClick={() => setAgeGroup('ung')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold ${
                    offer.adultOnly
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : ageGroup === 'ung'
                        ? 'bg-blue-800 text-white border-blue-800 cursor-pointer'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <User className="w-4 h-4" /> {offer.adultOnly ? 'Ung (fyldt)' : 'Ung (13–17 år)'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className={ageGroup === 'ung' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fulde navn *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Fornavn Efternavn"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
              {ageGroup === 'ung' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alder</label>
                  <input
                    type="number"
                    min={13}
                    max={17}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="13-17"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobilnummer (SMS) *</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="12 34 56 78"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="navn@eksempel.dk"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
            </div>

            {ageGroup === 'ung' && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Nødkontakt (forælder/værge) *</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    placeholder="Navn på forælder / værge"
                    className="w-full border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm outline-none"
                  />
                  <input
                    type="tel"
                    required
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="Nødkontakt tlf."
                    className="w-full border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm tabular-nums outline-none"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Snapchat</label>
                <input
                  type="text"
                  value={snapchat}
                  onChange={(e) => setSnapchat(e.target.value)}
                  placeholder="@brugernavn"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hold / Årgang</label>
                <input
                  type="text"
                  value={team}
                  onChange={(e) => setTeam(e.target.value)}
                  placeholder="f.eks. U15"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">T-shirt str.</label>
                <select
                  value={tshirtSize}
                  onChange={(e) => setTshirtSize(e.target.value as TshirtSize)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white outline-none"
                >
                  <option value="">Vælg str.</option>
                  {TSHIRT_SIZES.filter(Boolean).map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 bg-red-50 text-red-700 text-xs font-medium p-3 rounded-lg border border-red-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Annuller
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Overtager...' : 'Bekræft overtagelse'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

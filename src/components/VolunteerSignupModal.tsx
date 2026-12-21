import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { addDoc, collection, doc, getDoc, updateDoc } from 'firebase/firestore';
import { X, CheckCircle2, CalendarPlus, AlertCircle, User, Users, Clock, ShieldAlert, LogIn } from 'lucide-react';
import { db } from '../lib/firebase';
import { AgeGroup, Day, Event, Shift, Task, TshirtSize, VolunteerContact, WaitlistEntry } from '../types';
import {
  ShiftCapacityStats,
  TSHIRT_SIZES,
  cleanSnapchatHandle,
  downloadShiftIcs,
  formatContactDescription,
  formatDanishDate,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';
import { useVolunteerAuth } from '../lib/volunteerAuth';

interface VolunteerSignupModalProps {
  shift: Shift;
  day?: Day;
  event?: Event;
  tasks: Task[];
  stats: ShiftCapacityStats;
  isAdminMode?: boolean;
  initialMode?: 'signup' | 'waitlist';
  onClose: () => void;
}

const PROFILE_STORAGE_KEY = 'fcsVolunteerProfile';
const BOOKINGS_STORAGE_KEY = 'fcsMyBookedTaskIds';
const WAITLIST_STORAGE_KEY = 'fcsMyWaitlistShiftIds';

export function VolunteerSignupModal({
  shift,
  day,
  event,
  tasks,
  stats,
  isAdminMode = false,
  initialMode = 'signup',
  onClose,
}: VolunteerSignupModalProps) {
  const { logAdminAction } = useAdminAuth();
  const { volunteerUser, displayName: authDisplayName } = useVolunteerAuth();
  const location = useLocation();

  const [mode, setMode] = useState<'signup' | 'waitlist'>(
    !isAdminMode && stats.isFull ? 'waitlist' : initialMode
  );
  const [name, setName] = useState('');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(
    initialMode === 'waitlist' && stats.isYouthFull && !stats.isFull ? 'ung' : 'voksen'
  );
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [snapchat, setSnapchat] = useState('');
  const [team, setTeam] = useState('');
  const [tshirtSize, setTshirtSize] = useState<TshirtSize>('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [note, setNote] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState<{
    name: string;
    taskTitle: string;
    isWaitlist: boolean;
    queuePosition?: number;
  } | null>(null);

  // Pre-fill saved volunteer profile & logged-in Firebase account when booking as a volunteer
  useEffect(() => {
    if (isAdminMode) return;
    let savedName = '';
    let savedEmail = '';
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.name) {
          savedName = parsed.name;
          setName(parsed.name);
        }
        if (parsed.phone) setPhone(parsed.phone);
        if (parsed.email) {
          savedEmail = parsed.email;
          setEmail(parsed.email);
        }
        if (parsed.snapchat) setSnapchat(parsed.snapchat);
        if (parsed.team) setTeam(parsed.team);
        if (parsed.tshirtSize) setTshirtSize(parsed.tshirtSize);
        if (parsed.emergencyContactName) setEmergencyContactName(parsed.emergencyContactName);
        if (parsed.emergencyContactPhone) setEmergencyContactPhone(parsed.emergencyContactPhone);
        if (parsed.ageGroup === 'ung') {
          if (mode === 'waitlist' || !stats.isYouthFull) {
            setAgeGroup('ung');
            if (parsed.age) setAge(parsed.age);
          }
        }
      }
    } catch {
      // Ignore invalid localStorage
    }
    if (volunteerUser) {
      if (!savedName && authDisplayName) setName(authDisplayName);
      if (volunteerUser.email && (!savedEmail || savedEmail !== volunteerUser.email)) {
        setEmail(volunteerUser.email);
      }
    }
  }, [isAdminMode, stats.isYouthFull, mode, volunteerUser, authDisplayName]);

  const availablePredefinedTasks = tasks.filter((t) => {
    if (t.isDirectBooking) return false;
    const list = t.assignees || (t.assignedTo ? [t.assignedTo] : []);
    if (t.status === 'udført') return false;
    const isNumberedSlot = /^(voksen|ung)\s+\d+/i.test(t.title.trim());
    if (isNumberedSlot && list.length >= 1) return false;
    if (t.maxHelpers != null && list.length >= t.maxHelpers) return false;
    const titleLower = t.title.toLowerCase();
    if (ageGroup === 'ung' && titleLower.startsWith('voksen')) return false;
    if (ageGroup === 'voksen' && titleLower.startsWith('ung')) return false;
    return true;
  });

  const saveVolunteerProfileToStorage = (trimmedName: string) => {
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
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Indtast venligst dit fulde navn.');
      return;
    }

    if (!isAdminMode) {
      if (!phone.trim() || phone.replace(/[^0-9]/g, '').length < 8) {
        setError('Indtast et gyldigt dansk mobilnummer (mindst 8 cifre) til SMS-påmindelser.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        setError('Indtast venligst en gyldig e-mailadresse.');
        return;
      }
      if (ageGroup === 'ung') {
        if (!emergencyContactName.trim() || emergencyContactPhone.replace(/[^0-9]/g, '').length < 8) {
          setError('For unge (13–17 år) skal navn og telefonnummer på nødkontakt (forælder/værge) udfyldes.');
          return;
        }
      }
    }

    if (ageGroup === 'ung' && age.trim()) {
      const numAge = parseInt(age.trim(), 10);
      if (isNaN(numAge) || numAge < 13 || numAge > 17) {
        setError('Unge-vagter er for aldersgruppen 13–17 år.');
        return;
      }
    }

    // Waitlist submission path
    if (mode === 'waitlist') {
      setSubmitting(true);
      try {
        const shiftRef = doc(db, 'shifts', shift.id);
        const shiftSnap = await getDoc(shiftRef);
        const currentWaitlist: WaitlistEntry[] =
          shiftSnap.exists() && Array.isArray(shiftSnap.data().waitlist)
            ? shiftSnap.data().waitlist
            : [];

        const entry: WaitlistEntry = {
          id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...(!isAdminMode && volunteerUser ? { userId: volunteerUser.uid } : {}),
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
          note: note.trim(),
          createdAt: new Date().toISOString(),
        };

        const nextWaitlist = [...currentWaitlist, entry];
        await updateDoc(shiftRef, { waitlist: nextWaitlist });

        if (!isAdminMode) {
          saveVolunteerProfileToStorage(trimmedName);
          try {
            const existingIds: string[] = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || '[]');
            if (!existingIds.includes(shift.id)) {
              localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify([...existingIds, shift.id]));
            }
          } catch {
            localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify([shift.id]));
          }
        } else {
          await logAdminAction('Tilføjede til venteliste', `${trimmedName} → ${shift.name}`);
        }

        setSuccessInfo({
          name: trimmedName,
          taskTitle: 'Venteliste',
          isWaitlist: true,
          queuePosition: nextWaitlist.length,
        });
      } catch (err) {
        console.error('Fejl ved venteliste:', err);
        setError('Der opstod en fejl ved opskrivning på venteliste. Prøv igen.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Standard signup path
    if (!isAdminMode && stats.isFull) {
      setError('Desværre er denne vagt netop blevet fyldt. Du kan i stedet skrive dig på ventelisten.');
      return;
    }

    if (!isAdminMode && ageGroup === 'ung' && stats.isYouthFull) {
      setError('Max antal unge (13–17 år) på denne vagt er nået. Skift til venteliste eller vælg en anden vagt.');
      return;
    }

    setSubmitting(true);
    try {
      const contact: VolunteerContact = {
        ...(!isAdminMode && volunteerUser ? { userId: volunteerUser.uid } : {}),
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
        note: note.trim(),
        checkedIn: false,
        createdAt: new Date().toISOString(),
      };

      let savedTaskId = '';
      let savedTaskTitle = ageGroup === 'ung' ? 'Madbodsvagt (Ung 13-17)' : 'Madbodsvagt (Voksen)';

      const chosenTask = selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) : undefined;
      if (chosenTask) {
        const existingAssignees = chosenTask.assignees || (chosenTask.assignedTo ? [chosenTask.assignedTo] : []);
        const updatedAssignees = [...existingAssignees, trimmedName];
        const updatedDetails = {
          ...(chosenTask.volunteerDetails || {}),
          [trimmedName]: contact,
        };
        await updateDoc(doc(db, 'tasks', chosenTask.id), {
          assignees: updatedAssignees,
          assignedTo: updatedAssignees[0],
          volunteerDetails: updatedDetails,
          status: chosenTask.status === 'udført' ? 'udført' : 'taget',
        });
        savedTaskId = chosenTask.id;
        savedTaskTitle = chosenTask.title;
      } else {
        const docRef = await addDoc(collection(db, 'tasks'), {
          shiftId: shift.id,
          title: savedTaskTitle,
          description: formatContactDescription(contact),
          assignedTo: trimmedName,
          assignees: [trimmedName],
          volunteerDetails: {
            [trimmedName]: contact,
          },
          isDirectBooking: true,
          maxHelpers: 1,
          status: 'taget',
          comments: [],
          order: tasks.length + 1,
        });
        savedTaskId = docRef.id;
      }

      if (!isAdminMode) {
        saveVolunteerProfileToStorage(trimmedName);
        try {
          const existingIds: string[] = JSON.parse(localStorage.getItem(BOOKINGS_STORAGE_KEY) || '[]');
          if (!existingIds.includes(savedTaskId)) {
            localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify([...existingIds, savedTaskId]));
          }
        } catch {
          localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify([savedTaskId]));
        }
      } else {
        await logAdminAction('Tilføjede frivillig på vagt', `${trimmedName} → ${shift.name}`);
      }

      setSuccessInfo({ name: trimmedName, taskTitle: savedTaskTitle, isWaitlist: false });
    } catch (err) {
      console.error('Fejl ved tilmelding:', err);
      setError('Der opstod en fejl ved tilmelding. Prøv igen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 my-auto overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {mode === 'waitlist'
                ? 'Skriv dig på venteliste'
                : isAdminMode
                  ? 'Tilføj frivillig til vagt'
                  : 'Tilmeld dig vagt'}
            </h3>
            <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
              {shift.name} · {shift.startTime}–{shift.endTime}
              {day ? ` · ${formatDanishDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            aria-label="Luk"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successInfo ? (
          <div className="p-6 text-center space-y-5">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                successInfo.isWaitlist ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'
              }`}
            >
              {successInfo.isWaitlist ? <Clock className="w-6 h-6" /> : <CheckCircle2 className="w-6 h-6" />}
            </div>
            <div>
              <h4 className="text-xl font-bold text-slate-900">
                {successInfo.isWaitlist ? 'Du står nu på ventelisten!' : 'Du er nu tilmeldt!'}
              </h4>
              {successInfo.isWaitlist ? (
                <p className="text-sm text-slate-600 mt-1">
                  Tak <span className="font-semibold text-slate-900">{successInfo.name}</span>. Du er registreret som nr.{' '}
                  <span className="font-bold text-slate-900 tabular-nums">{successInfo.queuePosition}</span> på ventelisten til{' '}
                  <span className="font-semibold text-slate-900">{shift.name}</span>. Vagtlederen kontakter dig på SMS eller e-mail, hvis der bliver en plads ledig.
                </p>
              ) : (
                <p className="text-sm text-slate-600 mt-1">
                  Tak <span className="font-semibold text-slate-900">{successInfo.name}</span>. Din vagt{' '}
                  <span className="font-semibold text-slate-900">{shift.name}</span> ({shift.startTime}–{shift.endTime}) er registreret.
                </p>
              )}
              <p className="text-xs text-slate-500 mt-2">
                {successInfo.isWaitlist
                  ? 'Du kan altid se eller fjerne din ventelisteplads under Mine vagter.'
                  : 'Kalenderfilen indeholder automatisk påmindelse 24 timer og 2 timer før vagten.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
              {!successInfo.isWaitlist && day && (
                <button
                  type="button"
                  onClick={() =>
                    downloadShiftIcs({
                      eventName: event?.name || 'FC Skanderborg Madbod',
                      shiftName: shift.name,
                      date: day.date,
                      startTime: shift.startTime,
                      endTime: shift.endTime,
                      taskTitle: successInfo.taskTitle,
                      meetingPoint: event?.meetingPoint,
                      coordinatorPhone: event?.coordinatorPhone,
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" /> Tilføj til kalender (.ics)
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
              >
                Færdig
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
            {/* Optional volunteer login helper */}
            {!isAdminMode && !volunteerUser && (
              <div className="flex items-center justify-between gap-2 text-xs bg-blue-50/70 border border-blue-200 text-blue-950 px-3.5 py-2 rounded-xl">
                <span>Har du en frivillig-bruger?</span>
                <Link
                  to="/login"
                  state={{ from: location.pathname }}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 font-bold text-blue-800 hover:underline whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" /> Log ind / Opret
                </Link>
              </div>
            )}

            {/* Capacity summary line */}
            <div
              className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs rounded-xl px-3.5 py-2.5 tabular-nums border ${
                mode === 'waitlist'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <Users className="w-3.5 h-3.5 text-blue-700" />
                {stats.maxHelpers != null
                  ? `${stats.totalAssigned} / ${stats.maxHelpers} pladser besat`
                  : `${stats.totalAssigned} tilmeldt`}
              </span>
              {stats.maxYouth != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={stats.isYouthFull ? 'text-amber-800 font-semibold' : ''}>
                    Unge (13–17 år): {stats.youthCount} / {stats.maxYouth}
                    {stats.isYouthFull ? ' (fyldt)' : ''}
                  </span>
                </>
              )}
              {stats.waitlistCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{stats.waitlistCount} på venteliste</span>
                </>
              )}
            </div>

            {mode === 'waitlist' && !stats.isFull && (
              <div className="flex items-center justify-between text-xs bg-blue-50 border border-blue-200 text-blue-900 px-3.5 py-2 rounded-xl">
                <span>Du skriver dig på venteliste til denne vagt.</span>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setAgeGroup('voksen');
                  }}
                  className="font-bold underline cursor-pointer ml-2 whitespace-nowrap"
                >
                  Tilbage til normal booking
                </button>
              </div>
            )}

            {/* Age Group Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Aldersgruppe *</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAgeGroup('voksen')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    ageGroup === 'voksen'
                      ? 'bg-blue-800 text-white border-blue-800'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <User className="w-4 h-4" /> Voksen (18+)
                </button>
                <button
                  type="button"
                  disabled={!isAdminMode && mode === 'signup' && stats.isYouthFull}
                  onClick={() => setAgeGroup('ung')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${
                    !isAdminMode && mode === 'signup' && stats.isYouthFull
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : ageGroup === 'ung'
                        ? 'bg-blue-800 text-white border-blue-800 cursor-pointer'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <User className="w-4 h-4" />
                  {!isAdminMode && mode === 'signup' && stats.isYouthFull ? 'Ung (fyldt)' : 'Ung (13–17 år)'}
                </button>
              </div>
              {!isAdminMode && mode === 'signup' && stats.isYouthFull && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 mt-1.5">
                  <span>Alle unge-pladser på denne vagt er optaget.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('waitlist');
                      setAgeGroup('ung');
                    }}
                    className="font-bold text-blue-800 hover:underline cursor-pointer"
                  >
                    Skriv dig på venteliste som ung →
                  </button>
                </div>
              )}
            </div>

            {/* Name + Optional specific age */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className={ageGroup === 'ung' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fulde navn *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Fornavn Efternavn"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                />
              </div>
              {ageGroup === 'ung' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alder (13–17)</label>
                  <input
                    type="number"
                    min={13}
                    max={17}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="f.eks. 15"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                  />
                </div>
              )}
            </div>

            {/* Phone + Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobilnummer (SMS) {!isAdminMode && '*'}
                </label>
                <input
                  type="tel"
                  required={!isAdminMode}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="12 34 56 78"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail {!isAdminMode && '*'}
                </label>
                <input
                  type="email"
                  required={!isAdminMode}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="navn@eksempel.dk"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                />
              </div>
            </div>

            {/* Youth Emergency Contact (only when Ung 13-17) */}
            {ageGroup === 'ung' && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Nødkontakt (forælder/værge for unge under 18 år) {!isAdminMode && '*'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required={!isAdminMode}
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    placeholder="Navn på forælder / værge"
                    className="w-full border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                  <input
                    type="tel"
                    required={!isAdminMode}
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="Nødkontakt tlf. (8 cifre)"
                    className="w-full border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                </div>
              </div>
            )}

            {/* Snapchat + Hold/Årgang + T-shirt */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Snapchat {ageGroup === 'ung' ? '(anbefalet)' : '(valgfri)'}
                </label>
                <input
                  type="text"
                  value={snapchat}
                  onChange={(e) => setSnapchat(e.target.value)}
                  placeholder="@brugernavn"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hold / Årgang</label>
                <input
                  type="text"
                  value={team}
                  onChange={(e) => setTeam(e.target.value)}
                  placeholder="f.eks. U15 / Forælder"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">T-shirt str. (valgfri)</label>
                <select
                  value={tshirtSize}
                  onChange={(e) => setTshirtSize(e.target.value as TshirtSize)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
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

            {/* Optional Task Selector if shift has open named tasks (signup mode only) */}
            {mode === 'signup' && availablePredefinedTasks.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ønsket opgave / rolle</label>
                <select
                  value={selectedTaskId}
                  onChange={(e) => setSelectedTaskId(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
                >
                  <option value="">Generel madbodsvagt (fordeles på dagen)</option>
                  {availablePredefinedTasks.map((t) => {
                    const count = (t.assignees || (t.assignedTo ? [t.assignedTo] : [])).length;
                    const capStr = t.maxHelpers != null ? ` (${count}/${t.maxHelpers})` : '';
                    return (
                      <option key={t.id} value={t.id}>
                        {t.title}
                        {capStr}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bemærkning (valgfri)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="f.eks. Vil gerne stå med ..., allergi eller vigtig info"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            {!isAdminMode && (
              <p className="text-xs text-slate-500">
                Kun dit navn vises på den offentlige vagtplan. Mobil, e-mail, Snapchat, T-shirt og nødkontakt er kun synlige for vagtlederne.
              </p>
            )}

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
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Annuller
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`px-5 py-2 font-bold text-sm rounded-xl transition-colors shadow-xs disabled:opacity-50 cursor-pointer ${
                  mode === 'waitlist'
                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                    : 'bg-yellow-400 hover:bg-yellow-500 text-blue-950'
                }`}
              >
                {submitting
                  ? 'Gemmer...'
                  : mode === 'waitlist'
                    ? 'Skriv på venteliste'
                    : isAdminMode
                      ? 'Gem frivillig'
                      : 'Bekræft tilmelding'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

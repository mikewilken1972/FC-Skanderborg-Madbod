import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  deleteDoc,
  updateDoc,
  doc,
  getDocs,
  getDoc,
} from 'firebase/firestore';
import {
  Clock,
  Edit2,
  Check,
  Copy,
  Printer,
  Users,
  MessageCircle,
  UserPlus,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Phone,
  ClipboardList,
  ArrowUpRight,
  Trash2,
  ShieldAlert,
  ArrowLeftRight,
  Bell,
  Ticket,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Shift, Task, Day, Event, WaitlistEntry, VolunteerContact, TicketHandoutRecord } from '../types';
import { TaskItem } from './TaskItem';
import { VolunteerSignupModal } from './VolunteerSignupModal';
import {
  extractTaskVolunteers,
  getShiftCapacityStats,
  formatDanishDate,
  formatContactDescription,
  ResolvedVolunteer,
  VolunteerTicketSummary,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';

interface ShiftListProps {
  shift: Shift;
  isAdmin: boolean;
  day?: Day;
  event?: Event;
  days?: Day[];
  previousShift?: Shift;
  initialTasks?: Task[];
  ticketSummaries?: VolunteerTicketSummary[];
  onPrint?: () => void;
  onMessageShift?: (shiftId: string) => void;
  onSelectVolunteer?: (v: ResolvedVolunteer) => void;
  onEditVolunteer?: (v: ResolvedVolunteer) => void;
  key?: any;
}

export function ShiftList({
  shift,
  isAdmin,
  day,
  event,
  days = [],
  previousShift,
  initialTasks,
  ticketSummaries,
  onPrint,
  onMessageShift,
  onSelectVolunteer,
  onEditVolunteer,
}: ShiftListProps) {
  const { currentAdmin, logAdminAction } = useAdminAuth();

  const [localTasks, setLocalTasks] = useState<Task[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [targetDayId, setTargetDayId] = useState('');
  const [editName, setEditName] = useState(shift.name);
  const [editDescription, setEditDescription] = useState(shift.description || '');
  const [editStartTime, setEditStartTime] = useState(shift.startTime);
  const [editEndTime, setEditEndTime] = useState(shift.endTime);
  const [editMaxHelpers, setEditMaxHelpers] = useState(shift.maxHelpers != null ? String(shift.maxHelpers) : '');
  const [editMaxYouth, setEditMaxYouth] = useState(shift.maxYouth != null ? String(shift.maxYouth) : '');
  const [editDisableSelfSignup, setEditDisableSelfSignup] = useState(shift.disableSelfSignup || false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState('');
  const [signupModalMode, setSignupModalMode] = useState<'signup' | 'waitlist' | null>(null);
  const [showAllVolunteers, setShowAllVolunteers] = useState(false);
  const [showTasksSection, setShowTasksSection] = useState(isAdmin);

  // Handover note state (admin only)
  const [editingHandover, setEditingHandover] = useState(false);
  const [handoverDraft, setHandoverDraft] = useState(shift.handoverNote || '');
  const [savingHandover, setSavingHandover] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [handingOutTicketKey, setHandingOutTicketKey] = useState<string | null>(null);

  useEffect(() => {
    setHandoverDraft(shift.handoverNote || '');
  }, [shift.handoverNote]);

  useEffect(() => {
    if (!isEditing) {
      setEditName(shift.name);
      setEditDescription(shift.description || '');
      setEditStartTime(shift.startTime);
      setEditEndTime(shift.endTime);
      setEditMaxHelpers(shift.maxHelpers != null ? String(shift.maxHelpers) : '');
      setEditMaxYouth(shift.maxYouth != null ? String(shift.maxYouth) : '');
      setEditDisableSelfSignup(shift.disableSelfSignup || false);
    }
  }, [shift, isEditing]);

  useEffect(() => {
    if (initialTasks !== undefined) return;
    const qTasks = query(collection(db, 'tasks'), where('shiftId', '==', shift.id));
    const unsub = onSnapshot(qTasks, (snap) => {
      const loaded: Task[] = [];
      snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Task));
      loaded.sort((a, b) => {
        const orderA = a.order ?? Number.MAX_SAFE_INTEGER;
        const orderB = b.order ?? Number.MAX_SAFE_INTEGER;
        if (orderA === orderB) return a.title.localeCompare(b.title);
        return orderA - orderB;
      });
      setLocalTasks(loaded);
    });
    return unsub;
  }, [shift.id, initialTasks]);

  const tasks = initialTasks !== undefined ? initialTasks : localTasks;
  const stats = useMemo(() => getShiftCapacityStats(shift, tasks), [shift, tasks]);
  const allVolunteers = useMemo(
    () => tasks.flatMap((t) => extractTaskVolunteers(t, shift, day, event)),
    [tasks, shift, day, event]
  );
  const namedTasks = useMemo(() => tasks.filter((t) => !t.isDirectBooking), [tasks]);
  const waitlist = shift.waitlist || [];

  const shiftTicketVolunteers = useMemo(() => {
    if (!isAdmin || !ticketSummaries) return [];
    return ticketSummaries
      .filter((v) => v.earnedTickets > 0 && v.shifts.some((s) => s.shiftId === shift.id))
      .sort((a, b) => b.remainingTickets - a.remainingTickets || a.name.localeCompare(b.name, 'da-DK'));
  }, [isAdmin, ticketSummaries, shift.id]);

  const handleQuickHandoutTicket = async (summary: VolunteerTicketSummary) => {
    if (!event) return;
    setHandingOutTicketKey(summary.volunteerKey);
    try {
      const record: TicketHandoutRecord = {
        volunteerKey: summary.volunteerKey,
        name: summary.name,
        handedOutCount: summary.earnedTickets,
        handedOutAt: new Date().toISOString(),
        handedOutBy: currentAdmin?.name || currentAdmin?.email || 'Admin',
        handedOutShiftId: shift.id,
      };
      await updateDoc(doc(db, 'events', event.id), {
        [`ticketHandouts.${summary.volunteerKey}`]: record,
      });
      await logAdminAction(
        'Udleverede søndagsbillet på vagt',
        `${summary.name} (${summary.earnedTickets} stk. på ${shift.name})`
      );
    } catch (err) {
      console.error('Fejl ved billetudlevering:', err);
    } finally {
      setHandingOutTicketKey(null);
    }
  };

  const handleMoveTask = async (index: number, direction: 'up' | 'down') => {
    const listToSort = isAdmin ? tasks : namedTasks;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === listToSort.length - 1) return;

    const newTasks = [...listToSort];
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    [newTasks[index], newTasks[swapIndex]] = [newTasks[swapIndex], newTasks[index]];

    try {
      const updates = newTasks.map((t, i) => {
        if (t.order !== i) {
          return updateDoc(doc(db, 'tasks', t.id), { order: i });
        }
        return Promise.resolve();
      });
      await Promise.all(updates);
    } catch (e) {
      console.error('Error reordering tasks', e);
    }
  };

  const handleDeleteShift = async () => {
    if (confirmDelete) {
      setActionError('');
      try {
        const qTasks = query(collection(db, 'tasks'), where('shiftId', '==', shift.id));
        const snap = await getDocs(qTasks);
        await Promise.all(snap.docs.map((tDoc) => deleteDoc(doc(db, 'tasks', tDoc.id))));
        await deleteDoc(doc(db, 'shifts', shift.id));
        await logAdminAction('Slettede vagt', `${shift.name} (${shift.startTime}–${shift.endTime})`);
        setConfirmDelete(false);
      } catch (err) {
        console.error(err);
        setActionError('Der opstod en fejl ved sletning af vagten. Prøv igen.');
      }
    } else {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 5000);
    }
  };

  const handleUpdateShift = async () => {
    if (!editName || !editStartTime || !editEndTime) return;
    setActionError('');
    try {
      const parsedMax = editMaxHelpers.trim() ? parseInt(editMaxHelpers, 10) : null;
      const parsedMaxYouth = editMaxYouth.trim() ? parseInt(editMaxYouth, 10) : null;
      await updateDoc(doc(db, 'shifts', shift.id), {
        name: editName.trim(),
        description: editDescription.trim(),
        startTime: editStartTime,
        endTime: editEndTime,
        maxHelpers: parsedMax && !isNaN(parsedMax) ? parsedMax : null,
        maxYouth: parsedMaxYouth != null && !isNaN(parsedMaxYouth) ? parsedMaxYouth : null,
        disableSelfSignup: editDisableSelfSignup,
      });
      await logAdminAction('Opdaterede vagt', `${editName.trim()} (max ${parsedMax ?? '∞'}, unge ${parsedMaxYouth ?? '∞'})`);
      setIsEditing(false);
    } catch (err) {
      console.error(err);
      setActionError('Kunne ikke gemme ændringer på vagten.');
    }
  };

  const handleCopyShift = async () => {
    if (!targetDayId) return;
    setActionError('');
    try {
      const newShiftRef = await addDoc(collection(db, 'shifts'), {
        dayId: targetDayId,
        name: shift.name,
        description: shift.description || '',
        startTime: shift.startTime,
        endTime: shift.endTime,
        maxHelpers: shift.maxHelpers ?? null,
        maxYouth: shift.maxYouth ?? null,
        disableSelfSignup: shift.disableSelfSignup || false,
      });

      const q = query(collection(db, 'tasks'), where('shiftId', '==', shift.id));
      const snapshot = await getDocs(q);

      const copyPromises = snapshot.docs
        .filter((d) => !d.data().isDirectBooking)
        .map((docSnap) => {
          const data = docSnap.data();
          return addDoc(collection(db, 'tasks'), {
            shiftId: newShiftRef.id,
            title: data.title,
            description: data.description || '',
            startTime: data.startTime || '',
            endTime: data.endTime || '',
            maxHelpers: data.maxHelpers ?? null,
            assignedTo: null,
            assignees: [],
            volunteerDetails: {},
            comments: [],
            status: 'ledig',
            order: data.order ?? Number.MAX_SAFE_INTEGER,
          });
        });

      await Promise.all(copyPromises);
      await logAdminAction('Kopierede vagt', shift.name);
      setIsCopying(false);
      setTargetDayId('');
    } catch (err) {
      console.error(err);
      setActionError('Kunne ikke kopiere vagten.');
    }
  };

  const handleToggleCheckIn = async (taskId: string, volunteerName: string, currentCheckedIn: boolean) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const existing = task.volunteerDetails?.[volunteerName];
    const resolved = allVolunteers.find((v) => v.taskId === taskId && v.name === volunteerName);

    const updatedDetail: VolunteerContact = {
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
    };

    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        volunteerDetails: {
          ...(task.volunteerDetails || {}),
          [volunteerName]: updatedDetail,
        },
      });
    } catch (err) {
      console.error('Check-in fejl:', err);
    }
  };

  const handleSaveHandover = async () => {
    setSavingHandover(true);
    try {
      await updateDoc(doc(db, 'shifts', shift.id), {
        handoverNote: handoverDraft.trim(),
        handoverUpdatedAt: new Date().toISOString(),
        handoverUpdatedBy: currentAdmin?.name || currentAdmin?.email || 'Admin',
      });
      await logAdminAction('Gemte vagtleder-overlevering', `${shift.name} (${shift.startTime}–${shift.endTime})`);
      setEditingHandover(false);
    } catch (err) {
      console.error('Kunne ikke gemme overleveringsnote:', err);
      setActionError('Kunne ikke gemme overleveringsnoten.');
    } finally {
      setSavingHandover(false);
    }
  };

  const handlePromoteWaitlist = async (entry: WaitlistEntry) => {
    setPromotingId(entry.id);
    setActionError('');
    try {
      const contact: VolunteerContact = {
        name: entry.name,
        ageGroup: entry.ageGroup,
        age: entry.age || (entry.ageGroup === 'ung' ? '13-17' : '18+'),
        phone: entry.phone || '',
        email: entry.email || '',
        snapchat: entry.snapchat || '',
        team: entry.team || '',
        tshirtSize: entry.tshirtSize || '',
        emergencyContactName: entry.emergencyContactName || '',
        emergencyContactPhone: entry.emergencyContactPhone || '',
        note: entry.note ? `${entry.note} (Fra venteliste)` : 'Rykket ind fra venteliste',
        checkedIn: false,
        createdAt: new Date().toISOString(),
      };

      await addDoc(collection(db, 'tasks'), {
        shiftId: shift.id,
        title: entry.ageGroup === 'ung' ? 'Madbodsvagt (Ung 13-17)' : 'Madbodsvagt (Voksen)',
        description: formatContactDescription(contact),
        assignedTo: entry.name,
        assignees: [entry.name],
        volunteerDetails: { [entry.name]: contact },
        isDirectBooking: true,
        maxHelpers: 1,
        status: 'taget',
        comments: [],
        order: tasks.length + 1,
      });

      const shiftRef = doc(db, 'shifts', shift.id);
      const snap = await getDoc(shiftRef);
      const currentWl: WaitlistEntry[] = snap.exists() && Array.isArray(snap.data().waitlist) ? snap.data().waitlist : [];
      await updateDoc(shiftRef, {
        waitlist: currentWl.filter((w) => w.id !== entry.id),
      });

      await logAdminAction('Rykkede ind fra venteliste', `${entry.name} → ${shift.name}`);
    } catch (err) {
      console.error('Fejl ved oprykning fra venteliste:', err);
      setActionError('Kunne ikke rykke personen ind fra ventelisten.');
    } finally {
      setPromotingId(null);
    }
  };

  const handleRemoveWaitlist = async (entry: WaitlistEntry) => {
    try {
      const shiftRef = doc(db, 'shifts', shift.id);
      const snap = await getDoc(shiftRef);
      const currentWl: WaitlistEntry[] = snap.exists() && Array.isArray(snap.data().waitlist) ? snap.data().waitlist : [];
      await updateDoc(shiftRef, {
        waitlist: currentWl.filter((w) => w.id !== entry.id),
      });
      await logAdminAction('Fjernede fra venteliste', `${entry.name} (${shift.name})`);
    } catch (err) {
      console.error('Fejl ved fjernelse fra venteliste:', err);
    }
  };

  const capacityPercent =
    stats.maxHelpers && stats.maxHelpers > 0
      ? Math.min(100, Math.round((stats.totalAssigned / stats.maxHelpers) * 100))
      : 0;

  const canVolunteerBook = !shift.disableSelfSignup && !stats.isFull;
  const canVolunteerWaitlist = !shift.disableSelfSignup && stats.isFull;
  const visibleVolunteers = showAllVolunteers ? allVolunteers : allVolunteers.slice(0, 9);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      {/* Shift Header */}
      <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
        {isEditing ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Vagtnavn</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Start</label>
                <input
                  type="time"
                  value={editStartTime}
                  onChange={(e) => setEditStartTime(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Slut</label>
                <input
                  type="time"
                  value={editEndTime}
                  onChange={(e) => setEditEndTime(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Max personer i alt</label>
                <input
                  type="number"
                  min={1}
                  placeholder="f.eks. 24"
                  value={editMaxHelpers}
                  onChange={(e) => setEditMaxHelpers(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Max unge (13–17 år)</label>
                <input
                  type="number"
                  min={0}
                  placeholder="f.eks. 8"
                  value={editMaxYouth}
                  onChange={(e) => setEditMaxYouth(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full bg-white tabular-nums"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer py-1.5">
                <input
                  type="checkbox"
                  checked={editDisableSelfSignup}
                  onChange={(e) => setEditDisableSelfSignup(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 w-4 h-4"
                />
                <span className="text-xs font-semibold text-slate-700">Luk selv-tilmelding</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Vagtbeskrivelse (vises til frivillige)
              </label>
              <textarea
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="f.eks. Info om mødested, opstart, nedpakning eller særlige forhold på denne vagt..."
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full bg-white resize-y focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Annuller
              </button>
              <button
                type="button"
                onClick={handleUpdateShift}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Gem ændringer
              </button>
            </div>
          </div>
        ) : isCopying ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5">
            <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">Kopiér vagt til dato:</span>
            <select
              value={targetDayId}
              onChange={(e) => setTargetDayId(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-full sm:w-auto bg-white"
            >
              <option value="">Vælg dag...</option>
              {days
                .filter((d) => d.id !== shift.dayId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {formatDanishDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </option>
                ))}
            </select>
            <div className="flex gap-2 sm:ml-auto">
              <button
                type="button"
                disabled={!targetDayId}
                onClick={handleCopyShift}
                className="px-3.5 py-1.5 bg-blue-800 hover:bg-blue-900 text-white rounded-lg text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Kopiér
              </button>
              <button
                type="button"
                onClick={() => setIsCopying(false)}
                className="px-3 py-1.5 text-slate-600 bg-slate-200/70 hover:bg-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Annuller
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="text-lg font-bold text-slate-900">{shift.name}</h3>
                <span className="font-mono text-sm font-semibold text-slate-600 tabular-nums inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  {shift.startTime}–{shift.endTime}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                {shift.disableSelfSignup ? (
                  <span className="text-xs font-semibold text-slate-600">Selv-tilmelding lukket</span>
                ) : stats.isFull ? (
                  <span className="text-xs font-bold text-red-700">Fuldt booket</span>
                ) : stats.spotsLeft != null ? (
                  <span className={`text-xs font-bold tabular-nums ${stats.spotsLeft <= 4 ? 'text-amber-700' : 'text-green-700'}`}>
                    {stats.spotsLeft} {stats.spotsLeft === 1 ? 'ledig plads' : 'ledige pladser'}
                  </span>
                ) : (
                  <span className="text-xs font-bold text-green-700">Åben for tilmelding</span>
                )}
                {isAdmin && shift.reminderSentAt && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span
                      className="inline-flex items-center gap-1 text-xs font-semibold text-green-700"
                      title={`Sendt ${new Date(shift.reminderSentAt).toLocaleString('da-DK')} af ${shift.reminderSentBy || 'admin'}`}
                    >
                      <Bell className="w-3 h-3" /> Påmindelse sendt
                    </span>
                  </>
                )}
              </div>

              {shift.description && shift.description.trim() && (
                <p className="text-sm text-slate-700 bg-white/90 border border-slate-200/90 rounded-xl px-3 py-2 whitespace-pre-line max-w-3xl">
                  {shift.description}
                </p>
              )}

              {/* Tabular capacity breakdown */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span className="font-semibold text-slate-800">
                  {stats.maxHelpers != null
                    ? `${stats.totalAssigned} / ${stats.maxHelpers} frivillige`
                    : `${stats.totalAssigned} frivillige`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{stats.adultCount} voksne</span>
                <span aria-hidden="true">·</span>
                <span className={stats.isYouthFull && stats.maxYouth != null ? 'text-amber-700 font-semibold' : ''}>
                  {stats.maxYouth != null
                    ? `${stats.youthCount} / ${stats.maxYouth} unge (13–17 år)${stats.isYouthFull ? ' · Unge fyldt' : ''}`
                    : `${stats.youthCount} unge (13–17 år)`}
                </span>
                {stats.waitlistCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 font-semibold">
                      {stats.waitlistCount} på venteliste
                    </span>
                  </>
                )}
                {stats.swapCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <Link to="/vagtbytte" className="text-blue-800 font-semibold hover:underline">
                      {stats.swapCount} til bytte
                    </Link>
                  </>
                )}
                {isAdmin && stats.totalAssigned > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-green-700 font-semibold">
                      {stats.checkedInCount} / {stats.totalAssigned} mødt op
                    </span>
                  </>
                )}
              </div>

              {/* Clean progress bar */}
              {stats.maxHelpers != null && stats.maxHelpers > 0 && (
                <div className="w-full max-w-sm h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                  <div
                    className={`h-full transition-all duration-300 ${
                      stats.isFull ? 'bg-red-600' : capacityPercent >= 80 ? 'bg-amber-500' : 'bg-blue-700'
                    }`}
                    style={{ width: `${capacityPercent}%` }}
                  />
                </div>
              )}
            </div>

            {/* Action Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isAdmin && canVolunteerBook && (
                <button
                  type="button"
                  onClick={() => setSignupModalMode('signup')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-sm rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" /> Tilmeld vagt
                </button>
              )}

              {!isAdmin && canVolunteerWaitlist && (
                <button
                  type="button"
                  onClick={() => setSignupModalMode('waitlist')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Clock className="w-4 h-4" /> Skriv på venteliste
                </button>
              )}

              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setSignupModalMode('signup')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Tilføj frivillig
                  </button>
                  <Link
                    to={`/shift/${shift.id}/helpers`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" /> Liste & Check-in
                  </Link>
                  {onMessageShift && (
                    <button
                      type="button"
                      onClick={() => onMessageShift(shift.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title="Send SMS, e-mail eller Snapchat til denne vagt"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Besked
                    </button>
                  )}
                  {onPrint && (
                    <button
                      type="button"
                      onClick={onPrint}
                      className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-lg transition-colors bg-white border border-slate-200 cursor-pointer"
                      title="Print vagtseddel"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsCopying(true)}
                    className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-lg transition-colors bg-white border border-slate-200 cursor-pointer"
                    title="Kopiér vagt til anden dag"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-lg transition-colors bg-white border border-slate-200 cursor-pointer"
                    title="Rediger vagt og max-grænser"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteShift}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      confirmDelete
                        ? 'bg-red-600 text-white'
                        : 'text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200'
                    }`}
                  >
                    {confirmDelete ? 'Bekræft sletning?' : 'Slet'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {actionError && (
          <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">
            {actionError}
          </p>
        )}
      </div>

      {/* Body */}
      <div className="p-5 space-y-5">
        {/* Admin: Smukfest Sunday Ticket Handouts for volunteers on this shift */}
        {isAdmin && shiftTicketVolunteers.length > 0 && (
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <Ticket className="w-4 h-4 text-amber-700" />
                <span>
                  Søndagsbilletter på denne vagt (
                  {shiftTicketVolunteers.reduce((acc, v) => acc + v.remainingTickets, 0)} mangler udlevering)
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {shiftTicketVolunteers.map((v) => {
                const done = v.remainingTickets === 0;
                const busy = handingOutTicketKey === v.volunteerKey;
                return (
                  <div
                    key={v.volunteerKey}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                      done
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-white border-amber-300 text-slate-900'
                    }`}
                  >
                    <span className="font-bold">{v.name}</span>
                    <span className="text-[11px] text-slate-600 tabular-nums">
                      ({v.shiftCount} vagter · {v.earnedTickets} {v.earnedTickets === 1 ? 'billet' : 'billetter'})
                    </span>
                    {done ? (
                      <span className="inline-flex items-center gap-0.5 text-emerald-700 font-bold text-[11px]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Udleveret
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickHandoutTicket(v)}
                        className="px-2 py-0.5 rounded bg-blue-900 hover:bg-blue-950 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        {busy ? '...' : `Udlever ${v.remainingTickets}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Admin: Previous shift handover callout + this shift's handover note */}
        {isAdmin && (
          <div className="space-y-2.5">
            {previousShift?.handoverNote && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-950">
                <div className="font-bold text-blue-900 flex items-center gap-1.5 mb-0.5">
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Overlevering fra forrige vagt ({previousShift.name} {previousShift.startTime}–{previousShift.endTime}):</span>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{previousShift.handoverNote}</p>
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <ClipboardList className="w-3.5 h-3.5 text-blue-800" />
                  <span>Vagtleder-overlevering til næste vagt</span>
                </div>
                {!editingHandover && (
                  <button
                    type="button"
                    onClick={() => setEditingHandover(true)}
                    className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
                  >
                    {shift.handoverNote ? 'Rediger note' : '+ Skriv overlevering'}
                  </button>
                )}
              </div>

              {editingHandover ? (
                <div className="mt-2.5 space-y-2">
                  <textarea
                    rows={3}
                    value={handoverDraft}
                    onChange={(e) => setHandoverDraft(e.target.value)}
                    placeholder="f.eks. Mangler pølsebrød kl. 16, frituren er rengjort, 2 kasser sodavand tilbage i køler 2..."
                    className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingHandover}
                      onClick={() => {
                        setHandoverDraft(shift.handoverNote || '');
                        setEditingHandover(false);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Annuller
                    </button>
                    <button
                      type="button"
                      disabled={savingHandover}
                      onClick={handleSaveHandover}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {savingHandover ? 'Gemmer...' : 'Gem overlevering'}
                    </button>
                  </div>
                </div>
              ) : shift.handoverNote ? (
                <div className="mt-1.5 space-y-1">
                  <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{shift.handoverNote}</p>
                  {shift.handoverUpdatedBy && (
                    <p className="text-[11px] text-slate-400">
                      Opdateret af {shift.handoverUpdatedBy}
                      {shift.handoverUpdatedAt
                        ? ` · ${new Date(shift.handoverUpdatedAt).toLocaleString('da-DK', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400 mt-1">
                  Ingen bemærkninger endnu — brug feltet til varer, drift eller beskeder til næste vagthold.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Registered Volunteers Overview */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2 tabular-nums">
              <Users className="w-4 h-4 text-blue-800" />
              Tilmeldte på vagten ({allVolunteers.length})
            </h4>
            {!isAdmin && allVolunteers.length > 0 && (
              <Link
                to={`/shift/${shift.id}/helpers`}
                className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap"
              >
                Se hele listen
              </Link>
            )}
          </div>

          {allVolunteers.length === 0 ? (
            <p className="text-sm text-slate-500">
              Ingen tilmeldte endnu.{' '}
              {!isAdmin && canVolunteerBook && (
                <button
                  type="button"
                  onClick={() => setSignupModalMode('signup')}
                  className="text-blue-800 font-semibold hover:underline cursor-pointer"
                >
                  Bliv den første på vagten
                </button>
              )}
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {visibleVolunteers.map((v, idx) => (
                  <div
                    key={`${v.taskId}-${v.name}-${idx}`}
                    className={`px-3.5 py-2.5 rounded-xl border text-sm flex items-start justify-between gap-2 ${
                      isAdmin && v.checkedIn
                        ? 'bg-green-50/70 border-green-200'
                        : v.swapRequest?.active
                          ? 'bg-amber-50/50 border-amber-200'
                          : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5" title={v.name}>
                        {isAdmin && onSelectVolunteer ? (
                          <button
                            type="button"
                            onClick={() => onSelectVolunteer(v)}
                            className="truncate text-blue-950 hover:text-blue-700 hover:underline text-left cursor-pointer"
                            title="Se brugerens vagter og data"
                          >
                            {v.name}
                          </button>
                        ) : (
                          <span className="truncate">{v.name}</span>
                        )}
                        {v.swapRequest?.active && (
                          <span className="text-[10px] font-bold text-amber-800 shrink-0 inline-flex items-center gap-0.5">
                            <ArrowLeftRight className="w-3 h-3" /> Bytte
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className={v.ageGroup === 'ung' ? 'text-blue-800 font-medium' : ''}>
                          {v.ageGroup === 'ung' ? `Ung${v.age ? ` (${v.age})` : ''}` : 'Voksen'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{v.taskTitle}</span>
                        {v.team && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{v.team}</span>
                          </>
                        )}
                        {isAdmin && v.tshirtSize && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-semibold text-slate-700">{v.tshirtSize}</span>
                          </>
                        )}
                      </div>
                      {isAdmin && (v.phone || v.snapchat) && (
                        <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-xs text-slate-600 tabular-nums">
                          {v.phone && (
                            <a
                              href={`tel:${v.phone.replace(/\s+/g, '')}`}
                              className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium"
                            >
                              <Phone className="w-3 h-3" /> {v.phone}
                            </a>
                          )}
                          {v.snapchat && <span className="font-mono text-slate-500">@{v.snapchat}</span>}
                        </div>
                      )}
                      {isAdmin && v.ageGroup === 'ung' && (v.emergencyContactName || v.emergencyContactPhone) && (
                        <div className="mt-1 text-[11px] text-amber-900 flex items-center gap-1 tabular-nums">
                          <ShieldAlert className="w-3 h-3 text-amber-600 shrink-0" />
                          <span className="truncate">
                            Nød: {v.emergencyContactName}{' '}
                            {v.emergencyContactPhone && (
                              <a
                                href={`tel:${v.emergencyContactPhone.replace(/\s+/g, '')}`}
                                className="font-semibold underline"
                              >
                                {v.emergencyContactPhone}
                              </a>
                            )}
                          </span>
                        </div>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        {onEditVolunteer && (
                          <button
                            type="button"
                            onClick={() => onEditVolunteer(v)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-800 hover:border-blue-300 transition-colors cursor-pointer"
                            title="Ret brugerdata"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleCheckIn(v.taskId, v.name, Boolean(v.checkedIn))}
                          className={`p-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            v.checkedIn
                              ? 'bg-green-600 text-white border-green-600'
                              : 'bg-white text-slate-400 border-slate-200 hover:text-green-700 hover:border-green-300'
                          }`}
                          title={v.checkedIn ? 'Mødt op (klik for at fortryde)' : 'Markér som mødt op'}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {allVolunteers.length > 9 && (
                <button
                  type="button"
                  onClick={() => setShowAllVolunteers(!showAllVolunteers)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
                >
                  {showAllVolunteers ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" /> Vis færre
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" /> Vis alle {allVolunteers.length} tilmeldte
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Admin Waitlist Queue */}
        {isAdmin && waitlist.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-amber-900 flex items-center gap-1.5 tabular-nums">
                <Clock className="w-4 h-4 text-amber-600" />
                Venteliste ({waitlist.length})
                {!stats.isFull && (
                  <span className="text-xs font-semibold text-green-700 ml-1">
                    · Der er ledig plads på vagten!
                  </span>
                )}
              </h4>
            </div>
            <div className="space-y-2">
              {waitlist.map((entry, idx) => (
                <div
                  key={entry.id}
                  className="bg-amber-50/60 border border-amber-200 rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-amber-800">#{idx + 1}</span>
                      <span>{entry.name}</span>
                      <span className="font-medium text-slate-600">
                        ({entry.ageGroup === 'ung' ? `Ung${entry.age ? ` ${entry.age}` : ' 13–17'}` : 'Voksen'})
                      </span>
                      {entry.team && <span className="text-slate-500">· {entry.team}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 tabular-nums">
                      {entry.phone && (
                        <a href={`tel:${entry.phone.replace(/\s+/g, '')}`} className="text-blue-800 hover:underline font-medium">
                          Tlf: {entry.phone}
                        </a>
                      )}
                      {entry.email && <span>{entry.email}</span>}
                      {entry.snapchat && <span className="font-mono">@{entry.snapchat}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={promotingId === entry.id}
                      onClick={() => handlePromoteWaitlist(entry)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-800 hover:bg-blue-900 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      {promotingId === entry.id ? 'Rykker ind...' : 'Ryk ind på vagt'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveWaitlist(entry)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Fjern fra venteliste"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tasks & Bookings Details */}
        {(isAdmin ? tasks.length > 0 : namedTasks.length > 0) && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <button
              type="button"
              onClick={() => setShowTasksSection(!showTasksSection)}
              className="flex items-center justify-between w-full text-left cursor-pointer group"
            >
              <span className="text-sm font-bold text-slate-700 group-hover:text-slate-900">
                {isAdmin
                  ? `Arbejdsopgaver & tilmeldinger (${tasks.length})`
                  : `Specifikke arbejdsopgaver (${namedTasks.length})`}
              </span>
              <span className="text-xs font-semibold text-slate-500 inline-flex items-center gap-1">
                {showTasksSection ? (
                  <>
                    Skjul <ChevronUp className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    Vis opgaver <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </span>
            </button>

            {showTasksSection && (
              <div className="space-y-2.5">
                {(isAdmin ? tasks : namedTasks).map((task, index, arr) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    isAdmin={isAdmin}
                    shiftDisableSelfSignup={shift.disableSelfSignup}
                    onMoveUp={isAdmin ? () => handleMoveTask(index, 'up') : undefined}
                    onMoveDown={isAdmin ? () => handleMoveTask(index, 'down') : undefined}
                    disableMoveUp={index === 0}
                    disableMoveDown={index === arr.length - 1}
                    onOpenShiftSignup={!isAdmin && canVolunteerBook ? () => setSignupModalMode('signup') : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {signupModalMode && (
        <VolunteerSignupModal
          shift={shift}
          day={day}
          event={event}
          tasks={tasks}
          stats={stats}
          isAdminMode={isAdmin}
          initialMode={signupModalMode}
          onClose={() => setSignupModalMode(null)}
        />
      )}
    </div>
  );
}

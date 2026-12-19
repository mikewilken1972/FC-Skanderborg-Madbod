import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Day, Event, Shift, Task, VolunteerContact } from '../types';
import {
  extractTaskVolunteers,
  formatContactDescription,
  formatDanishDate,
  getShiftCapacityStats,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';
import {
  Sparkles,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  Wand2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  CheckSquare,
  Square,
  Send,
} from 'lucide-react';

type IssueSeverity = 'critical' | 'warning' | 'info';
type IssueCategory =
  | 'capacity'
  | 'timing'
  | 'duplicate'
  | 'youth'
  | 'tasks'
  | 'waitlist'
  | 'event'
  | 'contact';

type FixActionType =
  | 'update_shift'
  | 'update_task'
  | 'update_event'
  | 'remove_duplicate_assignee'
  | 'promote_waitlist'
  | 'create_default_task'
  | 'delete_empty_day'
  | 'delete_empty_shift';

interface AiFixAction {
  actionType: FixActionType;
  targetId: string;
  preview: string;
  shiftName?: string;
  startTime?: string;
  endTime?: string;
  maxHelpers?: number;
  maxYouth?: number;
  disableSelfSignup?: boolean;
  handoverNote?: string;
  taskTitle?: string;
  taskDescription?: string;
  taskOrder?: number;
  meetingPoint?: string;
  coordinatorPhone?: string;
  reminderExtraNote?: string;
  volunteerName?: string;
  waitlistEntryId?: string;
}

interface AiScheduleIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  title: string;
  description: string;
  canAutoFix: boolean;
  fix?: AiFixAction;
}

interface AiFixerResponse {
  summary: string;
  healthScore: number;
  issues: AiScheduleIssue[];
}

interface AdminAiFixerPanelProps {
  activeEvent?: Event;
  eventDays: Day[];
  eventShifts: Shift[];
  tasksByShiftId: Map<string, Task[]>;
}

const CATEGORY_LABELS: Record<IssueCategory, string> = {
  capacity: 'Kapacitet',
  timing: 'Tidspunkt',
  duplicate: 'Dublet',
  youth: 'Unge-kvote',
  tasks: 'Opgaver',
  waitlist: 'Venteliste',
  event: 'Arrangement',
  contact: 'Kontaktdata',
};

const QUICK_PROMPTS = [
  'Sæt max 24 frivillige og max 8 unge på alle vagter der mangler grænser',
  'Find dobbeltbookinger, dublerede datoer og overlappende vagttider',
  'Ryd op i stavefejl, ensret vagtnavne og sortér opgaverne logisk',
  'Tjek ventelister og ryk frivillige ind hvor der er ledige pladser',
];

export default function AdminAiFixerPanel({
  activeEvent,
  eventDays,
  eventShifts,
  tasksByShiftId,
}: AdminAiFixerPanelProps) {
  const { logAdminAction } = useAdminAuth();

  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AiFixerResponse | null>(null);
  const [lastScannedEventId, setLastScannedEventId] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'critical' | 'fixable'>('all');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [applyingIds, setApplyingIds] = useState<Record<string, boolean>>({});
  const [issueErrors, setIssueErrors] = useState<Record<string, string>>({});
  const [batchApplying, setBatchApplying] = useState(false);

  const scheduleStats = useMemo(() => {
    let totalVolunteers = 0;
    let totalWaitlist = 0;
    eventShifts.forEach((shift) => {
      const shiftTasks = tasksByShiftId.get(shift.id) || [];
      const stats = getShiftCapacityStats(shift, shiftTasks);
      totalVolunteers += stats.totalAssigned;
      totalWaitlist += stats.waitlistCount;
    });
    return {
      daysCount: eventDays.length,
      shiftsCount: eventShifts.length,
      totalVolunteers,
      totalWaitlist,
    };
  }, [eventDays, eventShifts, tasksByShiftId]);

  const buildSanitizedSnapshot = () => {
    if (!activeEvent) return null;
    const dayMap = new Map(eventDays.map((d) => [d.id, d]));

    return {
      event: {
        id: activeEvent.id,
        name: activeEvent.name,
        meetingPoint: activeEvent.meetingPoint || '',
        coordinatorPhone: activeEvent.coordinatorPhone || '',
        reminderExtraNote: activeEvent.reminderExtraNote || '',
      },
      days: eventDays.map((d) => ({
        id: d.id,
        date: d.date,
        formattedDate: formatDanishDate(d.date),
        shiftCount: eventShifts.filter((s) => s.dayId === d.id).length,
      })),
      shifts: eventShifts.map((shift) => {
        const day = dayMap.get(shift.dayId);
        const shiftTasks = (tasksByShiftId.get(shift.id) || []).slice().sort((a, b) => {
          const oa = a.order ?? Number.MAX_SAFE_INTEGER;
          const ob = b.order ?? Number.MAX_SAFE_INTEGER;
          return oa - ob;
        });
        const stats = getShiftCapacityStats(shift, shiftTasks);

        return {
          id: shift.id,
          dayId: shift.dayId,
          date: day?.date || '',
          name: shift.name,
          startTime: shift.startTime,
          endTime: shift.endTime,
          maxHelpers: shift.maxHelpers ?? null,
          maxYouth: shift.maxYouth ?? null,
          disableSelfSignup: Boolean(shift.disableSelfSignup),
          handoverNote: shift.handoverNote || '',
          reminderSentAt: shift.reminderSentAt || null,
          stats: {
            totalAssigned: stats.totalAssigned,
            adultCount: stats.adultCount,
            youthCount: stats.youthCount,
            waitlistCount: stats.waitlistCount,
            swapCount: stats.swapCount,
            isFull: stats.isFull,
            isYouthFull: stats.isYouthFull,
          },
          waitlist: (shift.waitlist || []).map((w) => ({
            id: w.id,
            name: w.name,
            ageGroup: w.ageGroup,
            team: w.team || '',
            hasPhone: Boolean(w.phone?.trim()),
            hasEmail: Boolean(w.email?.trim()),
          })),
          tasks: shiftTasks.map((task) => {
            const vols = extractTaskVolunteers(task, shift, day, activeEvent);
            return {
              id: task.id,
              title: task.title,
              description: task.isDirectBooking ? '' : task.description || '',
              startTime: task.startTime || '',
              endTime: task.endTime || '',
              maxHelpers: task.maxHelpers ?? null,
              order: task.order ?? null,
              isDirectBooking: Boolean(task.isDirectBooking),
              volunteers: vols.map((v) => ({
                name: v.name,
                ageGroup: v.ageGroup || 'voksen',
                team: v.team || '',
                checkedIn: Boolean(v.checkedIn),
                swapRequested: Boolean(v.swapRequest?.active),
                hasPhone: Boolean(v.phone?.trim()),
                hasEmail: Boolean(v.email?.trim()),
                hasTshirtSize: Boolean(v.tshirtSize),
                hasEmergencyContact: Boolean(
                  v.emergencyContactName?.trim() && v.emergencyContactPhone?.trim()
                ),
              })),
            };
          }),
        };
      }),
    };
  };

  const runAnalysis = async (customInstruction?: string) => {
    if (!activeEvent) return;
    const snapshot = buildSanitizedSnapshot();
    if (!snapshot) return;

    setLoading(true);
    setError('');
    setIssueErrors({});
    try {
      const response = await fetch('/api/ai/schedule-fixer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduleSnapshot: snapshot,
          userInstruction: (customInstruction !== undefined ? customInstruction : instruction).trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Kunne ikke gennemføre AI-analysen.');
      }

      const normalizedIssues: AiScheduleIssue[] = Array.isArray(data.issues)
        ? data.issues.map((item: AiScheduleIssue, idx: number) => ({
            ...item,
            id: item.id || `issue-${idx + 1}`,
          }))
        : [];

      setResult({
        summary: data.summary || 'Analysen er færdig.',
        healthScore: typeof data.healthScore === 'number' ? Math.max(0, Math.min(100, data.healthScore)) : 80,
        issues: normalizedIssues,
      });
      setLastScannedEventId(activeEvent.id);
      setAppliedIds({});
      const initialSelected: Record<string, boolean> = {};
      normalizedIssues.forEach((issue) => {
        if (issue.canAutoFix && issue.fix) {
          initialSelected[issue.id] = true;
        }
      });
      setSelectedIds(initialSelected);
    } catch (err: unknown) {
      console.error('AI fejlfinding fejlede:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Der opstod en fejl ved kontakt til AI-assistenten.'
      );
    } finally {
      setLoading(false);
    }
  };

  const applySingleFix = async (issue: AiScheduleIssue) => {
    if (!activeEvent || !issue.canAutoFix || !issue.fix) return false;
    const fix = issue.fix;
    setApplyingIds((prev) => ({ ...prev, [issue.id]: true }));
    setIssueErrors((prev) => {
      const next = { ...prev };
      delete next[issue.id];
      return next;
    });

    try {
      const validDayIds = new Set(eventDays.map((d) => d.id));
      const validShiftMap = new Map(eventShifts.map((s) => [s.id, s]));
      const validTaskMap = new Map<string, Task>();
      tasksByShiftId.forEach((list) => list.forEach((t) => validTaskMap.set(t.id, t)));

      switch (fix.actionType) {
        case 'update_shift': {
          const targetShift = validShiftMap.get(fix.targetId);
          if (!targetShift) {
            throw new Error('Vagten blev ikke fundet i det valgte arrangement.');
          }
          const updates: Record<string, unknown> = {};
          if (typeof fix.shiftName === 'string' && fix.shiftName.trim()) {
            updates.name = fix.shiftName.trim();
          }
          if (typeof fix.startTime === 'string' && fix.startTime.trim()) {
            updates.startTime = fix.startTime.trim();
          }
          if (typeof fix.endTime === 'string' && fix.endTime.trim()) {
            updates.endTime = fix.endTime.trim();
          }
          if (typeof fix.maxHelpers === 'number' && fix.maxHelpers >= 1) {
            updates.maxHelpers = Math.round(fix.maxHelpers);
          }
          if (typeof fix.maxYouth === 'number' && fix.maxYouth >= 0) {
            updates.maxYouth = Math.round(fix.maxYouth);
          }
          if (typeof fix.disableSelfSignup === 'boolean') {
            updates.disableSelfSignup = fix.disableSelfSignup;
          }
          if (typeof fix.handoverNote === 'string') {
            updates.handoverNote = fix.handoverNote.trim();
            updates.handoverUpdatedAt = new Date().toISOString();
          }
          if (Object.keys(updates).length === 0) {
            throw new Error('Ingen gyldige felter at opdatere på vagten.');
          }
          await updateDoc(doc(db, 'shifts', targetShift.id), updates);
          await logAdminAction('AI-rettelse anvendt', `Vagt "${targetShift.name}": ${fix.preview}`);
          break;
        }

        case 'update_task': {
          const targetTask = validTaskMap.get(fix.targetId);
          if (!targetTask) {
            throw new Error('Opgaven blev ikke fundet i det valgte arrangement.');
          }
          const updates: Record<string, unknown> = {};
          if (typeof fix.taskTitle === 'string' && fix.taskTitle.trim()) {
            updates.title = fix.taskTitle.trim();
          }
          if (typeof fix.taskDescription === 'string' && !targetTask.isDirectBooking) {
            updates.description = fix.taskDescription.trim();
          }
          if (typeof fix.startTime === 'string') {
            updates.startTime = fix.startTime.trim();
          }
          if (typeof fix.endTime === 'string') {
            updates.endTime = fix.endTime.trim();
          }
          if (typeof fix.maxHelpers === 'number' && fix.maxHelpers >= 1) {
            updates.maxHelpers = Math.round(fix.maxHelpers);
          }
          if (typeof fix.taskOrder === 'number' && fix.taskOrder >= 0) {
            updates.order = Math.round(fix.taskOrder);
          }
          if (Object.keys(updates).length === 0) {
            throw new Error('Ingen gyldige felter at opdatere på opgaven.');
          }
          await updateDoc(doc(db, 'tasks', targetTask.id), updates);
          await logAdminAction('AI-rettelse anvendt', `Opgave "${targetTask.title}": ${fix.preview}`);
          break;
        }

        case 'update_event': {
          if (fix.targetId !== activeEvent.id) {
            throw new Error('Rettelsen matcher ikke det aktive arrangement.');
          }
          const updates: Record<string, unknown> = {};
          if (typeof fix.meetingPoint === 'string' && fix.meetingPoint.trim()) {
            updates.meetingPoint = fix.meetingPoint.trim();
          }
          if (typeof fix.coordinatorPhone === 'string' && fix.coordinatorPhone.trim()) {
            updates.coordinatorPhone = fix.coordinatorPhone.trim();
          }
          if (typeof fix.reminderExtraNote === 'string') {
            updates.reminderExtraNote = fix.reminderExtraNote.trim();
          }
          if (Object.keys(updates).length === 0) {
            throw new Error('Ingen gyldige felter at opdatere på arrangementet.');
          }
          await updateDoc(doc(db, 'events', activeEvent.id), updates);
          await logAdminAction('AI-rettelse anvendt', `Arrangement "${activeEvent.name}": ${fix.preview}`);
          break;
        }

        case 'remove_duplicate_assignee': {
          const targetTask = validTaskMap.get(fix.targetId);
          if (!targetTask || !fix.volunteerName?.trim()) {
            throw new Error('Opgave eller frivillig-navn mangler.');
          }
          const targetName = fix.volunteerName.trim().toLowerCase();
          const taskSnap = await getDoc(doc(db, 'tasks', targetTask.id));
          if (!taskSnap.exists()) {
            throw new Error('Opgaven findes ikke længere.');
          }
          const freshTask = { id: taskSnap.id, ...taskSnap.data() } as Task;
          const currentAssignees: string[] = Array.isArray(freshTask.assignees)
            ? [...freshTask.assignees]
            : freshTask.assignedTo
            ? [freshTask.assignedTo]
            : [];

          // Safety check: confirm the person appears at least twice across the shift or within this task
          const shiftTasks = tasksByShiftId.get(freshTask.shiftId) || [];
          const occurrencesInShift = shiftTasks.reduce((acc, t) => {
            const names = Array.isArray(t.assignees)
              ? t.assignees
              : t.assignedTo
              ? [t.assignedTo]
              : [];
            return acc + names.filter((n) => n.trim().toLowerCase() === targetName).length;
          }, 0);

          if (occurrencesInShift < 2) {
            throw new Error(
              `Sikkerhedsstop: "${fix.volunteerName}" optræder kun 1 gang på vagten og er ikke en dublet.`
            );
          }

          const idxToRemove = currentAssignees.findIndex(
            (n) => n.trim().toLowerCase() === targetName
          );
          if (idxToRemove === -1) {
            throw new Error(`"${fix.volunteerName}" findes ikke på denne opgave længere.`);
          }
          const removedName = currentAssignees[idxToRemove];
          currentAssignees.splice(idxToRemove, 1);

          const stillInTask = currentAssignees.some(
            (n) => n.trim().toLowerCase() === targetName
          );
          const nextDetails = { ...(freshTask.volunteerDetails || {}) };
          if (!stillInTask) {
            delete nextDetails[removedName];
          }

          if (freshTask.isDirectBooking && currentAssignees.length === 0) {
            await deleteDoc(doc(db, 'tasks', freshTask.id));
          } else {
            await updateDoc(doc(db, 'tasks', freshTask.id), {
              assignees: currentAssignees,
              assignedTo: currentAssignees[0] || null,
              volunteerDetails: nextDetails,
              status: currentAssignees.length > 0 ? 'optaget' : 'ledig',
            });
          }
          await logAdminAction(
            'AI-rettelse anvendt',
            `Fjernede dublet "${removedName}" fra "${freshTask.title}"`
          );
          break;
        }

        case 'promote_waitlist': {
          const targetShift = validShiftMap.get(fix.targetId);
          if (!targetShift || !fix.waitlistEntryId) {
            throw new Error('Vagt eller venteliste-ID blev ikke fundet.');
          }
          const shiftSnap = await getDoc(doc(db, 'shifts', targetShift.id));
          if (!shiftSnap.exists()) {
            throw new Error('Vagten findes ikke længere.');
          }
          const freshShift = { id: shiftSnap.id, ...shiftSnap.data() } as Shift;
          const waitlist = freshShift.waitlist || [];
          const entry = waitlist.find((w) => w.id === fix.waitlistEntryId);
          if (!entry) {
            throw new Error('Personen står ikke længere på ventelisten.');
          }

          const shiftTasks = tasksByShiftId.get(freshShift.id) || [];
          const stats = getShiftCapacityStats(freshShift, shiftTasks);
          if (stats.isFull) {
            throw new Error('Sikkerhedsstop: Vagten er allerede fyldt.');
          }
          if (entry.ageGroup === 'ung' && stats.isYouthFull) {
            throw new Error('Sikkerhedsstop: Unge-kvoten på vagten er allerede fyldt.');
          }

          const contact: VolunteerContact = {
            name: entry.name,
            phone: entry.phone,
            email: entry.email,
            snapchat: entry.snapchat,
            team: entry.team,
            ageGroup: entry.ageGroup,
            tshirtSize: entry.tshirtSize,
            emergencyContactName: entry.emergencyContactName,
            emergencyContactPhone: entry.emergencyContactPhone,
            note: entry.note,
            createdAt: new Date().toISOString(),
            checkedIn: false,
          };

          await addDoc(collection(db, 'tasks'), {
            shiftId: freshShift.id,
            title: entry.name,
            description: formatContactDescription(contact),
            assignedTo: entry.name,
            assignees: [entry.name],
            volunteerDetails: { [entry.name]: contact },
            comments: [],
            status: 'optaget',
            isDirectBooking: true,
            order: Number.MAX_SAFE_INTEGER,
          });

          const nextWaitlist = waitlist.filter((w) => w.id !== entry.id);
          await updateDoc(doc(db, 'shifts', freshShift.id), {
            waitlist: nextWaitlist,
          });
          await logAdminAction(
            'AI-rettelse anvendt',
            `Rykkede "${entry.name}" ind fra venteliste på "${freshShift.name}"`
          );
          break;
        }

        case 'create_default_task': {
          const targetShift = validShiftMap.get(fix.targetId);
          if (!targetShift) {
            throw new Error('Vagten blev ikke fundet i det valgte arrangement.');
          }
          const title = fix.taskTitle?.trim() || 'Madbod – generel vagt';
          await addDoc(collection(db, 'tasks'), {
            shiftId: targetShift.id,
            title,
            description: fix.taskDescription?.trim() || 'Hjælp i madboden efter vagtlederens anvisning.',
            maxHelpers:
              typeof fix.maxHelpers === 'number' && fix.maxHelpers >= 1
                ? Math.round(fix.maxHelpers)
                : targetShift.maxHelpers ?? null,
            assignedTo: null,
            assignees: [],
            volunteerDetails: {},
            comments: [],
            status: 'ledig',
            startTime: fix.startTime || targetShift.startTime || '',
            endTime: fix.endTime || targetShift.endTime || '',
            order: typeof fix.taskOrder === 'number' ? fix.taskOrder : 0,
          });
          await logAdminAction(
            'AI-rettelse anvendt',
            `Oprettede opgave "${title}" på "${targetShift.name}"`
          );
          break;
        }

        case 'delete_empty_day': {
          if (!validDayIds.has(fix.targetId)) {
            throw new Error('Datoen blev ikke fundet i det valgte arrangement.');
          }
          const dayShifts = eventShifts.filter((s) => s.dayId === fix.targetId);
          if (dayShifts.length > 0) {
            throw new Error(
              'Sikkerhedsstop: Datoen indeholder vagter og kan derfor ikke slettes automatisk.'
            );
          }
          const dayObj = eventDays.find((d) => d.id === fix.targetId);
          await deleteDoc(doc(db, 'days', fix.targetId));
          await logAdminAction(
            'AI-rettelse anvendt',
            `Slettede tom dato "${dayObj?.date || fix.targetId}"`
          );
          break;
        }

        case 'delete_empty_shift': {
          const targetShift = validShiftMap.get(fix.targetId);
          if (!targetShift) {
            throw new Error('Vagten blev ikke fundet i det valgte arrangement.');
          }
          const shiftTasks = tasksByShiftId.get(targetShift.id) || [];
          const stats = getShiftCapacityStats(targetShift, shiftTasks);
          if (stats.totalAssigned > 0 || stats.waitlistCount > 0) {
            throw new Error(
              'Sikkerhedsstop: Vagten har tilmeldte eller venteliste og kan ikke slettes automatisk.'
            );
          }
          for (const t of shiftTasks) {
            await deleteDoc(doc(db, 'tasks', t.id));
          }
          await deleteDoc(doc(db, 'shifts', targetShift.id));
          await logAdminAction(
            'AI-rettelse anvendt',
            `Slettede tom vagt "${targetShift.name}"`
          );
          break;
        }

        default:
          throw new Error('Ukendt rettelsestype.');
      }

      setAppliedIds((prev) => ({ ...prev, [issue.id]: true }));
      setSelectedIds((prev) => ({ ...prev, [issue.id]: false }));
      return true;
    } catch (err: unknown) {
      console.error('Fejl ved anvendelse af AI-rettelse:', err);
      setIssueErrors((prev) => ({
        ...prev,
        [issue.id]: err instanceof Error ? err.message : 'Kunne ikke anvende rettelsen.',
      }));
      return false;
    } finally {
      setApplyingIds((prev) => ({ ...prev, [issue.id]: false }));
    }
  };

  const applySelectedFixes = async () => {
    if (!result) return;
    const toApply = result.issues.filter(
      (i) => i.canAutoFix && i.fix && selectedIds[i.id] && !appliedIds[i.id]
    );
    if (toApply.length === 0) return;

    setBatchApplying(true);
    for (const issue of toApply) {
      await applySingleFix(issue);
    }
    setBatchApplying(false);
  };

  if (!activeEvent) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500">
        Vælg først et arrangement i toppen for at bruge AI-fejlfinderen.
      </div>
    );
  }

  const eventChanged = result && lastScannedEventId && lastScannedEventId !== activeEvent.id;

  const filteredIssues = (result?.issues || []).filter((issue) => {
    if (filterMode === 'critical') return issue.severity === 'critical';
    if (filterMode === 'fixable') return issue.canAutoFix && Boolean(issue.fix);
    return true;
  });

  const fixableUnapplied = (result?.issues || []).filter(
    (i) => i.canAutoFix && i.fix && !appliedIds[i.id]
  );
  const selectedFixCount = fixableUnapplied.filter((i) => selectedIds[i.id]).length;

  const allSelected =
    fixableUnapplied.length > 0 && fixableUnapplied.every((i) => selectedIds[i.id]);

  const toggleSelectAll = () => {
    const next: Record<string, boolean> = { ...selectedIds };
    fixableUnapplied.forEach((i) => {
      next[i.id] = !allSelected;
    });
    setSelectedIds(next);
  };

  const getSeverityBadge = (severity: IssueSeverity) => {
    if (severity === 'critical') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-red-100 text-red-800 border border-red-200">
          <AlertCircle className="w-3.5 h-3.5" /> Kritisk
        </span>
      );
    }
    if (severity === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
          <AlertTriangle className="w-3.5 h-3.5" /> Advarsel
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
        <Info className="w-3.5 h-3.5" /> Forslag
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Intro & Controls Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
              <Sparkles className="w-3.5 h-3.5" />
              AI Vagtplan-assistent
            </div>
            <h2 className="text-xl font-black text-slate-900">
              Find og ret fejl i {activeEvent.name}
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              AI gennemgår automatisk vagtplanen for dobbeltbookinger, manglende vagt- eller ungegrænser,
              tidsfejl, dublerede datoer, uudnyttede ventelister og manglende nødkontakter. Intet ændres
              før du selv godkender rettelserne.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => runAnalysis('')}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm bg-blue-900 hover:bg-blue-800 text-white shadow-sm transition-colors disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyserer vagtplan...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                Scan vagtplan for fejl
              </>
            )}
          </button>
        </div>

        {/* Snapshot summary strip */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100 text-xs text-slate-600">
          <span className="px-2.5 py-1 bg-slate-100 rounded-lg font-semibold text-slate-800 tabular-nums">
            {scheduleStats.daysCount} {scheduleStats.daysCount === 1 ? 'dag' : 'dage'}
          </span>
          <span className="px-2.5 py-1 bg-slate-100 rounded-lg font-semibold text-slate-800 tabular-nums">
            {scheduleStats.shiftsCount} {scheduleStats.shiftsCount === 1 ? 'vagt' : 'vagter'}
          </span>
          <span className="px-2.5 py-1 bg-slate-100 rounded-lg font-semibold text-slate-800 tabular-nums">
            {scheduleStats.totalVolunteers} tilmeldte
          </span>
          {scheduleStats.totalWaitlist > 0 && (
            <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-lg font-semibold text-amber-800 tabular-nums">
              {scheduleStats.totalWaitlist} på venteliste
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium ml-auto">
            <ShieldCheck className="w-4 h-4" />
            Ingen telefonnumre eller e-mails sendes til AI
          </span>
        </div>

        {/* Custom Instruction Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!loading) runAnalysis(instruction);
          }}
          className="space-y-3 pt-2"
        >
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
            Eller beskriv en konkret fejl eller rettelse på dansk
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Fx: Sæt max 24 frivillige og max 8 unge på alle vagter, eller ret stavefejl i opgaverne..."
              className="flex-1 px-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={loading || !instruction.trim()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm bg-slate-900 hover:bg-slate-800 text-white transition-colors disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
              Lav forslag
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => {
                  setInstruction(q);
                  runAnalysis(q);
                }}
                className="text-xs text-left px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-900 border border-slate-200 hover:border-blue-200 transition-colors disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Results Area */}
      {result && (
        <div className="space-y-4">
          {eventChanged && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900 flex items-center justify-between gap-3">
              <span>Du har skiftet arrangement siden sidste scanning. Scan igen for opdaterede forslag.</span>
              <button
                type="button"
                onClick={() => runAnalysis('')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0"
              >
                Scan nu
              </button>
            </div>
          )}

          {/* Summary & Health Score Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900">Resultat af AI-gennemgang</h3>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  ({result.issues.length} {result.issues.length === 1 ? 'punkt' : 'punkter'})
                </span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{result.summary}</p>
            </div>

            <div className="flex items-center gap-4 shrink-0 border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-5">
              <div className="text-right">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Sundhedsscore
                </div>
                <div
                  className={`text-2xl font-black tabular-nums ${
                    result.healthScore >= 85
                      ? 'text-emerald-600'
                      : result.healthScore >= 60
                      ? 'text-amber-600'
                      : 'text-red-600'
                  }`}
                >
                  {result.healthScore}/100
                </div>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => runAnalysis(instruction)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
                title="Scan vagtplanen igen"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Scan igen
              </button>
            </div>
          </div>

          {/* Filter & Batch Action Bar */}
          {result.issues.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    filterMode === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Alle ({result.issues.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('critical')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    filterMode === 'critical'
                      ? 'bg-red-700 text-white'
                      : 'bg-red-50 text-red-700 hover:bg-red-100'
                  }`}
                >
                  Kritiske ({result.issues.filter((i) => i.severity === 'critical').length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('fixable')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    filterMode === 'fixable'
                      ? 'bg-blue-800 text-white'
                      : 'bg-blue-50 text-blue-800 hover:bg-blue-100'
                  }`}
                >
                  Kan rettes automatisk ({result.issues.filter((i) => i.canAutoFix && i.fix).length})
                </button>
              </div>

              {fixableUnapplied.length > 0 && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-4 h-4 text-blue-700" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    {allSelected ? 'Fravælg alle' : 'Vælg alle'}
                  </button>
                  <button
                    type="button"
                    disabled={batchApplying || selectedFixCount === 0}
                    onClick={applySelectedFixes}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
                  >
                    {batchApplying ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Anvender...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Anvend valgte rettelser ({selectedFixCount})
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Issues List */}
          {filteredIssues.length === 0 ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <div className="font-bold text-emerald-900">
                {result.issues.length === 0
                  ? 'Ingen fejl fundet i vagtplanen!'
                  : 'Ingen punkter matcher det valgte filter.'}
              </div>
              <p className="text-xs text-emerald-700">
                {result.issues.length === 0
                  ? 'Vagtplanen ser gennemført og klar ud til de frivillige.'
                  : 'Skift filter ovenfor for at se de øvrige punkter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIssues.map((issue) => {
                const isApplied = Boolean(appliedIds[issue.id]);
                const isApplying = Boolean(applyingIds[issue.id]);
                const isFixable = Boolean(issue.canAutoFix && issue.fix);
                const errText = issueErrors[issue.id];

                return (
                  <div
                    key={issue.id}
                    className={`bg-white border rounded-2xl p-4 sm:p-5 transition-colors ${
                      isApplied
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : issue.severity === 'critical'
                        ? 'border-red-200'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {isFixable && !isApplied && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedIds((prev) => ({ ...prev, [issue.id]: !prev[issue.id] }))
                          }
                          className="mt-1 text-slate-400 hover:text-blue-700 shrink-0"
                          aria-label="Vælg rettelse"
                        >
                          {selectedIds[issue.id] ? (
                            <CheckSquare className="w-5 h-5 text-blue-700" />
                          ) : (
                            <Square className="w-5 h-5" />
                          )}
                        </button>
                      )}

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {isApplied ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Rettet
                            </span>
                          ) : (
                            getSeverityBadge(issue.severity)
                          )}
                          <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700">
                            {CATEGORY_LABELS[issue.category] || issue.category}
                          </span>
                          <h4 className="font-bold text-slate-900 text-sm">{issue.title}</h4>
                        </div>

                        <p className="text-sm text-slate-600 leading-relaxed">{issue.description}</p>

                        {isFixable && issue.fix && (
                          <div className="mt-2 p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="text-xs text-blue-950">
                              <span className="font-bold uppercase tracking-wider text-blue-800 mr-1.5">
                                Foreslået rettelse:
                              </span>
                              <span>{issue.fix.preview}</span>
                            </div>

                            {!isApplied && (
                              <button
                                type="button"
                                disabled={isApplying || batchApplying}
                                onClick={() => applySingleFix(issue)}
                                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold transition-colors disabled:opacity-50"
                              >
                                {isApplying ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    Retter...
                                  </>
                                ) : (
                                  <>
                                    <Wand2 className="w-3.5 h-3.5" />
                                    Anvend rettelse
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}

                        {!isFixable && (
                          <div className="text-xs font-medium text-slate-500">
                            Kræver manuel opfølgning i vagtplanen eller deltagerlisten.
                          </div>
                        )}

                        {errText && (
                          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                            {errText}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

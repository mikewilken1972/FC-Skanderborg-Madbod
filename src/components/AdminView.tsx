import React, { useState, useEffect, useRef, useMemo } from 'react';
import { collection, query, onSnapshot, addDoc, getDocs, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Day, Shift, Event, Task } from '../types';
import { ShiftList } from './ShiftList';
import {
  LogOut,
  Plus,
  ShieldCheck,
  Download,
  Printer,
  Upload,
  Trash2,
  Copy,
  Edit2,
  FileSpreadsheet,
  Check,
  Users,
  Calendar,
  MessageSquare,
  FolderKanban,
  Search,
  Phone,
  Mail,
  Ghost,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Bell,
  ShieldAlert,
  ArrowLeftRight,
  Shirt,
  UserCog,
  Sparkles,
  Lock,
  Table2,
  Ticket,
  User,
} from 'lucide-react';
import { AdminCreateShift } from './AdminCreateShift';
import { PrintView } from './PrintView';
import { MessagingCenter, MessageScope } from './MessagingCenter';
import { AdminAccountsPanel } from './AdminAccountsPanel';
import AdminAiFixerPanel from './AdminAiFixerPanel';
import { AdminShiftsTable } from './AdminShiftsTable';
import { AdminTicketsPanel } from './AdminTicketsPanel';
import { AdminVolunteerDetailView } from './AdminVolunteerDetailView';
import { AdminEditVolunteerModal } from './AdminEditVolunteerModal';
import { parseCSV } from '../lib/utils';
import { initAuth, googleSignIn, getAccessToken } from '../lib/googleAuth';
import {
  buildVolunteerProfiles,
  buildVolunteerTicketSummaries,
  extractTaskVolunteers,
  findVolunteerProfileKey,
  formatDanishDate,
  getHoursUntilShift,
  getShiftCapacityStats,
  getTshirtSummary,
  isRealEvent,
  ResolvedVolunteer,
} from '../lib/volunteerUtils';
import { getAdminRoleLabel, PRIMARY_OWNER_NAME, useAdminAuth } from '../lib/adminAuth';

type AdminTab = 'roster' | 'schedule' | 'shifts_table' | 'tickets' | 'messages' | 'ai' | 'events' | 'admins';

export function AdminView() {
  const {
    user,
    authReady,
    configLoading,
    isAdmin,
    isEventAdmin,
    canManageEvents,
    canManageAdmins,
    canAccessEvent,
    currentAdmin,
    admins,
    authError,
    signInWithGoogle,
    signOutAdmin,
    logAdminAction,
  } = useAdminAuth();

  const [copiedUserEmail, setCopiedUserEmail] = useState(false);

  // Navigation tab
  const [activeTab, setActiveTab] = useState<AdminTab>('roster');

  // Messaging pre-selection state
  const [messageInitialScope, setMessageInitialScope] = useState<MessageScope>('all');
  const [messageInitialDayId, setMessageInitialDayId] = useState<string>('');
  const [messageInitialShiftId, setMessageInitialShiftId] = useState<string>('');

  // Google Sheets Import Auth
  const [isGoogleAuthLoading, setIsGoogleAuthLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    initAuth();
  }, []);

  // Data state
  const [events, setEvents] = useState<Event[]>([]);
  const [days, setDays] = useState<Day[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);

  // Roster filters
  const [rosterViewMode, setRosterViewMode] = useState<'bookings' | 'people'>('bookings');
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterDayId, setRosterDayId] = useState('all');
  const [rosterShiftId, setRosterShiftId] = useState('all');
  const [rosterAgeFilter, setRosterAgeFilter] = useState<'all' | 'voksen' | 'ung'>('all');
  const [rosterOnlyMissingCheckIn, setRosterOnlyMissingCheckIn] = useState(false);
  const [rosterOnlySwaps, setRosterOnlySwaps] = useState(false);

  // Single volunteer detail view & quick edit modal
  const [selectedVolunteerKey, setSelectedVolunteerKey] = useState<string | null>(null);
  const [editingVolunteerTarget, setEditingVolunteerTarget] = useState<{
    volunteer: ResolvedVolunteer;
    allMatching: ResolvedVolunteer[];
    oldVolunteerKey?: string;
  } | null>(null);

  // Sheet import state
  const [showSheetModal, setShowSheetModal] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [sheetImportDayId, setSheetImportDayId] = useState('');
  const [sheetImportError, setSheetImportError] = useState('');
  const [sheetImportSuccess, setSheetImportSuccess] = useState('');

  // Action modals
  const [dayToDelete, setDayToDelete] = useState<Day | null>(null);
  const [eventToDelete, setEventToDelete] = useState<Event | null>(null);
  const [eventToRename, setEventToRename] = useState<Event | null>(null);
  const [eventToCopy, setEventToCopy] = useState<Event | null>(null);
  const [modalInputValue, setModalInputValue] = useState('');
  const [modalActionLoading, setModalActionLoading] = useState(false);
  const [modalActionError, setModalActionError] = useState('');

  const [selectedEventId, setSelectedEventId] = useState<string>(localStorage.getItem('selectedEventId') || '');
  const [selectedDay, setSelectedDay] = useState<string | null>(localStorage.getItem('adminSelectedDay') || null);
  const [newEventName, setNewEventName] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newDateDescription, setNewDateDescription] = useState('');
  const [dayDescriptionDraft, setDayDescriptionDraft] = useState('');
  const [dayManagerNameDraft, setDayManagerNameDraft] = useState('');
  const [dayManagerPhoneDraft, setDayManagerPhoneDraft] = useState('');
  const [committeeNameDraft, setCommitteeNameDraft] = useState('');
  const [committeePhoneDraft, setCommitteePhoneDraft] = useState('');
  const [savingDayDescription, setSavingDayDescription] = useState(false);
  const [dayDescriptionSaved, setDayDescriptionSaved] = useState(false);

  // Print context
  const [printData, setPrintData] = useState<{ type: 'day' | 'shift'; id: string; tasks: Task[] } | null>(null);

  // Import context
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importDayId, setImportDayId] = useState<string>('');

  useEffect(() => {
    if (!isAdmin) return;

    const unsubEvents = onSnapshot(
      query(collection(db, 'events')),
      (snap) => {
        const loaded: Event[] = [];
        snap.forEach((d) => {
          const ev = { id: d.id, ...d.data() } as Event;
          if (isRealEvent(ev)) loaded.push(ev);
        });
        loaded.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });
        setEvents(loaded);
      },
      (err) => {
        console.error('Error fetching events:', err);
        setLoadError('Fejl ved indlæsning af arrangementer: ' + err.message);
      }
    );

    const unsubDays = onSnapshot(
      query(collection(db, 'days')),
      (snap) => {
        const loaded: Day[] = [];
        snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Day));
        loaded.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        setDays(loaded);
      },
      (err) => {
        console.error('Error fetching days:', err);
        setLoadError('Fejl ved indlæsning af dage: ' + err.message);
      }
    );

    const unsubShifts = onSnapshot(
      query(collection(db, 'shifts')),
      (snap) => {
        const loaded: Shift[] = [];
        snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Shift));
        loaded.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
        setShifts(loaded);
      },
      (err) => {
        console.error('Error fetching shifts:', err);
        setLoadError('Fejl ved indlæsning af vagter: ' + err.message);
      }
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'tasks')),
      (snap) => {
        const loaded: Task[] = [];
        snap.forEach((d) => loaded.push({ id: d.id, ...d.data() } as Task));
        setTasks(loaded);
      },
      (err) => {
        console.error('Error fetching tasks:', err);
        setLoadError('Fejl ved indlæsning af tilmeldinger: ' + err.message);
      }
    );

    return () => {
      unsubEvents();
      unsubDays();
      unsubShifts();
      unsubTasks();
    };
  }, [isAdmin]);

  const visibleEvents = useMemo(
    () => events.filter((ev) => canAccessEvent(ev.id)),
    [events, canAccessEvent]
  );

  useEffect(() => {
    if (visibleEvents.length > 0) {
      if (!selectedEventId || !visibleEvents.some((e) => e.id === selectedEventId)) {
        setSelectedEventId(visibleEvents[0].id);
      }
    } else if (selectedEventId) {
      setSelectedEventId('');
    }
  }, [visibleEvents, selectedEventId]);

  useEffect(() => {
    if (activeTab === 'events' && !canManageEvents) {
      setActiveTab('roster');
    } else if (activeTab === 'admins' && !canManageAdmins) {
      setActiveTab('roster');
    }
  }, [activeTab, canManageEvents, canManageAdmins]);

  useEffect(() => {
    if (selectedEventId) {
      localStorage.setItem('selectedEventId', selectedEventId);
    }
    setRosterDayId('all');
    setRosterShiftId('all');
    setSelectedVolunteerKey(null);
  }, [selectedEventId]);

  useEffect(() => {
    if (selectedDay) {
      localStorage.setItem('adminSelectedDay', selectedDay);
      const dayObj = days.find((d) => d.id === selectedDay);
      setDayDescriptionDraft(dayObj?.description || '');
      setDayManagerNameDraft(dayObj?.dayManager?.name || '');
      setDayManagerPhoneDraft(dayObj?.dayManager?.phone || '');
      setCommitteeNameDraft(dayObj?.committeeResponsible?.name || '');
      setCommitteePhoneDraft(dayObj?.committeeResponsible?.phone || '');
      setDayDescriptionSaved(false);
    } else {
      setDayDescriptionDraft('');
      setDayManagerNameDraft('');
      setDayManagerPhoneDraft('');
      setCommitteeNameDraft('');
      setCommitteePhoneDraft('');
    }
  }, [selectedDay, days]);

  useEffect(() => {
    if (selectedEventId) {
      const evDays = days.filter((d) => (!d.eventId && canManageEvents) || d.eventId === selectedEventId);
      setSelectedDay((currentDay) => {
        if (evDays.length > 0 && !evDays.some((d) => d.id === currentDay)) {
          return evDays[0].id;
        } else if (evDays.length === 0) {
          return null;
        }
        return currentDay;
      });
    } else {
      setSelectedDay(null);
    }
  }, [selectedEventId, days, canManageEvents]);

  useEffect(() => {
    let timer: any;
    if (printData) {
      timer = setTimeout(() => {
        window.print();
        setPrintData(null);
      }, 450);
    }
    return () => clearTimeout(timer);
  }, [printData]);

  // Derived data for active event (strictly scoped to visibleEvents)
  const activeEvent = useMemo(
    () => visibleEvents.find((e) => e.id === selectedEventId),
    [visibleEvents, selectedEventId]
  );

  const eventDays = useMemo(() => {
    if (!selectedEventId || !activeEvent) return [];
    return days.filter((d) => (!d.eventId && canManageEvents) || d.eventId === selectedEventId);
  }, [days, selectedEventId, activeEvent, canManageEvents]);

  const eventDayIds = useMemo(() => new Set(eventDays.map((d) => d.id)), [eventDays]);

  const eventShifts = useMemo(
    () => shifts.filter((s) => eventDayIds.has(s.dayId)),
    [shifts, eventDayIds]
  );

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

  const eventVolunteers = useMemo(() => {
    const list: ResolvedVolunteer[] = [];
    eventShifts.forEach((shift) => {
      const day = eventDays.find((d) => d.id === shift.dayId);
      const shiftTasks = tasksByShiftId.get(shift.id) || [];
      shiftTasks.forEach((t) => {
        list.push(...extractTaskVolunteers(t, shift, day, activeEvent));
      });
    });
    list.sort((a, b) => {
      const dateCmp = (a.dayDate || '').localeCompare(b.dayDate || '');
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = (a.shiftStartTime || '').localeCompare(b.shiftStartTime || '');
      if (timeCmp !== 0) return timeCmp;
      return a.name.localeCompare(b.name, 'da-DK');
    });
    return list;
  }, [eventShifts, eventDays, tasksByShiftId, activeEvent]);

  const volunteerProfiles = useMemo(
    () => buildVolunteerProfiles(eventVolunteers, activeEvent),
    [eventVolunteers, activeEvent]
  );

  const selectedVolunteerProfile = useMemo(
    () =>
      selectedVolunteerKey
        ? volunteerProfiles.find((p) => p.volunteerKey === selectedVolunteerKey) || null
        : null,
    [volunteerProfiles, selectedVolunteerKey]
  );

  const filteredProfiles = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return volunteerProfiles.filter((p) => {
      if (rosterAgeFilter !== 'all' && p.ageGroup !== rosterAgeFilter) return false;
      if (rosterDayId !== 'all' && !p.bookings.some((b) => b.dayId === rosterDayId)) return false;
      if (rosterShiftId !== 'all' && !p.bookings.some((b) => b.shiftId === rosterShiftId)) return false;
      if (rosterOnlyMissingCheckIn && p.checkedInCount >= p.bookings.length) return false;
      if (rosterOnlySwaps && p.swapCount === 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.snapchat.toLowerCase().includes(q) ||
        p.team.toLowerCase().includes(q) ||
        p.tshirtSize.toLowerCase().includes(q)
      );
    });
  }, [volunteerProfiles, rosterSearch, rosterAgeFilter, rosterDayId, rosterShiftId, rosterOnlyMissingCheckIn, rosterOnlySwaps]);

  const openVolunteerProfile = (v: ResolvedVolunteer) => {
    const key = findVolunteerProfileKey(v, volunteerProfiles);
    if (key) {
      setSelectedVolunteerKey(key);
    }
  };

  const openEditForBooking = (v: ResolvedVolunteer) => {
    const key = findVolunteerProfileKey(v, volunteerProfiles);
    const profile = key ? volunteerProfiles.find((p) => p.volunteerKey === key) : undefined;
    setEditingVolunteerTarget({
      volunteer: v,
      allMatching: profile?.bookings || [v],
      oldVolunteerKey: profile?.volunteerKey,
    });
  };

  const ticketSummaries = useMemo(
    () => buildVolunteerTicketSummaries(eventVolunteers, activeEvent),
    [eventVolunteers, activeEvent]
  );
  const pendingTicketCount = useMemo(
    () => ticketSummaries.reduce((acc, v) => acc + v.remainingTickets, 0),
    [ticketSummaries]
  );

  const eventTshirtSummary = useMemo<Record<string, number>>(() => getTshirtSummary(eventVolunteers), [eventVolunteers]);
  const totalUniqueTshirts = useMemo(
    () => (Object.values(eventTshirtSummary) as number[]).reduce((sum, n) => sum + n, 0),
    [eventTshirtSummary]
  );
  const hasEventTshirts = totalUniqueTshirts > 0;

  // Shifts starting within 28 hours that still need a 24h reminder
  const dueReminderShifts = useMemo(() => {
    return eventShifts
      .map((s) => {
        const d = eventDays.find((day) => day.id === s.dayId);
        const hrs = getHoursUntilShift(d?.date, s.startTime);
        return { shift: s, day: d, hrs };
      })
      .filter((item) => item.hrs !== null && item.hrs > 0 && item.hrs <= 28 && !item.shift.reminderSentAt);
  }, [eventShifts, eventDays]);

  const eventKpis = useMemo(() => {
    let totalCapacity = 0;
    let hasAllCaps = eventShifts.length > 0;
    let understaffedShifts = 0;
    let totalWaitlist = 0;

    eventShifts.forEach((s) => {
      const st = getShiftCapacityStats(s, tasksByShiftId.get(s.id) || []);
      totalWaitlist += st.waitlistCount;
      if (st.maxHelpers != null) {
        totalCapacity += st.maxHelpers;
        if (st.totalAssigned < st.maxHelpers) understaffedShifts++;
      } else {
        hasAllCaps = false;
        if (st.totalAssigned === 0) understaffedShifts++;
      }
    });

    const uniqueVolunteers = volunteerProfiles.length;
    const uniqueYouthCount = volunteerProfiles.filter((p) => p.ageGroup === 'ung').length;
    const uniqueAdultCount = uniqueVolunteers - uniqueYouthCount;

    const totalAssigned = eventVolunteers.length;
    const youthCount = eventVolunteers.filter((v) => v.ageGroup === 'ung').length;
    const adultCount = totalAssigned - youthCount;
    const checkedInCount = eventVolunteers.filter((v) => v.checkedIn).length;
    const swapCount = eventVolunteers.filter((v) => v.swapRequest?.active).length;

    return {
      uniqueVolunteers,
      uniqueAdultCount,
      uniqueYouthCount,
      totalAssigned,
      totalCapacity: hasAllCaps ? totalCapacity : null,
      adultCount,
      youthCount,
      checkedInCount,
      understaffedShifts,
      totalWaitlist,
      swapCount,
    };
  }, [eventShifts, tasksByShiftId, eventVolunteers, volunteerProfiles]);

  const rosterShiftsOptions = useMemo(() => {
    if (rosterDayId === 'all') return eventShifts;
    return eventShifts.filter((s) => s.dayId === rosterDayId);
  }, [eventShifts, rosterDayId]);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return eventVolunteers.filter((v) => {
      if (rosterDayId !== 'all' && v.dayId !== rosterDayId) return false;
      if (rosterShiftId !== 'all' && v.shiftId !== rosterShiftId) return false;
      if (rosterAgeFilter !== 'all' && v.ageGroup !== rosterAgeFilter) return false;
      if (rosterOnlyMissingCheckIn && v.checkedIn) return false;
      if (rosterOnlySwaps && !v.swapRequest?.active) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.phone || '').toLowerCase().includes(q) ||
        (v.email || '').toLowerCase().includes(q) ||
        (v.snapchat || '').toLowerCase().includes(q) ||
        (v.team || '').toLowerCase().includes(q) ||
        (v.tshirtSize || '').toLowerCase().includes(q) ||
        (v.emergencyContactName || '').toLowerCase().includes(q) ||
        (v.shiftName || '').toLowerCase().includes(q) ||
        (v.taskTitle || '').toLowerCase().includes(q)
      );
    });
  }, [eventVolunteers, rosterSearch, rosterDayId, rosterShiftId, rosterAgeFilter, rosterOnlyMissingCheckIn, rosterOnlySwaps]);

  const openMessagesForScope = (scope: MessageScope, dayId = '', shiftId = '') => {
    setMessageInitialScope(scope);
    setMessageInitialDayId(dayId);
    setMessageInitialShiftId(shiftId);
    setActiveTab('messages');
  };

  const handleToggleRosterCheckIn = async (v: ResolvedVolunteer) => {
    const task = tasks.find((t) => t.id === v.taskId);
    if (!task) return;
    const existing = task.volunteerDetails?.[v.name];

    try {
      await updateDoc(doc(db, 'tasks', v.taskId), {
        volunteerDetails: {
          ...(task.volunteerDetails || {}),
          [v.name]: {
            name: v.name,
            ageGroup: existing?.ageGroup || v.ageGroup,
            age: existing?.age || v.age || '',
            phone: existing?.phone || v.phone || '',
            email: existing?.email || v.email || '',
            snapchat: existing?.snapchat || v.snapchat || '',
            team: existing?.team || v.team || '',
            tshirtSize: existing?.tshirtSize || v.tshirtSize || '',
            emergencyContactName: existing?.emergencyContactName || v.emergencyContactName || '',
            emergencyContactPhone: existing?.emergencyContactPhone || v.emergencyContactPhone || '',
            note: existing?.note || v.note || '',
            createdAt: existing?.createdAt || new Date().toISOString(),
            ...(existing?.swapRequest ? { swapRequest: existing.swapRequest } : {}),
            checkedIn: !v.checkedIn,
          },
        },
      });
    } catch (err) {
      console.error('Check-in fejl:', err);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageEvents || !newEventName.trim()) return;
    try {
      const docRef = await addDoc(collection(db, 'events'), {
        name: newEventName.trim(),
        createdAt: new Date().toISOString(),
      });
      await logAdminAction('Oprettede arrangement', newEventName.trim());
      setNewEventName('');
      setSelectedEventId(docRef.id);
    } catch (err) {
      console.error(err);
    }
  };

  const openDeleteEventModal = (eventId: string) => {
    if (!canManageEvents) return;
    const event = events.find((e) => e.id === eventId);
    if (!event) return;
    setModalActionError('');
    setEventToDelete(event);
  };

  const confirmDeleteEvent = async () => {
    if (!canManageEvents || !eventToDelete) return;
    const eventId = eventToDelete.id;
    setModalActionLoading(true);
    setModalActionError('');
    try {
      const targetDays = days.filter((d) => d.eventId === eventId);
      const dayIds = targetDays.map((d) => d.id);
      const targetShifts = shifts.filter((s) => dayIds.includes(s.dayId));
      const shiftIds = targetShifts.map((s) => s.id);

      if (shiftIds.length > 0) {
        const allTasksSnap = await getDocs(collection(db, 'tasks'));
        const tasksToDelete = allTasksSnap.docs.filter((d) => shiftIds.includes(d.data().shiftId));
        for (const t of tasksToDelete) {
          await deleteDoc(doc(db, 'tasks', t.id));
        }
        for (const s of targetShifts) {
          await deleteDoc(doc(db, 'shifts', s.id));
        }
      }
      for (const d of targetDays) {
        await deleteDoc(doc(db, 'days', d.id));
      }
      await deleteDoc(doc(db, 'events', eventId));
      await logAdminAction('Slettede arrangement', eventToDelete.name);

      if (selectedEventId === eventId) {
        setSelectedEventId(events.find((e) => e.id !== eventId)?.id || '');
      }
      setEventToDelete(null);
    } catch (err) {
      console.error('Kunne ikke slette arrangement:', err);
      setModalActionError('Der opstod en fejl ved sletning af arrangementet. Prøv igen.');
    } finally {
      setModalActionLoading(false);
    }
  };

  const openCopyEventModal = (sourceEventId: string) => {
    const sourceEvent = events.find((e) => e.id === sourceEventId);
    if (!sourceEvent) return;
    setModalActionError('');
    setModalInputValue(`${sourceEvent.name} (Kopi)`);
    setEventToCopy(sourceEvent);
  };

  const confirmCopyEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventToCopy) return;
    const newName = modalInputValue.trim();
    if (!newName) return;
    const sourceEventId = eventToCopy.id;
    setModalActionLoading(true);
    setModalActionError('');

    try {
      const eventRef = await addDoc(collection(db, 'events'), {
        name: newName,
        createdAt: new Date().toISOString(),
      });
      const newEventId = eventRef.id;

      const sourceDays = days.filter((d) => !d.eventId || d.eventId === sourceEventId);

      for (const srcDay of sourceDays) {
        const dayRef = await addDoc(collection(db, 'days'), {
          date: srcDay.date,
          eventId: newEventId,
          description: srcDay.description || '',
          ...(srcDay.dayManager?.name ? { dayManager: srcDay.dayManager } : {}),
          ...(srcDay.committeeResponsible?.name ? { committeeResponsible: srcDay.committeeResponsible } : {}),
        });
        const dayShifts = shifts.filter((s) => s.dayId === srcDay.id);

        for (const srcShift of dayShifts) {
          const shiftRef = await addDoc(collection(db, 'shifts'), {
            dayId: dayRef.id,
            name: srcShift.name,
            description: srcShift.description || '',
            startTime: srcShift.startTime,
            endTime: srcShift.endTime,
            maxHelpers: srcShift.maxHelpers ?? null,
            maxYouth: srcShift.maxYouth ?? null,
            disableSelfSignup: srcShift.disableSelfSignup || false,
          });
          const shiftTasks = (tasksByShiftId.get(srcShift.id) || []).filter((t) => !t.isDirectBooking);

          for (const srcTask of shiftTasks) {
            await addDoc(collection(db, 'tasks'), {
              shiftId: shiftRef.id,
              title: srcTask.title,
              description: srcTask.description,
              maxHelpers: srcTask.maxHelpers ?? null,
              assignedTo: null,
              assignees: [],
              volunteerDetails: {},
              comments: [],
              status: 'ledig',
              startTime: srcTask.startTime || '',
              endTime: srcTask.endTime || '',
              order: srcTask.order ?? Number.MAX_SAFE_INTEGER,
            });
          }
        }
      }
      await logAdminAction('Kopierede arrangement', `${eventToCopy.name} → ${newName}`);
      setSelectedEventId(newEventId);
      setEventToCopy(null);
    } catch (err) {
      console.error('Kunne ikke kopiere arrangement:', err);
      setModalActionError('Der opstod en fejl ved kopiering af arrangement. Prøv igen.');
    } finally {
      setModalActionLoading(false);
    }
  };

  const openRenameEventModal = (eventId: string) => {
    const event = events.find((e) => e.id === eventId);
    if (!event) return;
    setModalActionError('');
    setModalInputValue(event.name);
    setEventToRename(event);
  };

  const confirmRenameEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventToRename) return;
    const newName = modalInputValue.trim();
    if (!newName || newName === eventToRename.name) {
      setEventToRename(null);
      return;
    }
    setModalActionLoading(true);
    setModalActionError('');

    try {
      await updateDoc(doc(db, 'events', eventToRename.id), {
        name: newName,
      });
      await logAdminAction('Omdøbte arrangement', `${eventToRename.name} → ${newName}`);
      setEventToRename(null);
    } catch (err) {
      console.error('Kunne ikke omdøbe arrangement:', err);
      setModalActionError('Der opstod en fejl ved omdøbning af arrangement. Prøv igen.');
    } finally {
      setModalActionLoading(false);
    }
  };

  const handleCreateDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDate || !selectedEventId) return;
    try {
      await addDoc(collection(db, 'days'), {
        date: newDate,
        eventId: selectedEventId,
        description: newDateDescription.trim(),
      });
      await logAdminAction('Tilføjede vagtdato', `${newDate}${activeEvent ? ` (${activeEvent.name})` : ''}`);
      setNewDate('');
      setNewDateDescription('');
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveDayDetails = async (day: Day) => {
    setSavingDayDescription(true);
    try {
      const cleanDesc = dayDescriptionDraft.trim();
      const cleanDayManager = dayManagerNameDraft.trim()
        ? {
            name: dayManagerNameDraft.trim(),
            phone: dayManagerPhoneDraft.trim(),
          }
        : { name: '', phone: '' };
      const cleanCommittee = committeeNameDraft.trim()
        ? {
            name: committeeNameDraft.trim(),
            phone: committeePhoneDraft.trim(),
          }
        : { name: '', phone: '' };

      await updateDoc(doc(db, 'days', day.id), {
        description: cleanDesc,
        dayManager: cleanDayManager,
        committeeResponsible: cleanCommittee,
      });
      await logAdminAction(
        'Opdaterede dagsinfo & ansvarlige',
        `${formatDanishDate(day.date)}${activeEvent ? ` (${activeEvent.name})` : ''}`
      );
      setDayDescriptionSaved(true);
      setTimeout(() => setDayDescriptionSaved(false), 2500);
    } catch (err) {
      console.error('Kunne ikke gemme dagsinfo:', err);
    } finally {
      setSavingDayDescription(false);
    }
  };

  const openDeleteDayModal = (day: Day) => {
    setModalActionError('');
    setDayToDelete(day);
  };

  const confirmDeleteDay = async () => {
    if (!dayToDelete) return;
    const dayId = dayToDelete.id;
    setModalActionLoading(true);
    setModalActionError('');
    try {
      const dayShifts = shifts.filter((s) => s.dayId === dayId);
      const shiftIds = dayShifts.map((s) => s.id);
      if (shiftIds.length > 0) {
        const allTasksSnap = await getDocs(collection(db, 'tasks'));
        const tasksToDelete = allTasksSnap.docs.filter((d) => shiftIds.includes(d.data().shiftId));
        for (const t of tasksToDelete) {
          await deleteDoc(doc(db, 'tasks', t.id));
        }
        for (const s of dayShifts) {
          await deleteDoc(doc(db, 'shifts', s.id));
        }
      }
      await deleteDoc(doc(db, 'days', dayId));
      await logAdminAction('Slettede vagtdato', `${dayToDelete.date}${activeEvent ? ` (${activeEvent.name})` : ''}`);
      if (selectedDay === dayId) {
        setSelectedDay(null);
      }
      setDayToDelete(null);
    } catch (err) {
      console.error('Kunne ikke slette dag', err);
      setModalActionError('Der opstod en fejl ved sletning af datoen. Prøv igen.');
    } finally {
      setModalActionLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (!selectedEventId) return;
    const escape = (val?: string | null) => `"${(val || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`;

    let csv = 'Dato,Vagt,Start,Slut,Opgave,Navn,Aldersgruppe,Hold/Årgang,T-shirt,Telefon,E-mail,Snapchat,Nødkontakt,Bytte,Fremmøde,Bemærkning\n';

    eventDays.forEach((day) => {
      const dayStr = formatDanishDate(day.date, { day: '2-digit', month: '2-digit', year: 'numeric' });
      const dayShifts = eventShifts.filter((s) => s.dayId === day.id);

      dayShifts.forEach((shift) => {
        const shiftTasks = tasksByShiftId.get(shift.id) || [];
        const vols = shiftTasks.flatMap((t) => extractTaskVolunteers(t, shift, day, activeEvent));

        if (vols.length === 0) {
          csv += [
            escape(dayStr),
            escape(shift.name),
            escape(shift.startTime),
            escape(shift.endTime),
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
            '""',
          ].join(',') + '\n';
        } else {
          vols.forEach((v) => {
            const emergencyStr = [v.emergencyContactName, v.emergencyContactPhone].filter(Boolean).join(' ');
            csv += [
              escape(dayStr),
              escape(shift.name),
              escape(shift.startTime),
              escape(shift.endTime),
              escape(v.taskTitle),
              escape(v.name),
              escape(v.ageGroup === 'ung' ? `Ung (${v.age || '13-17'})` : 'Voksen'),
              escape(v.team),
              escape(v.tshirtSize),
              escape(v.phone),
              escape(v.email),
              escape(v.snapchat ? `@${v.snapchat}` : ''),
              escape(emergencyStr),
              escape(v.swapRequest?.active ? 'Søger afløser' : ''),
              escape(v.checkedIn ? 'Mødt op' : 'Ikke mødt'),
              escape(v.note),
            ].join(',') + '\n';
          });
        }
      });
    });

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `vagtplan-${activeEvent?.name?.toLowerCase().replace(/\s+/g, '-') || 'madbod'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintDay = (dayId: string) => {
    setPrintData({ type: 'day', id: dayId, tasks });
  };

  const handlePrintShift = (shiftId: string) => {
    setPrintData({ type: 'shift', id: shiftId, tasks });
  };

  const triggerImport = (dayId: string) => {
    setImportDayId(dayId);
    fileInputRef.current?.click();
  };

  const processImportedRows = async (rows: string[][], targetDayId: string) => {
    if (!rows || rows.length === 0) return;

    const isExportedFormat =
      rows[0] &&
      rows[0].length >= 4 &&
      rows[0][0]?.toLowerCase().includes('dato') &&
      rows[0][1]?.toLowerCase().includes('vagt');

    if (isExportedFormat) {
      const shiftMap = new Map<string, string>();
      let taskOrderCounter = 0;

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;

        const shiftName = row[1]?.trim();
        if (!shiftName) continue;

        const shiftStart = row[2]?.trim().replace('.', ':') || '';
        const shiftEnd = row[3]?.trim().replace('.', ':') || '';
        const shiftKey = `${shiftName}-${shiftStart}-${shiftEnd}`;
        let shiftId = shiftMap.get(shiftKey);

        if (!shiftId) {
          const shiftRef = await addDoc(collection(db, 'shifts'), {
            dayId: targetDayId,
            name: shiftName,
            startTime: shiftStart,
            endTime: shiftEnd,
            maxHelpers: 24,
            maxYouth: 8,
          });
          shiftId = shiftRef.id;
          shiftMap.set(shiftKey, shiftId);
          taskOrderCounter = 0;
        }

        const taskTitle = row[6]?.trim();
        if (taskTitle) {
          const taskStart = row[4]?.trim().replace('.', ':') || '';
          const taskEnd = row[5]?.trim().replace('.', ':') || '';
          const description = row[7]?.trim() || '';
          const assignedTo = row[8]?.trim() || null;
          const assigneesList = assignedTo ? assignedTo.split(',').map((n) => n.trim()).filter(Boolean) : [];
          const statusRaw = row[9]?.trim().toLowerCase();
          let status: Task['status'] = 'ledig';
          if (statusRaw === 'taget' || statusRaw === 'udført') status = statusRaw as Task['status'];
          else if (assigneesList.length > 0) status = 'taget';

          await addDoc(collection(db, 'tasks'), {
            shiftId,
            title: taskTitle,
            description,
            assignedTo,
            assignees: assigneesList,
            status,
            comments: [],
            startTime: taskStart,
            endTime: taskEnd,
            order: taskOrderCounter++,
          });
        }
      }
      return;
    }

    let currentShiftId: string | null = null;
    let taskOrderCounter = 0;

    for (const row of rows) {
      if (!row || row.length === 0) continue;

      const col0 = row[0]?.trim() || '';
      const col1 = row[1]?.trim() || '';
      if (!col0 && !col1) continue;

      if (col0 && col1 && col1.includes('-') && /\d/.test(col1)) {
        const shiftName = col0;
        const [startTimeStr, endTimeStr] = col1.split('-');
        const startTime = startTimeStr?.trim().replace('.', ':') || '';
        const endTime = endTimeStr?.trim().replace('.', ':') || '';

        const shiftRef = await addDoc(collection(db, 'shifts'), {
          dayId: targetDayId,
          name: shiftName,
          startTime,
          endTime,
          maxHelpers: 24,
          maxYouth: 8,
        });
        currentShiftId = shiftRef.id;
        taskOrderCounter = 0;
        continue;
      }

      let typeCol = -1;
      if (col0) typeCol = 0;
      else if (col1) typeCol = 1;

      if (currentShiftId && typeCol !== -1) {
        const type = row[typeCol]?.trim() || '';
        let num = row[typeCol + 1]?.trim() || '';
        let name = row[typeCol + 2]?.trim() || '';
        let aargang = row[typeCol + 3]?.trim() || '';
        let mobile = row[typeCol + 4]?.trim() || '';
        let email = row[typeCol + 5]?.trim() || '';
        let alder = row[typeCol + 6]?.trim() || '';
        let comment = row[typeCol + 7]?.trim() || '';

        if (num && isNaN(parseInt(num, 10))) {
          comment = alder;
          alder = email;
          email = mobile;
          mobile = aargang;
          aargang = name;
          name = num;
          num = '';
        }

        const title = num ? `${type} ${num}` : type;
        const assignedTo = name || null;
        const status: Task['status'] = name ? 'taget' : 'ledig';

        const descParts = [];
        if (aargang) descParts.push(`Årgang: ${aargang}`);
        if (mobile) descParts.push(`Tlf: ${mobile}`);
        if (email) descParts.push(`Email: ${email}`);
        if (alder && alder.toLowerCase() !== type.toLowerCase()) descParts.push(`Alder: ${alder}`);
        if (comment) descParts.push(`Info: ${comment}`);

        const assigneesList = assignedTo ? assignedTo.split(',').map((n) => n.trim()).filter(Boolean) : [];

        await addDoc(collection(db, 'tasks'), {
          shiftId: currentShiftId,
          title,
          description: descParts.join('\n'),
          assignedTo,
          assignees: assigneesList,
          status,
          comments: [],
          order: taskOrderCounter++,
        });
      }
    }
  };

  const handleImportCSVFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !importDayId) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      const delimiter = text.indexOf(';') !== -1 && text.indexOf(';') < text.indexOf(',') ? ';' : ',';
      const rows = parseCSV(text, delimiter);

      await processImportedRows(rows, importDayId);
      e.target.value = '';
      setImportDayId('');
    };
    reader.readAsText(file);
  };

  const openSheetModal = (dayId: string) => {
    setSheetImportDayId(dayId);
    setSheetUrlInput('');
    setSheetImportError('');
    setSheetImportSuccess('');
    setShowSheetModal(true);
  };

  const executeGoogleSheetImport = async () => {
    const url = sheetUrlInput.trim();
    if (!url) {
      setSheetImportError('Indsæt venligst et link.');
      return;
    }

    const match = url.match(/\/d\/(.*?)(\/|$)/);
    const spreadsheetId = match ? match[1] : url;

    try {
      setSheetImportError('');
      setSheetImportSuccess('');
      setIsGoogleAuthLoading(true);

      let token = await getAccessToken();
      if (!token) {
        const result = await googleSignIn();
        if (result) token = result.accessToken;
      }

      if (!token) {
        throw new Error('Kunne ikke logge ind med Google');
      }

      const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/A1:J200`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        let errorMsg = response.statusText;
        try {
          const errorData = await response.json();
          if (errorData.error && errorData.error.message) {
            errorMsg = errorData.error.message;
          }
        } catch {
          // ignore
        }

        if (response.status === 400 && errorMsg.toLowerCase().includes('office file')) {
          throw new Error(
            'Dokumentet er en Excel-fil og understøttes ikke direkte. Åbn filen i Google Sheets, vælg "Filer" > "Gem som Google Sheets", og brug linket fra den nye fil.'
          );
        }
        if (response.status === 403 || response.status === 401) {
          throw new Error(`Adgang nægtet (403/401): ${errorMsg}. Sørg for at du har adgang med den Google-konto du loggede ind med.`);
        }
        if (response.status === 404) {
          throw new Error('Kunne ikke finde arket (404). Sørg for at linket er korrekt.');
        }
        throw new Error(`Fejl ved hentning af Google Sheet: ${errorMsg}`);
      }

      const data = await response.json();
      if (!data.values || data.values.length === 0) {
        throw new Error('Arket er tomt eller indeholder ikke data i det forventede format.');
      }

      await processImportedRows(data.values, sheetImportDayId);
      setSheetImportSuccess('Vagtplan succesfuldt importeret fra Google Sheet!');
      setTimeout(() => setShowSheetModal(false), 1800);
    } catch (err: any) {
      console.error('Import fejl:', err);
      setSheetImportError(err.message || 'Der skete en fejl under importen');
    } finally {
      setIsGoogleAuthLoading(false);
    }
  };

  // Admin Login / Access Gate using individual Google accounts (Firebase Auth)
  if (!authReady || configLoading) {
    return (
      <div className="max-w-md mx-auto bg-white p-8 rounded-2xl border border-slate-200 mt-10 text-center text-sm text-slate-500">
        Tjekker admin-adgang...
      </div>
    );
  }

  if (!isAdmin) {
    const signedInEmail = user?.email || '';
    const handleCopyEmail = async () => {
      if (!signedInEmail) return;
      try {
        await navigator.clipboard.writeText(signedInEmail);
        setCopiedUserEmail(true);
        setTimeout(() => setCopiedUserEmail(false), 2000);
      } catch {
        // ignore
      }
    };

    return (
      <div className="max-w-md mx-auto bg-white p-7 rounded-2xl border border-slate-200 mt-10 space-y-5">
        <div className="text-center">
          <div className="inline-flex bg-blue-50 p-3 rounded-xl text-blue-800 border border-blue-100 mb-4">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">Admin-login</h2>
          <p className="text-sm text-slate-500 mt-1">
            Kun for godkendte vagtledere og koordinatorer i FC Skanderborg Madbod. Hver admin logger ind med sin egen Google-konto.
          </p>
        </div>

        {authError && (
          <div className="flex items-start gap-2 bg-red-50 text-red-700 p-3 rounded-xl text-xs font-medium border border-red-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {user ? (
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-2">
              <div className="font-bold text-sm text-amber-900">Din konto har ikke admin-adgang endnu</div>
              <p>
                Du er logget ind som <span className="font-mono font-bold">{signedInEmail}</span>, men denne e-mail står ikke på listen over godkendte vagtledere.
              </p>
              <p>Send din Google-mail til hovedadministratoren, så de kan tilføje dig under <strong>Admin-konti</strong>.</p>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-900 font-semibold rounded-lg cursor-pointer mt-1"
              >
                {copiedUserEmail ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUserEmail ? 'E-mail kopieret!' : 'Kopiér min e-mail'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={signInWithGoogle}
                className="flex-1 bg-blue-900 text-white font-bold py-2.5 rounded-xl hover:bg-blue-950 text-sm cursor-pointer"
              >
                Skift Google-konto
              </button>
              <button
                type="button"
                onClick={signOutAdmin}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm cursor-pointer"
              >
                Log ud
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={signInWithGoogle}
              className="w-full flex items-center justify-center gap-2.5 bg-blue-900 hover:bg-blue-950 text-yellow-400 font-bold py-3 px-4 rounded-xl transition-colors cursor-pointer text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              Log ind med Google-konto
            </button>
            <p className="text-xs text-center text-slate-400">
              Er du frivillig? Du behøver ikke logge ind — brug Vagtplaner eller Mine vagter i menuen ovenfor.
            </p>
          </div>
        )}
      </div>
    );
  }

  if (printData) {
    return (
      <PrintView
        printData={printData}
        days={days}
        shifts={shifts}
        events={events}
        ticketSummaries={ticketSummaries}
      />
    );
  }

  return (
    <div className="space-y-6">
      <input type="file" accept=".csv" ref={fileInputRef} className="hidden" onChange={handleImportCSVFile} />

      {/* Admin Top Context Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-800">
              <span>
                {currentAdmin ? getAdminRoleLabel(currentAdmin.role) : 'Admin'} ·{' '}
                {currentAdmin?.name || user?.displayName || user?.email}
              </span>
              {isEventAdmin && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[11px]">
                  <Lock className="w-3 h-3" /> Kun tildelt arrangement
                </span>
              )}
            </div>
            <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">
              {activeEvent?.name ||
                (isEventAdmin ? 'Intet arrangement tildelt endnu' : 'Vælg eller opret arrangement')}
            </h1>
          </div>

          {visibleEvents.length > 1 && (
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              aria-label="Skift aktivt arrangement"
              className="border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium bg-slate-50 focus:ring-2 focus:ring-blue-600 outline-none"
            >
              {visibleEvents.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!selectedEventId}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Eksportér CSV
          </button>
          <button
            type="button"
            onClick={signOutAdmin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" /> Log ud
          </button>
        </div>
      </div>

      {/* Urgent 24-Hour Reminder Banner */}
      {dueReminderShifts.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm text-amber-900">
                {dueReminderShifts.length} {dueReminderShifts.length === 1 ? 'vagt starter' : 'vagter starter'} inden for 24 timer uden sendt påmindelse
              </div>
              <p className="mt-0.5">
                {dueReminderShifts
                  .slice(0, 3)
                  .map(({ shift, day }) => `${shift.name} (${day ? formatDanishDate(day.date) : ''} ${shift.startTime})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const first = dueReminderShifts[0];
              openMessagesForScope('shift', first.day?.id || '', first.shift.id);
            }}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Send 24t påmindelse →
          </button>
        </div>
      )}

      {loadError && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* KPI Strip */}
      {selectedEventId && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-medium text-slate-500">Tilmeldte personer</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums flex flex-wrap items-baseline gap-x-2">
              <span>{eventKpis.uniqueVolunteers}</span>
              <span className="text-xs font-semibold text-slate-500">
                · {eventKpis.totalAssigned}
                {eventKpis.totalCapacity != null ? ` / ${eventKpis.totalCapacity}` : ''}{' '}
                {eventKpis.totalAssigned === 1 ? 'vagt taget' : 'vagter taget'}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {eventDays.length} dage · {eventShifts.length} vagter i planen
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-medium text-slate-500">Voksne / Unge (personer)</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {eventKpis.uniqueAdultCount} <span className="text-slate-300 font-normal">/</span> {eventKpis.uniqueYouthCount}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {eventKpis.adultCount} / {eventKpis.youthCount} fordelt på vagter
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-medium text-slate-500">Fremmøde (Check-in)</div>
            <div className="text-2xl font-extrabold text-green-700 mt-1 tabular-nums">
              {eventKpis.checkedInCount}
              <span className="text-sm font-semibold text-slate-400"> / {eventKpis.totalAssigned}</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Ud af {eventKpis.totalAssigned} {eventKpis.totalAssigned === 1 ? 'tagen vagt' : 'tagne vagter'}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-medium text-slate-500">Venteliste / Vagtbytte</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {eventKpis.totalWaitlist} <span className="text-slate-300 font-normal">/</span> {eventKpis.swapCount}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {eventKpis.understaffedShifts} vagter med ledige pladser
            </div>
          </div>
        </div>
      )}

      {isEventAdmin && visibleEvents.length === 0 ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-8 text-center space-y-2">
          <Lock className="w-8 h-8 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-amber-950">Ingen arrangementer tildelt endnu</h2>
          <p className="text-sm text-amber-900 max-w-md mx-auto">
            Din konto er oprettet som <strong>Arrangements-admin</strong>, men har endnu ikke adgang til et aktivt arrangement. Kontakt Superadmin ({PRIMARY_OWNER_NAME}) for at få tildelt dit arrangement.
          </p>
        </div>
      ) : (
        <>
          {/* Workspace Tab Navigation */}
          <div className="flex items-center gap-1 p-1.5 bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            {(
              [
                {
                  id: 'roster' as AdminTab,
                  label: `Tilmeldte (${volunteerProfiles.length} · ${eventVolunteers.length} vagter)`,
                  icon: Users,
                  visible: true,
                },
                { id: 'schedule' as AdminTab, label: 'Vagtplan & Overlevering', icon: Calendar, visible: true },
                { id: 'shifts_table' as AdminTab, label: `Vagtoversigt (${eventShifts.length})`, icon: Table2, visible: true },
                {
                  id: 'tickets' as AdminTab,
                  label:
                    pendingTicketCount > 0
                      ? `Søndagsbilletter (${pendingTicketCount})`
                      : 'Søndagsbilletter',
                  icon: Ticket,
                  visible: true,
                },
                {
                  id: 'messages' as AdminTab,
                  label:
                    dueReminderShifts.length > 0
                      ? `Beskeder & Påmindelser (${dueReminderShifts.length})`
                      : 'Beskeder & Påmindelser',
                  icon: MessageSquare,
                  visible: true,
                },
                { id: 'ai' as AdminTab, label: 'AI Fejlretter', icon: Sparkles, visible: true },
                {
                  id: 'events' as AdminTab,
                  label: `Arrangementer (${visibleEvents.length})`,
                  icon: FolderKanban,
                  visible: canManageEvents,
                },
                {
                  id: 'admins' as AdminTab,
                  label: `Admin-konti (${admins.length})`,
                  icon: UserCog,
                  visible: canManageAdmins,
                },
              ].filter((t) => t.visible)
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = !selectedVolunteerProfile && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSelectedVolunteerKey(null);
                    setActiveTab(tab.id);
                  }}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* SINGLE VOLUNTEER DETAIL VIEW */}
          {selectedVolunteerProfile ? (
            <AdminVolunteerDetailView
              profile={selectedVolunteerProfile}
              allProfiles={volunteerProfiles}
              activeEvent={activeEvent}
              onSelectProfileKey={(key) => setSelectedVolunteerKey(key)}
              onBack={() => setSelectedVolunteerKey(null)}
              onToggleCheckIn={handleToggleRosterCheckIn}
            />
          ) : (
            <>
          {/* TAB 1: ROSTER & CHECK-IN */}
          {activeTab === 'roster' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Tilmeldte frivillige & Fremmøde</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik på en frivilligs navn for at se brugerens samlede vagter og data, eller klik på Ret for at opdatere oplysninger.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setRosterViewMode('bookings')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      rosterViewMode === 'bookings'
                        ? 'bg-blue-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Vagttilmeldinger ({eventVolunteers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterViewMode('people')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      rosterViewMode === 'people'
                        ? 'bg-blue-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Unikke brugere ({volunteerProfiles.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openMessagesForScope(
                      rosterShiftId !== 'all' ? 'shift' : rosterDayId !== 'all' ? 'day' : 'all',
                      rosterDayId !== 'all' ? rosterDayId : '',
                      rosterShiftId !== 'all' ? rosterShiftId : ''
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-400 hover:bg-yellow-500 text-blue-950 font-bold text-xs rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" /> Send besked
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Søg navn, mobil, e-mail, @snap, hold..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>

              <select
                value={rosterDayId}
                onChange={(e) => {
                  setRosterDayId(e.target.value);
                  setRosterShiftId('all');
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
                value={rosterShiftId}
                onChange={(e) => setRosterShiftId(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="all">Alle vagter ({rosterShiftsOptions.length})</option>
                {rosterShiftsOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime}–{s.endTime})
                  </option>
                ))}
              </select>

              <select
                value={rosterAgeFilter}
                onChange={(e) => setRosterAgeFilter(e.target.value as any)}
                className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="all">Alle aldersgrupper</option>
                <option value="voksen">Kun voksne (18+)</option>
                <option value="ung">Kun unge (13–17 år)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rosterOnlyMissingCheckIn}
                    onChange={(e) => setRosterOnlyMissingCheckIn(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>Vis kun ikke-mødte</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rosterOnlySwaps}
                    onChange={(e) => setRosterOnlySwaps(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <span>Kun søger afløser ({eventKpis.swapCount})</span>
                </label>
              </div>
              <span className="tabular-nums font-semibold">
                {rosterViewMode === 'bookings'
                  ? `Viser ${filteredRoster.length} af ${eventVolunteers.length} tilmeldinger (${volunteerProfiles.length} unikke)`
                  : `Viser ${filteredProfiles.length} af ${volunteerProfiles.length} unikke frivillige`}
              </span>
            </div>

            {hasEventTshirts && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Shirt className="w-3.5 h-3.5 text-blue-800" /> T-shirts i alt ({totalUniqueTshirts} stk · 1 pr. frivillig):
                </span>
                {(Object.entries(eventTshirtSummary) as [string, number][])
                  .filter(([, count]) => count > 0)
                  .map(([size, count]) => (
                    <span
                      key={size}
                      className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-md font-mono font-semibold text-slate-800"
                    >
                      {size}: {count}
                    </span>
                  ))}
              </div>
            )}
          </div>

          {rosterViewMode === 'people' ? (
            filteredProfiles.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                Ingen frivillige matcher dine filtre.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Frivillig</th>
                      <th className="py-3 px-4">Alder & T-shirt (1 stk)</th>
                      <th className="py-3 px-4">Vagter & Billetter</th>
                      <th className="py-3 px-4">Kontakt</th>
                      <th className="py-3 px-4 text-right">Handlinger</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProfiles.map((p) => (
                      <tr key={p.volunteerKey} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedVolunteerKey(p.volunteerKey)}
                            className="font-bold text-blue-900 hover:underline text-left cursor-pointer"
                          >
                            {p.name}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {p.team || 'Intet hold angivet'}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className={`text-xs font-semibold ${p.ageGroup === 'ung' ? 'text-blue-800' : 'text-slate-700'}`}>
                            {p.ageGroup === 'ung' ? `Ung${p.age ? ` (${p.age})` : ' (13–17)'}` : 'Voksen'}
                          </div>
                          <div className="text-xs font-mono text-slate-500 mt-0.5">
                            {p.tshirtSize ? `Str. ${p.tshirtSize}` : 'Ingen str.'}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top whitespace-nowrap tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {p.uniqueShiftCount} {p.uniqueShiftCount === 1 ? 'vagt' : 'vagter'}
                          </div>
                          <div className="text-xs text-slate-500">
                            {p.checkedInCount}/{p.bookings.length} mødt
                            {p.earnedTickets > 0 ? ` · ${p.earnedTickets} søndagsbillet${p.earnedTickets > 1 ? 'ter' : ''}` : ''}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top">
                          <div className="flex flex-col gap-1 text-xs">
                            {p.phone && (
                              <a
                                href={`tel:${p.phone.replace(/\s+/g, '')}`}
                                className="inline-flex items-center gap-1.5 text-blue-800 hover:underline font-medium tabular-nums"
                              >
                                <Phone className="w-3.5 h-3.5 text-slate-400" /> {p.phone}
                              </a>
                            )}
                            {p.email && (
                              <a
                                href={`mailto:${p.email}`}
                                className="inline-flex items-center gap-1.5 text-slate-700 hover:text-blue-800 hover:underline"
                              >
                                <Mail className="w-3.5 h-3.5 text-slate-400" /> {p.email}
                              </a>
                            )}
                            {!p.phone && !p.email && (
                              <span className="text-slate-400 italic">Ingen kontaktinfo</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedVolunteerKey(p.volunteerKey)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-900 hover:bg-blue-950 text-white transition-colors cursor-pointer"
                            >
                              <User className="w-3.5 h-3.5" /> Se vagter
                            </button>
                            {p.bookings[0] && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingVolunteerTarget({
                                    volunteer: {
                                      ...p.bookings[0],
                                      name: p.name,
                                      ageGroup: p.ageGroup,
                                      age: p.age,
                                      phone: p.phone,
                                      email: p.email,
                                      snapchat: p.snapchat,
                                      team: p.team,
                                      tshirtSize: p.tshirtSize,
                                      emergencyContactName: p.emergencyContactName,
                                      emergencyContactPhone: p.emergencyContactPhone,
                                      note: p.note,
                                    },
                                    allMatching: p.bookings,
                                    oldVolunteerKey: p.volunteerKey,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                                title="Ret brugerdata"
                              >
                                <Edit2 className="w-3.5 h-3.5" /> Ret
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredRoster.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              Ingen tilmeldinger matcher dine filtre.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Frivillig</th>
                    <th className="py-3 px-4">Alder & Str.</th>
                    <th className="py-3 px-4">Dato & Vagt</th>
                    <th className="py-3 px-4">Kontakt & Nødkontakt</th>
                    <th className="py-3 px-4 text-right">Handlinger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRoster.map((v, idx) => {
                    const pKey = findVolunteerProfileKey(v, volunteerProfiles);
                    const pShiftCount = pKey
                      ? volunteerProfiles.find((p) => p.volunteerKey === pKey)?.uniqueShiftCount || 1
                      : 1;
                    return (
                    <tr
                      key={`${v.taskId}-${v.name}-${idx}`}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        v.checkedIn ? 'bg-green-50/30' : v.swapRequest?.active ? 'bg-amber-50/30' : ''
                      }`}
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openVolunteerProfile(v)}
                            className="text-blue-950 hover:text-blue-700 hover:underline text-left cursor-pointer"
                            title="Se alle vagter og data for denne bruger"
                          >
                            {v.name}
                          </button>
                          {pShiftCount > 1 && (
                            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                              · {pShiftCount} vagter
                            </span>
                          )}
                          {v.swapRequest?.active && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-800">
                              <ArrowLeftRight className="w-3 h-3" /> Søger afløser
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {v.taskTitle}
                          {v.team ? ` · ${v.team}` : ''}
                        </div>
                        {v.note && <div className="text-xs text-slate-500 italic mt-0.5">{v.note}</div>}
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div
                          className={`text-xs font-semibold ${
                            v.ageGroup === 'ung' ? 'text-blue-800' : 'text-slate-700'
                          }`}
                        >
                          {v.ageGroup === 'ung' ? `Ung${v.age ? ` (${v.age})` : ' (13–17)'}` : 'Voksen'}
                        </div>
                        {v.tshirtSize && (
                          <div className="text-xs font-mono text-slate-500 mt-0.5">Str. {v.tshirtSize}</div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-semibold text-slate-800 capitalize">
                          {v.dayDate ? formatDanishDate(v.dayDate, { weekday: 'short', day: 'numeric', month: 'short' }) : '-'}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {v.shiftName} · {v.shiftStartTime}–{v.shiftEndTime}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-col gap-1 text-xs">
                          {v.phone && (
                            <a
                              href={`tel:${v.phone.replace(/\s+/g, '')}`}
                              className="inline-flex items-center gap-1.5 text-blue-800 hover:underline font-medium tabular-nums"
                            >
                              <Phone className="w-3.5 h-3.5 text-slate-400" /> {v.phone}
                            </a>
                          )}
                          {v.email && (
                            <a
                              href={`mailto:${v.email}`}
                              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-blue-800 hover:underline"
                            >
                              <Mail className="w-3.5 h-3.5 text-slate-400" /> {v.email}
                            </a>
                          )}
                          {v.snapchat && (
                            <a
                              href={`https://www.snapchat.com/add/${encodeURIComponent(v.snapchat)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 font-mono text-slate-700 hover:text-blue-800 hover:underline"
                            >
                              <Ghost className="w-3.5 h-3.5 text-amber-600" /> @{v.snapchat}
                              <ExternalLink className="w-3 h-3 text-slate-400" />
                            </a>
                          )}
                          {v.ageGroup === 'ung' && (v.emergencyContactName || v.emergencyContactPhone) && (
                            <div className="inline-flex items-center gap-1 text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 mt-0.5 tabular-nums w-fit">
                              <ShieldAlert className="w-3 h-3 text-amber-700 shrink-0" />
                              <span>
                                Nød: {v.emergencyContactName}{' '}
                                {v.emergencyContactPhone && (
                                  <a
                                    href={`tel:${v.emergencyContactPhone.replace(/\s+/g, '')}`}
                                    className="font-bold underline"
                                  >
                                    {v.emergencyContactPhone}
                                  </a>
                                )}
                              </span>
                            </div>
                          )}
                          {!v.phone && !v.email && !v.snapchat && (
                            <span className="text-slate-400 italic">Ingen kontaktinfo</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForBooking(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                            title="Ret brugerdata"
                          >
                            <Edit2 className="w-3.5 h-3.5" /> Ret
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleRosterCheckIn(v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              v.checkedIn
                                ? 'bg-green-600 text-white border-green-600 hover:bg-green-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-green-500 hover:text-green-700'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {v.checkedIn ? 'Mødt op' : 'Tjek ind'}
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SCHEDULE & TASKS */}
      {activeTab === 'schedule' && (selectedEventId || events.length === 0) && (
        <div className="space-y-6">
          <div className="grid md:grid-cols-2 gap-5">
            {/* 1. Opret en Dato */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 mb-3">1. Opret en dato</h3>
                <form onSubmit={handleCreateDay} className="space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                      required
                    />
                    <button
                      type="submit"
                      className="bg-blue-800 hover:bg-blue-900 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Tilføj dag
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newDateDescription}
                    onChange={(e) => setNewDateDescription(e.target.value)}
                    placeholder="Valgfri dagsbeskrivelse (f.eks. opstillingsdag, forventet travlhed...)"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                </form>

                <div className="mt-5 pt-4 border-t border-slate-100">
                  <h4 className="text-xs font-bold text-slate-500 mb-3">Oprettede dage</h4>
                  {eventDays.length === 0 ? (
                    <p className="text-sm text-slate-500 italic">Ingen dage endnu.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {eventDays.map((d) => (
                        <div
                          key={d.id}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium border ${
                            selectedDay === d.id
                              ? 'bg-blue-50 text-blue-900 border-blue-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedDay(d.id)}
                            className="cursor-pointer hover:underline"
                          >
                            {formatDanishDate(d.date, { day: 'numeric', month: 'short' })}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteDayModal(d)}
                            className="text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md p-1 transition-colors cursor-pointer"
                            title="Slet dato"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Opret Vagt + 3x4h template */}
            <AdminCreateShift days={eventDays} defaultDayId={selectedDay} />
          </div>

          {/* Day Selector & Shift Cards */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900">Vagter & arbejdsopgaver</h3>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {eventDays.map((day) => {
                  const isSelected = selectedDay === day.id;
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() => setSelectedDay(day.id)}
                      className={`flex-shrink-0 px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer border ${
                        isSelected
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {formatDanishDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedDay ? (
              (() => {
                const day = eventDays.find((d) => d.id === selectedDay);
                if (!day) return <p className="text-slate-500 italic text-sm">Vælg en gyldig dag.</p>;

                const dayShifts = eventShifts.filter((s) => s.dayId === day.id);
                return (
                  <div className="bg-slate-100/60 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-5">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <h4 className="text-lg font-bold text-slate-900 capitalize">
                        {formatDanishDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                      </h4>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openMessagesForScope('day', day.id)}
                          className="text-blue-950 bg-yellow-400 hover:bg-yellow-500 text-xs font-bold px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Besked til dagen
                        </button>
                        <button
                          type="button"
                          onClick={() => openSheetModal(day.id)}
                          disabled={isGoogleAuthLoading}
                          className="text-slate-700 bg-white border border-slate-200 text-xs font-semibold hover:bg-slate-50 px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" /> {isGoogleAuthLoading ? 'Henter...' : 'Import Google Sheet'}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerImport(day.id)}
                          className="text-slate-700 bg-white border border-slate-200 text-xs font-semibold hover:bg-slate-50 px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5" /> Import CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintDay(day.id)}
                          className="text-slate-700 bg-white border border-slate-200 text-xs font-semibold hover:bg-slate-50 px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print dag
                        </button>
                      </div>
                    </div>

                    {/* Day Responsibles & Description Editor (visible to volunteers & on print) */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="text-xs font-bold text-slate-800">
                          Dagens ledelse & beskrivelse
                          <span className="font-normal text-slate-400 ml-1.5">
                            (vises til frivillige, vagtledere og på print)
                          </span>
                        </div>
                        {dayDescriptionSaved && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Gemt
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-blue-50/50 border border-blue-200/80 rounded-xl p-3 space-y-2">
                          <div className="text-xs font-bold text-blue-950">Dagsansvarlig (ansvarlig for hele dagen)</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={dayManagerNameDraft}
                              onChange={(e) => {
                                setDayManagerNameDraft(e.target.value);
                                setDayDescriptionSaved(false);
                              }}
                              placeholder="Navn på dagsansvarlig"
                              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                            />
                            <input
                              type="tel"
                              value={dayManagerPhoneDraft}
                              onChange={(e) => {
                                setDayManagerPhoneDraft(e.target.value);
                                setDayDescriptionSaved(false);
                              }}
                              placeholder="Telefon (valgfri)"
                              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                            />
                          </div>
                        </div>

                        <div className="bg-amber-50/50 border border-amber-200/80 rounded-xl p-3 space-y-2">
                          <div className="text-xs font-bold text-amber-950">Smukfest-udvalg ansvarlig</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={committeeNameDraft}
                              onChange={(e) => {
                                setCommitteeNameDraft(e.target.value);
                                setDayDescriptionSaved(false);
                              }}
                              placeholder="Navn (udvalgsansvarlig)"
                              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                            />
                            <input
                              type="tel"
                              value={committeePhoneDraft}
                              onChange={(e) => {
                                setCommitteePhoneDraft(e.target.value);
                                setDayDescriptionSaved(false);
                              }}
                              placeholder="Telefon (valgfri)"
                              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                        <div className="flex-1">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Dagsbeskrivelse
                          </label>
                          <textarea
                            rows={2}
                            value={dayDescriptionDraft}
                            onChange={(e) => {
                              setDayDescriptionDraft(e.target.value);
                              setDayDescriptionSaved(false);
                            }}
                            placeholder="Skriv evt. generel info for hele dagen (f.eks. adgangsforhold, parkering, opstart, særlige koncerter/kampe)..."
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none resize-y"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={
                            savingDayDescription ||
                            (dayDescriptionDraft.trim() === (day.description || '').trim() &&
                              dayManagerNameDraft.trim() === (day.dayManager?.name || '').trim() &&
                              dayManagerPhoneDraft.trim() === (day.dayManager?.phone || '').trim() &&
                              committeeNameDraft.trim() === (day.committeeResponsible?.name || '').trim() &&
                              committeePhoneDraft.trim() === (day.committeeResponsible?.phone || '').trim())
                          }
                          onClick={() => handleSaveDayDetails(day)}
                          className="px-4 py-2.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          {savingDayDescription ? 'Gemmer...' : 'Gem dagsinfo'}
                        </button>
                      </div>
                    </div>

                    {dayShifts.length === 0 ? (
                      <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                        Ingen vagter oprettet på denne dag endnu. Brug “Opret 3 vagter” ovenfor for at komme hurtigt i gang.
                      </div>
                    ) : (
                      <div className="space-y-5">
                        {dayShifts.map((shift, shiftIdx) => (
                          <div key={shift.id} className="space-y-2.5">
                            <ShiftList
                              shift={shift}
                              day={day}
                              event={activeEvent}
                              isAdmin={true}
                              days={eventDays}
                              previousShift={shiftIdx > 0 ? dayShifts[shiftIdx - 1] : undefined}
                              initialTasks={tasksByShiftId.get(shift.id)}
                              ticketSummaries={ticketSummaries}
                              onPrint={() => handlePrintShift(shift.id)}
                              onMessageShift={(shiftId) => openMessagesForScope('shift', day.id, shiftId)}
                              onSelectVolunteer={openVolunteerProfile}
                              onEditVolunteer={openEditForBooking}
                            />
                            <AdminCreateTask shift={shift} allShifts={eventShifts} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <p className="text-slate-500 italic text-sm">Opret eller vælg en dato ovenfor for at administrere vagter.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2B: EDITABLE SHIFTS TABLE */}
      {activeTab === 'shifts_table' && (
        <AdminShiftsTable
          activeEvent={activeEvent}
          eventDays={eventDays}
          eventShifts={eventShifts}
          tasksByShiftId={tasksByShiftId}
        />
      )}

      {/* TAB 2C: SMUKFEST SUNDAY TICKETS */}
      {activeTab === 'tickets' && (
        <AdminTicketsPanel
          activeEvent={activeEvent}
          eventDays={eventDays}
          eventShifts={eventShifts}
          ticketSummaries={ticketSummaries}
          onSelectVolunteerKey={(key) => setSelectedVolunteerKey(key)}
        />
      )}

      {/* TAB 3: MESSAGING CENTER */}
      {activeTab === 'messages' && (
        <MessagingCenter
          event={activeEvent}
          days={eventDays}
          shifts={eventShifts}
          volunteers={eventVolunteers}
          initialScope={messageInitialScope}
          initialDayId={messageInitialDayId}
          initialShiftId={messageInitialShiftId}
        />
      )}

          {/* TAB 4: AI SCHEDULE FIXER */}
          {activeTab === 'ai' && (
            <AdminAiFixerPanel
              activeEvent={activeEvent}
              eventDays={eventDays}
              eventShifts={eventShifts}
              tasksByShiftId={tasksByShiftId}
            />
          )}

          {/* TAB 5: EVENTS MANAGEMENT */}
          {activeTab === 'events' && canManageEvents && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Aktivt arrangement</label>
              {visibleEvents.length === 0 ? (
                <p className="text-sm text-slate-500 italic">Ingen arrangementer endnu.</p>
              ) : (
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full border-slate-300 border rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-blue-600 outline-none bg-white"
                >
                  {visibleEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Opret nyt arrangement</label>
              <form onSubmit={handleCreateEvent} className="flex gap-2">
                <input
                  type="text"
                  value={newEventName}
                  onChange={(e) => setNewEventName(e.target.value)}
                  placeholder="f.eks. Smukfest Madbod 2026"
                  className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                  required
                />
                <button
                  type="submit"
                  className="bg-blue-900 hover:bg-blue-950 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Opret
                </button>
              </form>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100">
            <h3 className="text-sm font-bold text-slate-800 mb-3">Alle arrangementer</h3>
            {visibleEvents.length === 0 ? (
              <p className="text-sm text-slate-500 italic">Ingen arrangementer at vise.</p>
            ) : (
              <div className="space-y-2">
                {visibleEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`flex items-center justify-between p-3.5 rounded-xl border ${
                      selectedEventId === ev.id
                        ? 'bg-blue-50/70 border-blue-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedEventId(ev.id)}
                      className="text-left flex flex-col cursor-pointer"
                    >
                      <span className={`font-bold text-sm ${selectedEventId === ev.id ? 'text-blue-950' : 'text-slate-800'}`}>
                        {ev.name}
                      </span>
                      <span className="text-xs text-slate-500">
                        {ev.createdAt ? `Oprettet ${new Date(ev.createdAt).toLocaleDateString('da-DK')}` : 'Tidligere arrangement'}
                      </span>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openRenameEventModal(ev.id)}
                        className="p-2 text-slate-500 hover:text-green-700 hover:bg-green-50 rounded-lg transition-colors cursor-pointer"
                        title="Omdøb arrangement"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openCopyEventModal(ev.id)}
                        className="p-2 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="Kopiér arrangement"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeleteEventModal(ev.id)}
                        className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title="Slet arrangement"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
          )}

          {/* TAB 6: ADMIN ACCOUNTS & AUDIT LOG */}
          {activeTab === 'admins' && canManageAdmins && <AdminAccountsPanel events={events} />}
            </>
          )}
        </>
      )}

      {/* QUICK EDIT VOLUNTEER DATA MODAL */}
      {editingVolunteerTarget && (
        <AdminEditVolunteerModal
          volunteer={editingVolunteerTarget.volunteer}
          allMatchingBookings={editingVolunteerTarget.allMatching}
          activeEvent={activeEvent}
          oldVolunteerKey={editingVolunteerTarget.oldVolunteerKey}
          onClose={() => setEditingVolunteerTarget(null)}
        />
      )}

      {/* MODALS */}
      {showSheetModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 border border-slate-200">
            <h3 className="text-xl font-bold text-slate-900 mb-2">Importer fra Google Sheets</h3>
            <p className="text-sm text-slate-500 mb-4">
              Indsæt linket til dit Google Sheet her. Husk at arket skal være gemt som Google Sheets (ikke Excel-fil).
            </p>
            <input
              type="text"
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={sheetUrlInput}
              onChange={(e) => setSheetUrlInput(e.target.value)}
              className="w-full border-slate-300 border rounded-xl px-4 py-3 mb-4 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            />
            {sheetImportError && (
              <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4 font-medium border border-red-200">
                {sheetImportError}
              </div>
            )}
            {sheetImportSuccess && (
              <div className="bg-green-50 text-green-700 text-sm p-3 rounded-lg mb-4 font-medium border border-green-200 flex items-center gap-2">
                <Check className="w-4 h-4" /> {sheetImportSuccess}
              </div>
            )}
            <div className="flex justify-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => setShowSheetModal(false)}
                className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                disabled={isGoogleAuthLoading}
              >
                Annuller
              </button>
              <button
                type="button"
                onClick={executeGoogleSheetImport}
                disabled={isGoogleAuthLoading || !sheetUrlInput.trim()}
                className="px-5 py-2 bg-blue-800 text-white font-bold rounded-xl hover:bg-blue-900 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isGoogleAuthLoading ? 'Henter...' : 'Importer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {dayToDelete &&
        (() => {
          const dayShiftsCount = shifts.filter((s) => s.dayId === dayToDelete.id).length;
          const formattedDate = formatDanishDate(dayToDelete.date, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
          return (
            <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200">
                <h3 className="text-xl font-bold text-slate-900 mb-2">Slet dato</h3>
                <p className="text-sm text-slate-600 mb-3">
                  Er du sikker på, at du vil slette <span className="font-bold text-slate-900 capitalize">{formattedDate}</span>?
                </p>
                {dayShiftsCount > 0 && (
                  <div className="bg-amber-50 text-amber-800 text-sm p-3 rounded-lg mb-4 border border-amber-200">
                    Bemærk: Denne dato indeholder {dayShiftsCount} {dayShiftsCount === 1 ? 'vagt' : 'vagter'}, som også vil blive slettet.
                  </div>
                )}
                {modalActionError && (
                  <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4 font-medium border border-red-200">
                    {modalActionError}
                  </div>
                )}
                <div className="flex justify-end gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => setDayToDelete(null)}
                    className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl cursor-pointer"
                    disabled={modalActionLoading}
                  >
                    Annuller
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteDay}
                    disabled={modalActionLoading}
                    className="px-5 py-2 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    {modalActionLoading ? 'Sletter...' : 'Slet dato'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {eventToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200">
            <h3 className="text-xl font-bold text-slate-900 mb-2">Slet arrangement</h3>
            <p className="text-sm text-slate-600 mb-4">
              Er du sikker på, at du vil slette <span className="font-bold text-slate-900">{eventToDelete.name}</span> og alt dets indhold (dage, vagter og opgaver)?
            </p>
            {modalActionError && (
              <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4 font-medium border border-red-200">
                {modalActionError}
              </div>
            )}
            <div className="flex justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setEventToDelete(null)}
                className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl cursor-pointer"
                disabled={modalActionLoading}
              >
                Annuller
              </button>
              <button
                type="button"
                onClick={confirmDeleteEvent}
                disabled={modalActionLoading}
                className="px-5 py-2 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {modalActionLoading ? 'Sletter...' : 'Slet arrangement'}
              </button>
            </div>
          </div>
        </div>
      )}

      {eventToRename && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form onSubmit={confirmRenameEvent} className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200">
            <h3 className="text-xl font-bold text-slate-900 mb-2">Omdøb arrangement</h3>
            <p className="text-sm text-slate-500 mb-4">Indtast nyt navn for arrangementet:</p>
            <input
              type="text"
              value={modalInputValue}
              onChange={(e) => setModalInputValue(e.target.value)}
              className="w-full border-slate-300 border rounded-xl px-4 py-2.5 mb-4 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              autoFocus
              required
            />
            {modalActionError && (
              <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4 font-medium border border-red-200">
                {modalActionError}
              </div>
            )}
            <div className="flex justify-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => setEventToRename(null)}
                className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl cursor-pointer"
                disabled={modalActionLoading}
              >
                Annuller
              </button>
              <button
                type="submit"
                disabled={modalActionLoading || !modalInputValue.trim()}
                className="px-5 py-2 bg-blue-800 text-white font-bold rounded-xl hover:bg-blue-900 disabled:opacity-50 cursor-pointer"
              >
                {modalActionLoading ? 'Gemmer...' : 'Gem navn'}
              </button>
            </div>
          </form>
        </div>
      )}

      {eventToCopy && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form onSubmit={confirmCopyEvent} className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200">
            <h3 className="text-xl font-bold text-slate-900 mb-2">Kopiér arrangement</h3>
            <p className="text-sm text-slate-500 mb-4">
              Kopierer <span className="font-semibold text-slate-800">{eventToCopy.name}</span> (dage, vagter og opgaver uden tilmeldte).
            </p>
            <input
              type="text"
              value={modalInputValue}
              onChange={(e) => setModalInputValue(e.target.value)}
              className="w-full border-slate-300 border rounded-xl px-4 py-2.5 mb-4 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              autoFocus
              required
            />
            {modalActionError && (
              <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4 font-medium border border-red-200">
                {modalActionError}
              </div>
            )}
            <div className="flex justify-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => setEventToCopy(null)}
                className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl cursor-pointer"
                disabled={modalActionLoading}
              >
                Annuller
              </button>
              <button
                type="submit"
                disabled={modalActionLoading || !modalInputValue.trim()}
                className="px-5 py-2 bg-blue-800 text-white font-bold rounded-xl hover:bg-blue-900 disabled:opacity-50 cursor-pointer"
              >
                {modalActionLoading ? 'Kopierer...' : 'Opret kopi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function AdminCreateTask({ shift, allShifts }: { shift: Shift; allShifts: Shift[] }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [maxHelpers, setMaxHelpers] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCopyOpen, setIsCopyOpen] = useState(false);
  const [copySourceShiftId, setCopySourceShiftId] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    await addDoc(collection(db, 'tasks'), {
      shiftId: shift.id,
      title: title.trim(),
      description,
      startTime,
      endTime,
      maxHelpers: maxHelpers ? parseInt(maxHelpers, 10) : null,
      assignedTo: null,
      assignees: [],
      volunteerDetails: {},
      comments: [],
      status: 'ledig',
    });

    setTitle('');
    setDescription('');
    setStartTime('');
    setEndTime('');
    setMaxHelpers('');
    setIsFormOpen(false);
  };

  const handleCopyTasks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copySourceShiftId) return;

    const { getDocs, query, where } = await import('firebase/firestore');
    const q = query(collection(db, 'tasks'), where('shiftId', '==', copySourceShiftId));
    const snapshot = await getDocs(q);

    await Promise.all(
      snapshot.docs
        .filter((d) => !d.data().isDirectBooking)
        .map((docSnap) => {
          const data = docSnap.data();
          return addDoc(collection(db, 'tasks'), {
            shiftId: shift.id,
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
        })
    );

    setIsCopyOpen(false);
    setCopySourceShiftId('');
  };

  if (!isFormOpen && !isCopyOpen) {
    return (
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs text-blue-800 font-semibold py-2.5 border border-dashed border-blue-300 bg-white rounded-xl hover:bg-blue-50 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Tilføj specifik arbejdsopgave
        </button>
        <button
          type="button"
          onClick={() => setIsCopyOpen(true)}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs text-slate-600 font-semibold py-2.5 border border-dashed border-slate-300 bg-white rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
        >
          Kopiér opgaver fra anden vagt
        </button>
      </div>
    );
  }

  if (isCopyOpen) {
    return (
      <form onSubmit={handleCopyTasks} className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
        <h5 className="font-bold text-sm text-slate-900">Kopiér arbejdsopgaver</h5>
        <select
          value={copySourceShiftId}
          onChange={(e) => setCopySourceShiftId(e.target.value)}
          className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
          required
        >
          <option value="">-- Vælg kilde-vagt --</option>
          {allShifts
            .filter((s) => s.id !== shift.id)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.startTime}–{s.endTime})
              </option>
            ))}
        </select>
        <div className="flex justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={() => setIsCopyOpen(false)}
            className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Annuller
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 bg-slate-900 text-white font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            Kopiér opgaver
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleCreate} className="bg-white p-4 rounded-xl border border-blue-200 space-y-3">
      <h5 className="font-bold text-sm text-slate-900">Ny arbejdsopgave</h5>
      <input
        type="text"
        placeholder="Opgavens titel (f.eks. Grill, Kasse 1, Opfyldning)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
        required
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <input
          type="time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
          title="Starttidspunkt (valgfri)"
        />
        <input
          type="time"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
          title="Sluttidspunkt (valgfri)"
        />
        <input
          type="number"
          min="1"
          placeholder="Max pers. (valgfri)"
          value={maxHelpers}
          onChange={(e) => setMaxHelpers(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none col-span-2 sm:col-span-1"
        />
      </div>
      <textarea
        placeholder="Beskrivelse (valgfri)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={2}
        className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none resize-none"
      />
      <div className="flex justify-end gap-2 text-xs">
        <button
          type="button"
          onClick={() => setIsFormOpen(false)}
          className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
        >
          Annuller
        </button>
        <button
          type="submit"
          className="px-4 py-1.5 bg-blue-800 text-white font-semibold rounded-lg hover:bg-blue-900 cursor-pointer"
        >
          Opret opgave
        </button>
      </div>
    </form>
  );
}

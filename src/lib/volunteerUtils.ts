import { AgeGroup, Day, Event, Shift, Task, TshirtSize, VolunteerContact } from '../types';

export const ADMIN_CONFIG_DOC_ID = 'fcs-system-admin-config';

export interface ResolvedVolunteer extends VolunteerContact {
  taskId: string;
  taskTitle: string;
  shiftId: string;
  shiftName?: string;
  shiftStartTime?: string;
  shiftEndTime?: string;
  dayId?: string;
  dayDate?: string;
  eventId?: string;
  eventName?: string;
}

export interface ShiftCapacityStats {
  totalAssigned: number;
  adultCount: number;
  youthCount: number;
  checkedInCount: number;
  waitlistCount: number;
  swapCount: number;
  maxHelpers: number | null;
  maxYouth: number | null;
  spotsLeft: number | null;
  youthSpotsLeft: number | null;
  isFull: boolean;
  isYouthFull: boolean;
}

export const TSHIRT_SIZES: TshirtSize[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export function isRealEvent(event: Event): boolean {
  return event.id !== ADMIN_CONFIG_DOC_ID && !event.isSystemConfig;
}

export function cleanPhoneNumber(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/[^0-9+]/g, '');
}

export function cleanSnapchatHandle(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/^@+/, '').replace(/\s+/g, '');
}

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseLegacyDescription(description: string, taskTitle: string): Partial<VolunteerContact> {
  const desc = description || '';
  const phoneMatch = desc.match(/Tlf:\s*([^\n]+)/i);
  const emailMatch = desc.match(/Email:\s*([^\n]+)/i);
  const snapMatch = desc.match(/Snapchat:\s*([^\n]+)/i);
  const teamMatch = desc.match(/Årgang:\s*([^\n]+)/i);
  const ageMatch = desc.match(/Alder:\s*([^\n]+)/i);
  const tshirtMatch = desc.match(/T-shirt:\s*([^\n]+)/i);
  const emergencyMatch = desc.match(/Nødkontakt:\s*([^\n]+)/i);
  const infoMatch = desc.match(/Info:\s*([^\n]+)/i);

  const ageStr = ageMatch ? ageMatch[1].trim() : '';
  const parsedAge = parseInt(ageStr, 10);
  const titleLower = (taskTitle || '').toLowerCase();

  let ageGroup: AgeGroup = 'voksen';
  if (
    (!isNaN(parsedAge) && parsedAge >= 10 && parsedAge <= 17) ||
    ageStr.toLowerCase().includes('ung') ||
    titleLower.startsWith('ung') ||
    titleLower.includes('(ung)')
  ) {
    ageGroup = 'ung';
  }

  let emergencyContactName: string | undefined;
  let emergencyContactPhone: string | undefined;
  if (emergencyMatch) {
    const rawEm = emergencyMatch[1].trim();
    const parenMatch = rawEm.match(/^(.+?)\s*\(([^)]+)\)$/);
    if (parenMatch) {
      emergencyContactName = parenMatch[1].trim();
      emergencyContactPhone = parenMatch[2].trim();
    } else {
      emergencyContactPhone = rawEm;
    }
  }

  const rawSize = tshirtMatch ? tshirtMatch[1].trim().toUpperCase() : '';
  const tshirtSize = (TSHIRT_SIZES.includes(rawSize as TshirtSize) ? rawSize : '') as TshirtSize;

  return {
    ageGroup,
    age: ageStr || undefined,
    phone: phoneMatch ? phoneMatch[1].trim() : undefined,
    email: emailMatch ? emailMatch[1].trim() : undefined,
    snapchat: snapMatch ? cleanSnapchatHandle(snapMatch[1]) : undefined,
    team: teamMatch ? teamMatch[1].trim() : undefined,
    tshirtSize: tshirtSize || undefined,
    emergencyContactName,
    emergencyContactPhone,
    note: infoMatch ? infoMatch[1].trim() : undefined,
  };
}

export function getPublicTaskDescription(description?: string): string {
  if (!description) return '';
  // Strip private volunteer PII lines when shown to non-admins
  const cleaned = description
    .split('\n')
    .filter((line) => !/^(Tlf|Email|Snapchat|Alder|Årgang|T-shirt|Nødkontakt|Info):/i.test(line.trim()))
    .join('\n')
    .trim();
  return cleaned;
}

export function formatContactDescription(contact: VolunteerContact): string {
  const parts: string[] = [];
  if (contact.team) parts.push(`Årgang: ${contact.team}`);
  if (contact.phone) parts.push(`Tlf: ${contact.phone}`);
  if (contact.email) parts.push(`Email: ${contact.email}`);
  if (contact.snapchat) parts.push(`Snapchat: ${cleanSnapchatHandle(contact.snapchat)}`);
  parts.push(
    `Alder: ${
      contact.age
        ? `${contact.age} år (${contact.ageGroup === 'ung' ? 'Ung' : 'Voksen'})`
        : contact.ageGroup === 'ung'
          ? 'Ung (13-17 år)'
          : 'Voksen (18+)'
    }`
  );
  if (contact.tshirtSize) parts.push(`T-shirt: ${contact.tshirtSize}`);
  if (contact.emergencyContactName || contact.emergencyContactPhone) {
    const label = [
      contact.emergencyContactName,
      contact.emergencyContactPhone ? `(${contact.emergencyContactPhone})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    parts.push(`Nødkontakt: ${label}`);
  }
  if (contact.note) parts.push(`Info: ${contact.note}`);
  return parts.join('\n');
}

export function extractTaskVolunteers(
  task: Task,
  shift?: Shift,
  day?: Day,
  event?: Event
): ResolvedVolunteer[] {
  const names =
    task.assignees && task.assignees.length > 0
      ? task.assignees
      : task.assignedTo
        ? [task.assignedTo]
        : [];

  if (names.length === 0) return [];

  const legacy = parseLegacyDescription(task.description || '', task.title);

  return names.map((name) => {
    const structured = task.volunteerDetails?.[name];
    const ageGroup: AgeGroup = structured?.ageGroup || legacy.ageGroup || 'voksen';

    return {
      userId: structured?.userId,
      name,
      ageGroup,
      age: structured?.age || legacy.age,
      phone: structured?.phone || legacy.phone,
      email: structured?.email || legacy.email,
      snapchat: cleanSnapchatHandle(structured?.snapchat || legacy.snapchat),
      team: structured?.team || legacy.team,
      tshirtSize: (structured?.tshirtSize || legacy.tshirtSize || '') as TshirtSize,
      emergencyContactName: structured?.emergencyContactName || legacy.emergencyContactName,
      emergencyContactPhone: structured?.emergencyContactPhone || legacy.emergencyContactPhone,
      note: structured?.note || legacy.note,
      checkedIn: Boolean(structured?.checkedIn),
      swapRequest: structured?.swapRequest?.active ? structured.swapRequest : undefined,
      createdAt: structured?.createdAt,
      taskId: task.id,
      taskTitle: task.title,
      shiftId: task.shiftId,
      shiftName: shift?.name,
      shiftStartTime: shift?.startTime,
      shiftEndTime: shift?.endTime,
      dayId: day?.id || shift?.dayId,
      dayDate: day?.date,
      eventId: event?.id || day?.eventId,
      eventName: event?.name,
    };
  });
}

export function getShiftCapacityStats(shift: Shift, shiftTasks: Task[]): ShiftCapacityStats {
  const volunteers = shiftTasks.flatMap((t) => extractTaskVolunteers(t, shift));
  const totalAssigned = volunteers.length;
  const youthCount = volunteers.filter((v) => v.ageGroup === 'ung').length;
  const adultCount = totalAssigned - youthCount;
  const checkedInCount = volunteers.filter((v) => v.checkedIn).length;
  const swapCount = volunteers.filter((v) => v.swapRequest?.active).length;
  const waitlistCount = shift.waitlist?.length || 0;

  let maxHelpers: number | null = shift.maxHelpers ?? null;
  if (maxHelpers == null && shiftTasks.length > 0) {
    const allTasksBounded = shiftTasks.every((t) => t.maxHelpers != null);
    if (allTasksBounded) {
      maxHelpers = shiftTasks.reduce((sum, t) => sum + (t.maxHelpers || 0), 0);
    }
  }

  const maxYouth: number | null = shift.maxYouth ?? null;
  const spotsLeft = maxHelpers != null ? Math.max(0, maxHelpers - totalAssigned) : null;
  const youthSpotsLeft = maxYouth != null ? Math.max(0, maxYouth - youthCount) : null;
  const isFull = maxHelpers != null && totalAssigned >= maxHelpers;
  const isYouthFull = isFull || (maxYouth != null && youthCount >= maxYouth);

  return {
    totalAssigned,
    adultCount,
    youthCount,
    checkedInCount,
    waitlistCount,
    swapCount,
    maxHelpers,
    maxYouth,
    spotsLeft,
    youthSpotsLeft,
    isFull,
    isYouthFull,
  };
}

export function getShiftStartDateTime(dateStr?: string, startTime?: string): Date | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const [hStr = '08', mStr = '00'] = (startTime || '08:00').replace('.', ':').split(':');
  const hours = parseInt(hStr, 10);
  const minutes = parseInt(mStr, 10);
  return new Date(parts[0], parts[1] - 1, parts[2], isNaN(hours) ? 8 : hours, isNaN(minutes) ? 0 : minutes);
}

export function getHoursUntilShift(dateStr?: string, startTime?: string): number | null {
  const dt = getShiftStartDateTime(dateStr, startTime);
  if (!dt) return null;
  return (dt.getTime() - Date.now()) / (1000 * 60 * 60);
}

export function formatDanishDate(dateStr: string, opts?: Intl.DateTimeFormatOptions): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  const dateObj =
    parts.length === 3 && !parts.some(isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(dateStr);
  return dateObj.toLocaleDateString('da-DK', opts || { weekday: 'short', day: 'numeric', month: 'short' });
}

export interface TshirtVolunteerInput {
  name?: string;
  phone?: string;
  email?: string;
  userId?: string;
  tshirtSize?: TshirtSize;
}

export function getTshirtSummary(volunteers: TshirtVolunteerInput[]): Record<string, number> {
  const counts: Record<string, number> = {};
  TSHIRT_SIZES.forEach((s) => {
    if (s) counts[s] = 0;
  });

  // Deduplicate by unique volunteer: each volunteer receives only 1 T-shirt regardless of shift count
  const personTshirt = new Map<string, TshirtSize>();
  const nameToKey = new Map<string, string>();
  const uidToKey = new Map<string, string>();

  const ordered = [...volunteers].sort((a, b) => {
    const scoreA =
      (cleanPhoneNumber(a.phone).length >= 8 ? 4 : 0) +
      (a.email?.includes('@') ? 2 : 0) +
      (a.userId ? 1 : 0);
    const scoreB =
      (cleanPhoneNumber(b.phone).length >= 8 ? 4 : 0) +
      (b.email?.includes('@') ? 2 : 0) +
      (b.userId ? 1 : 0);
    return scoreB - scoreA;
  });

  ordered.forEach((v, idx) => {
    const normName = (v.name || '').trim().toLowerCase();
    let key =
      v.name || v.phone || v.email
        ? getVolunteerTicketKey({ name: v.name || '', phone: v.phone, email: v.email })
        : `anon_${idx}`;

    if (v.userId && uidToKey.has(v.userId)) {
      key = uidToKey.get(v.userId)!;
    } else if (key.startsWith('name_') && normName && nameToKey.has(normName)) {
      key = nameToKey.get(normName)!;
    } else {
      if (v.userId && !uidToKey.has(v.userId)) {
        uidToKey.set(v.userId, key);
      }
      if (!key.startsWith('name_') && normName && !nameToKey.has(normName)) {
        nameToKey.set(normName, key);
      }
    }

    const existingSize = personTshirt.get(key);
    if (!existingSize && v.tshirtSize && counts[v.tshirtSize] !== undefined) {
      personTshirt.set(key, v.tshirtSize);
    }
  });

  personTshirt.forEach((size) => {
    if (size && counts[size] !== undefined) {
      counts[size]++;
    }
  });

  return counts;
}

export function downloadShiftIcs(params: {
  eventName: string;
  shiftName: string;
  date: string; // yyyy-mm-dd
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  taskTitle?: string;
  meetingPoint?: string;
  coordinatorPhone?: string;
}) {
  const cleanDate = params.date.replace(/-/g, '');
  const formatTime = (t: string) => {
    const [h = '08', m = '00'] = t.replace('.', ':').split(':');
    return `${h.padStart(2, '0')}${m.padStart(2, '0')}00`;
  };
  const dtStart = `${cleanDate}T${formatTime(params.startTime)}`;
  const dtEnd = `${cleanDate}T${formatTime(params.endTime)}`;
  const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const summary = `FC Skanderborg Madbod: ${params.shiftName}`;
  const description = [
    `Arrangement: ${params.eventName}`,
    params.taskTitle ? `Opgave: ${params.taskTitle}` : '',
    `Tidspunkt: ${params.startTime} - ${params.endTime} (mød gerne 10 min. før)`,
    params.meetingPoint ? `Mødested: ${params.meetingPoint}` : '',
    params.coordinatorPhone ? `Vagtleder tlf.: ${params.coordinatorPhone}` : '',
  ]
    .filter(Boolean)
    .join('\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FC Skanderborg//Madbod Vagtplan//DA',
    'BEGIN:VEVENT',
    `UID:${cleanDate}-${params.shiftName.replace(/\s+/g, '')}-${Date.now()}@fcskanderborg`,
    `DTSTAMP:${now}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `LOCATION:${params.meetingPoint || 'FC Skanderborg Madbod'}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Påmindelse: Du har madbodsvagt i morgen hos FC Skanderborg!',
    'TRIGGER:-PT24H',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Din madbodsvagt hos FC Skanderborg starter om 2 timer.',
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fcs-vagt-${params.date}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface VolunteerTicketShiftRef {
  shiftId: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  dayId: string;
  dayDate: string;
  taskTitle: string;
  checkedIn: boolean;
}

export interface VolunteerTicketSummary {
  volunteerKey: string;
  name: string;
  phone: string;
  email: string;
  team: string;
  ageGroup: AgeGroup;
  shiftCount: number;
  earnedTickets: number; // 2 shifts = 1, 4 shifts = 2, 6+ shifts = 3
  handedOutCount: number;
  remainingTickets: number;
  handedOutAt?: string;
  handedOutBy?: string;
  handedOutShiftId?: string;
  shifts: VolunteerTicketShiftRef[];
}

export function calculateEarnedSundayTickets(shiftCount: number): number {
  if (shiftCount < 2) return 0;
  return Math.min(3, Math.floor(shiftCount / 2));
}

export function getVolunteerTicketKey(v: { name: string; phone?: string; email?: string }): string {
  const digits = cleanPhoneNumber(v.phone);
  if (digits.length >= 8) {
    return `tel_${digits.slice(-8)}`;
  }
  const cleanEmail = (v.email || '').trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes('@')) {
    return `mail_${cleanEmail.replace(/[^a-z0-9]/g, '_')}`;
  }
  const cleanName = (v.name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9æøå_]/g, '');
  return `name_${cleanName || 'ukendt'}`;
}

export function buildVolunteerTicketSummaries(
  volunteers: ResolvedVolunteer[],
  event?: Event
): VolunteerTicketSummary[] {
  const handouts = event?.ticketHandouts || {};
  const byKey = new Map<
    string,
    {
      volunteerKey: string;
      name: string;
      phone: string;
      email: string;
      team: string;
      ageGroup: AgeGroup;
      shiftMap: Map<string, VolunteerTicketShiftRef>;
    }
  >();

  // Secondary name index so entries missing phone/email merge with same volunteer name if unambiguous
  const nameToKey = new Map<string, string>();

  // Pass 1: register volunteers that have phone or email first
  const ordered = [...volunteers].sort((a, b) => {
    const scoreA = (cleanPhoneNumber(a.phone).length >= 8 ? 2 : 0) + (a.email?.includes('@') ? 1 : 0);
    const scoreB = (cleanPhoneNumber(b.phone).length >= 8 ? 2 : 0) + (b.email?.includes('@') ? 1 : 0);
    return scoreB - scoreA;
  });

  ordered.forEach((v) => {
    const normName = v.name.trim().toLowerCase();
    let key = getVolunteerTicketKey(v);
    if (key.startsWith('name_') && normName && nameToKey.has(normName)) {
      key = nameToKey.get(normName)!;
    } else if (!key.startsWith('name_') && normName && !nameToKey.has(normName)) {
      nameToKey.set(normName, key);
    }

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        volunteerKey: key,
        name: v.name.trim(),
        phone: v.phone || '',
        email: v.email || '',
        team: v.team || '',
        ageGroup: v.ageGroup || 'voksen',
        shiftMap: new Map(),
      };
      byKey.set(key, entry);
    } else {
      if (!entry.phone && v.phone) entry.phone = v.phone;
      if (!entry.email && v.email) entry.email = v.email;
      if (!entry.team && v.team) entry.team = v.team;
    }

    // Count unique shiftIds so two tasks on the same shift count as 1 shift
    if (!entry.shiftMap.has(v.shiftId)) {
      entry.shiftMap.set(v.shiftId, {
        shiftId: v.shiftId,
        shiftName: v.shiftName || 'Vagt',
        startTime: v.shiftStartTime || '',
        endTime: v.shiftEndTime || '',
        dayId: v.dayId || '',
        dayDate: v.dayDate || '',
        taskTitle: v.taskTitle || '',
        checkedIn: Boolean(v.checkedIn),
      });
    } else if (v.checkedIn) {
      const existingShift = entry.shiftMap.get(v.shiftId)!;
      existingShift.checkedIn = true;
    }
  });

  const summaries: VolunteerTicketSummary[] = [];
  byKey.forEach((entry) => {
    const shiftRefs = Array.from(entry.shiftMap.values()).sort((a, b) => {
      const d = (a.dayDate || '').localeCompare(b.dayDate || '');
      if (d !== 0) return d;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
    const shiftCount = shiftRefs.length;
    const earnedTickets = calculateEarnedSundayTickets(shiftCount);
    const handout = handouts[entry.volunteerKey];
    const handedOutCount = Math.max(0, handout?.handedOutCount || 0);
    const remainingTickets = Math.max(0, earnedTickets - handedOutCount);

    summaries.push({
      volunteerKey: entry.volunteerKey,
      name: entry.name,
      phone: entry.phone,
      email: entry.email,
      team: entry.team,
      ageGroup: entry.ageGroup,
      shiftCount,
      earnedTickets,
      handedOutCount,
      remainingTickets,
      handedOutAt: handout?.handedOutAt,
      handedOutBy: handout?.handedOutBy,
      handedOutShiftId: handout?.handedOutShiftId,
      shifts: shiftRefs,
    });
  });

  summaries.sort((a, b) => {
    if (b.remainingTickets !== a.remainingTickets) return b.remainingTickets - a.remainingTickets;
    if (b.earnedTickets !== a.earnedTickets) return b.earnedTickets - a.earnedTickets;
    if (b.shiftCount !== a.shiftCount) return b.shiftCount - a.shiftCount;
    return a.name.localeCompare(b.name, 'da-DK');
  });

  return summaries;
}

export interface VolunteerProfile {
  volunteerKey: string;
  userId?: string;
  name: string;
  ageGroup: AgeGroup;
  age: string;
  phone: string;
  email: string;
  snapchat: string;
  team: string;
  tshirtSize: TshirtSize; // Max 1 T-shirt per unique volunteer
  emergencyContactName: string;
  emergencyContactPhone: string;
  note: string;
  bookings: ResolvedVolunteer[];
  uniqueShiftCount: number;
  checkedInCount: number;
  swapCount: number;
  earnedTickets: number;
  handedOutCount: number;
  remainingTickets: number;
  handedOutAt?: string;
  handedOutBy?: string;
}

export function buildVolunteerProfiles(
  volunteers: ResolvedVolunteer[],
  event?: Event
): VolunteerProfile[] {
  const handouts = event?.ticketHandouts || {};
  const byKey = new Map<
    string,
    {
      volunteerKey: string;
      userId?: string;
      name: string;
      ageGroup: AgeGroup;
      age: string;
      phone: string;
      email: string;
      snapchat: string;
      team: string;
      tshirtSize: TshirtSize;
      emergencyContactName: string;
      emergencyContactPhone: string;
      note: string;
      bookings: ResolvedVolunteer[];
      shiftIds: Set<string>;
    }
  >();

  const nameToKey = new Map<string, string>();
  const uidToKey = new Map<string, string>();

  const ordered = [...volunteers].sort((a, b) => {
    const scoreA =
      (cleanPhoneNumber(a.phone).length >= 8 ? 4 : 0) +
      (a.email?.includes('@') ? 2 : 0) +
      (a.userId ? 1 : 0);
    const scoreB =
      (cleanPhoneNumber(b.phone).length >= 8 ? 4 : 0) +
      (b.email?.includes('@') ? 2 : 0) +
      (b.userId ? 1 : 0);
    return scoreB - scoreA;
  });

  ordered.forEach((v) => {
    const normName = v.name.trim().toLowerCase();
    let key = getVolunteerTicketKey(v);

    if (v.userId && uidToKey.has(v.userId)) {
      key = uidToKey.get(v.userId)!;
    } else if (key.startsWith('name_') && normName && nameToKey.has(normName)) {
      key = nameToKey.get(normName)!;
    } else {
      if (v.userId && !uidToKey.has(v.userId)) {
        uidToKey.set(v.userId, key);
      }
      if (!key.startsWith('name_') && normName && !nameToKey.has(normName)) {
        nameToKey.set(normName, key);
      }
    }

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        volunteerKey: key,
        userId: v.userId,
        name: v.name.trim(),
        ageGroup: v.ageGroup || 'voksen',
        age: v.age || '',
        phone: v.phone || '',
        email: v.email || '',
        snapchat: v.snapchat || '',
        team: v.team || '',
        tshirtSize: (v.tshirtSize || '') as TshirtSize,
        emergencyContactName: v.emergencyContactName || '',
        emergencyContactPhone: v.emergencyContactPhone || '',
        note: v.note || '',
        bookings: [],
        shiftIds: new Set(),
      };
      byKey.set(key, entry);
    } else {
      if (!entry.userId && v.userId) entry.userId = v.userId;
      if (!entry.age && v.age) entry.age = v.age;
      if (v.ageGroup === 'ung' && entry.ageGroup !== 'ung') entry.ageGroup = 'ung';
      if (!entry.phone && v.phone) entry.phone = v.phone;
      if (!entry.email && v.email) entry.email = v.email;
      if (!entry.snapchat && v.snapchat) entry.snapchat = v.snapchat;
      if (!entry.team && v.team) entry.team = v.team;
      if (!entry.tshirtSize && v.tshirtSize) entry.tshirtSize = v.tshirtSize;
      if (!entry.emergencyContactName && v.emergencyContactName) {
        entry.emergencyContactName = v.emergencyContactName;
      }
      if (!entry.emergencyContactPhone && v.emergencyContactPhone) {
        entry.emergencyContactPhone = v.emergencyContactPhone;
      }
      if (!entry.note && v.note) entry.note = v.note;
    }

    entry.bookings.push(v);
    entry.shiftIds.add(v.shiftId);
  });

  const profiles: VolunteerProfile[] = [];
  byKey.forEach((entry) => {
    entry.bookings.sort((a, b) => {
      const d = (a.dayDate || '').localeCompare(b.dayDate || '');
      if (d !== 0) return d;
      return (a.shiftStartTime || '').localeCompare(b.shiftStartTime || '');
    });

    const uniqueShiftCount = entry.shiftIds.size;
    const checkedInCount = entry.bookings.filter((b) => b.checkedIn).length;
    const swapCount = entry.bookings.filter((b) => b.swapRequest?.active).length;
    const earnedTickets = calculateEarnedSundayTickets(uniqueShiftCount);
    const handout = handouts[entry.volunteerKey];
    const handedOutCount = Math.max(0, handout?.handedOutCount || 0);
    const remainingTickets = Math.max(0, earnedTickets - handedOutCount);

    profiles.push({
      volunteerKey: entry.volunteerKey,
      userId: entry.userId,
      name: entry.name,
      ageGroup: entry.ageGroup,
      age: entry.age,
      phone: entry.phone,
      email: entry.email,
      snapchat: entry.snapchat,
      team: entry.team,
      tshirtSize: entry.tshirtSize,
      emergencyContactName: entry.emergencyContactName,
      emergencyContactPhone: entry.emergencyContactPhone,
      note: entry.note,
      bookings: entry.bookings,
      uniqueShiftCount,
      checkedInCount,
      swapCount,
      earnedTickets,
      handedOutCount,
      remainingTickets,
      handedOutAt: handout?.handedOutAt,
      handedOutBy: handout?.handedOutBy,
    });
  });

  profiles.sort((a, b) => a.name.localeCompare(b.name, 'da-DK'));
  return profiles;
}

export function findVolunteerProfileKey(
  v: { userId?: string; name: string; phone?: string; email?: string },
  profiles: VolunteerProfile[]
): string | null {
  if (v.userId) {
    const byUid = profiles.find((p) => p.userId === v.userId);
    if (byUid) return byUid.volunteerKey;
  }
  const directKey = getVolunteerTicketKey(v);
  const byKey = profiles.find((p) => p.volunteerKey === directKey);
  if (byKey) return byKey.volunteerKey;

  const normName = v.name.trim().toLowerCase();
  if (normName) {
    const byName = profiles.find((p) => p.name.trim().toLowerCase() === normName);
    if (byName) return byName.volunteerKey;
  }
  return null;
}



import React, { useMemo, useState, useEffect } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  Mail,
  MessageSquare,
  Ghost,
  Copy,
  Check,
  ExternalLink,
  Users,
  AlertCircle,
  Send,
  Bell,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Day, Event, Shift } from '../types';
import {
  ResolvedVolunteer,
  cleanPhoneNumber,
  cleanSnapchatHandle,
  formatDanishDate,
  getHoursUntilShift,
  isSafeHttpUrl,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';

export type MessageScope = 'all' | 'day' | 'shift';
export type MessageChannel = 'email' | 'sms' | 'snapchat';
export type AgeFilter = 'all' | 'voksen' | 'ung';

interface MessagingCenterProps {
  event: Event | undefined;
  days: Day[];
  shifts: Shift[];
  volunteers: ResolvedVolunteer[];
  initialScope?: MessageScope;
  initialDayId?: string;
  initialShiftId?: string;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function MessagingCenter({
  event,
  days,
  shifts,
  volunteers,
  initialScope = 'all',
  initialDayId = '',
  initialShiftId = '',
}: MessagingCenterProps) {
  const { currentAdmin, logAdminAction } = useAdminAuth();

  const [scope, setScope] = useState<MessageScope>(initialScope);
  const [selectedDayId, setSelectedDayId] = useState<string>(initialDayId || days[0]?.id || '');
  const [selectedShiftId, setSelectedShiftId] = useState<string>(initialShiftId || shifts[0]?.id || '');
  const [ageFilter, setAgeFilter] = useState<AgeFilter>('all');
  const [channel, setChannel] = useState<MessageChannel>('sms');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Event-level reminder & Snapchat settings
  const [snapGroupUrl, setSnapGroupUrl] = useState(event?.snapchatGroupUrl || '');
  const [meetingPoint, setMeetingPoint] = useState(event?.meetingPoint || 'FC Skanderborg Madbod');
  const [coordinatorPhone, setCoordinatorPhone] = useState(event?.coordinatorPhone || '');
  const [reminderExtraNote, setReminderExtraNote] = useState(event?.reminderExtraNote || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [savingSnapUrl, setSavingSnapUrl] = useState(false);
  const [snapUrlSaved, setSnapUrlSaved] = useState(false);
  const [markingReminderId, setMarkingReminderId] = useState<string | null>(null);

  useEffect(() => {
    setScope(initialScope);
    if (initialDayId) setSelectedDayId(initialDayId);
    if (initialShiftId) setSelectedShiftId(initialShiftId);
  }, [initialScope, initialDayId, initialShiftId]);

  useEffect(() => {
    setSnapGroupUrl(event?.snapchatGroupUrl || '');
    setMeetingPoint(event?.meetingPoint || 'FC Skanderborg Madbod');
    setCoordinatorPhone(event?.coordinatorPhone || '');
    setReminderExtraNote(event?.reminderExtraNote || '');
  }, [event?.id, event?.snapchatGroupUrl, event?.meetingPoint, event?.coordinatorPhone, event?.reminderExtraNote]);

  useEffect(() => {
    if (!selectedDayId && days.length > 0) setSelectedDayId(days[0].id);
  }, [days, selectedDayId]);

  useEffect(() => {
    if (!selectedShiftId && shifts.length > 0) setSelectedShiftId(shifts[0].id);
  }, [shifts, selectedShiftId]);

  const activeDay = days.find((d) => d.id === selectedDayId);
  const activeShift = shifts.find((s) => s.id === selectedShiftId);
  const activeShiftDay = activeShift ? days.find((d) => d.id === activeShift.dayId) : undefined;

  // Upcoming shifts within the next 72 hours (prioritizing those within 24-30 hours)
  const upcomingReminderQueue = useMemo(() => {
    return shifts
      .map((s) => {
        const d = days.find((day) => day.id === s.dayId);
        const hoursUntil = getHoursUntilShift(d?.date, s.startTime);
        const volCount = volunteers.filter((v) => v.shiftId === s.id).length;
        return { shift: s, day: d, hoursUntil, volCount };
      })
      .filter((item) => item.hoursUntil !== null && item.hoursUntil > -1 && item.hoursUntil <= 72)
      .sort((a, b) => (a.hoursUntil ?? 999) - (b.hoursUntil ?? 999));
  }, [shifts, days, volunteers]);

  const buildReminderText = (targetContext: string) => {
    const meetingLine = meetingPoint.trim() ? `Mødested: ${meetingPoint.trim()}` : 'Mødested: FC Skanderborgs madbod';
    const contactLine = coordinatorPhone.trim()
      ? `Ved sygdom, forsinkelse eller spørgsmål, kontakt vagtlederen på tlf. ${coordinatorPhone.trim()}.`
      : 'Ved sygdom eller forsinkelse, giv straks besked til vagtlederen.';
    const extraLine = reminderExtraNote.trim() ? `\n${reminderExtraNote.trim()}\n` : '';
    return `Hej frivillige!\n\nPåmindelse om din madbodsvagt til ${targetContext}.\n${meetingLine} — mød gerne op 10 minutter før vagtstart.\n${extraLine}\n${contactLine}\n(Kan du ikke alligevel, kan du også sætte din vagt til bytte under "Mine vagter" i app'en.)\n\nVi glæder os til at se dig!\nMvh. FC Skanderborg Madbod`;
  };

  const applyTemplate = (
    template: 'reminder' | 'info' | 'urgent' | 'thanks',
    overrideShift?: Shift,
    overrideDay?: Day
  ) => {
    const eventTitle = event?.name || 'FC Skanderborg Madbod';
    let targetContext = eventTitle;
    const s = overrideShift || (scope === 'shift' ? activeShift : undefined);
    const d = overrideDay || (overrideShift ? days.find((day) => day.id === overrideShift.dayId) : activeShiftDay || activeDay);

    if (s) {
      const dateTxt = d ? `${formatDanishDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })} ` : '';
      targetContext = `${s.name} (${dateTxt}kl. ${s.startTime}-${s.endTime})`;
    } else if (scope === 'day' && d) {
      targetContext = `${eventTitle} (${formatDanishDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })})`;
    }

    if (template === 'reminder') {
      setSubject(`Påmindelse (24t) om madbodsvagt – ${targetContext}`);
      setBody(buildReminderText(targetContext));
    } else if (template === 'info') {
      setSubject(`Praktisk info til vagten – ${eventTitle}`);
      setBody(
        `Hej alle frivillige til ${targetContext}!\n\nHer er lidt praktisk info før vagten:\n- Mødested: ${meetingPoint.trim() || 'FC Skanderborgs madbod'}\n- Husk praktisk tøj og gode sko\n- Der er forplejning under vagten\n\nTak fordi du giver en hånd med!\nMvh. FC Skanderborg`
      );
    } else if (template === 'urgent') {
      setSubject(`Vi mangler ekstra hænder – ${targetContext}`);
      setBody(
        `Hej alle!\n\nVi mangler stadig et par frivillige til ${targetContext}. Kender du en ven, holdkammerat eller forælder der kan give 4 timer i madboden, må du meget gerne dele vagtplanen!\n\nPå forhånd tusind tak!\nMvh. FC Skanderborg`
      );
    } else {
      setSubject(`Tusind tak for hjælpen – ${eventTitle}`);
      setBody(
        `Hej alle frivillige!\n\nEn kæmpe tak for en fantastisk indsats til ${targetContext}. Uden jeres hjælp kunne madboden slet ikke køre rundt!\n\nDe bedste hilsner\nFC Skanderborg`
      );
    }
  };

  useEffect(() => {
    if (!body && !subject) {
      applyTemplate('reminder');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePrepareShiftReminder = (shift: Shift, day?: Day) => {
    setScope('shift');
    setSelectedShiftId(shift.id);
    setAgeFilter('all');
    applyTemplate('reminder', shift, day);
  };

  const handleMarkReminderSent = async (shift: Shift, usedChannel: MessageChannel) => {
    setMarkingReminderId(shift.id);
    try {
      await updateDoc(doc(db, 'shifts', shift.id), {
        reminderSentAt: new Date().toISOString(),
        reminderSentBy: currentAdmin?.name || currentAdmin?.email || 'Admin',
        reminderChannel: usedChannel,
      });
      await logAdminAction(
        `Sendte 24t påmindelse (${usedChannel.toUpperCase()})`,
        `${shift.name} (${shift.startTime}–${shift.endTime})`
      );
    } catch (err) {
      console.error('Kunne ikke markere påmindelse:', err);
    } finally {
      setMarkingReminderId(null);
    }
  };

  const handleSaveReminderSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setSavingSettings(true);
    try {
      await updateDoc(doc(db, 'events', event.id), {
        meetingPoint: meetingPoint.trim(),
        coordinatorPhone: coordinatorPhone.trim(),
        reminderExtraNote: reminderExtraNote.trim(),
      });
      await logAdminAction('Opdaterede påmindelses-indstillinger', event.name);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } catch (err) {
      console.error('Kunne ikke gemme påmindelsesindstillinger:', err);
    } finally {
      setSavingSettings(false);
    }
  };

  const scopedVolunteers = useMemo(() => {
    return volunteers.filter((v) => {
      if (scope === 'day' && v.dayId !== selectedDayId) return false;
      if (scope === 'shift' && v.shiftId !== selectedShiftId) return false;
      if (ageFilter !== 'all' && v.ageGroup !== ageFilter) return false;
      return true;
    });
  }, [volunteers, scope, selectedDayId, selectedShiftId, ageFilter]);

  const recipientStats = useMemo(() => {
    const emailSet = new Set<string>();
    const phoneSet = new Set<string>();
    const snapMap = new Map<string, { handle: string; name: string; ageGroup: string }>();
    const missingContact: ResolvedVolunteer[] = [];

    scopedVolunteers.forEach((v) => {
      const email = v.email?.trim().toLowerCase();
      const phone = cleanPhoneNumber(v.phone);
      const snap = cleanSnapchatHandle(v.snapchat);

      if (email && email.includes('@')) emailSet.add(email);
      if (phone && phone.length >= 6) phoneSet.add(phone);
      if (snap) {
        snapMap.set(snap.toLowerCase(), { handle: snap, name: v.name, ageGroup: v.ageGroup });
      }

      if (
        (channel === 'email' && (!email || !email.includes('@'))) ||
        (channel === 'sms' && (!phone || phone.length < 6)) ||
        (channel === 'snapchat' && !snap)
      ) {
        if (!missingContact.some((m) => m.name === v.name && m.shiftId === v.shiftId)) {
          missingContact.push(v);
        }
      }
    });

    return {
      emails: Array.from(emailSet),
      phones: Array.from(phoneSet),
      snapchats: Array.from(snapMap.values()),
      missingContact,
    };
  }, [scopedVolunteers, channel]);

  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleSaveSnapchatGroup = async () => {
    if (!event) return;
    const trimmed = snapGroupUrl.trim();
    if (trimmed && !isSafeHttpUrl(trimmed)) return;
    setSavingSnapUrl(true);
    try {
      await updateDoc(doc(db, 'events', event.id), {
        snapchatGroupUrl: trimmed,
      });
      setSnapUrlSaved(true);
      setTimeout(() => setSnapUrlSaved(false), 2500);
    } catch (err) {
      console.error('Kunne ikke gemme Snapchat-link:', err);
    } finally {
      setSavingSnapUrl(false);
    }
  };

  const emailChunks = chunkArray(recipientStats.emails, 40);
  const smsChunks = chunkArray(recipientStats.phones, 20);
  const safeSnapUrl = isSafeHttpUrl(snapGroupUrl) ? snapGroupUrl.trim() : '';

  return (
    <div className="space-y-6">
      {/* 24-Hour Automated Reminder Center */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-5 h-5 text-blue-800" />
              24-timers vagtpåmindelser
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Vagter inden for de næste 72 timer vises automatisk her, så I kan sende SMS/e-mail påmindelser 24 timer før vagtstart og se hvad der allerede er sendt. (Kalenderfiler indeholder desuden automatisk 24t + 2t alarm på frivilliges egen telefon.)
            </p>
          </div>
        </div>

        {/* Standard meeting info saved per event */}
        {event && (
          <form
            onSubmit={handleSaveReminderSettings}
            className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Standard mødested</label>
              <input
                type="text"
                value={meetingPoint}
                onChange={(e) => setMeetingPoint(e.target.value)}
                placeholder="f.eks. FC Skanderborg Madbod, Indgang Nord"
                className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Vagtleder telefon (afbud/info)</label>
              <input
                type="tel"
                value={coordinatorPhone}
                onChange={(e) => setCoordinatorPhone(e.target.value)}
                placeholder="f.eks. 12 34 56 78"
                className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Ekstra standardtekst (valgfri)</label>
              <input
                type="text"
                value={reminderExtraNote}
                onChange={(e) => setReminderExtraNote(e.target.value)}
                placeholder="f.eks. Husk mørke bukser og gode sko"
                className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap h-[30px]"
            >
              {settingsSaved ? 'Indstillinger gemt!' : savingSettings ? 'Gemmer...' : 'Gem standardinfo'}
            </button>
          </form>
        )}

        {/* Upcoming 72h shifts reminder status */}
        {upcomingReminderQueue.length === 0 ? (
          <p className="text-xs text-slate-500 italic">
            Ingen kommende vagter inden for de næste 72 timer. Du kan stadig sende påmindelser til enhver vagt nedenfor.
          </p>
        ) : (
          <div className="space-y-2">
            {upcomingReminderQueue.map(({ shift, day, hoursUntil, volCount }) => {
              const isDueNow = hoursUntil !== null && hoursUntil <= 28 && !shift.reminderSentAt;
              return (
                <div
                  key={shift.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
                    shift.reminderSentAt
                      ? 'bg-green-50/50 border-green-200'
                      : isDueNow
                        ? 'bg-amber-50 border-amber-300'
                        : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                      <span>{shift.name}</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {day ? formatDanishDate(day.date) : ''} · {shift.startTime}–{shift.endTime}
                      </span>
                      <span className="text-slate-500 font-medium tabular-nums">({volCount} tilmeldte)</span>
                    </div>
                    <div className="text-slate-600 flex items-center gap-1.5 tabular-nums">
                      {shift.reminderSentAt ? (
                        <span className="text-green-700 font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Påmindelse sendt ({shift.reminderChannel?.toUpperCase() || 'OK'}) af {shift.reminderSentBy}{' '}
                          d. {new Date(shift.reminderSentAt).toLocaleString('da-DK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      ) : (
                        <span className={isDueNow ? 'text-amber-800 font-bold inline-flex items-center gap-1' : 'inline-flex items-center gap-1'}>
                          <Clock className="w-3.5 h-3.5" />
                          {hoursUntil !== null && hoursUntil <= 0
                            ? 'Vagten er i gang'
                            : `Starter om ca. ${Math.round(hoursUntil || 0)} timer${isDueNow ? ' — klar til 24t påmindelse!' : ''}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePrepareShiftReminder(shift, day)}
                      className="px-3 py-1.5 bg-blue-800 hover:bg-blue-900 text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Klargør påmindelse
                    </button>
                    {!shift.reminderSentAt && (
                      <button
                        type="button"
                        disabled={markingReminderId === shift.id}
                        onClick={() => handleMarkReminderSent(shift, channel)}
                        className="px-3 py-1.5 bg-white hover:bg-green-50 text-green-700 border border-green-300 font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {markingReminderId === shift.id ? 'Gemmer...' : 'Markér sendt'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Message Composer */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Beskedcenter</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Send beskeder via SMS, e-mail eller Snapchat til alle tilmeldte, en hel dag eller en bestemt vagt.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-600 tabular-nums">
            <Users className="w-4 h-4 text-blue-700" />
            <span className="font-semibold text-slate-900">{scopedVolunteers.length}</span>
            <span>tilmeldinger i valgt målgruppe</span>
          </div>
        </div>

        {/* Audience & Channel Selection */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-5">
          {/* 1. Målgruppe */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">1. Vælg modtagere</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'all', label: 'Alle' },
                { id: 'day', label: 'Per dag' },
                { id: 'shift', label: 'Per vagt' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scope === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {scope === 'day' && (
              <select
                value={selectedDayId}
                onChange={(e) => setSelectedDayId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                {days.length === 0 && <option value="">Ingen dage oprettet</option>}
                {days.map((d) => (
                  <option key={d.id} value={d.id}>
                    {formatDanishDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </option>
                ))}
              </select>
            )}

            {scope === 'shift' && (
              <select
                value={selectedShiftId}
                onChange={(e) => setSelectedShiftId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                {shifts.length === 0 && <option value="">Ingen vagter oprettet</option>}
                {shifts.map((s) => {
                  const d = days.find((day) => day.id === s.dayId);
                  const dateLabel = d ? formatDanishDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
                  return (
                    <option key={s.id} value={s.id}>
                      {dateLabel ? `${dateLabel} · ` : ''}
                      {s.name} ({s.startTime}-{s.endTime})
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {/* 2. Aldersfilter */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">2. Aldersgruppe</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'all', label: 'Alle' },
                { id: 'voksen', label: 'Voksne' },
                { id: 'ung', label: 'Unge (13-17)' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAgeFilter(opt.id)}
                  className={`px-2 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    ageFilter === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Tip: Brug “Unge (13-17)” når du sender via SMS eller Snapchat.
            </p>
          </div>

          {/* 3. Kanal */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">3. Vælg kanal</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setChannel('sms')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  channel === 'sms' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" /> SMS ({recipientStats.phones.length})
              </button>
              <button
                type="button"
                onClick={() => setChannel('email')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  channel === 'email' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Mail className="w-3.5 h-3.5" /> E-mail ({recipientStats.emails.length})
              </button>
              <button
                type="button"
                onClick={() => setChannel('snapchat')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  channel === 'snapchat' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Ghost className="w-3.5 h-3.5" /> Snap ({recipientStats.snapchats.length})
              </button>
            </div>
          </div>
        </div>

        {/* Message composer */}
        <div className="mt-6 pt-6 border-t border-slate-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-800">Beskedindhold</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-1">Skabeloner:</span>
              <button
                type="button"
                onClick={() => applyTemplate('reminder')}
                className="text-xs font-medium px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Påmindelse (24t)
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('info')}
                className="text-xs font-medium px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Praktisk info
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('urgent')}
                className="text-xs font-medium px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Mangler hjælp
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('thanks')}
                className="text-xs font-medium px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tak for hjælpen
              </button>
            </div>
          </div>

          {channel === 'email' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Emnefelt</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Emne på e-mail..."
                className="w-full border border-slate-300 rounded-lg px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Beskedtekst</label>
            <textarea
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Skriv din besked til de frivillige..."
              className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>

          {/* Channel action panels */}
          {channel === 'sms' && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                    SMS til {recipientStats.phones.length} unikke mobilnumre
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ved over 20 modtagere opdeles udsendelsen i grupper, så mobilens SMS-app kan følge med.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={recipientStats.phones.length === 0}
                    onClick={() => copyToClipboard(recipientStats.phones.join(', '), 'sms-nums')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'sms-nums' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'sms-nums' ? 'Kopieret!' : 'Kopiér numre'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(body, 'sms-body')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'sms-body' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'sms-body' ? 'Kopieret!' : 'Kopiér tekst'}
                  </button>
                </div>
              </div>

              {smsChunks.length === 0 ? (
                <p className="text-sm text-slate-500 italic">Ingen mobilnumre fundet i denne målgruppe.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {smsChunks.map((chunk, idx) => {
                    const startNum = idx * 20 + 1;
                    const endNum = startNum + chunk.length - 1;
                    const href = `sms:${chunk.join(',')}?body=${encodeURIComponent(body)}`;
                    return (
                      <a
                        key={idx}
                        href={href}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Send className="w-4 h-4" />
                        {smsChunks.length === 1
                          ? `Åbn SMS-app (${chunk.length} modtagere)`
                          : `Send gruppe ${idx + 1} (nr. ${startNum}-${endNum})`}
                      </a>
                    );
                  })}
                  {scope === 'shift' && activeShift && (
                    <button
                      type="button"
                      onClick={() => handleMarkReminderSent(activeShift, 'sms')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-green-700 bg-white border border-green-300 hover:bg-green-50 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Markér vagtpåmindelse sendt
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {channel === 'email' && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                    E-mail (BCC) til {recipientStats.emails.length} unikke adresser
                  </h3>
                  <p className="text-xs text-slate-500">
                    Alle modtagere sættes i BCC for at beskytte de frivilliges privatliv.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={recipientStats.emails.length === 0}
                    onClick={() => copyToClipboard(recipientStats.emails.join('; '), 'emails')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'emails' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'emails' ? 'Kopieret!' : 'Kopiér e-mails (;)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(body, 'email-body')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'email-body' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'email-body' ? 'Kopieret!' : 'Kopiér tekst'}
                  </button>
                </div>
              </div>

              {emailChunks.length === 0 ? (
                <p className="text-sm text-slate-500 italic">Ingen e-mailadresser fundet i denne målgruppe.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {emailChunks.map((chunk, idx) => {
                    const startNum = idx * 40 + 1;
                    const endNum = startNum + chunk.length - 1;
                    const href = `mailto:?bcc=${encodeURIComponent(chunk.join(','))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
                    return (
                      <a
                        key={idx}
                        href={href}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Mail className="w-4 h-4" />
                        {emailChunks.length === 1
                          ? `Åbn mailprogram (${chunk.length} BCC)`
                          : `Send mail-gruppe ${idx + 1} (${startNum}-${endNum})`}
                      </a>
                    );
                  })}
                  {scope === 'shift' && activeShift && (
                    <button
                      type="button"
                      onClick={() => handleMarkReminderSent(activeShift, 'email')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-green-700 bg-white border border-green-300 hover:bg-green-50 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Markér vagtpåmindelse sendt
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {channel === 'snapchat' && (
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                    Snapchat ({recipientStats.snapchats.length} brugernavne registreret)
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Snapchat understøtter ikke automatisk masseudsendelse fra browseren. Kopiér beskedteksten og brug din Snapchat-gruppe eller klik på den enkelte frivilliges profil.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(body, 'snap-body')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-yellow-400 hover:bg-yellow-500 text-blue-950 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'snap-body' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'snap-body' ? 'Besked kopieret!' : 'Kopiér beskedtekst'}
                  </button>
                  {recipientStats.snapchats.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          recipientStats.snapchats.map((s) => `@${s.handle}`).join(', '),
                          'snap-handles'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'snap-handles' ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'snap-handles' ? 'Kopieret!' : 'Kopiér @brugernavne'}
                    </button>
                  )}
                </div>
              </div>

              {event && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Snapchat-gruppelink til arrangementet (valgfrit)
                    </label>
                    <input
                      type="url"
                      value={snapGroupUrl}
                      onChange={(e) => setSnapGroupUrl(e.target.value)}
                      placeholder="https://www.snapchat.com/..."
                      className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 sm:mt-5">
                    <button
                      type="button"
                      onClick={handleSaveSnapchatGroup}
                      disabled={savingSnapUrl}
                      className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-md cursor-pointer whitespace-nowrap"
                    >
                      {snapUrlSaved ? 'Gemt!' : savingSnapUrl ? 'Gemmer...' : 'Gem link'}
                    </button>
                    {safeSnapUrl && (
                      <a
                        href={safeSnapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-yellow-400 hover:bg-yellow-500 text-blue-950 rounded-md whitespace-nowrap"
                      >
                        Åbn gruppe <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {recipientStats.snapchats.length === 0 ? (
                <p className="text-sm text-slate-600 italic">
                  Ingen frivillige i denne målgruppe har indtastet Snapchat-brugernavn endnu.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {recipientStats.snapchats.map((s) => (
                    <a
                      key={s.handle}
                      href={`https://www.snapchat.com/add/${encodeURIComponent(s.handle)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between bg-white border border-slate-200 hover:border-amber-400 rounded-lg px-3 py-2 text-sm transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{s.name}</div>
                        <div className="text-xs font-mono text-slate-500 truncate">@{s.handle}</div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-2" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {recipientStats.missingContact.length > 0 && (
            <div className="flex items-start gap-2 text-xs text-slate-500 pt-1">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {recipientStats.missingContact.length}{' '}
                {recipientStats.missingContact.length === 1 ? 'tilmelding mangler' : 'tilmeldinger mangler'}{' '}
                {channel === 'sms' ? 'mobilnummer' : channel === 'email' ? 'e-mail' : 'Snapchat-brugernavn'}:{' '}
                <span className="text-slate-700 font-medium">
                  {recipientStats.missingContact.slice(0, 8).map((v) => v.name).join(', ')}
                  {recipientStats.missingContact.length > 8 ? ` (+${recipientStats.missingContact.length - 8} flere)` : ''}
                </span>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

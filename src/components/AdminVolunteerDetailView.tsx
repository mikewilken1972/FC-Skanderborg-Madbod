import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  ExternalLink,
  FileText,
  Ghost,
  Mail,
  Phone,
  ShieldAlert,
  Shirt,
  Ticket,
  User,
  Users,
  ArrowLeftRight,
  Loader2,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { Event, TicketHandoutRecord } from '../types';
import {
  formatDanishDate,
  ResolvedVolunteer,
  VolunteerProfile,
} from '../lib/volunteerUtils';
import { useAdminAuth } from '../lib/adminAuth';
import { AdminEditVolunteerModal } from './AdminEditVolunteerModal';

interface AdminVolunteerDetailViewProps {
  profile: VolunteerProfile;
  allProfiles: VolunteerProfile[];
  activeEvent?: Event;
  onSelectProfileKey: (volunteerKey: string) => void;
  onBack: () => void;
  onToggleCheckIn: (booking: ResolvedVolunteer) => Promise<void>;
}

export function AdminVolunteerDetailView({
  profile,
  allProfiles,
  activeEvent,
  onSelectProfileKey,
  onBack,
  onToggleCheckIn,
}: AdminVolunteerDetailViewProps) {
  const { currentAdmin, logAdminAction } = useAdminAuth();

  const [editingTarget, setEditingTarget] = useState<{
    volunteer: ResolvedVolunteer;
    applyToAllByDefault: boolean;
  } | null>(null);
  const [savingTicket, setSavingTicket] = useState(false);

  const primaryBooking: ResolvedVolunteer = profile.bookings[0] || {
    userId: profile.userId,
    name: profile.name,
    ageGroup: profile.ageGroup,
    age: profile.age,
    phone: profile.phone,
    email: profile.email,
    snapchat: profile.snapchat,
    team: profile.team,
    tshirtSize: profile.tshirtSize,
    emergencyContactName: profile.emergencyContactName,
    emergencyContactPhone: profile.emergencyContactPhone,
    note: profile.note,
    taskId: '',
    taskTitle: '',
    shiftId: '',
  };

  const handleMarkTicketsHandedOut = async (nextCount: number) => {
    if (!activeEvent) return;
    const clamped = Math.max(0, Math.min(profile.earnedTickets, nextCount));
    setSavingTicket(true);
    try {
      const record: TicketHandoutRecord = {
        volunteerKey: profile.volunteerKey,
        name: profile.name,
        handedOutCount: clamped,
        handedOutAt: clamped > 0 ? new Date().toISOString() : '',
        handedOutBy: clamped > 0 ? currentAdmin?.name || currentAdmin?.email || 'Admin' : '',
      };

      await updateDoc(doc(db, 'events', activeEvent.id), {
        [`ticketHandouts.${profile.volunteerKey}`]: record,
      });

      await logAdminAction(
        clamped >= profile.earnedTickets
          ? 'Udleverede søndagsbillet'
          : clamped === 0
            ? 'Nulstillede billetudlevering'
            : 'Opdaterede billetudlevering',
        `${profile.name} (${clamped}/${profile.earnedTickets} billetter)`
      );
    } catch (err) {
      console.error('Fejl ved opdatering af billetudlevering:', err);
    } finally {
      setSavingTicket(false);
    }
  };

  const fullyHandedOut = profile.earnedTickets > 0 && profile.remainingTickets === 0;

  return (
    <div className="space-y-5">
      {/* Top Action & Switcher Bar */}
      <div className="bg-white border border-slate-300/80 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Tilbage til oversigt
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <label htmlFor="admin-volunteer-switcher" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
              Valgt frivillig:
            </label>
            <select
              id="admin-volunteer-switcher"
              value={profile.volunteerKey}
              onChange={(e) => onSelectProfileKey(e.target.value)}
              className="border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 outline-none max-w-[260px]"
            >
              {allProfiles.map((p) => (
                <option key={p.volunteerKey} value={p.volunteerKey}>
                  {p.name} ({p.uniqueShiftCount} {p.uniqueShiftCount === 1 ? 'vagt' : 'vagter'})
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            setEditingTarget({
              volunteer: {
                ...primaryBooking,
                name: profile.name,
                ageGroup: profile.ageGroup,
                age: profile.age,
                phone: profile.phone,
                email: profile.email,
                snapchat: profile.snapchat,
                team: profile.team,
                tshirtSize: profile.tshirtSize,
                emergencyContactName: profile.emergencyContactName,
                emergencyContactPhone: profile.emergencyContactPhone,
                note: profile.note,
              },
              applyToAllByDefault: true,
            })
          }
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap self-start md:self-auto"
        >
          <Edit2 className="w-3.5 h-3.5" /> Redigér brugerdata
        </button>
      </div>

      {/* Volunteer KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-300/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Tilmeldte vagter</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {profile.uniqueShiftCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {profile.bookings.length} {profile.bookings.length === 1 ? 'tilmelding' : 'tilmeldinger'}
          </div>
        </div>

        <div className="bg-white border border-slate-300/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Fremmøde</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {profile.checkedInCount}
            <span className="text-sm font-semibold text-slate-400"> / {profile.bookings.length}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Tjekket ind på vagter</div>
        </div>

        <div className="bg-white border border-slate-300/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">T-shirt (1 pr. frivillig)</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 font-mono tabular-nums">
            {profile.tshirtSize ? `Str. ${profile.tshirtSize}` : 'Ikke valgt'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {profile.tshirtSize ? '1 stk. uanset antal vagter' : 'Kan angives under Redigér'}
          </div>
        </div>

        <div className="bg-white border border-slate-300/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Søndagsbilletter</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {profile.earnedTickets}
            {profile.earnedTickets > 0 && (
              <span className="text-sm font-semibold text-slate-400">
                {' '}
                ({profile.handedOutCount} udlev.)
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {profile.earnedTickets === 0
              ? profile.uniqueShiftCount === 1
                ? 'Mangler 1 vagt til første billet'
                : '2 vagter = 1 billet'
              : fullyHandedOut
                ? 'Alle billetter udleveret'
                : `${profile.remainingTickets} mangler udlevering`}
          </div>
        </div>
      </div>

      {/* Main 2-column detail layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: User Stamdata */}
        <div className="lg:col-span-5 bg-white border border-slate-300/80 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-yellow-400 flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold text-slate-900 truncate">{profile.name}</h2>
                <div className="text-xs text-slate-500">
                  {profile.ageGroup === 'ung'
                    ? `Ung${profile.age ? ` (${profile.age} år)` : ' (13–17 år)'}`
                    : `Voksen${profile.age && profile.age !== '18+' ? ` (${profile.age} år)` : ' (18+)'}`}
                  {profile.team ? ` · ${profile.team}` : ''}
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-4 text-sm">
            <dl className="space-y-3">
              <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                <dt className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 shrink-0">
                  <Phone className="w-3.5 h-3.5 text-slate-400" /> Telefon
                </dt>
                <dd className="text-right font-medium tabular-nums">
                  {profile.phone ? (
                    <a
                      href={`tel:${profile.phone.replace(/\s+/g, '')}`}
                      className="text-blue-800 hover:underline font-semibold"
                    >
                      {profile.phone}
                    </a>
                  ) : (
                    <span className="text-slate-400 italic text-xs">Ikke angivet</span>
                  )}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                <dt className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 shrink-0">
                  <Mail className="w-3.5 h-3.5 text-slate-400" /> E-mail
                </dt>
                <dd className="text-right font-medium min-w-0 break-all">
                  {profile.email ? (
                    <a href={`mailto:${profile.email}`} className="text-blue-800 hover:underline">
                      {profile.email}
                    </a>
                  ) : (
                    <span className="text-slate-400 italic text-xs">Ikke angivet</span>
                  )}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                <dt className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 shrink-0">
                  <Ghost className="w-3.5 h-3.5 text-amber-600" /> Snapchat
                </dt>
                <dd className="text-right font-mono text-xs">
                  {profile.snapchat ? (
                    <a
                      href={`https://www.snapchat.com/add/${encodeURIComponent(profile.snapchat)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-slate-800 hover:text-blue-800 hover:underline font-semibold"
                    >
                      @{profile.snapchat} <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="font-sans text-slate-400 italic">Ikke angivet</span>
                  )}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                <dt className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 shrink-0">
                  <Users className="w-3.5 h-3.5 text-slate-400" /> Hold / Årgang
                </dt>
                <dd className="text-right font-medium text-slate-800">
                  {profile.team || <span className="text-slate-400 italic text-xs">Ikke angivet</span>}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                <dt className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 shrink-0">
                  <Shirt className="w-3.5 h-3.5 text-blue-800" /> T-shirt
                </dt>
                <dd className="text-right">
                  {profile.tshirtSize ? (
                    <span className="font-mono font-bold text-slate-900">1 stk · Str. {profile.tshirtSize}</span>
                  ) : (
                    <span className="text-slate-400 italic text-xs">Ikke valgt</span>
                  )}
                </dd>
              </div>

              {(profile.ageGroup === 'ung' || profile.emergencyContactName || profile.emergencyContactPhone) && (
                <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                  <dt className="text-xs font-semibold text-amber-800 flex items-center gap-1.5 shrink-0">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-700" /> Nødkontakt
                  </dt>
                  <dd className="text-right text-xs font-semibold text-amber-950 tabular-nums">
                    {profile.emergencyContactName || profile.emergencyContactPhone ? (
                      <>
                        {profile.emergencyContactName}{' '}
                        {profile.emergencyContactPhone && (
                          <a
                            href={`tel:${profile.emergencyContactPhone.replace(/\s+/g, '')}`}
                            className="underline text-blue-800"
                          >
                            {profile.emergencyContactPhone}
                          </a>
                        )}
                      </>
                    ) : (
                      <span className="text-amber-700 font-normal italic">Mangler nødkontakt</span>
                    )}
                  </dd>
                </div>
              )}

              {profile.note && (
                <div className="pt-1">
                  <dt className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
                    <FileText className="w-3.5 h-3.5 text-slate-400" /> Bemærkning
                  </dt>
                  <dd className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 whitespace-pre-line">
                    {profile.note}
                  </dd>
                </div>
              )}
            </dl>

            {/* Ticket Handout Quick Action */}
            {profile.earnedTickets > 0 && activeEvent && (
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Ticket className="w-3.5 h-3.5 text-amber-700" />
                    Søndagsbilletter ({profile.handedOutCount}/{profile.earnedTickets})
                  </div>
                  {profile.handedOutBy && profile.handedOutCount > 0 && (
                    <div className="text-slate-500 mt-0.5">Udleveret af {profile.handedOutBy}</div>
                  )}
                </div>

                {fullyHandedOut ? (
                  <button
                    type="button"
                    disabled={savingTicket}
                    onClick={() => handleMarkTicketsHandedOut(0)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Fortryd udlevering
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={savingTicket}
                    onClick={() => handleMarkTicketsHandedOut(profile.earnedTickets)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingTicket ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Markér udleveret
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: All Shifts for this Volunteer */}
        <div className="lg:col-span-7 bg-white border border-slate-300/80 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-800" />
                Vagter for {profile.name}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Alle tilmeldte vagter i {activeEvent?.name || 'arrangementet'} sorteret kronologisk.
              </p>
            </div>
            <span className="text-xs font-bold text-slate-600 tabular-nums whitespace-nowrap">
              {profile.bookings.length} {profile.bookings.length === 1 ? 'vagt' : 'vagter'}
            </span>
          </div>

          {profile.bookings.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Denne bruger har ingen tilmeldte vagter i øjeblikket.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {profile.bookings.map((b, idx) => (
                <div
                  key={`${b.taskId}-${b.name}-${idx}`}
                  className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    b.checkedIn ? 'bg-emerald-50/40' : b.swapRequest?.active ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 capitalize">
                        {b.dayDate
                          ? formatDanishDate(b.dayDate, {
                              weekday: 'long',
                              day: 'numeric',
                              month: 'short',
                            })
                          : 'Ukendt dato'}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-semibold text-blue-900">{b.shiftName || 'Vagt'}</span>
                      {b.swapRequest?.active && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                          <ArrowLeftRight className="w-3 h-3" /> Søger afløser
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {b.shiftStartTime}–{b.shiftEndTime}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{b.taskTitle}</span>
                      {b.tshirtSize && idx === 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-700">T-shirt: {b.tshirtSize}</span>
                        </>
                      )}
                    </div>

                    {b.note && (
                      <div className="text-xs text-slate-500 italic pt-0.5">Note: {b.note}</div>
                    )}
                    {b.swapRequest?.active && b.swapRequest.reason && (
                      <div className="text-xs text-amber-800 pt-0.5">
                        Bytteårsag: {b.swapRequest.reason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTarget({
                          volunteer: b,
                          applyToAllByDefault: false,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title="Ret data for denne vagt"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Ret
                    </button>

                    <Link
                      to={`/shift/${b.shiftId}/helpers`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Vagthold <ExternalLink className="w-3 h-3" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => onToggleCheckIn(b)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        b.checkedIn
                          ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {b.checkedIn ? 'Mødt op' : 'Tjek ind'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {editingTarget && (
        <AdminEditVolunteerModal
          volunteer={editingTarget.volunteer}
          allMatchingBookings={profile.bookings}
          defaultApplyToAll={editingTarget.applyToAllByDefault}
          activeEvent={activeEvent}
          oldVolunteerKey={profile.volunteerKey}
          onClose={() => setEditingTarget(null)}
          onSaved={(newKey) => {
            if (newKey && newKey !== profile.volunteerKey) {
              onSelectProfileKey(newKey);
            }
          }}
        />
      )}
    </div>
  );
}

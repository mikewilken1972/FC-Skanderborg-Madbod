import { Day, Shift, Event, Task } from '../types';
import { Clock } from 'lucide-react';
import {
  extractTaskVolunteers,
  formatDanishDate,
  getShiftCapacityStats,
  getTshirtSummary,
  getVolunteerTicketKey,
  VolunteerTicketSummary,
} from '../lib/volunteerUtils';

interface PrintViewProps {
  printData: { type: 'day' | 'shift'; id: string; tasks: Task[] };
  days: Day[];
  shifts: Shift[];
  events: Event[];
  ticketSummaries?: VolunteerTicketSummary[];
}

export function PrintView({ printData, days, shifts, events, ticketSummaries }: PrintViewProps) {
  const ticketByKey = new Map((ticketSummaries || []).map((t) => [t.volunteerKey, t]));
  const ticketByName = new Map(
    (ticketSummaries || []).map((t) => [t.name.trim().toLowerCase(), t])
  );

  const findTicketInfo = (v: { name: string; phone?: string; email?: string }) => {
    const key = getVolunteerTicketKey(v);
    return ticketByKey.get(key) || ticketByName.get(v.name.trim().toLowerCase());
  };

  const renderShiftTable = (shift: Shift, shiftTasks: Task[], day?: Day, event?: Event) => {
    const volunteers = shiftTasks.flatMap((t) => extractTaskVolunteers(t, shift, day, event));
    const stats = getShiftCapacityStats(shift, shiftTasks);
    const tshirtCounts = getTshirtSummary(volunteers);
    const tshirtSummaryText = Object.entries(tshirtCounts)
      .filter(([, count]) => count > 0)
      .map(([size, count]) => `${size}: ${count}`)
      .join(' · ');

    return (
      <div key={shift.id} className="break-inside-avoid border border-gray-300 rounded-xl p-4 mb-6">
        <div className="border-b border-gray-300 pb-2 mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold">{shift.name}</h3>
            <div className="flex items-center gap-2 text-gray-700 text-sm font-medium mt-0.5 tabular-nums">
              <Clock className="w-4 h-4" />
              {shift.startTime} – {shift.endTime}
            </div>
          </div>
          <div className="text-right text-sm text-gray-700 tabular-nums">
            <div className="font-bold">
              {stats.totalAssigned}
              {stats.maxHelpers != null ? ` / ${stats.maxHelpers}` : ''} frivillige
            </div>
            <div>
              {stats.adultCount} voksne · {stats.youthCount}
              {stats.maxYouth != null ? ` / ${stats.maxYouth}` : ''} unge
            </div>
            {tshirtSummaryText && <div className="text-xs mt-0.5">T-shirts: {tshirtSummaryText}</div>}
          </div>
        </div>

        {shift.description && shift.description.trim() && (
          <div className="mb-3 p-2.5 bg-gray-50 border border-gray-300 rounded text-xs whitespace-pre-line">
            <span className="font-bold">Vagtbeskrivelse: </span>
            <span>{shift.description}</span>
          </div>
        )}

        {shift.handoverNote && (
          <div className="mb-3 p-2.5 bg-gray-100 border border-gray-300 rounded text-xs">
            <span className="font-bold">Vagtleder-overlevering: </span>
            <span>{shift.handoverNote}</span>
          </div>
        )}

        {volunteers.length === 0 ? (
          <p className="text-gray-500 italic text-sm">Ingen frivillige tilmeldt denne vagt endnu.</p>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 p-2 font-bold w-8 text-center">OK</th>
                <th className="border border-gray-300 p-2 font-bold">Navn</th>
                <th className="border border-gray-300 p-2 font-bold">Alder / Hold / Str.</th>
                <th className="border border-gray-300 p-2 font-bold">Opgave</th>
                <th className="border border-gray-300 p-2 font-bold">Kontakt & Nødkontakt</th>
              </tr>
            </thead>
            <tbody>
              {volunteers.map((v, i) => (
                <tr key={`${v.taskId}-${v.name}-${i}`} className="border-b border-gray-200 break-inside-avoid">
                  <td className="border border-gray-300 p-2 text-center font-mono">
                    {v.checkedIn ? '[X]' : '[ ]'}
                  </td>
                  <td className="border border-gray-300 p-2 font-semibold">{v.name}</td>
                  <td className="border border-gray-300 p-2 text-xs">
                    {v.ageGroup === 'ung' ? `Ung${v.age ? ` (${v.age})` : ' (13–17)'}` : 'Voksen'}
                    {v.team ? ` · ${v.team}` : ''}
                    {v.tshirtSize ? ` · Str. ${v.tshirtSize}` : ''}
                  </td>
                  <td className="border border-gray-300 p-2 text-xs">{v.taskTitle}</td>
                  <td className="border border-gray-300 p-2 text-xs tabular-nums">
                    <div>{v.phone || '-'}</div>
                    {v.snapchat && <div>Snap: @{v.snapchat}</div>}
                    {v.ageGroup === 'ung' && (v.emergencyContactName || v.emergencyContactPhone) && (
                      <div className="font-semibold">
                        Nødkontakt: {v.emergencyContactName} {v.emergencyContactPhone}
                      </div>
                    )}
                    {(() => {
                      const tInfo = findTicketInfo(v);
                      if (!tInfo || tInfo.earnedTickets === 0) return null;
                      return (
                        <div className="font-bold mt-0.5">
                          Søndagsbillet: {tInfo.earnedTickets} optjent
                          {tInfo.remainingTickets > 0
                            ? ` (${tInfo.remainingTickets} skal udleveres)`
                            : ' (udleveret)'}
                        </div>
                      );
                    })()}
                    {v.note && <div className="italic text-gray-600">{v.note}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  };

  if (printData.type === 'day') {
    const day = days.find((d) => d.id === printData.id);
    if (!day) return null;

    const event = events.find((e) => e.id === day.eventId);
    const dayShifts = shifts.filter((s) => s.dayId === day.id);

    return (
      <div className="bg-white text-black p-6 min-h-screen">
        <div className="mb-6 border-b-2 border-black pb-3">
          <h1 className="text-2xl font-bold">FC Skanderborg Madbod — Vagtseddel</h1>
          <h2 className="text-lg font-semibold capitalize mt-1">
            {formatDanishDate(day.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </h2>
          {event && <p className="text-sm text-gray-700 mt-0.5">Arrangement: {event.name}</p>}
          {(day.dayManager?.name?.trim() || day.committeeResponsible?.name?.trim()) && (
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
              {day.dayManager?.name?.trim() && (
                <div>
                  <span className="font-bold">Dagsansvarlig: </span>
                  <span>
                    {day.dayManager.name}
                    {day.dayManager.phone ? ` · tlf. ${day.dayManager.phone}` : ''}
                  </span>
                </div>
              )}
              {day.committeeResponsible?.name?.trim() && (
                <div>
                  <span className="font-bold">Smukfest-udvalg ansvarlig: </span>
                  <span>
                    {day.committeeResponsible.name}
                    {day.committeeResponsible.phone ? ` · tlf. ${day.committeeResponsible.phone}` : ''}
                  </span>
                </div>
              )}
            </div>
          )}
          {day.description && day.description.trim() && (
            <div className="mt-2 p-2.5 bg-gray-100 border border-gray-300 rounded text-xs whitespace-pre-line">
              <span className="font-bold">Dagsbeskrivelse: </span>
              <span>{day.description}</span>
            </div>
          )}
        </div>

        {dayShifts.map((shift) => {
          const shiftTasks = printData.tasks.filter((t) => t.shiftId === shift.id);
          return renderShiftTable(shift, shiftTasks, day, event);
        })}
      </div>
    );
  }

  const shift = shifts.find((s) => s.id === printData.id);
  if (!shift) return null;

  const day = days.find((d) => d.id === shift.dayId);
  const event = day ? events.find((e) => e.id === day.eventId) : undefined;
  const shiftTasks = printData.tasks.filter((t) => t.shiftId === shift.id);

  return (
    <div className="bg-white text-black p-6 min-h-screen">
      <div className="mb-6 border-b-2 border-black pb-3">
        <h1 className="text-2xl font-bold">FC Skanderborg Madbod — Vagtseddel</h1>
        {day && (
          <p className="capitalize text-lg font-semibold mt-1">
            {formatDanishDate(day.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}
        {event && <p className="text-sm text-gray-700 mt-0.5">Arrangement: {event.name}</p>}
        {(day?.dayManager?.name?.trim() || day?.committeeResponsible?.name?.trim()) && (
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
            {day?.dayManager?.name?.trim() && (
              <div>
                <span className="font-bold">Dagsansvarlig: </span>
                <span>
                  {day.dayManager.name}
                  {day.dayManager.phone ? ` · tlf. ${day.dayManager.phone}` : ''}
                </span>
              </div>
            )}
            {day?.committeeResponsible?.name?.trim() && (
              <div>
                <span className="font-bold">Smukfest-udvalg ansvarlig: </span>
                <span>
                  {day.committeeResponsible.name}
                  {day.committeeResponsible.phone ? ` · tlf. ${day.committeeResponsible.phone}` : ''}
                </span>
              </div>
            )}
          </div>
        )}
        {day?.description && day.description.trim() && (
          <div className="mt-2 p-2.5 bg-gray-100 border border-gray-300 rounded text-xs whitespace-pre-line">
            <span className="font-bold">Dagsbeskrivelse: </span>
            <span>{day.description}</span>
          </div>
        )}
      </div>
      {renderShiftTable(shift, shiftTasks, day, event)}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import { Zap, CheckCircle2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { Day } from '../types';
import { formatDanishDate } from '../lib/volunteerUtils';

const STANDARD_SHIFTS = [
  { name: 'Formiddag', startTime: '08:00', endTime: '12:00' },
  { name: 'Eftermiddag', startTime: '12:00', endTime: '16:00' },
  { name: 'Aften', startTime: '16:00', endTime: '20:00' },
];

export function AdminCreateShift({ days, defaultDayId }: { days: Day[]; defaultDayId?: string | null }) {
  const [dayId, setDayId] = useState(defaultDayId || '');
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('12:00');
  const [maxHelpers, setMaxHelpers] = useState('24');
  const [maxYouth, setMaxYouth] = useState('8');
  const [description, setDescription] = useState('');
  const [disableSelfSignup, setDisableSelfSignup] = useState(false);
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (defaultDayId && days.some((d) => d.id === defaultDayId)) {
      setDayId(defaultDayId);
    } else if (!dayId && days.length > 0) {
      setDayId(days[0].id);
    }
  }, [defaultDayId, days, dayId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayId || !name || !startTime || !endTime) return;

    const parsedMax = maxHelpers.trim() ? parseInt(maxHelpers, 10) : null;
    const parsedYouth = maxYouth.trim() ? parseInt(maxYouth, 10) : null;

    await addDoc(collection(db, 'shifts'), {
      dayId,
      name: name.trim(),
      description: description.trim(),
      startTime,
      endTime,
      maxHelpers: parsedMax && !isNaN(parsedMax) ? parsedMax : null,
      maxYouth: parsedYouth != null && !isNaN(parsedYouth) ? parsedYouth : null,
      disableSelfSignup,
    });

    setName('');
    setDescription('');
    setStatusMsg('Vagten blev oprettet.');
    setTimeout(() => setStatusMsg(''), 3000);
  };

  const handleCreateStandardDay = async () => {
    if (!dayId) return;
    setCreatingBatch(true);
    setStatusMsg('');
    try {
      const parsedMax = maxHelpers.trim() ? parseInt(maxHelpers, 10) : 24;
      const parsedYouth = maxYouth.trim() ? parseInt(maxYouth, 10) : 8;

      await Promise.all(
        STANDARD_SHIFTS.map((s) =>
          addDoc(collection(db, 'shifts'), {
            dayId,
            name: s.name,
            startTime: s.startTime,
            endTime: s.endTime,
            maxHelpers: !isNaN(parsedMax) ? parsedMax : 24,
            maxYouth: !isNaN(parsedYouth) ? parsedYouth : 8,
            disableSelfSignup: false,
          })
        )
      );
      setStatusMsg('3 standardvagter (á 4 timer) er oprettet på den valgte dato!');
      setTimeout(() => setStatusMsg(''), 4000);
    } catch (err) {
      console.error('Fejl ved oprettelse af standardvagter:', err);
    } finally {
      setCreatingBatch(false);
    }
  };

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">2. Opret vagt</h3>
          <p className="text-xs text-slate-500 mt-0.5">Standard: 4 timer, max 24 pers., max 8 unge.</p>
        </div>
      </div>

      <form onSubmit={handleCreate} className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Dato</label>
          <select
            value={dayId}
            onChange={(e) => setDayId(e.target.value)}
            className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
            required
          >
            <option value="">-- Vælg dato --</option>
            {days.map((d) => (
              <option key={d.id} value={d.id}>
                {formatDanishDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              </option>
            ))}
          </select>
        </div>

        {/* One-click 3x4h template */}
        <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-blue-950">
            <span className="font-bold">Hurtig skabelon:</span> Opret 3 vagter á 4 timer (08–12, 12–16, 16–20) med nedenstående max-grænser.
          </div>
          <button
            type="button"
            disabled={!dayId || creatingBatch}
            onClick={handleCreateStandardDay}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-blue-800 hover:bg-blue-900 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-yellow-400" />
            {creatingBatch ? 'Opretter...' : 'Opret 3 vagter'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Vagtnavn (enkelt vagt)</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="f.eks. Formiddag, Eftermiddag, Aften"
              className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Starttid</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Sluttid</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Max personer i alt</label>
            <input
              type="number"
              min={1}
              value={maxHelpers}
              onChange={(e) => setMaxHelpers(e.target.value)}
              placeholder="24"
              className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Max unge (13–17 år)</label>
            <input
              type="number"
              min={0}
              value={maxYouth}
              onChange={(e) => setMaxYouth(e.target.value)}
              placeholder="8"
              className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vagtbeskrivelse <span className="text-slate-400 font-normal">(valgfri – vises til frivillige)</span>
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="f.eks. Mødetid, særlige opgaver, opstart eller nedpakning på denne vagt..."
              className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none resize-y"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={disableSelfSignup}
            onChange={(e) => setDisableSelfSignup(e.target.checked)}
            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 w-4 h-4"
          />
          <span className="text-xs font-medium text-slate-700">Deaktiver selv-tilmelding på denne vagt</span>
        </label>

        {statusMsg && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        <button
          type="submit"
          className="w-full bg-blue-800 hover:bg-blue-900 text-white font-semibold py-2.5 rounded-xl transition-colors text-sm cursor-pointer"
        >
          Tilføj enkelt vagt
        </button>
      </form>
    </div>
  );
}

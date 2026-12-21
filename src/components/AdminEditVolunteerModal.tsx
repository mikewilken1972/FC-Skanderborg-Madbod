import React, { useState } from 'react';
import { X, Save, AlertCircle, Shirt, ShieldAlert, Loader2 } from 'lucide-react';
import { AgeGroup, Event, TshirtSize } from '../types';
import { ResolvedVolunteer, TSHIRT_SIZES } from '../lib/volunteerUtils';
import { saveVolunteerDataEdits } from '../lib/volunteerEdit';
import { useAdminAuth } from '../lib/adminAuth';

interface AdminEditVolunteerModalProps {
  volunteer: ResolvedVolunteer;
  allMatchingBookings?: ResolvedVolunteer[];
  defaultApplyToAll?: boolean;
  activeEvent?: Event;
  oldVolunteerKey?: string;
  onClose: () => void;
  onSaved?: (newVolunteerKey: string) => void;
}

export function AdminEditVolunteerModal({
  volunteer,
  allMatchingBookings,
  defaultApplyToAll = true,
  activeEvent,
  oldVolunteerKey,
  onClose,
  onSaved,
}: AdminEditVolunteerModalProps) {
  const { logAdminAction } = useAdminAuth();

  const matchingList =
    allMatchingBookings && allMatchingBookings.length > 0 ? allMatchingBookings : [volunteer];
  const hasMultipleBookings = matchingList.length > 1;

  const [name, setName] = useState(volunteer.name || '');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(volunteer.ageGroup || 'voksen');
  const [age, setAge] = useState(volunteer.age || '');
  const [phone, setPhone] = useState(volunteer.phone || '');
  const [email, setEmail] = useState(volunteer.email || '');
  const [snapchat, setSnapchat] = useState(volunteer.snapchat || '');
  const [team, setTeam] = useState(volunteer.team || '');
  const [tshirtSize, setTshirtSize] = useState<TshirtSize>(volunteer.tshirtSize || '');
  const [emergencyContactName, setEmergencyContactName] = useState(volunteer.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(volunteer.emergencyContactPhone || '');
  const [note, setNote] = useState(volunteer.note || '');
  const [applyToAll, setApplyToAll] = useState(hasMultipleBookings && defaultApplyToAll);
  const [overwriteNotesOnAll, setOverwriteNotesOnAll] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Fulde navn skal udfyldes.');
      return;
    }

    setSaving(true);
    try {
      const targetBookings = applyToAll ? matchingList : [volunteer];
      const shouldUpdateNote = !applyToAll || overwriteNotesOnAll || note.trim() !== (volunteer.note || '').trim();

      const result = await saveVolunteerDataEdits({
        targetBookings,
        edited: {
          name: trimmedName,
          ageGroup,
          age,
          phone,
          email,
          snapchat,
          team,
          tshirtSize,
          emergencyContactName,
          emergencyContactPhone,
          note,
        },
        updateNote: shouldUpdateNote,
        activeEvent,
        oldVolunteerKey,
      });

      await logAdminAction(
        'Rettede brugerdata',
        `${trimmedName}${result.updatedCount > 1 ? ` (${result.updatedCount} vagter)` : ''}`
      );

      if (onSaved) onSaved(result.newVolunteerKey);
      onClose();
    } catch (err: any) {
      console.error('Fejl ved opdatering af brugerdata:', err);
      setError(err?.message || 'Kunne ikke gemme ændringerne. Prøv igen.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-xl my-6 overflow-hidden">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-lg font-extrabold tracking-tight truncate">Redigér brugerdata</h3>
            <p className="text-xs text-slate-300 truncate mt-0.5">
              {volunteer.name}
              {hasMultipleBookings
                ? ` · ${matchingList.length} tilmeldinger i arrangementet`
                : volunteer.shiftName
                  ? ` · ${volunteer.shiftName}`
                  : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Luk"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 text-xs font-medium p-3 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {hasMultipleBookings && (
            <div className="bg-slate-100 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs text-slate-700">
              <label className="flex items-start gap-2.5 cursor-pointer font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={applyToAll}
                  onChange={(e) => setApplyToAll(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-800 focus:ring-blue-600"
                />
                <span>
                  Opdater brugerdata på alle {matchingList.length} tilmeldinger for denne frivillige (anbefalet)
                </span>
              </label>
              {applyToAll && (
                <label className="flex items-start gap-2.5 cursor-pointer pl-6 text-slate-600">
                  <input
                    type="checkbox"
                    checked={overwriteNotesOnAll}
                    onChange={(e) => setOverwriteNotesOnAll(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-800 focus:ring-blue-600"
                  />
                  <span>Brug også samme bemærkning på alle vagter (ellers beholdes eksisterende vagtnoter)</span>
                </label>
              )}
            </div>
          )}

          {/* Name & Team */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fulde navn *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Hold / Årgang</label>
              <input
                type="text"
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                placeholder="f.eks. U17 Piger, Oldboys..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
          </div>

          {/* Age group, Age, T-shirt */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Aldersgruppe</label>
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="voksen">Voksen (18+)</option>
                <option value="ung">Ung (13–17 år)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alder (valgfri)</label>
              <input
                type="text"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder={ageGroup === 'ung' ? 'f.eks. 15' : 'f.eks. 18+'}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Shirt className="w-3.5 h-3.5 text-blue-800" /> T-shirt (1 stk)
              </label>
              <select
                value={tshirtSize}
                onChange={(e) => setTshirtSize(e.target.value as TshirtSize)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="">Ikke valgt</option>
                {TSHIRT_SIZES.filter(Boolean).map((sz) => (
                  <option key={sz} value={sz}>
                    Str. {sz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Contact details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telefon</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="12 34 56 78"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="navn@eksempel.dk"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Snapchat</label>
              <input
                type="text"
                value={snapchat}
                onChange={(e) => setSnapchat(e.target.value)}
                placeholder="brugernavn"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none font-mono"
              />
            </div>
          </div>

          {/* Emergency contact */}
          <div
            className={`rounded-xl p-3.5 border space-y-2.5 ${
              ageGroup === 'ung' ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldAlert className={`w-3.5 h-3.5 ${ageGroup === 'ung' ? 'text-amber-700' : 'text-slate-500'}`} />
              Nødkontakt {ageGroup === 'ung' ? '(forælder / værge)' : '(valgfri)'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                placeholder="Navn på nødkontakt"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
              <input
                type="tel"
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                placeholder="Telefonnummer"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none tabular-nums"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bemærkning / Info</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Evt. særlige bemærkninger, allergier, erfaring..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none resize-y"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Annuller
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-900 hover:bg-blue-950 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Gemmer...' : 'Gem ændringer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

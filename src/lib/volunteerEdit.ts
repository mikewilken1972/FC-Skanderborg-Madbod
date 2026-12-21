import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { AgeGroup, Event, Task, TicketHandoutRecord, TshirtSize, VolunteerContact } from '../types';
import {
  cleanSnapchatHandle,
  formatContactDescription,
  getPublicTaskDescription,
  getVolunteerTicketKey,
  ResolvedVolunteer,
} from './volunteerUtils';

export interface EditableVolunteerData {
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
}

export interface SaveVolunteerEditsParams {
  targetBookings: ResolvedVolunteer[];
  edited: EditableVolunteerData;
  updateNote?: boolean;
  activeEvent?: Event;
  oldVolunteerKey?: string;
}

export interface SaveVolunteerEditsResult {
  updatedCount: number;
  newVolunteerKey: string;
}

/**
 * Safely updates volunteer contact/profile data across one or more task bookings in Firestore
 * without deleting or overwriting unrelated assignees, check-in status, swap requests, or task descriptions.
 */
export async function saveVolunteerDataEdits({
  targetBookings,
  edited,
  updateNote = true,
  activeEvent,
  oldVolunteerKey,
}: SaveVolunteerEditsParams): Promise<SaveVolunteerEditsResult> {
  const newName = edited.name.trim();
  if (!newName) {
    throw new Error('Navn skal udfyldes.');
  }

  const cleanedSnap = cleanSnapchatHandle(edited.snapchat);
  const cleanedAge = edited.age.trim();
  const cleanedPhone = edited.phone.trim();
  const cleanedEmail = edited.email.trim();
  const cleanedTeam = edited.team.trim();
  const cleanedEmName = edited.emergencyContactName.trim();
  const cleanedEmPhone = edited.emergencyContactPhone.trim();
  const cleanedNote = edited.note.trim();

  // Deduplicate by (taskId, oldName) so we never apply twice to the same slot
  const seen = new Set<string>();
  const uniqueTargets = targetBookings.filter((b) => {
    const id = `${b.taskId}::${b.name}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  let updatedCount = 0;

  for (const booking of uniqueTargets) {
    const taskRef = doc(db, 'tasks', booking.taskId);
    const snap = await getDoc(taskRef);
    if (!snap.exists()) continue;

    const task = { id: snap.id, ...snap.data() } as Task;
    const oldName = booking.name;

    const currentAssignees =
      task.assignees && task.assignees.length > 0
        ? [...task.assignees]
        : task.assignedTo
          ? [task.assignedTo]
          : [];

    // Replace only the matching assignee entry
    let replaced = false;
    const nextAssignees = currentAssignees.map((assignee) => {
      if (!replaced && assignee === oldName) {
        replaced = true;
        return newName;
      }
      return assignee;
    });

    if (!replaced && currentAssignees.length === 0) {
      nextAssignees.push(newName);
    }

    const nextAssignedTo =
      task.assignedTo === oldName
        ? newName
        : nextAssignees[0] || task.assignedTo || newName;

    const currentDetails: Record<string, VolunteerContact> = {
      ...(task.volunteerDetails || {}),
    };
    const existingDetail = currentDetails[oldName];

    if (oldName !== newName) {
      delete currentDetails[oldName];
    }

    const nextNote = updateNote
      ? cleanedNote
      : existingDetail?.note ?? booking.note ?? '';

    const updatedContact: VolunteerContact = {
      ...(existingDetail?.userId || booking.userId
        ? { userId: existingDetail?.userId || booking.userId }
        : {}),
      name: newName,
      ageGroup: edited.ageGroup,
      age: cleanedAge,
      phone: cleanedPhone,
      email: cleanedEmail,
      snapchat: cleanedSnap,
      team: cleanedTeam,
      tshirtSize: edited.tshirtSize,
      emergencyContactName: cleanedEmName,
      emergencyContactPhone: cleanedEmPhone,
      note: nextNote,
      checkedIn: Boolean(existingDetail?.checkedIn ?? booking.checkedIn),
      createdAt: existingDetail?.createdAt || booking.createdAt || new Date().toISOString(),
      ...(existingDetail?.swapRequest ? { swapRequest: existingDetail.swapRequest } : {}),
    };

    currentDetails[newName] = updatedContact;

    const updatePayload: Record<string, unknown> = {
      assignees: nextAssignees,
      assignedTo: nextAssignedTo,
      volunteerDetails: currentDetails,
    };

    // Only rewrite task.description for direct bookings or purely legacy PII descriptions
    const hasPublicTaskText = Boolean(getPublicTaskDescription(task.description));
    if (task.isDirectBooking || (!hasPublicTaskText && nextAssignees.length === 1)) {
      updatePayload.description = formatContactDescription(updatedContact);
    }

    await updateDoc(taskRef, updatePayload);
    updatedCount++;
  }

  const newVolunteerKey = getVolunteerTicketKey({
    name: newName,
    phone: cleanedPhone,
    email: cleanedEmail,
  });

  // Preserve recorded Sunday ticket handout if volunteer's ticket key changed (e.g., phone/email corrected)
  if (
    activeEvent &&
    oldVolunteerKey &&
    newVolunteerKey !== oldVolunteerKey &&
    activeEvent.ticketHandouts?.[oldVolunteerKey] &&
    !activeEvent.ticketHandouts?.[newVolunteerKey]
  ) {
    const oldRecord = activeEvent.ticketHandouts[oldVolunteerKey];
    const migratedRecord: TicketHandoutRecord = {
      ...oldRecord,
      volunteerKey: newVolunteerKey,
      name: newName,
    };
    try {
      await updateDoc(doc(db, 'events', activeEvent.id), {
        [`ticketHandouts.${newVolunteerKey}`]: migratedRecord,
      });
    } catch (err) {
      console.error('Kunne ikke overføre billetstatus til ny nøgle:', err);
    }
  }

  return { updatedCount, newVolunteerKey };
}

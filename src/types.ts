export type AgeGroup = 'voksen' | 'ung';
export type TshirtSize = '' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
export type AdminRole = 'superadmin' | 'admin' | 'event_admin';

export interface TicketHandoutRecord {
  volunteerKey: string;
  name: string;
  handedOutCount: number;
  handedOutAt?: string;
  handedOutBy?: string;
  handedOutShiftId?: string;
  note?: string;
}

export interface DayResponsible {
  name: string;
  phone?: string;
  email?: string;
}

export interface Event {
  id: string;
  name: string;
  createdAt: string;
  snapchatGroupUrl?: string;
  meetingPoint?: string;
  coordinatorPhone?: string;
  reminderExtraNote?: string;
  ticketHandouts?: Record<string, TicketHandoutRecord>;
  isSystemConfig?: boolean;
}

export interface Day {
  id: string; // e.g. '2026-08-01'
  eventId?: string; // Optional for backwards compatibility, but required for new days
  date: string; // ISO format or yyyy-mm-dd
  description?: string;
  dayManager?: DayResponsible;
  committeeResponsible?: DayResponsible;
}

export interface WaitlistEntry {
  id: string;
  userId?: string;
  name: string;
  ageGroup: AgeGroup;
  age?: string;
  phone?: string;
  email?: string;
  snapchat?: string;
  team?: string;
  tshirtSize?: TshirtSize;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  note?: string;
  createdAt: string;
}

export interface Shift {
  id: string;
  dayId: string;
  name: string; // e.g., 'Formiddag', 'Eftermiddag', 'Aften'
  description?: string;
  startTime: string;
  endTime: string;
  disableSelfSignup?: boolean;
  maxHelpers?: number | null; // Typical default: 24
  maxYouth?: number | null;   // Max youth (13-17 år) per shift, e.g., 8
  waitlist?: WaitlistEntry[];
  handoverNote?: string;
  handoverUpdatedAt?: string;
  handoverUpdatedBy?: string;
  reminderSentAt?: string;
  reminderSentBy?: string;
  reminderChannel?: 'sms' | 'email' | 'snapchat';
}

export interface SwapRequest {
  active: boolean;
  reason?: string;
  requestedAt: string;
}

export interface VolunteerContact {
  userId?: string;
  name: string;
  ageGroup: AgeGroup;
  age?: string;
  phone?: string;
  email?: string;
  snapchat?: string;
  team?: string; // Årgang / hold
  tshirtSize?: TshirtSize;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  note?: string;
  checkedIn?: boolean;
  swapRequest?: SwapRequest;
  createdAt?: string;
}

export interface TaskComment {
  id: string;
  text: string;
  createdAt: string;
  authorName?: string;
}

export type TaskStatus = 'ledig' | 'taget' | 'udført';

export interface Task {
  id: string;
  shiftId: string;
  title: string;
  description: string;
  assignedTo: string | null;
  assignees?: string[];
  volunteerDetails?: Record<string, VolunteerContact>;
  isDirectBooking?: boolean;
  maxHelpers?: number | null;
  comments: TaskComment[];
  status?: TaskStatus;
  startTime?: string;
  endTime?: string;
  order?: number;
}

export interface AdminAccount {
  email: string;
  name: string;
  role: AdminRole;
  allowedEventIds?: string[]; // Required when role === 'event_admin'
  addedBy?: string;
  addedAt: string;
}

export interface AdminAuditEntry {
  id: string;
  actorEmail: string;
  actorName: string;
  action: string;
  target?: string;
  timestamp: string;
}

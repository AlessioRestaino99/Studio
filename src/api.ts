import { DateTime } from 'luxon';
import { format } from 'date-fns';
import { zone } from '../shared/domain.js';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${url}`, {
    method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401 && !url.startsWith('/auth')) window.dispatchEvent(new Event('studio-expired'));
    throw new ApiError(response.status, error.message || 'Operazione non riuscita');
  }
  if (response.status === 204) return undefined as T;
  return response.headers.get('content-type')?.includes('octet-stream') ? await response.blob() as T : response.json();
}
export const rome = (value?: string) => value ? DateTime.fromISO(value, { zone }) : DateTime.now().setZone(zone);
export const date = (value?: string | null) => value ? value.length === 10 ? format(new Date(`${value}T12:00:00`), 'dd/MM/yyyy') : rome(value).toFormat('dd/MM/yyyy') : '—';
export const time = (value: string) => rome(value).toFormat('HH:mm');
export const stamp = (value: string) => `${date(value)} · ${time(value)}`;
export const age = (value: string) => value ? Math.floor(rome().startOf('day').diff(rome(value), 'years').years) : null;
export const minutes = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 60000);
export const download = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export interface Patient {
  id: string; firstName: string; lastName: string; birthDate: string; sex: string; taxCode: string;
  phone: string; email: string; address: string; city: string; postalCode: string; province: string;
  notes: string; status: 'active' | 'archived'; fictional: number; created: string; updated: string;
  lastVisit: string | null; nextVisit: string | null;
}
export interface Appointment {
  id: string; patientId: string; typeId: string; start: string; end: string; status: string;
  notes: string; firstName: string; lastName: string; type: string; fictional: number;
}
export interface Settings {
  name: string; operator: string; logo: string; days: number[]; opening: string; closing: string;
  duration: number; theme: 'light' | 'dark'; autoBackup: boolean; automaticAvailable: boolean; databaseName: string; workingHoursOnly?: boolean; accessMode: 'encrypted' | 'open' | 'legacy';
}
export interface AppointmentType { id: string; name: string; archived: number }
export interface Revision { id: string; number: number; author: string; created: string }
export interface Condition { condition: string; phase: string; notes: string; observed: string; surfaces: string[] }
export interface Tooth { fdi: number; conditions: Condition[]; comment: string }
export interface Chart { version: Revision | null; history: Revision[]; teeth: Tooth[]; toothDates: Record<number, string> }
export type OpenAppointment = (appointment?: Appointment, patient?: Patient, start?: string, end?: string) => void;
export type OpenPatient = (patient?: Patient, onSaved?: (value: Patient) => void) => void;

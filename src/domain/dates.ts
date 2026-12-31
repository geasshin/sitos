import type { ISODate } from './types';

const pad2 = (n: number) => String(n).padStart(2, '0');

export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayISO(): ISODate {
  return toISODate(new Date());
}

export function parseISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const dt = parseISO(iso);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function diffDays(a: ISODate, b: ISODate): number {
  const ms = parseISO(a).getTime() - parseISO(b).getTime();
  return Math.round(ms / 86_400_000);
}

/** Renvoie le lundi de la semaine contenant `iso`. */
export function startOfWeek(iso: ISODate): ISODate {
  const dt = parseISO(iso);
  const dow = dt.getDay(); // 0 = dimanche, 1 = lundi
  const offset = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + offset);
  return toISODate(dt);
}

/** Renvoie les 7 dates ISO d'une semaine (lundi → dimanche). */
export function weekDays(weekStart: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function isoWeekNumber(iso: ISODate): number {
  const d = parseISO(iso);
  const dayNum = d.getDay() || 7;
  d.setDate(d.getDate() + 4 - dayNum);
  const yearStart = new Date(d.getFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

const SHORT_DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const FULL_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const FULL_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function dayShortLabel(iso: ISODate): string {
  return SHORT_DAYS[parseISO(iso).getDay()];
}

export function dayFullLabel(iso: ISODate): string {
  return FULL_DAYS[parseISO(iso).getDay()];
}

export function dayNumber(iso: ISODate): number {
  return parseISO(iso).getDate();
}

export function formatShortDate(iso: ISODate): string {
  const d = parseISO(iso);
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

export function formatFullDate(iso: ISODate): string {
  const d = parseISO(iso);
  return `${FULL_DAYS[d.getDay()]} ${d.getDate()} ${FULL_MONTHS[d.getMonth()]}`;
}

export function formatWeekRange(weekStart: ISODate): string {
  const end = addDays(weekStart, 6);
  const a = parseISO(weekStart);
  const b = parseISO(end);
  if (a.getMonth() === b.getMonth()) {
    return `${a.getDate()} – ${b.getDate()} ${FULL_MONTHS[b.getMonth()]}`;
  }
  return `${a.getDate()} ${SHORT_MONTHS[a.getMonth()]} – ${b.getDate()} ${SHORT_MONTHS[b.getMonth()]}`;
}

export function relativeDayLabel(iso: ISODate, today: ISODate): string {
  const delta = diffDays(iso, today);
  if (delta === 0) return 'Aujourd’hui';
  if (delta === 1) return 'Demain';
  if (delta === -1) return 'Hier';
  return formatFullDate(iso);
}

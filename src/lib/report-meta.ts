import type { DriverReport, ReportCategory } from '@/api/driver';
import type { IconName } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

/** Muammo turlari — forma, ro'yxat va chat sarlavhasi uchun yagona jadval. */
export const REPORT_CATEGORIES: { key: ReportCategory; icon: IconName; label: string }[] = [
  { key: 'vehicle_issue', icon: 'construct-outline', get label() { return t.cat_vehicle_issue; } },
  { key: 'road_blocked', icon: 'warning-outline', get label() { return t.cat_road_blocked; } },
  { key: 'bin_broken', icon: 'trash-outline', get label() { return t.cat_bin_broken; } },
  { key: 'access_denied', icon: 'lock-closed-outline', get label() { return t.cat_access_denied; } },
  { key: 'other', icon: 'ellipsis-horizontal', get label() { return t.cat_other; } },
];

export function reportCategory(key: string) {
  return REPORT_CATEGORIES.find((c) => c.key === key);
}

export const REPORT_STATUS: Record<DriverReport['status'], { label: string; tone: 'red' | 'blue' | 'green' }> = {
  open: { get label() { return t.status_open; }, tone: 'red' },
  seen: { get label() { return t.status_seen; }, tone: 'blue' },
  resolved: { get label() { return t.status_resolved; }, tone: 'green' },
};

/** Xabar belgisi holat rangida — ochiq (qizil) xabar ko'zga tashlansin. */
export const REPORT_STATUS_ICON: Record<DriverReport['status'], { bg: string; fg: string }> = {
  get open() { return { bg: drv.dangerSoft, fg: drv.danger }; },
  get seen() { return { bg: drv.infoSoft, fg: drv.info }; },
  get resolved() { return { bg: drv.accentSoft, fg: drv.brandInk }; },
};

const pad = (n: number) => String(n).padStart(2, '0');

/** "11.11 · 14:05" */
export function reportWhen(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Chat pufakchasi vaqti: bugun — "14:05", aks holda "11.11 · 14:05". */
export function chatTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : reportWhen(iso);
}

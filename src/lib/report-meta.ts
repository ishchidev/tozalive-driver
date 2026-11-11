import type { DriverReport, ReportCategory } from '@/api/driver';
import type { IconName } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

/** Muammo turlari — forma, ro'yxat va chat sarlavhasi uchun yagona jadval. */
export const REPORT_CATEGORIES: { key: ReportCategory; icon: IconName; label: string }[] = [
  { key: 'vehicle_issue', icon: 'construct-outline', label: t.cat_vehicle_issue },
  { key: 'road_blocked', icon: 'warning-outline', label: t.cat_road_blocked },
  { key: 'bin_broken', icon: 'trash-outline', label: t.cat_bin_broken },
  { key: 'access_denied', icon: 'lock-closed-outline', label: t.cat_access_denied },
  { key: 'other', icon: 'ellipsis-horizontal', label: t.cat_other },
];

export function reportCategory(key: string) {
  return REPORT_CATEGORIES.find((c) => c.key === key);
}

export const REPORT_STATUS: Record<DriverReport['status'], { label: string; tone: 'red' | 'blue' | 'green' }> = {
  open: { label: t.status_open, tone: 'red' },
  seen: { label: t.status_seen, tone: 'blue' },
  resolved: { label: t.status_resolved, tone: 'green' },
};

/** Xabar belgisi holat rangida — ochiq (qizil) xabar ko'zga tashlansin. */
export const REPORT_STATUS_ICON: Record<DriverReport['status'], { bg: string; fg: string }> = {
  open: { bg: drv.dangerSoft, fg: drv.danger },
  seen: { bg: drv.infoSoft, fg: drv.info },
  resolved: { bg: drv.accentSoft, fg: drv.brand },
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

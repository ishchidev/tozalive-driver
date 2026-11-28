export interface AuthUser {
  id: string;
  role?: string;
  typ?: string;
  permissions: string[];
  /** Access to the MAPPER module (mapping:view or a god role). */
  canMap: boolean;
  /** Access to the DRIVER module (driver:view or a god role). */
  canDrive: boolean;
  /** May record: start sessions / push GPS / submit streets (mapping:edit). */
  canRecord: boolean;
  /** May WRITE in the DRIVER module: mark completions, submit problem reports
   *  (driver:edit or a god role). driver:view alone is read-only. */
  canDriveEdit: boolean;
  /** BOSHQARUV moduli: haydovchilar, topshiriq/xabar, kun holati
   *  (dispatch:view, dispetcher yoki god rol). Tumanga bog'langan xodim
   *  faqat o'z tumanini ko'radi — backend tekshiradi. */
  canManage: boolean;
  /** Haydovchiga topshiriq/xabar yuborish (dispatch:edit). */
  canManageEdit: boolean;
  /** Svod / nazorat hisobotlari (schedule:view). */
  canSvod: boolean;
}

const GOD_ROLES = new Set(['developer', 'super_admin']);
/** Rol darajasida XARITALASH huquqini beruvchi tizim rollari (per-user grant
 *  emas). `chizuvchi` — dala mapper roli (roles.policy.ts: faqat `mapping`). */
const MAPPER_ROLES = new Set(['chizuvchi']);
/** Rol darajasida HAYDOVCHI huquqini beruvchi tizim roli — `haydovchi`
 *  (roles.policy.ts: faqat `driver`, view+edit; bitta mashinaga cheklangan). */
const DRIVER_ROLES = new Set(['haydovchi']);
/** Dispetcher roli dispatch segmentiga to'liq kiradi (roles.policy.ts). */
const DISPATCH_ROLES = new Set(['dispatcher']);

/** Decode a JWT payload without verifying (client-side gating only; the backend
 *  is the real enforcement point). Base64url-safe, no external deps. */
function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    // Manual base64 decode (Hermes has no reliable atob).
    const chars =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    let buffer = 0;
    let bits = 0;
    for (const ch of padded) {
      if (ch === '=') break;
      const idx = chars.indexOf(ch);
      if (idx === -1) continue;
      buffer = (buffer << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out += String.fromCharCode((buffer >> bits) & 0xff);
      }
    }
    // Handle UTF-8 sequences.
    const json = decodeURIComponent(
      out
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Token muddati (ms). O'qib bo'lmasa null. */
export function tokenExpiresAt(token: string): number | null {
  const exp = decodeJwt(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

/** `allowExpired` — muddati o'tgan tokendan ham foydalanuvchini o'qiydi: refresh
 *  token bor paytda (masalan, internetsiz ochilganda) ilova ichida qolish uchun.
 *  Server baribir muddati o'tgan tokenni qabul qilmaydi. */
export function userFromToken(token: string, allowExpired = false): AuthUser | null {
  const payload = decodeJwt(token);
  if (!payload) return null;
  if (typeof payload.exp !== 'number') return null;
  if (!allowExpired && payload.exp * 1000 <= Date.now()) return null;
  const id = String(payload.sub ?? payload.id ?? '');
  if (!id) return null;
  const role = payload.role ? String(payload.role) : undefined;
  const typ = payload.typ ? String(payload.typ) : undefined;
  const permissions = Array.isArray(payload.permissions)
    ? payload.permissions.filter((p): p is string => typeof p === 'string')
    : [];
  const god = role ? GOD_ROLES.has(role) : false;
  const isMapper = role ? MAPPER_ROLES.has(role) : false;
  const isDriver = role ? DRIVER_ROLES.has(role) : false;
  const isDispatcher = role ? DISPATCH_ROLES.has(role) : false;
  return {
    id,
    role,
    typ,
    permissions,
    canMap: god || isMapper || permissions.includes('mapping:view'),
    canDrive: god || isDriver || permissions.includes('driver:view'),
    canRecord: god || isMapper || permissions.includes('mapping:edit'),
    canDriveEdit: god || isDriver || permissions.includes('driver:edit'),
    canManage: god || isDispatcher || permissions.includes('dispatch:view'),
    canManageEdit: god || isDispatcher || permissions.includes('dispatch:edit'),
    canSvod: god || permissions.includes('schedule:view'),
  };
}


// Ovozli yo'l ko'rsatish: QACHON va NIMA aytiladi. Tarmoqsiz, React'siz,
// native modulsiz — testda tekshiriladi. Ovozni o'ynatish `nav-voice-player`da.
import { turnKind, type TurnKind } from '@/lib/road-route';

/** Oldindan aytiladigan masofalar, metr (yozilgan ovoz bo'laklari shularga). */
export const DISTS = [100, 200, 300, 500, 1000, 2000] as const;
export type Dist = (typeof DISTS)[number];
/** Ovoz aytadigan burilishlar ("to'g'ri" — aytilmaydi). */
export type SpokenTurn = Exclude<TurnKind, 'straight'>;
export const SPOKEN_TURNS: SpokenTurn[] = ['left', 'right', 'uturn', 'roundabout', 'arrive'];

export type Cue =
  | { kind: 'turn'; turn: SpokenTurn; dist: Dist }
  | { kind: 'now'; turn: SpokenTurn }
  /** Yo'ldan chiqdi — yangi yo'l so'raldi. */
  | { kind: 'off' }
  /** Yo'l ko'rsatish yoqildi. */
  | { kind: 'start' }
  /** Mahalla hududiga kirdi. */
  | { kind: 'area' }
  /** Mahalla ichida: maqsad ko'chaga yetdi. */
  | { kind: 'street_enter' }
  /** Ko'cha tugadi — keyingisiga yo'l. */
  | { kind: 'street_done' }
  /** Ko'cha qolib ketdi. */
  | { kind: 'street_skipped' }
  /** Qolib ketgan ko'chaga qaytish. */
  | { kind: 'street_return' }
  /** Barcha ko'chalar o'tildi. */
  | { kind: 'streets_done' };

/** Ovoz bo'lagi nomi: assets/voice/uz/<id>.mp3 */
export function cueId(cue: Cue): string {
  switch (cue.kind) {
    case 'turn':
      return `${cue.turn}_${cue.dist}`;
    case 'now':
      return `${cue.turn}_now`;
    default:
      return cue.kind;
  }
}

/** Barcha ovoz bo'laklari — generatsiya skripti va o'ynatgich shu ro'yxatga tayanadi. */
const STREET_CUES = ['street_enter', 'street_done', 'street_skipped', 'street_return', 'streets_done'] as const;

export function allCues(): Cue[] {
  const out: Cue[] = [];
  for (const turn of SPOKEN_TURNS) {
    for (const dist of DISTS) out.push({ kind: 'turn', turn, dist });
    out.push({ kind: 'now', turn });
  }
  out.push({ kind: 'off' }, { kind: 'start' }, { kind: 'area' });
  for (const kind of STREET_CUES) out.push({ kind });
  return out;
}

// ---- Matnlar ----------------------------------------------------------------
// O'zbekcha: yozilgan ovoz uchun — RAQAMSIZ (sintezator raqamni noto'g'ri o'qiydi).
// Ruscha/inglizcha: telefonning o'z sintezatori o'qiydi.

const UZ_DIST: Record<Dist, string> = {
  100: 'Yuz metrdan keyin',
  200: 'Ikki yuz metrdan keyin',
  300: 'Uch yuz metrdan keyin',
  500: 'Besh yuz metrdan keyin',
  1000: 'Bir kilometrdan keyin',
  2000: 'Ikki kilometrdan keyin',
};
const UZ_TURN: Record<SpokenTurn, string> = {
  left: 'chapga buriling',
  right: 'o‘ngga buriling',
  uturn: 'orqaga qayriling',
  roundabout: 'aylanma yo‘lga kiring',
  arrive: 'manzilga yetasiz',
};
const UZ_NOW: Record<SpokenTurn, string> = {
  left: 'Hozir chapga buriling',
  right: 'Hozir o‘ngga buriling',
  uturn: 'Hozir orqaga qayriling',
  roundabout: 'Aylanma yo‘lga kiring',
  arrive: 'Manzilga yetib keldingiz',
};

const RU_DIST: Record<Dist, string> = {
  100: 'Через сто метров',
  200: 'Через двести метров',
  300: 'Через триста метров',
  500: 'Через пятьсот метров',
  1000: 'Через один километр',
  2000: 'Через два километра',
};
const RU_TURN: Record<SpokenTurn, string> = {
  left: 'поверните налево',
  right: 'поверните направо',
  uturn: 'развернитесь',
  roundabout: 'въезжайте на круговое движение',
  arrive: 'вы прибудете на место',
};
const RU_NOW: Record<SpokenTurn, string> = {
  left: 'Сейчас поверните налево',
  right: 'Сейчас поверните направо',
  uturn: 'Сейчас развернитесь',
  roundabout: 'Въезжайте на круговое движение',
  arrive: 'Вы прибыли на место',
};

const EN_DIST: Record<Dist, string> = {
  100: 'In one hundred meters',
  200: 'In two hundred meters',
  300: 'In three hundred meters',
  500: 'In five hundred meters',
  1000: 'In one kilometer',
  2000: 'In two kilometers',
};
const EN_TURN: Record<SpokenTurn, string> = {
  left: 'turn left',
  right: 'turn right',
  uturn: 'make a U-turn',
  roundabout: 'enter the roundabout',
  arrive: 'you will arrive',
};
const EN_NOW: Record<SpokenTurn, string> = {
  left: 'Turn left now',
  right: 'Turn right now',
  uturn: 'Make a U-turn now',
  roundabout: 'Enter the roundabout',
  arrive: 'You have arrived',
};

const TEXT = {
  uz: {
    dist: UZ_DIST, turn: UZ_TURN, now: UZ_NOW,
    off: 'Siz yo‘ldan chiqdingiz. Yangi yo‘l tuzilmoqda.',
    start: 'Yo‘l ko‘rsatish boshlandi.',
    area: 'Hududga yetib keldingiz. Ishni boshlashingiz mumkin.',
    street_enter: 'Ko‘chaga yetdingiz. Ko‘cha oxirigacha yuring.',
    street_done: 'Ko‘cha tugadi. Keyingi ko‘chaga yuring.',
    street_skipped: 'Diqqat! Bitta ko‘cha qolib ketdi. Keyin unga qaytasiz.',
    street_return: 'Endi qolib ketgan ko‘chaga qayting.',
    streets_done: 'Barcha ko‘chalar o‘tildi. Ishni yakunlashingiz mumkin.',
  },
  ru: {
    dist: RU_DIST, turn: RU_TURN, now: RU_NOW,
    off: 'Вы сошли с маршрута. Строится новый маршрут.',
    start: 'Навигация началась.',
    area: 'Вы на месте. Можно начинать работу.',
    street_enter: 'Вы на улице. Проезжайте её до конца.',
    street_done: 'Улица пройдена. Езжайте к следующей.',
    street_skipped: 'Внимание! Одна улица пропущена. Вы вернётесь к ней позже.',
    street_return: 'Теперь вернитесь к пропущенной улице.',
    streets_done: 'Все улицы пройдены. Можно завершать работу.',
  },
  en: {
    dist: EN_DIST, turn: EN_TURN, now: EN_NOW,
    off: 'You left the route. Finding a new route.',
    start: 'Navigation started.',
    area: 'You have reached the area. You can start work.',
    street_enter: 'You are on the street. Drive it to the end.',
    street_done: 'Street finished. Go to the next one.',
    street_skipped: 'Attention! A street was missed. You will return to it later.',
    street_return: 'Now go back to the missed street.',
    streets_done: 'All streets are done. You can finish the work.',
  },
} as const;
export type VoiceLang = keyof typeof TEXT;

export function cueText(cue: Cue, lang: VoiceLang): string {
  const t = TEXT[lang];
  switch (cue.kind) {
    case 'turn':
      return `${t.dist[cue.dist]} ${t.turn[cue.turn]}.`;
    case 'now':
      return `${t.now[cue.turn]}.`;
    default:
      return t[cue.kind];
  }
}

// ---- Qachon aytiladi ---------------------------------------------------------

/** Tezlik noma'lum yoki juda past bo'lsa shu olinadi (~30 km/soat). */
const MIN_SPEED = 8;
/** "Hozir" — burilishga shuncha soniya (yoki kamida NOW_MIN_M) qolganda. */
const NOW_S = 6;
const NOW_MIN_M = 35;
/** Oldindan ogohlantirish — burilishga shuncha soniya qolganda (shahar ~300 m). */
const EARLY_S = 30;
const EARLY_MIN_M = 250;
/** Trassada (≥ 60 km/soat) yana oldinroq, 1–2 km dan. */
const FAR_SPEED = 16;
const FAR_S = 80;
/** Bir xil manevr: marshrut oxirigacha qolgan masofa shu farqdan oshmasa. */
const SAME_STEP_M = 40;
/** "Yo'ldan chiqdingiz" ketma-ket aytilmasin. */
const OFF_REPEAT_MS = 45_000;

export interface AnnouncerInput {
  /** Marshrut identifikatori — yangisi kelsa bosqichlar qaytadan boshlanadi. */
  routeId: string;
  leftM: number;
  next: { maneuver: string; meters: number };
  /** m/s; noma'lum bo'lsa null. */
  speed: number | null;
  /** Haydovchi yo'ldan chiqdi (qayta hisoblash so'ralmoqda). */
  off: boolean;
  now: number;
}

interface StepState {
  routeId: string;
  /** Manevrdan keyin marshrut oxirigacha qoladigan masofa — manevrning "manzili". */
  afterM: number;
  turn: SpokenTurn;
  said: Set<'far' | 'early' | 'now'>;
}

/** Aytilgan masofa: ovoz bo'laklaridagi eng yaqin qiymat (280 → "300 m", 1300 → "1 km"). */
export function pickDist(meters: number): Dist {
  let best: Dist = DISTS[0];
  for (const d of DISTS) if (Math.abs(d - meters) < Math.abs(best - meters)) best = d;
  return best;
}

/**
 * Har GPS yangilanishida chaqiriladi; aytiladigan gap bo'lsa qaytaradi.
 * Har manevr uchun ko'pi bilan uch marta: uzoqdan (trassada), oldindan, "hozir".
 */
export function createAnnouncer() {
  let step: StepState | null = null;
  let offAt = -Infinity;
  let wasOff = false;

  return function update(input: AnnouncerInput): Cue | null {
    if (input.off) {
      const fresh = !wasOff && input.now - offAt > OFF_REPEAT_MS;
      wasOff = true;
      if (fresh) {
        offAt = input.now;
        step = null;
        return { kind: 'off' };
      }
      return null;
    }
    wasOff = false;

    const kind = turnKind(input.next.maneuver);
    if (kind === 'straight') return null;
    const turn = kind;
    const dist = Math.max(0, input.next.meters);
    const afterM = input.leftM - dist;
    if (
      !step ||
      step.routeId !== input.routeId ||
      step.turn !== turn ||
      Math.abs(step.afterM - afterM) > SAME_STEP_M
    ) {
      // Yangi marshrut kelganda xuddi o'sha manevr bo'lsa — qayta aytilmaydi.
      const keep = step && step.turn === turn && Math.abs(step.afterM - afterM) <= SAME_STEP_M ? step.said : new Set<'far' | 'early' | 'now'>();
      step = { routeId: input.routeId, afterM, turn, said: keep };
    } else {
      step.afterM = afterM;
    }

    const v = Math.max(MIN_SPEED, input.speed ?? 0);
    const nowM = Math.max(NOW_MIN_M, v * NOW_S);
    const earlyM = Math.max(EARLY_MIN_M, v * EARLY_S);

    if (dist <= nowM) {
      if (step.said.has('now')) return null;
      step.said.add('now').add('early').add('far');
      return { kind: 'now', turn };
    }
    if (dist <= earlyM * 1.25) {
      if (step.said.has('early')) return null;
      step.said.add('early').add('far');
      // Juda yaqin (<100 m, lekin "hozir"dan uzoq) — baribir "100 m" aytiladi.
      return { kind: 'turn', turn, dist: pickDist(dist) };
    }
    if (v >= FAR_SPEED && dist >= 900 && dist <= Math.max(2200, v * FAR_S)) {
      if (step.said.has('far')) return null;
      step.said.add('far');
      return { kind: 'turn', turn, dist: pickDist(Math.min(dist, 2000)) };
    }
    return null;
  };
}

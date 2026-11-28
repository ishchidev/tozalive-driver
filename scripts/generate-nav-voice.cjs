#!/usr/bin/env node
// O'zbekcha ovozli yo'l ko'rsatish bo'laklarini Aisha TTS orqali yaratadi.
//   node scripts/generate-nav-voice.cjs --env ../backend/.env [--provider aisha|voicelab] [--force]
// Natija: assets/voice/uz/<id>.wav (16 kHz mono, boshi/oxiridagi jimlik kesilgan)
// va src/lib/nav-voice-clips.ts. Mavjud fayllar qayta yaratilmaydi (--force bo'lmasa).
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'assets/voice/uz');
const CLIPS_TS = path.join(ROOT, 'src/lib/nav-voice-clips.ts');
const RATE = 16000;

function load(file, stubs = {}) {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = module.paths;
  mod.require = (id) => (id in stubs ? stubs[id] : require(id));
  mod._compile(out.outputText, file);
  return mod.exports;
}

function readEnv(file) {
  const env = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

/** WAV (PCM 16-bit) → mono Int16Array va chastota. */
function parseWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('WAV emas');
  let off = 12;
  let fmt = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    let size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    } else if (id === 'data') {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16) throw new Error(`qo'llanmaydigan WAV: ${JSON.stringify(fmt)}`);
      if (size === 0xffffffff || body + size > buf.length) size = buf.length - body;
      const frames = Math.floor(size / 2 / fmt.channels);
      const pcm = new Int16Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < fmt.channels; c++) sum += buf.readInt16LE(body + (i * fmt.channels + c) * 2);
        pcm[i] = Math.round(sum / fmt.channels);
      }
      return { pcm, rate: fmt.rate };
    }
    off = body + size + (size % 2);
  }
  throw new Error('WAV ichida data yo‘q');
}

function resample(pcm, from, to) {
  if (from === to) return pcm;
  const n = Math.floor((pcm.length * to) / from);
  const out = new Int16Array(n);
  const ratio = from / to;
  for (let i = 0; i < n; i++) {
    // Oddiy past chastotali filtr: oraliqdagi namunalar o'rtachasi.
    const a = i * ratio;
    const b = Math.min(pcm.length, a + ratio);
    let sum = 0;
    let cnt = 0;
    for (let j = Math.floor(a); j < Math.ceil(b); j++) {
      sum += pcm[j];
      cnt++;
    }
    out[i] = cnt ? Math.round(sum / cnt) : 0;
  }
  return out;
}

/** Boshi va oxiridagi jimlik kesiladi, chetlarida 60 ms qoladi; ovoz balandligi tenglanadi. */
function trimAndNormalize(pcm, rate) {
  const win = Math.round(rate * 0.02);
  let peak = 0;
  for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  const gate = peak * 0.04;
  const loud = (i) => {
    let m = 0;
    for (let j = i; j < Math.min(pcm.length, i + win); j++) m = Math.max(m, Math.abs(pcm[j]));
    return m > gate;
  };
  let start = 0;
  while (start < pcm.length && !loud(start)) start += win;
  let end = pcm.length;
  while (end > start && !loud(Math.max(0, end - win))) end -= win;
  const pad = Math.round(rate * 0.06);
  const cut = pcm.slice(Math.max(0, start - pad), Math.min(pcm.length, end + pad));
  const gain = peak ? Math.min(4, (32767 * 0.89) / peak) : 1;
  return cut.map((v) => Math.max(-32768, Math.min(32767, Math.round(v * gain))));
}

function writeWav(pcm, rate) {
  const data = Buffer.alloc(pcm.length * 2);
  pcm.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

async function tts(base, key, text) {
  const form = new FormData();
  form.append('transcript', text);
  const res = await fetch(`${base}/api/v1/tts/post/`, {
    method: 'POST',
    headers: { 'X-Api-Key': key },
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`TTS HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  if (!json.audio_path) throw new Error('audio_path yo‘q');
  const audio = await fetch(json.audio_path, { signal: AbortSignal.timeout(60_000) });
  if (!audio.ok) throw new Error(`audio HTTP ${audio.status}`);
  return Buffer.from(await audio.arrayBuffer());
}

/** VoiceLab (`@voicelab/sdk`, backend'dagi bilan bir xil) — WAV qaytaradi. */
async function ttsVoiceLab(env, text) {
  const { VoiceLab } = require(require.resolve('@voicelab/sdk', { paths: [path.resolve(ROOT, '../backend/services/ai-assistant')] }));
  const client = new VoiceLab({ apiKey: env.VOICELAB_API_KEY });
  const speed = Number(env.VOICELAB_TTS_SPEED) > 0 ? Number(env.VOICELAB_TTS_SPEED) : 1;
  const res = await client.tts.synthesize({ text, language: 'uz', voiceId: env.VOICELAB_VOICE_ID_UZ || env.VOICELAB_VOICE_ID, speed });
  return Buffer.from(res.audio);
}

function writeClipsTs(ids) {
  const lines = ids.map((id) => `  ${id}: require('../../assets/voice/uz/${id}.wav'),`);
  fs.writeFileSync(
    CLIPS_TS,
    [
      "// AVTOMATIK YARATILADI: scripts/generate-nav-voice.cjs. Qo'lda o'zgartirmang.",
      "// O'zbekcha ovoz bo'laklari (assets/voice/uz). Bo'lak yo'q bo'lsa — telefon sintezatori.",
      'export const UZ_CLIPS: Record<string, number> = {',
      ...lines,
      '};',
      '',
    ].join('\n'),
  );
}

async function main() {
  const args = process.argv.slice(2);
  const envAt = args.indexOf('--env');
  const env = envAt >= 0 ? readEnv(path.resolve(args[envAt + 1])) : process.env;
  const provAt = args.indexOf('--provider');
  const provider = provAt >= 0 ? args[provAt + 1] : 'aisha';
  const key = provider === 'voicelab' ? env.VOICELAB_API_KEY : env.AISHA_API_KEY;
  const base = (env.AISHA_BASE_URL || 'https://back.aisha.group').replace(/\/+$/, '');
  if (!key) throw new Error(`${provider} kaliti topilmadi (--env <fayl>)`);
  const say = (text) => (provider === 'voicelab' ? ttsVoiceLab(env, text) : tts(base, key, text));
  const force = args.includes('--force');

  const road = load(path.join(ROOT, 'src/lib/road-route.ts'));
  const voice = load(path.join(ROOT, 'src/lib/nav-voice.ts'), { '@/lib/road-route': road });
  fs.mkdirSync(OUT, { recursive: true });

  const ids = [];
  let bytes = 0;
  for (const cue of voice.allCues()) {
    const id = voice.cueId(cue);
    const file = path.join(OUT, `${id}.wav`);
    if (force || !fs.existsSync(file)) {
      const text = voice.cueText(cue, 'uz');
      const { pcm, rate } = parseWav(await say(text));
      fs.writeFileSync(file, writeWav(trimAndNormalize(resample(pcm, rate, RATE), RATE), RATE));
      console.log(`${id}: ${text}`);
    }
    ids.push(id);
    bytes += fs.statSync(file).size;
  }
  writeClipsTs(ids);
  console.log(`${ids.length} ta bo'lak, ${(bytes / 1024).toFixed(0)} KB`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

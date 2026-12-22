import React, { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Star, TrendingUp, Minus, TrendingDown, XCircle, Plus, X, Edit2, Trash2, AlertTriangle, Crown, Pencil, Check, ListOrdered, Snowflake, Medal, Award, ChevronDown } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Sector } from 'recharts';
import { toCanvas } from 'html-to-image';

/* ---------- Цвета ---------- */
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const hexToRgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const rgbToHex = (rgb) => `#${rgb.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
const hexToRgba = (hex, a) => `rgba(${hexToRgb(hex).join(', ')}, ${a})`;
const mix = (a, b, f) => { const to = hexToRgb(b); return rgbToHex(hexToRgb(a).map((v, i) => v + (to[i] - v) * f)); };

const hexToHsl = (hex) => {
  const [r, g, b] = hexToRgb(hex).map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l: l * 100 };
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: (l > 0.5 ? d / (2 - max - min) : d / (max + min)) * 100, l: l * 100 };
};

const hslToHex = (h, s, l) => {
  const ln = l / 100, c = (1 - Math.abs(2 * ln - 1)) * (s / 100), x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = ln - c / 2;
  const sectors = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]];
  return rgbToHex((sectors[Math.floor(h / 60)] || sectors[5]).map(v => (v + m) * 255));
};

const getLabelColor = (hex) => {
  const { l } = hexToHsl(hex);
  return l < 50 ? '#ffffff' : l > 55 ? '#111827' : rgbToHex(hexToRgb(hex).map(v => 255 - v));
};

/* ---------- Тиры и палитры ---------- */
const TIER_RANGES = { TOP: [4.5, 5], POP: [3.75, 4.5], MOP: [2.5, 3.75], FLOP: [1, 2.5], STOP: [0, 1] };
const TIER_ORDER = ['TOP', 'POP', 'MOP', 'FLOP', 'STOP'];
const TIER_ICONS = [Star, TrendingUp, Minus, TrendingDown, XCircle];

const getRankLabel = (score) => TIER_ORDER.find(label => score >= TIER_RANGES[label][0]) || 'STOP';
const getTierMid = (label) => (TIER_RANGES[label][0] + TIER_RANGES[label][1]) / 2;
// Порог отклонения от середины тира — 5% его ширины
const getTierThreshold = (label) => (TIER_RANGES[label][1] - TIER_RANGES[label][0]) * 0.05;

const average = (list) => list.reduce((a, v) => a + v, 0) / list.length;

const makePalette = (colors) => {
  const tiers = TIER_ORDER.map((label, i) => ({ label, icon: TIER_ICONS[i], ...colors[label] }));
  const byLabel = Object.fromEntries(tiers.map(t => {
    const accent = mix(t.bgColor, t.rowBgColor, 0.5);
    return [t.label, { ...t, accent, color: t.label === 'TOP' ? t.bgColor : accent }];
  }));
  const minSaturation = average(tiers.map(t => hexToHsl(t.listBgColor).s));
  const maxSaturation = average(tiers.map(t => hexToHsl(t.bgColor).s));
  return {
    tiers,
    byLabel,
    minSaturation,
    maxSaturation,
    ratingSaturation: minSaturation + (maxSaturation - minSaturation) * 0.9,
    titleGradient: `linear-gradient(to right, ${TIER_ORDER.map(l => byLabel[l].accent).join(', ')})`,
  };
};

const SEASON_PALETTE = makePalette({
  TOP:  { bgColor: '#0b6b3a', rowBgColor: '#8fe6b4', listBgColor: '#074023' },
  POP:  { bgColor: '#3f8f4a', rowBgColor: '#b3e6b9', listBgColor: '#26562c' },
  MOP:  { bgColor: '#d4a017', rowBgColor: '#f5dc90', listBgColor: '#7f600e' },
  FLOP: { bgColor: '#c2571a', rowBgColor: '#f0b48f', listBgColor: '#743410' },
  STOP: { bgColor: '#b3122b', rowBgColor: '#f4929f', listBgColor: '#6b0b1a' },
});

const REGULAR_PALETTE = makePalette({
  TOP:  { bgColor: '#0d634b', rowBgColor: '#8ee6ce', listBgColor: '#083b2d' },
  POP:  { bgColor: '#88b407', rowBgColor: '#daeea0', listBgColor: '#526c04' },
  MOP:  { bgColor: '#F59E0B', rowBgColor: '#fad38f', listBgColor: '#7f5305' },
  FLOP: { bgColor: '#c2571a', rowBgColor: '#f0b48f', listBgColor: '#743410' },
  STOP: { bgColor: '#e75151', rowBgColor: '#f49494', listBgColor: '#8b3131' },
});

const NOP_TIER = { label: 'NOP', icon: null, bgColor: '#585855', rowBgColor: '#b0afac' };

const getBlendColor = (palette, score) => {
  const value = clamp(score, 0, 5);
  const label = getRankLabel(value);
  const current = palette.byLabel[label].color;
  if (label === 'TOP' || label === 'STOP') return current;

  const [min, max] = TIER_RANGES[label];
  const offset = value - getTierMid(label);
  const threshold = getTierThreshold(label);
  if (Math.abs(offset) <= threshold) return current;

  const weight = 0.5 * clamp((Math.abs(offset) - threshold) / ((max - min) / 2 - threshold), 0, 1);
  const neighbor = TIER_ORDER[TIER_ORDER.indexOf(label) + (offset > 0 ? -1 : 1)];
  return mix(current, palette.byLabel[neighbor].color, weight);
};

const getRatingColor = (palette, score) => {
  if (getRankLabel(clamp(score, 0, 5)) === 'TOP') return palette.byLabel.TOP.bgColor;
  const { h, l } = hexToHsl(getBlendColor(palette, score));
  return hslToHex(h, palette.ratingSaturation, l);
};

/* ---------- Шрифты и стили ---------- */
const APP_FONT = "'Inter', sans-serif";
const DISPLAY_FONT = "'Orbitron', sans-serif";
const FONT_LINK_ID = 'app-inter-font';
const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Inter:wght@100..900&family=Orbitron:wght@400..900&display=swap';

const META_TITLE_WEIGHT = 900;
const META_ARTIST_WEIGHT = 500;

const metaStyle = (fontWeight) => ({
  fontFamily: APP_FONT,
  fontWeight,
  fontVariantCaps: 'small-caps',
  fontSynthesis: 'small-caps',
  letterSpacing: '0.04em',
});

const clipText = (backgroundImage) => ({ backgroundImage, color: 'transparent', WebkitBackgroundClip: 'text', backgroundClip: 'text' });

// .font-orbitron по специфичности перебивает селекторы элементов, в том числе на tspan диаграммы
const FONT_CSS = `
  :root { --app-font: ${APP_FONT}; --display-font: ${DISPLAY_FONT}; --header-date-size: 1.125rem; }
  @media (min-width: 640px) { :root { --header-date-size: 1.5rem; } }
  html, body, #root, button, input, textarea, select, .font-sans, svg text, svg tspan { font-family: var(--app-font) !important; }
  .font-orbitron { font-family: var(--display-font) !important; }
  input.meta-input, select.meta-input { font-family: var(--app-font) !important; font-variant-caps: small-caps; font-synthesis: small-caps; }
  select.meta-input option { background: #111; color: #fff; }
  html, body { font-synthesis: none; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
`;

const useAppFont = () => {
  useEffect(() => {
    const existing = document.getElementById(FONT_LINK_ID);
    if (existing) {
      if (existing.getAttribute('href') !== FONT_HREF) existing.setAttribute('href', FONT_HREF);
      return;
    }
    const link = (props) => Object.assign(document.createElement('link'), props);
    document.head.append(
      link({ rel: 'preconnect', href: 'https://fonts.googleapis.com' }),
      link({ rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' }),
      link({ id: FONT_LINK_ID, rel: 'stylesheet', href: FONT_HREF }),
    );
  }, []);
};

/* ---------- Экспорт ---------- */
const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const EXPORT_FONTS = ["900 1em 'Inter'", "500 1em 'Inter'", "400 1em 'Inter'", "900 1em 'Orbitron'", "800 1em 'Orbitron'", "700 1em 'Orbitron'"];

const exportElement = async (ref, fileName) => {
  const element = ref.current;
  if (!element) return;
  try {
    if (document.fonts?.load) await Promise.all(EXPORT_FONTS.map(f => document.fonts.load(f, 'AaБб0'))).catch(() => {});
    await document.fonts?.ready;
    const w = Math.max(1, element.offsetWidth), h = Math.max(1, element.offsetHeight);
    // Ширина 3840 px с ограничениями по площади (80 Мп) и стороне (16384 px)
    const pixelRatio = Math.max(1, Math.min(3840 / w, Math.sqrt(80_000_000 / (w * h)), 16384 / Math.max(w, h)));
    const canvas = await toCanvas(element, { pixelRatio, backgroundColor: '#000000', cacheBust: true, skipFonts: false, style: { margin: '0' } });
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))), 'image/jpeg', 1));
    downloadBlob(blob, `${fileName}.jpg`);
  } catch (err) {
    console.error('Export failed', err);
  }
};

/* ---------- Недели ---------- */
const getWeekInfo = (date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const weekYear = d.getUTCFullYear();
  return { weekNumber: Math.ceil(((d - Date.UTC(weekYear, 0, 1)) / 86400000 + 1) / 7), weekYear };
};

const getWeeksInYear = (year) => getWeekInfo(new Date(year, 11, 28)).weekNumber;
const isValidWeekNumber = (v) => Number.isInteger(v) && v >= 1 && v <= 53;
const isValidWeekYear = (v) => Number.isInteger(v) && v >= 2000 && v <= 2100;
const isValidWeek = (week, year) => isValidWeekNumber(week) && isValidWeekYear(year) && week <= getWeeksInYear(year);

const getDateRangeText = (week, year) => {
  const monday = 5 - (new Date(Date.UTC(year, 0, 4)).getUTCDay() || 7) + (week - 1) * 7;
  const start = new Date(year, 0, monday), end = new Date(year, 0, monday + 6);
  const month = (d) => d.toLocaleDateString('en-US', { month: 'short' });
  const from = `${month(start)} ${start.getDate()}`, endYear = end.getFullYear();
  if (start.getFullYear() !== endYear) return `${from}, ${start.getFullYear()} – ${month(end)} ${end.getDate()}, ${endYear}`;
  const to = start.getMonth() === end.getMonth() ? end.getDate() : `${month(end)} ${end.getDate()}`;
  return `${from} – ${to}, ${endYear}`;
};

/* ---------- Релизы и оценки ---------- */
const RELEASE_TYPES = ['Single', 'Maxi-Single', 'EP', 'LP'];
const DEFAULT_RELEASE_TYPE = 'LP';

const normalizeKeyPart = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const getReleaseKey = (title, artist) => `${normalizeKeyPart(title)}\u0000${normalizeKeyPart(artist)}`;
const isSameRelease = (a, b) => a.title === b.title && a.artist === b.artist;
const compareReleases = (a, b) => (b.score ?? -1) - (a.score ?? -1);
const clampRating = (v) => clamp(v, 0, 1000);
const parseRating = (text) => {
  const n = parseFloat(String(text ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? clampRating(n) : null;
};
const ratingToText = (v) => (v === null || v === undefined ? '' : String(parseFloat(Number(v).toFixed(6))));
const computeScore = (ratings) => (ratings.length ? clamp(average(ratings) / 200, 0, 5) : null);
const hasValue = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const formatScore = (score) => {
  const s = score.toFixed(3);
  return s.endsWith('0') ? score.toFixed(2) : s;
};

const normalizeRelease = (item) => {
  let ratings = [];
  if (Array.isArray(item?.ratings)) {
    ratings = item.ratings.filter(hasValue).map(v => clampRating(Number(v)));
  } else if (hasValue(item?.score)) {
    // Старый формат: одна оценка score (0–5) и, возможно, исходный ввод inputScore
    const fromScore = clamp(Number(item.score), 0, 5) * 200;
    const input = parseFloat(item.inputScore);
    const useInput = Number.isFinite(input) && Math.abs(clampRating(input) - fromScore) < 1e-6;
    ratings = [useInput ? clampRating(input) : parseFloat(fromScore.toFixed(6))];
  }
  const text = (v) => (typeof v === 'string' ? v : '');
  return {
    title: text(item?.title),
    artist: text(item?.artist),
    type: RELEASE_TYPES.includes(item?.type) ? item.type : DEFAULT_RELEASE_TYPE,
    coverLink: text(item?.coverLink),
    ratings,
    score: computeScore(ratings),
  };
};

const sanitizeReleases = (items) => {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items
    .map(normalizeRelease)
    .filter(r => {
      const key = getReleaseKey(r.title, r.artist);
      if (!r.title || !r.artist || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(compareReleases);
};

/* ---------- Хранение сессии ---------- */
const SESSION_ID_KEY = 'fresh_pack_session_id';
const DB_STORE = 'sessions';
const STALE_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

const getSessionId = () => {
  try {
    let id = sessionStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch (err) {
    console.error('sessionStorage is unavailable', err);
    return null;
  }
};

let dbPromise = null;
const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open('fresh_pack', 1);
      request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
};

const getStore = async (mode) => (await openDb()).transaction(DB_STORE, mode).objectStore(DB_STORE);

const loadSession = async (id) => {
  const store = await getStore('readonly');
  return new Promise((resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
};

const saveSession = async (id, data) => {
  const store = await getStore('readwrite');
  return new Promise((resolve, reject) => {
    const tx = store.transaction;
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
    store.put({ ...data, updatedAt: Date.now() }, id);
  });
};

const pruneOldSessions = async (currentId) => {
  try {
    localStorage.removeItem('fresh_pack_session');
    localStorage.removeItem('fresh_pack_last_active');
  } catch {}
  const request = (await getStore('readwrite')).openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    if (cursor.key !== currentId && Date.now() - (cursor.value?.updatedAt ?? 0) > STALE_SESSION_MS) cursor.delete();
    cursor.continue();
  };
};

/* ---------- Расчёт рейтинга ---------- */
const CATEGORY_WEIGHTS = { TOP: 1.10, POP: 1.05, MOP: 1.00, FLOP: 0.95, STOP: 0.90 };
const STOP_SLOTS = [[0.1, 10], [0.25, 6], [0.5, 4], [0.75, 2]];
const EMPTY_STAR_COLOR = '#585858';

const getReleaseWeight = (score, label) => {
  const [min, max] = TIER_RANGES[label];
  return CATEGORY_WEIGHTS[label] + 0.04 * (clamp((score - min) / (max - min), 0, 1) - 0.5);
};

const isPerfectScore = (score) => score !== null && score !== undefined && score >= 5;

const getPodiumInfo = (label, releases) => {
  const goldCount = label === 'TOP' ? releases.filter(r => isPerfectScore(r.score)).length : 0;
  return { goldCount, hasPodium: goldCount > 0 && releases.length >= goldCount + 2 };
};

const getTierSlotCount = (label, releases) => {
  if (label === 'STOP') return releases.reduce((a, r) => a + (STOP_SLOTS.find(([max]) => r.score <= max)?.[1] ?? 1), 0);
  const { goldCount, hasPodium } = getPodiumInfo(label, releases);
  // Золото — 5 слотов, серебро — 3, бронза — 2, остальные — 1
  return goldCount * 5 + (hasPodium ? 5 : 0) + releases.length - goldCount - (hasPodium ? 2 : 0);
};

const computeMetrics = (releases, palette) => {
  const grouped = { TOP: [], POP: [], MOP: [], FLOP: [], STOP: [], NOP: [] };
  releases.forEach(r => grouped[r.score === null ? 'NOP' : getRankLabel(r.score)].push(r));

  const base = palette.tiers.map(({ label, bgColor, rowBgColor }) => {
    const list = grouped[label];
    const scores = list.map(r => r.score);
    return {
      label,
      bgColor,
      rowBgColor,
      count: list.length,
      slots: getTierSlotCount(label, list),
      val: list.reduce((a, r) => a + getReleaseWeight(r.score, label), 0),
      minScore: list.length ? Math.min(...scores) : null,
      maxScore: list.length ? Math.max(...scores) : null,
      avgScore: list.length ? average(scores) : null,
    };
  });

  const totalWeight = base.reduce((a, s) => a + s.val, 0);
  base.forEach(s => { s.ratio = totalWeight > 0 ? s.val / totalWeight : 0; });
  const ranked = base.filter(s => s.count).sort((a, b) => (b.slots - a.slots) || (b.ratio - a.ratio));
  const { minSaturation, maxSaturation } = palette;

  const stats = base.map(s => {
    const saturation = !s.count ? minSaturation
      : ranked.length === 1 ? 100
      : minSaturation + (1 - (ranked.indexOf(s) + 0.5) / ranked.length) * (maxSaturation - minSaturation);
    const rowL = hexToHsl(s.rowBgColor).l;
    const lightness = rowL + (hexToHsl(s.bgColor).l - rowL) * clamp(s.slots / 10, 0, 1);
    const hueColor = s.avgScore === null ? s.bgColor
      : s.label === 'TOP' || s.label === 'STOP' ? palette.byLabel[s.label].color
      : getBlendColor(palette, s.avgScore);
    return { ...s, color: hslToHex(hexToHsl(hueColor).h, saturation, lightness) };
  });

  const scored = releases.filter(r => r.score !== null);
  return {
    grouped,
    stats,
    dominant: stats.reduce((p, c) => (c.val > p.val ? c : p)),
    avg: scored.length ? average(scored.map(r => r.score)) : 0,
    isNA: !scored.length,
  };
};

/* ---------- Модальные окна ---------- */
const ReleaseFormModal = ({ onClose, onSave, initialData, releases }) => {
  const [form, setForm] = useState(() => ({
    title: initialData?.title ?? '',
    artist: initialData?.artist ?? '',
    type: initialData?.type ?? '',
    coverLink: initialData?.coverLink ?? '',
  }));
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);
  const setField = (name, value) => setForm(prev => ({ ...prev, [name]: value }));

  const handleFileChange = ({ target }) => {
    const file = target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setField('coverLink', reader.result);
      reader.readAsDataURL(file);
    }
    target.value = '';
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = form.title.trim(), artist = form.artist.trim();
    if (!title || !artist) return setError('Fill title and artist');
    if (!RELEASE_TYPES.includes(form.type)) return setError('Choose type');
    const newKey = getReleaseKey(title, artist);
    const originalKey = initialData ? getReleaseKey(initialData.title, initialData.artist) : null;
    if (newKey !== originalKey && releases.some(r => getReleaseKey(r.title, r.artist) === newKey)) return setError('Release already exists');
    onSave({ title, artist, type: form.type, coverLink: form.coverLink });
    onClose();
  };

  const fieldClass = 'meta-input w-full bg-white/5 border border-white/10 rounded-xl md:rounded-2xl py-2 md:py-6 text-[10px] md:text-3xl focus:outline-none focus:border-white/20';

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 md:p-8 bg-black/80 backdrop-blur-sm">
      <div className="bg-[#111] w-full max-w-xs md:max-w-none md:h-full rounded-[2rem] md:rounded-[3rem] border border-white/10 shadow-2xl font-sans overflow-hidden md:flex md:flex-col">
        <div className="px-6 py-4 md:px-12 md:py-8 border-b border-white/5 bg-white/5 flex justify-between items-center">
          <span className="text-[10px] md:text-2xl font-black uppercase tracking-widest text-white/70">{initialData ? 'Edit Release' : 'New Entry'}</span>
          <button type="button" onClick={onClose} className="text-white/30 hover:text-white hover:bg-white/5 p-1 md:p-3 rounded-full transition-all">
            <X className="size-[18px] md:size-9" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 md:flex-1 md:min-h-0 md:overflow-y-auto md:flex md:flex-col md:items-center md:justify-center md:space-y-0 md:gap-12 md:p-12">
          <div className="flex flex-col items-center">
            <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleFileChange} />
            <div onClick={() => fileInputRef.current?.click()} className="w-20 h-20 md:w-72 md:h-72 rounded-2xl md:rounded-3xl border-2 border-dashed border-white/10 bg-white/5 flex items-center justify-center cursor-pointer overflow-hidden group">
              {form.coverLink
                ? <img src={form.coverLink} className="w-full h-full object-cover" alt="" />
                : <Plus className="size-5 md:size-16 text-white/20 group-hover:text-white/40 transition-colors" />}
            </div>
          </div>

          <div className="space-y-2 md:space-y-6 md:w-full md:max-w-5xl">
            {[['title', META_TITLE_WEIGHT], ['artist', META_ARTIST_WEIGHT]].map(([name, weight]) => (
              <input
                key={name}
                className={`${fieldClass} px-4 md:px-8 text-white`}
                style={metaStyle(weight)}
                placeholder={name.toUpperCase()}
                value={form[name]}
                onChange={e => setField(name, e.target.value)}
              />
            ))}
            <div className="relative">
              <select
                required
                aria-label="Type"
                className={`${fieldClass} appearance-none cursor-pointer pl-4 pr-10 md:pl-8 md:pr-16 ${form.type ? 'text-white' : 'text-white/40'}`}
                style={metaStyle(META_ARTIST_WEIGHT)}
                value={form.type}
                onChange={e => setField('type', e.target.value)}
              >
                <option value="" disabled>TYPE</option>
                {RELEASE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 md:right-8 top-1/2 -translate-y-1/2 size-3 md:size-8 text-white/30" />
            </div>
          </div>

          {error && <p className="text-red-500 text-[8px] md:text-xl font-black uppercase text-center">{error}</p>}

          <button type="submit" className="w-full md:max-w-5xl py-3 md:py-6 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-white bg-white/10 hover:bg-white/20 transition-all text-[10px] md:text-2xl border border-white/5">
            {initialData ? 'Update' : 'Save'}
          </button>
        </form>
      </div>
    </div>
  );
};

const MENU_ITEMS = [['rate', 'Rate', Star], ['scores', 'Scores', ListOrdered], ['form', 'Edit', Edit2], ['confirm', 'Delete', Trash2]];

const ActionMenuModal = ({ onClose, onSelect, ratingsCount }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
    <div className="bg-[#111] w-full max-w-[200px] rounded-3xl border border-white/10 shadow-2xl p-2 font-sans">
      {MENU_ITEMS.map(([id, text, Icon]) => (
        <button key={id} onClick={() => onSelect(id)} className={`w-full flex items-center gap-3 p-4 rounded-2xl transition-all ${id === 'confirm' ? 'hover:bg-red-500/10 text-red-500/80 hover:text-red-500' : 'hover:bg-white/5 text-white/80 hover:text-white'}`}>
          <Icon size={18} /> <span className="text-xs font-black uppercase tracking-widest">{text}</span>
          {id === 'scores' && <span className="ml-auto text-[10px] font-black text-white/30">{ratingsCount}</span>}
        </button>
      ))}
      <button onClick={onClose} className="w-full mt-2 p-3 text-[10px] font-black uppercase text-white/20 hover:text-white transition-all">Cancel</button>
    </div>
  </div>
);

const ConfirmDeleteModal = ({ onClose, onConfirm }) => (
  <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
    <div className="bg-[#111] w-full max-w-xs rounded-[2.5rem] border border-red-500/20 shadow-2xl p-8 text-center font-sans">
      <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
        <AlertTriangle className="text-red-500" size={32} />
      </div>
      <h2 className="text-xl font-black uppercase tracking-tighter text-white mb-2">Delete Release?</h2>
      <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest leading-relaxed mb-8">This action cannot be undone. The entry will be permanently removed from the pack.</p>
      <div className="flex flex-col gap-3">
        <button onClick={onConfirm} className="w-full py-4 bg-red-500 hover:bg-red-600 rounded-2xl font-black uppercase tracking-widest text-white transition-all shadow-lg shadow-red-500/20">Confirm Delete</button>
        <button onClick={onClose} className="w-full py-4 bg-white/5 hover:bg-white/10 rounded-2xl font-black uppercase tracking-widest text-white/40 transition-all">Go Back</button>
      </div>
    </div>
  </div>
);

const Panel = ({ title, extra, onClose, children }) => (
  <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
    <div className="bg-[#111] w-full max-w-xs rounded-[2rem] border border-white/10 shadow-2xl font-sans overflow-hidden">
      <div className="px-6 py-4 border-b border-white/5 bg-white/5 flex justify-between items-center">
        <span className="text-[10px] font-black uppercase tracking-widest text-white/70">{title}</span>
        <div className="flex items-center gap-3">
          {extra}
          <button type="button" onClick={onClose} className="text-white/30 hover:text-white hover:bg-white/5 p-1 rounded-full transition-all">
            <X size={18} />
          </button>
        </div>
      </div>
      {children}
    </div>
  </div>
);

const RateModal = ({ onClose, onSave }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const rating = parseRating(value);
    if (rating === null) return setError('Invalid score');
    onSave(rating);
    onClose();
  };

  return (
    <Panel title="Rate Release" onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div className="relative">
          <input type="number" min="0" max="1000" step="0.1" autoFocus className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white font-black text-[10px] focus:outline-none focus:border-white/20" placeholder="SCORE (0-1000)" value={value} onChange={e => setValue(e.target.value)} />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[8px] text-white/20 font-black">/1000</span>
        </div>
        {error && <p className="text-red-500 text-[8px] font-black uppercase text-center">{error}</p>}
        <button type="submit" className="w-full py-3 rounded-xl font-black uppercase tracking-widest text-white bg-white/10 hover:bg-white/20 transition-all text-[10px] border border-white/5">Add Score</button>
      </form>
    </Panel>
  );
};

const ScoresModal = ({ onClose, release, palette, onUpdate }) => {
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const { ratings, score } = release;
  const hasScore = score !== null;

  useEffect(() => { if (editing !== null) inputRef.current?.focus(); }, [editing]);

  const reset = (index = null, text = '') => { setEditing(index); setDraft(text); setError(''); };

  const confirmEdit = () => {
    const rating = parseRating(draft);
    if (rating === null) return setError('Invalid score');
    onUpdate(ratings.map((v, i) => (i === editing ? rating : v)));
    reset();
  };

  const scoreBadge = <span className="text-[10px] font-black tracking-widest" style={{ color: hasScore ? getRatingColor(palette, score) : '#4B5563' }}>{hasScore ? formatScore(score) : '—'}</span>;

  return (
    <Panel title="Scores" extra={scoreBadge} onClose={onClose}>
      <div className="p-5 space-y-2 max-h-[60vh] overflow-y-auto">
        {!ratings.length && <p className="text-center text-gray-500/80 font-black uppercase text-[10px] tracking-widest py-4">NO SCORES YET</p>}

        {ratings.map((rating, index) => {
          const active = editing === index;
          return (
            <div key={index} className="flex items-center gap-2">
              <span className="w-5 text-[9px] font-black text-white/30 text-right">{index + 1}</span>
              <div className="relative flex-grow">
                <input
                  ref={active ? inputRef : null}
                  type="number"
                  min="0"
                  max="1000"
                  step="0.1"
                  disabled={!active}
                  className={`w-full border rounded-xl pl-3 pr-16 py-2 font-black text-[10px] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${active ? 'bg-white/10 border-white/30 text-white' : 'bg-white/5 border-white/10 text-white/50 cursor-not-allowed'}`}
                  value={active ? draft : ratingToText(rating)}
                  onChange={e => setDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && active) { e.preventDefault(); confirmEdit(); } }}
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  <button type="button" onClick={active ? confirmEdit : () => reset(index, ratingToText(rating))} className={`p-1.5 rounded-full transition-all ${active ? 'text-emerald-400 hover:bg-emerald-500/10' : 'text-white/40 hover:text-white hover:bg-white/5'}`}>
                    {active ? <Check size={14} /> : <Pencil size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (active) { reset(index); inputRef.current?.focus(); }
                      else { onUpdate(ratings.filter((_, i) => i !== index)); reset(); }
                    }}
                    className="p-1.5 rounded-full text-red-500/70 hover:text-red-500 hover:bg-red-500/10 transition-all"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {error && <p className="text-red-500 text-[8px] font-black uppercase text-center pt-1">{error}</p>}
      </div>
    </Panel>
  );
};

/* ---------- Карточка релиза ---------- */
const PLACEHOLDER_COVER = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="#2a2a2a"/>' +
  '<text x="150" y="150" fill="#6b7280" font-family="Arial, sans-serif" font-size="22" font-weight="700" text-anchor="middle" dominant-baseline="central">NO IMAGE</text></svg>'
)}`;

const metallic = (edge, c1, c2, c3, c4, c5) => `linear-gradient(135deg, ${edge} 0%, ${c1} 18%, ${c2} 36%, ${c3} 50%, ${c4} 64%, ${c5} 82%, ${edge} 100%)`;

const SMALL_MEDAL = {
  frameWidth: '4px', outerRadius: 'rounded-2xl', innerRadius: 'rounded-xl',
  iconBox: 'top-1.5 left-1.5 p-1 sm:p-1.5', icon: 'size-3.5 sm:size-5',
  badge: 'px-2 py-1 rounded-bl-lg', badgeText: 'text-[9px] sm:text-xs',
  textPad: 'p-2.5 sm:p-3', title: 'text-sm sm:text-lg', artist: 'text-[10px] sm:text-sm',
};

const MEDALS = {
  gold: {
    gradient: metallic('#8a6414', '#f7e08a', '#d4af37', '#fff6c4', '#c9a227', '#f1d36b'), glow: 'rgba(247, 224, 138, 0.45)',
    Icon: Crown, iconFill: '#f7d774', iconStroke: '#8a6414', scoreColor: '#3b2a06',
    frameWidth: '6px', outerRadius: 'rounded-[1.25rem]', innerRadius: 'rounded-2xl',
    iconBox: 'top-2 left-2 p-1.5 sm:p-2', icon: 'size-5 sm:size-6',
    badge: 'px-3 py-1.5 rounded-bl-xl', badgeText: 'text-xs sm:text-sm',
    textPad: 'p-4', title: 'text-2xl sm:text-2xl', artist: 'text-xl sm:text-xl',
  },
  silver: {
    ...SMALL_MEDAL, gradient: metallic('#6b7280', '#f1f5f9', '#b8c0cc', '#ffffff', '#a3acb9', '#e2e8f0'), glow: 'rgba(226, 232, 240, 0.40)',
    Icon: Medal, iconFill: '#e5e7eb', iconStroke: '#6b7280', scoreColor: '#1f2937',
  },
  bronze: {
    ...SMALL_MEDAL, gradient: metallic('#5a3210', '#e8b07a', '#b87333', '#f6d0a4', '#a5612a', '#dca064'), glow: 'rgba(205, 127, 50, 0.40)',
    Icon: Award, iconFill: '#e0a46a', iconStroke: '#5a3210', scoreColor: '#2b1608',
  },
};

const SIMPLE_FRAME = { background: 'rgba(255, 255, 255, 0.35)', padding: '2px', boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)', borderRadius: '12px' };

const ReleaseItem = ({ release, palette, medal, onClick }) => {
  const { title, artist, type, score, coverLink } = release;
  const hasScore = score !== null;
  const m = MEDALS[isPerfectScore(score) ? 'gold' : medal];

  return (
    <div
      onClick={(e) => { e.stopPropagation(); onClick(release); }}
      className={`relative group w-full aspect-square transition-transform duration-300 hover:scale-105 active:scale-95 text-left font-sans cursor-pointer ${m?.outerRadius ?? ''}`}
      style={m ? { background: m.gradient, padding: m.frameWidth, boxShadow: `0 0 22px ${m.glow}` } : SIMPLE_FRAME}
    >
      <div className={`relative w-full h-full overflow-hidden bg-white/10 ${m ? `${m.innerRadius} border border-black/50` : ''}`} style={m ? undefined : { borderRadius: '10px' }}>
        <img
          src={coverLink || PLACEHOLDER_COVER}
          crossOrigin="anonymous"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          onError={({ currentTarget }) => { if (currentTarget.src !== PLACEHOLDER_COVER) currentTarget.src = PLACEHOLDER_COVER; }}
        />
        {m && (
          <div className={`absolute z-20 rounded-full bg-black/60 flex items-center justify-center ${m.iconBox}`}>
            <m.Icon className={m.icon} fill={m.iconFill} stroke={m.iconStroke} strokeWidth={1.5} />
          </div>
        )}
        {hasScore && (
          <div className={`absolute top-0 right-0 z-20 text-center border-l border-b ${m ? `${m.badge} border-black/40` : 'bg-black px-2 py-1 rounded-tr-xl rounded-bl-md border-white/10 min-w-[28px]'}`} style={m ? { background: m.gradient } : undefined}>
            <span className={`font-orbitron font-extrabold tracking-tighter ${m ? m.badgeText : 'text-[9px]'}`} style={{ color: m ? m.scoreColor : getRatingColor(palette, score) }}>{formatScore(score)}</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent opacity-90" />
        <div className={`absolute bottom-0 left-0 w-full flex flex-col justify-end items-start overflow-hidden font-sans ${m ? m.textPad : 'p-2.5'}`}>
          <h3 className={`text-white leading-tight w-full break-words ${m ? m.title : 'text-[10px]'}`} style={metaStyle(META_TITLE_WEIGHT)}>
            {title}
            {type !== DEFAULT_RELEASE_TYPE && <span style={{ fontWeight: 900, opacity: 0.6 }}>{' · '}{type}</span>}
          </h3>
          <p className={`text-white/80 leading-tight mt-1 w-full break-words ${m ? m.artist : 'text-[8px]'}`} style={metaStyle(META_ARTIST_WEIGHT)}>{artist}</p>
        </div>
      </div>
    </div>
  );
};

/* ---------- Звезда и ряд тира ---------- */
const STAR_POINTS = Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 40 : 90;
  return `${100 + r * Math.cos(a)},${100 + r * Math.sin(a)}`;
});
const STAR_PATH = `M ${STAR_POINTS.join(' L ')} Z`;
const STAR_FACETS = STAR_POINTS.map((p, i) => `M 100,100 L ${p} L ${STAR_POINTS[(i + 1) % 10]} Z`);

const GradientStar = ({ percentage = 100, sizeClass, color, stops, onClick }) => {
  const id = useId().replace(/:/g, '');
  const fill = `${clamp(percentage, 0, 100)}%`;
  const gradient = stops ?? [{ offset: '0%', color }, { offset: fill, color }, { offset: fill, color: EMPTY_STAR_COLOR }, { offset: '100%', color: EMPTY_STAR_COLOR }];
  return (
    <span className={`${sizeClass} inline-flex items-center justify-center relative cursor-pointer`} onClick={onClick}>
      <svg width="100%" height="100%" viewBox="0 0 200 200" style={{ filter: 'drop-shadow(1px 1px 3px rgba(0,0,0,0.5))' }}>
        <defs>
          <clipPath id={`clip-${id}`}><path d={STAR_PATH} /></clipPath>
          <linearGradient id={`grad-${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
            {gradient.map((s, i) => <stop key={i} offset={s.offset} stopColor={s.color} />)}
          </linearGradient>
        </defs>
        <path d={STAR_PATH} fill={`url(#grad-${id})`} />
        <g clipPath={`url(#clip-${id})`}>
          {STAR_FACETS.map((d, i) => <path key={i} d={d} fill={i % 2 ? 'black' : 'white'} fillOpacity={i % 2 ? 0.12 : 0.07} />)}
        </g>
        <path d={STAR_PATH} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      </svg>
    </span>
  );
};

const getNeonStyle = (core, halo, k = 1) => ({
  borderColor: hexToRgba(core, 0.9),
  boxShadow: `0 0 3px ${hexToRgba(core, 0.9 * k)}, 0 0 10px ${hexToRgba(core, 0.5 * k)}, 0 0 24px ${hexToRgba(halo, 0.85 * k)}, inset 0 0 10px ${hexToRgba(halo, 0.45 * k)}`,
});

const TierRow = memo(({ tier, stat, releases, palette, neonEnabled, onRowClick, onReleaseClick }) => {
  const rowRef = useRef(null);
  const { label, icon: Icon, bgColor, rowBgColor, listBgColor } = tier;
  const isNop = label === 'NOP';
  const { goldCount, hasPodium } = getPodiumInfo(label, releases);
  const item = (rel, medal) => <ReleaseItem release={rel} palette={palette} medal={medal} onClick={onReleaseClick} />;

  const nodes = releases.map((rel, i) => {
    const key = getReleaseKey(rel.title, rel.artist);
    if (isPerfectScore(rel.score)) {
      return (
        <div key={key} className="w-full flex justify-center pointer-events-auto py-2">
          <div className="w-full max-w-[16rem] sm:max-w-[20rem]">{item(rel)}</div>
        </div>
      );
    }
    if (hasPodium && i === goldCount) {
      return (
        <div key={key} className="w-full flex justify-center gap-2 pointer-events-auto py-2">
          <div className="w-[calc(50%-0.25rem)] max-w-[17rem]">{item(rel, 'silver')}</div>
          <div className="w-[calc(50%-0.25rem)] max-w-[17rem]">{item(releases[i + 1], 'bronze')}</div>
        </div>
      );
    }
    if (hasPodium && i === goldCount + 1) return null;
    return <div key={key} className="w-[calc(50%-0.75rem)] min-[400px]:w-[calc(33.33%-0.75rem)] sm:w-32 md:w-36 pointer-events-auto">{item(rel)}</div>;
  });

  return (
    <section ref={rowRef} className="-mx-4 px-4 pt-4 mb-8 last:mb-0 pb-8 font-sans">
      <div className="bg-black p-0.5 rounded-3xl">
        <div className={`flex flex-col sm:flex-row rounded-2xl overflow-hidden ${neonEnabled ? 'border-2' : 'border border-white/10 shadow-md'} relative group/row transition-all`} style={{ background: listBgColor ?? rowBgColor, ...(neonEnabled && getNeonStyle(rowBgColor, bgColor, isNop ? 0.35 : 1)) }}>
          <div className={`flex flex-col items-center justify-center py-6 sm:py-0 sm:w-28 md:w-32 flex-shrink-0 gap-1 text-white shadow-xl ${isNop ? '' : 'cursor-pointer hover:brightness-110'}`} onClick={isNop ? undefined : () => exportElement(rowRef, `Tier-${label}`)} style={{ background: bgColor }}>
            {Icon && <Icon className="size-6 sm:size-7 opacity-90" />}
            <h2 className="font-orbitron text-xl md:text-2xl font-black uppercase tracking-tighter text-center leading-none">{label}</h2>
          </div>
          <div className="flex flex-wrap justify-center p-4 gap-3 flex-grow min-h-44 cursor-crosshair relative" onClick={(e) => { if (e.target === e.currentTarget || e.target.id === 'empty-slot') onRowClick(); }}>
            {releases.length ? nodes : <div id="empty-slot" className="flex items-center justify-center w-full h-36 border-2 border-dashed border-gray-400/40 rounded-xl px-4 text-center text-gray-500/80 font-black uppercase text-xs tracking-widest">NO SUCH RELEASES</div>}
            <div className="absolute inset-0 bg-white/5 opacity-0 group-hover/row:opacity-100 pointer-events-none flex items-center justify-center transition-opacity"><Plus className="text-white/20" size={48} /></div>
          </div>
        </div>
      </div>
      {stat && (
        <div className="flex flex-row items-center justify-center p-4 select-none bg-black rounded-2xl border border-white/10 backdrop-blur-md mt-4 gap-8 text-center font-sans" style={neonEnabled ? getNeonStyle(stat.color, stat.color, 0.6) : undefined}>
          <div className="flex-shrink-0 flex flex-col items-start uppercase font-black tracking-widest text-sm leading-tight">
            <span className="font-orbitron" style={{ color: stat.color }}>{label}</span>
            <span className="text-gray-400">RATIO</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <GradientStar percentage={stat.count ? stat.ratio * 100 : 100} sizeClass="size-10 sm:size-12" color={stat.color} />
            {stat.count > 0 && <span className="font-sans text-base sm:text-lg font-black tracking-tighter" style={{ color: stat.color }}>{(stat.ratio * 100).toFixed(2)}%</span>}
          </div>
        </div>
      )}
    </section>
  );
});

/* ---------- Диаграмма и итог недели ---------- */
const VIBES = {
  POP:  { base: ['CERTIFIED FRESH'], up: 'DRIFTING TO THE REPLAY BUTTON', down: 'REALLY FRESH BUT NOT ON REPEAT YET' },
  MOP:  { base: ['NGNT', '(NOT GREAT, NOT TERRIBLE)'], up: 'FRESHNESS IS CREEPING IN QUIETLY', down: 'DRIFTING TO THE SKIP BUTTON' },
  FLOP: { base: ['SKIP-FRIENDLY'], up: 'SKIP BUTTON GETS A BREAK', down: "AIN'T HOPELESS YET" },
};

const getVibeCaption = ({ label, minScore, maxScore, avgScore }) => {
  if (label === 'TOP') {
    if (isPerfectScore(maxScore)) return ['REPLAY BUTTON: "I NEED A REPAIR"'];
    return [maxScore >= 4.75 ? 'REPLAY BUTTON IS ALMOST WORN OUT' : 'DRIFTING TO THE REPLAY BUTTON'];
  }
  if (label === 'STOP') return [minScore < 1e-9 ? 'COMPLETELY ARRGH!...' : minScore < 0.5 ? 'ARRGH!...' : 'VERGING ON ARRGH!..'];
  const vibe = VIBES[label];
  const offset = avgScore - getTierMid(label);
  return Math.abs(offset) <= getTierThreshold(label) ? vibe.base : [offset > 0 ? vibe.up : vibe.down];
};

const ActiveSector = (props) => {
  const angle = -props.midAngle * (Math.PI / 180);
  return <g transform={`translate(${12 * Math.cos(angle)}, ${12 * Math.sin(angle)})`}><Sector {...props} /></g>;
};

const MusicRankingFooter = memo(({ metrics: { stats, dominant, avg, isNA } }) => {
  const footerRef = useRef(null);
  const color = isNA ? '#647280' : dominant.color;
  const pieData = isNA
    ? [{ name: 'EMPTY', value: 1, fill: '#4B5563' }]
    : stats.filter(s => s.val > 0).map(s => ({ name: s.label, value: s.val, fill: s.color }));

  let stops = null, scoreGradient, rankGradient;
  if (!isNA) {
    stops = [];
    let offset = 0;
    stats.forEach((s, i) => {
      if (!s.ratio) return;
      stops.push({ offset: `${Math.min(100, offset * 100).toFixed(2)}%`, color: s.color });
      if (i < stats.length - 1) offset += s.ratio;
    });
    if (offset < 1 || stops.length === 1) stops.push({ offset: '100%', color: stops[stops.length - 1].color });
    scoreGradient = `linear-gradient(to right, ${stops.map(s => `${s.color} ${s.offset}`).join(', ')})`;
    rankGradient = `linear-gradient(to right, ${stops.map(s => s.color).reverse().join(', ')})`;
  }

  // Шрифты как в футере тира: название тира — Orbitron, процент — Inter
  const renderLabel = ({ cx, cy, innerRadius, outerRadius, percent, name, startAngle, endAngle, fill }) => {
    const share = percent * 100;
    if (pieData.length === 1 || share < 5) return null;
    const angle = (startAngle + endAngle) / 2;
    const radius = (innerRadius + outerRadius) / 2;
    const rad = -angle * (Math.PI / 180);
    const size = pieData.length > 3 ? 8 : 10;
    const oneLine = share <= 10;
    const labelColor = getLabelColor(fill);
    const textStyle = { fill: labelColor, opacity: 0.9 };
    return (
      <g transform={`translate(${cx + radius * Math.cos(rad)}, ${cy + radius * Math.sin(rad)})`}>
        <text x={0} y={0} fill={labelColor} textAnchor="middle" dominantBaseline="central" transform={`rotate(${oneLine ? -angle : 0})`} className="font-black uppercase tracking-tighter pointer-events-none" style={{ fontSize: `${size}px` }}>
          <tspan className="font-orbitron" x={0} dy={oneLine ? '0.3em' : '-0.6em'} style={textStyle}>{oneLine ? `${name} ` : name}</tspan>
          <tspan {...(oneLine ? {} : { x: 0, dy: '1.2em' })} style={oneLine ? textStyle : { ...textStyle, fontSize: `${size - 1}px`, fontWeight: 700 }}>{`${share.toFixed(1)}%`}</tspan>
        </text>
      </g>
    );
  };

  return (
    <footer ref={footerRef} className="mt-12 w-full flex flex-col items-center justify-center select-none overflow-hidden mb-12 font-sans bg-black">
      <div className="w-full px-4 sm:px-10 flex flex-col items-center min-h-[620px]">
        <div className="w-full flex flex-col items-center pt-8">
          <div className="w-64 h-64 sm:w-80 sm:h-80 md:w-96 md:h-96 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} innerRadius={0} outerRadius="80%" dataKey="value" label={renderLabel} labelLine={false} stroke="none" activeIndex={isNA ? -1 : pieData.findIndex(d => d.name === dominant.label)} activeShape={ActiveSector}>
                  {pieData.map(d => <Cell key={d.name} fill={d.fill} stroke="none" />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            {!isNA && pieData.length === 1 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 text-center">
                <h2 className="font-orbitron text-4xl sm:text-6xl font-black uppercase tracking-tighter leading-none" style={{ color: pieData[0].fill }}>{pieData[0].name}</h2>
                <span className="font-sans text-xl sm:text-2xl font-black text-white/80 tracking-widest mt-1">100%</span>
              </div>
            )}
          </div>

          <div className="mt-12 mb-10 w-full flex flex-row items-center gap-3 sm:gap-4 justify-center px-0 sm:px-4 sm:pl-12">
            <div className="flex flex-col items-end sm:items-start leading-tight text-right sm:text-left flex-shrink-0">
              {['VIBE OF', 'THE WEEK:'].map(t => <span key={t} className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.15em] sm:tracking-[0.25em] text-gray-500 whitespace-nowrap">{t}</span>)}
            </div>
            <div className="flex flex-col items-start min-w-0 leading-[1.15]">
              {(isNA ? ['READY FOR RUSH…'] : getVibeCaption(dominant)).map(line => {
                const isSub = line.includes('(');
                return (
                  <span key={line} className="font-orbitron font-black uppercase break-words" style={{ color, letterSpacing: '0.04em', fontSize: isSub ? '0.625rem' : 'clamp(0.875rem, 4.4vw, 1.5rem)', marginTop: isSub ? '0.25rem' : undefined, textWrap: 'balance' }}>{line}</span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pb-16 flex flex-col items-center w-full">
          <span className="text-xl sm:text-2xl font-black uppercase tracking-widest mb-4" style={{ color: isNA ? '#4B5563' : 'rgb(55, 65, 81)' }}>Week Rank</span>
          <div className="flex flex-row items-center gap-6 sm:gap-12">
            <div className="flex flex-col items-center gap-2">
              <div className="relative">
                <GradientStar sizeClass="size-[3.75rem]" color={color} stops={stops} onClick={() => exportElement(footerRef, 'Main-Rank')} />
              </div>
              {!isNA && <span className="font-orbitron text-2xl sm:text-4xl font-black tracking-tighter leading-none" style={clipText(scoreGradient)}>{formatScore(avg)}</span>}
            </div>
            <span className="font-orbitron text-5xl sm:text-7xl md:text-8xl font-black uppercase tracking-tighter" style={isNA ? { color: '#4B5563' } : clipText(rankGradient)}>{isNA ? 'N/A' : getRankLabel(avg)}</span>
          </div>
        </div>
      </div>
    </footer>
  );
});

/* ---------- Шапка ---------- */
const SEASON_EDITION_LABEL = 'DECEMBER SEASON';
const EDITION_COLOR = '#b5fff8';
const HEADER_TITLE_SIZE = 'clamp(1.5rem, 8.5vw, 5rem)';
const HEADER_DATE_SIZE = 'var(--header-date-size)';
const isSeasonWeek = (week) => week >= 49 && week <= 52;

const SNOWFLAKE = <Snowflake aria-hidden="true" style={{ width: '0.75em', height: '0.75em', flexShrink: 0, color: '#f0f3f4' }} />;
const EditionLine = ({ from, to }) => <span className="h-px flex-1" style={{ background: `linear-gradient(to right, ${from}, ${to})` }} />;

const EditionBadge = () => (
  <div className="flex items-center gap-3 w-full max-w-4xl mt-3">
    <EditionLine from="transparent" to={EDITION_COLOR} />
    <span className="inline-flex items-center gap-[0.45em] font-black uppercase whitespace-nowrap rounded-full border-2 px-4 py-1 leading-none" style={{ fontSize: `calc((${HEADER_TITLE_SIZE} + ${HEADER_DATE_SIZE}) / 3)`, letterSpacing: '0.08em', background: 'linear-gradient(to bottom, #00afe0, #52ffee)', color: '#f0f3f4', borderColor: '#000000' }}>
      {SNOWFLAKE}{SEASON_EDITION_LABEL}{SNOWFLAKE}
    </span>
    <EditionLine from={EDITION_COLOR} to="transparent" />
  </div>
);

const WEEK_TEXT_CLASS = 'text-sm sm:text-base font-extrabold tracking-widest uppercase';
const WEEK_INPUT_CLASS = `${WEEK_TEXT_CLASS} bg-transparent text-center text-gray-300 border-b-2 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`;
const WEEK_FIELDS = [
  { name: 'week', label: 'Week number', min: 1, max: 53, width: 'w-14' },
  { name: 'year', label: 'Year', min: 2000, max: 2100, width: 'w-20' },
];

const Header = memo(({ weekNumber, weekYear, titleGradient, onWeekChange }) => {
  const ref = useRef(null);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});

  const confirm = () => {
    const week = Number(draft.week), year = Number(draft.year);
    const yearOk = isValidWeekYear(year);
    const weekOk = isValidWeekNumber(week) && (!yearOk || week <= getWeeksInYear(year));
    if (!weekOk || !yearOk) return setErrors({ week: !weekOk, year: !yearOk });
    onWeekChange(week, year);
    setDraft(null);
  };

  return (
    <header className="flex flex-col items-center mb-10 text-center select-none pb-4 font-sans relative" ref={ref}>
      <div className="absolute inset-0 z-50 opacity-0 cursor-pointer" onClick={() => { if (!draft) exportElement(ref, 'Header'); }} />
      <h1 className="font-black tracking-tighter uppercase leading-[1.2] px-8" style={{ ...clipText(titleGradient), whiteSpace: 'nowrap', fontSize: HEADER_TITLE_SIZE }}>FRESH PACK O'FLOW</h1>
      {isSeasonWeek(weekNumber) && <EditionBadge />}
      <p className="font-bold mt-3 text-gray-400" style={{ fontSize: HEADER_DATE_SIZE }}>{getDateRangeText(weekNumber, weekYear)}</p>

      <div className="relative z-[60] mt-1 flex items-center justify-center gap-2">
        {draft ? (
          <>
            <span className={`${WEEK_TEXT_CLASS} text-gray-600`}>WEEK</span>
            {WEEK_FIELDS.map(({ name, label, min, max, width }) => (
              <input
                key={name}
                type="number"
                min={min}
                max={max}
                step="1"
                autoFocus={name === 'week'}
                aria-label={label}
                value={draft[name]}
                onChange={e => { setDraft({ ...draft, [name]: e.target.value }); setErrors(prev => ({ ...prev, [name]: false })); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); confirm(); }
                  if (e.key === 'Escape') setDraft(null);
                }}
                className={`${WEEK_INPUT_CLASS} ${width} ${errors[name] ? 'border-red-500' : 'border-gray-600'}`}
              />
            ))}
            <button type="button" onClick={confirm} aria-label="Confirm week number and year" className="p-1 rounded-full text-emerald-400 hover:bg-emerald-500/10 transition-all">
              <Check size={18} />
            </button>
          </>
        ) : (
          <p onClick={() => { setDraft({ week: String(weekNumber), year: String(weekYear) }); setErrors({}); }} className={`${WEEK_TEXT_CLASS} text-gray-600 hover:text-gray-400 cursor-text transition-colors`}>WEEK {weekNumber}</p>
        )}
      </div>
    </header>
  );
});

/* ---------- Приложение ---------- */
const TOOLBAR_CLASS = 'px-5 py-3 rounded-2xl border font-black uppercase tracking-widest text-[10px] transition-all';

const FreshPackOFlow = () => {
  useAppFont();
  const [sessionId] = useState(getSessionId);
  const importInputRef = useRef(null);
  const canSaveRef = useRef(false);

  const [releases, setReleases] = useState([]);
  const [{ weekNumber, weekYear }, setWeek] = useState(() => getWeekInfo(new Date()));
  const [isLoaded, setIsLoaded] = useState(false);
  const [modal, setModal] = useState(null); // 'form' | 'menu' | 'rate' | 'scores' | 'confirm'
  const [selected, setSelected] = useState(null);

  const isSeason = isSeasonWeek(weekNumber);
  const palette = isSeason ? SEASON_PALETTE : REGULAR_PALETTE;
  const metrics = useMemo(() => computeMetrics(releases, palette), [releases, palette]);
  const current = selected && (releases.find(r => isSameRelease(r, selected)) || selected);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!sessionId) return;
        const saved = await loadSession(sessionId);
        if (cancelled) return;
        if (saved) {
          setReleases(sanitizeReleases(saved.releases));
          if (isValidWeek(saved.weekNumber, saved.weekYear)) setWeek({ weekNumber: saved.weekNumber, weekYear: saved.weekYear });
        }
        canSaveRef.current = true;
        pruneOldSessions(sessionId).catch(() => {});
      } catch (err) {
        console.error('Failed to load session data', err);
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId]);

  useEffect(() => {
    if (!isLoaded || !canSaveRef.current) return;
    saveSession(sessionId, { weekNumber, weekYear, releases }).catch(err => console.error('Failed to save session data', err));
  }, [isLoaded, sessionId, weekNumber, weekYear, releases]);

  const closeModal = () => { setModal(null); setSelected(null); };
  const openForm = useCallback(() => { setSelected(null); setModal('form'); }, []);
  const openMenu = useCallback((release) => { setSelected(release); setModal('menu'); }, []);
  const changeWeek = useCallback((week, year) => setWeek({ weekNumber: week, weekYear: year }), []);

  const handleSave = (data) => {
    setReleases(prev => (selected
      ? prev.map(r => (isSameRelease(r, selected) ? { ...data, ratings: r.ratings, score: r.score } : r))
      : [...prev, { ...data, ratings: [], score: null }]
    ).sort(compareReleases));
  };

  const setRatings = (ratings) => {
    setReleases(prev => prev
      .map(r => (isSameRelease(r, selected) ? { ...r, ratings, score: computeScore(ratings) } : r))
      .sort(compareReleases));
  };

  const handleDelete = () => {
    setReleases(prev => prev.filter(r => !isSameRelease(r, selected)));
    closeModal();
  };

  const handleExportJson = () => {
    const json = JSON.stringify({ version: 1, weekNumber, weekYear, releases }, null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), `fresh-pack-week-${weekYear}-${String(weekNumber).padStart(2, '0')}.json`);
  };

  const handleImportJson = async ({ target }) => {
    const file = target.files?.[0];
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch {
      alert('Could not read file');
      return;
    } finally {
      target.value = '';
    }
    try {
      const parsed = JSON.parse(text);
      const week = Number(parsed.weekNumber), year = Number(parsed.weekYear);
      if (!isValidWeek(week, year)) throw new Error('Invalid week or year');
      setReleases(sanitizeReleases(parsed.releases));
      changeWeek(week, year);
      closeModal();
    } catch (err) {
      console.error('Import failed', err);
      alert('Invalid JSON file');
    }
  };

  const handleResetAll = () => {
    if (!window.confirm('Clear all releases and return week to current?')) return;
    setReleases([]);
    setWeek(getWeekInfo(new Date()));
    closeModal();
  };

  if (!isLoaded) return <div className="min-h-screen bg-black" />;

  const rows = metrics.grouped.NOP.length ? [...palette.tiers, NOP_TIER] : palette.tiers;

  return (
    <div className="min-h-screen bg-black text-white p-4 sm:p-8 font-sans">
      <style>{FONT_CSS}</style>
      <div className="max-w-5xl mx-auto">
        <Header weekNumber={weekNumber} weekYear={weekYear} titleGradient={palette.titleGradient} onWeekChange={changeWeek} />

        <div className="mb-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <button onClick={handleExportJson} className={`${TOOLBAR_CLASS} bg-white/5 hover:bg-white/10 border-white/10 text-white`}>Export JSON</button>
          <button onClick={() => importInputRef.current?.click()} className={`${TOOLBAR_CLASS} bg-white/5 hover:bg-white/10 border-white/10 text-white`}>Import JSON</button>
          <button onClick={handleResetAll} className={`${TOOLBAR_CLASS} bg-red-500/10 hover:bg-red-500/20 border-red-500/20 text-red-400`}>Reset</button>
          <input ref={importInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportJson} />
        </div>

        <main className="space-y-4">
          {rows.map((tier, i) => (
            <TierRow
              key={tier.label}
              tier={tier}
              stat={metrics.stats[i]}
              releases={metrics.grouped[tier.label]}
              palette={palette}
              neonEnabled={isSeason}
              onRowClick={openForm}
              onReleaseClick={openMenu}
            />
          ))}
        </main>

        <MusicRankingFooter metrics={metrics} />
      </div>

      {modal === 'menu' && <ActionMenuModal onClose={closeModal} onSelect={setModal} ratingsCount={current.ratings.length} />}
      {modal === 'form' && <ReleaseFormModal onClose={closeModal} onSave={handleSave} initialData={selected} releases={releases} />}
      {modal === 'rate' && <RateModal onClose={closeModal} onSave={value => setRatings([...current.ratings, value])} />}
      {modal === 'scores' && <ScoresModal onClose={closeModal} release={current} palette={palette} onUpdate={setRatings} />}
      {modal === 'confirm' && <ConfirmDeleteModal onClose={closeModal} onConfirm={handleDelete} />}
    </div>
  );
};

export default FreshPackOFlow;

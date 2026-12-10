import {
  createDefaultDocument,
  createDefaultRegistry,
  findHotspots,
  type TreeView,
  type PlacedObject,
  type TreeDocument,
} from '@christmastree-2d/engine';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import '@fontsource/pinyon-script/latin-400.css';
import {
  DEFAULT_GREETING,
  DEFAULT_LOOK,
  DEFAULT_SCENE,
  dress,
  FONTS,
  inkLength,
  luminance,
  NOTE_MAX,
  ownOf,
  readLook,
  readScene,
  type Drawn,
  type SceneChoice,
  type TreeLook,
} from './choices';
import { Customize } from './Customize';
import { Cover } from './Cover';
import { encodeGif, type GifFrame } from './gif';
import { play, ring } from './sounds';
import { NoteCard } from './NoteCard';
import { boughs, rehang } from './rehang';
import { CARD_MAX, CARD_PREFIX, fatten, pack, slim, unpack } from './share';
import { StickerIcon } from './StickerIcon';

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const randomSeed = (): number => Math.floor(Math.random() * 1_000_000);

const SCENE_KEY = 'christmastree-2d:scene:v1';
const LOOK_KEY = 'christmastree-2d:look:v1';

function loadScene(): SceneChoice {
  try {
    return readScene(JSON.parse(window.localStorage.getItem(SCENE_KEY) ?? '{}'));
  } catch {
    return DEFAULT_SCENE;
  }
}

function loadLook(): TreeLook {
  try {
    return readLook(JSON.parse(window.localStorage.getItem(LOOK_KEY) ?? '{}'));
  } catch {
    return DEFAULT_LOOK;
  }
}

/** A value that follows `value` once it has stopped changing for `ms`: a slider being dragged repaints once, not sixty times. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const ORNAMENT_COLOURS = ['#fffaf0', '#ffb3d1', '#a8d4ff', '#ffe08a', '#f08fb8', '#f2c867', '#9db8f2', '#e2493f', '#58b876'];

/** The share of the drawing time left for the writing. */
/*
 * The renderer is most of the page's weight, so it is fetched on its own,
 * starting now: the toolbar, the panel and the front of a card are on screen
 * and usable while it arrives.
 */
const drawing = import('@christmastree-2d/engine/view');

/**
 * Whether a link with `download` on it will not save anything here: chat apps'
 * built-in browsers ignore it, and on a phone a file in "downloads" is not a
 * picture in the album anyway. There the picture is shown to be pressed and held.
 */
function mustHoldToSave(): boolean {
  return /MicroMessenger|QQ|Weibo|AlipayClient|DingTalk/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches;
}

/** Kinds of film to ask the browser for, the most widely playable first. */
const FILM_KINDS = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

/** Whether this browser can record the drawing and hand the film over as a file. */
const canFilm =
  typeof MediaRecorder !== 'undefined' &&
  'captureStream' in HTMLCanvasElement.prototype &&
  FILM_KINDS.some((k) => MediaRecorder.isTypeSupported(k)) &&
  !mustHoldToSave();

/** Put text on the clipboard, by the old way where the new one is missing or refused. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, text.length);
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      box.remove();
    }
  }
}

const SOUND_KEY = 'christmastree-2d:sound:v1';

const WRITING = 0.1;

/** The sheet as it is stored and shared: wide. On a phone held upright only its upright middle is painted. */
const WIDE = 1778;
const UPRIGHT = 800;
const PHONE = '(orientation: portrait) and (max-width: 1100px)';
const within = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** What is on offer in the tray: a sticker, in a colour. */
interface TrayItem {
  key: string;
  sticker: string;
  color?: string;
  name: string;
}

const TRAY: readonly TrayItem[] = [
  { key: 'light-white', sticker: 'light', color: '#fffaf0', name: '白光球' },
  { key: 'light-pink', sticker: 'light', color: '#ffb3d1', name: '粉光球' },
  { key: 'light-blue', sticker: 'light', color: '#a8d4ff', name: '蓝光球' },
  { key: 'light-gold', sticker: 'light', color: '#ffe08a', name: '金光球' },
  { key: 'star', sticker: 'star', name: '小星星' },
  { key: 'bow', sticker: 'bow', name: '蝴蝶结' },
  { key: 'bell', sticker: 'bell', name: '铃铛' },
  { key: 'gift', sticker: 'gift', name: '礼物' },
  { key: 'cane', sticker: 'cane', name: '拐杖糖' },
  { key: 'stocking', sticker: 'stocking', name: '圣诞袜' },
  { key: 'gingerbread', sticker: 'gingerbread', name: '姜饼人' },
  { key: 'snowflake', sticker: 'snowflake', name: '雪花' },
  { key: 'pinecone', sticker: 'pinecone', name: '松果' },
  { key: 'candle', sticker: 'candle', name: '蜡烛' },
];

/** A finger has to travel this far (px) before a press counts as a drag. */
const DRAG_SLOP = 7;
/** Held this long (ms) on the star at the top of the tree, and every lamp lights. */
const HOLD = 420;

const STORAGE_KEY = 'christmastree-2d:hung:v2';
/** Ornaments hung when the sheet was upright (800 wide): they sit this much further right on the wide one. */
const OLD_STORAGE_KEY = 'christmastree-2d:hung:v1';
const OLD_SHIFT = 489;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Something being carried by the pointer: a new ornament from the tray, or one lifted off the tree. */
interface Carried {
  sticker: string;
  color?: string;
  size: number;
  /** Set when it was lifted off the tree: it goes back under the same id. */
  from?: PlacedObject;
  x: number;
  y: number;
}

function isPlaced(o: unknown): o is PlacedObject {
  if (typeof o !== 'object' || o === null) return false;
  const p = o as Partial<PlacedObject>;
  return (
    typeof p.id === 'string' &&
    typeof p.sticker === 'string' &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    Number.isFinite(p.size) &&
    Number.isInteger(p.seed) &&
    (p.note === undefined || typeof p.note === 'string') &&
    (p.rotation === undefined || Number.isFinite(p.rotation)) &&
    (p.color === undefined || typeof p.color === 'string')
  );
}

function loadHung(): PlacedObject[] {
  try {
    const now = window.localStorage.getItem(STORAGE_KEY);
    if (now !== null) {
      const raw: unknown = JSON.parse(now);
      return Array.isArray(raw) ? raw.filter(isPlaced) : [];
    }
    const old: unknown = JSON.parse(window.localStorage.getItem(OLD_STORAGE_KEY) ?? '[]');
    return Array.isArray(old) ? old.filter(isPlaced).map((o) => ({ ...o, x: o.x + OLD_SHIFT })) : [];
  } catch {
    return [];
  }
}

/** `?seed=123&theme=oil` pins the picture, which makes a result easy to share or re-check. */
function initialState(themeIds: readonly string[]): { seed: number; theme: string } {
  const query = new URLSearchParams(window.location.search);
  const seed = Number.parseInt(query.get('seed') ?? '', 10);
  const theme = query.get('theme') ?? '';
  return {
    seed: Number.isFinite(seed) ? seed : 20261225,
    theme: themeIds.includes(theme) ? theme : 'oil',
  };
}

export function App() {
  const registry = useMemo(() => createDefaultRegistry(), []);
  const themes = useMemo(() => registry.listThemes(), [registry]);
  const initial = useMemo(() => initialState(themes.map((t) => t.id)), [themes]);

  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const viewRef = useRef<TreeView | null>(null);
  const shownSeed = useRef<number | null>(null);
  /** The picture last handed to the view, so that it is not handed over again for nothing. */
  const shownPicture = useRef<TreeDocument | null>(null);
  /** The ornament whose painting should be watched on the next redraw. */
  const paintFrom = useRef<string | null>(null);
  /** A press on the sheet that may yet turn into a drag. */
  const press = useRef<{ x: number; y: number; object?: PlacedObject } | null>(null);
  /** What the pointer is carrying, for the handlers that outlive a render. */
  const carrying = useRef<Carried | null>(null);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState(initial.theme);
  const [seed, setSeed] = useState(initial.seed);
  const [boil, setBoil] = useState(() => !prefersReducedMotion());
  const [progress, setProgress] = useState(0);
  const [paper, setPaper] = useState<Box | null>(null);
  const [hung, setHung] = useState<PlacedObject[]>(loadHung);
  /*
   * What was on the tree before each of the maker's last changes to it, oldest
   * first, so that a slip of the finger can be taken back. Only the ornaments:
   * the tree and the scene can simply be chosen again.
   */
  const [past, setPast] = useState<PlacedObject[][]>([]);
  const hungNow = useRef(hung);
  hungNow.current = hung;
  const lastChange = useRef({ kind: '', at: 0 });
  /** Call just before changing the ornaments. A run of the same kind of change (a slider being dragged) is one step. */
  const remember = useCallback((kind: string): void => {
    const now = Date.now();
    const again = kind !== '' && lastChange.current.kind === kind && now - lastChange.current.at < 1500;
    lastChange.current = { kind, at: now };
    if (again) return;
    const before = hungNow.current;
    setPast((steps) => [...steps.slice(-29), before]);
  }, []);
  const pastNow = useRef(past);
  pastNow.current = past;
  const undo = useCallback((): void => {
    const steps = pastNow.current;
    const before = steps[steps.length - 1];
    if (!before) return;
    lastChange.current = { kind: '', at: 0 };
    // An ornament being edited stays in hand if it was there a step ago.
    const kept = before.find((o) => o.id === chosenNow.current);
    if (kept) setDraft(kept.note ?? '');
    else setChosen(null);
    setHung(before);
    setPast(steps.slice(0, -1));
  }, []);
  const [carried, setCarried] = useState<Carried | null>(null);
  /** Once the picture has been drawn through, the greeting stays written. */
  const [signed, setSigned] = useState(false);
  const [scene, setScene] = useState<SceneChoice>(loadScene);
  const [look, setLook] = useState<TreeLook>(loadLook);
  const [panel, setPanel] = useState(() => window.innerWidth >= 900);
  const paperRef = useRef<HTMLDivElement>(null);
  /** Making the card, or seeing it as the one who receives it will. */
  const [viewing, setViewing] = useState(false);
  /** The hung ornament whose hidden words are being written. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const chosenNow = useRef(chosen);
  chosenNow.current = chosen;
  /** Hidden words brought to light by a touch. */
  const [opened, setOpened] = useState<string | null>(null);
  /** The ornaments whose hidden words the one looking has already found, so they know how many are left. */
  const [found, setFound] = useState<readonly string[]>([]);
  /** A phone held upright gets an upright sheet: the same tree, with less night to either side. */
  const [upright, setUpright] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const changed = (): void => setUpright(query.matches);
    query.addEventListener('change', changed);
    return () => query.removeEventListener('change', changed);
  }, []);
  const sheetWidth = upright ? UPRIGHT : WIDE;
  /** How far the left edge of the sheet in use lies inside the wide one. Places are kept as on the wide one. */
  const inset = (WIDE - sheetWidth) / 2;
  const insetNow = useRef(inset);
  insetNow.current = inset;
  /** Across the sheet in use, for a place kept as on the wide one; what would fall off the edge is brought just inside. */
  const across = useCallback(
    (x: number): number => (inset === 0 ? x : within(x - inset, 48, sheetWidth - 48)),
    [inset, sheetWidth],
  );
  const [full, setFull] = useState(false);
  /** A card that came in a link: still being unpacked, shown, or there is none and this is the maker's own tree. */
  const [card, setCard] = useState<'opening' | 'shown' | 'none'>(() =>
    window.location.hash.startsWith(CARD_PREFIX) ? 'opening' : 'none',
  );
  const received = card === 'shown';
  /** The front of the card is still closed: whoever is looking has not opened it yet. */
  const [sealed, setSealed] = useState(false);
  /** What came of asking for a link to share. */
  const [shared, setShared] = useState<{ text: string; link?: string } | null>(null);
  /** The picture as an image, held up to be pressed and saved, where it cannot simply be downloaded. */
  const [keepsake, setKeepsake] = useState<string | null>(null);
  /** Whether touches make a sound. It is the listener's own choice, so it stays on this device and out of the link. */
  const [sound, setSound] = useState(() => {
    try {
      return window.localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const toggleSound = (): void => {
    const next = !sound;
    setSound(next);
    if (next) play('light', 0.6);
    try {
      window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      // Not remembered, then.
    }
  };

  // Open the card in the address, if there is one. Whatever it holds is checked like anything from outside.
  useEffect(() => {
    // A card pasted into a tab that is already open, whatever it was showing: start afresh with it.
    const again = (): void => {
      if (window.location.hash.startsWith(CARD_PREFIX)) window.location.reload();
    };
    window.addEventListener('hashchange', again);
    if (!window.location.hash.startsWith(CARD_PREFIX)) {
      return () => window.removeEventListener('hashchange', again);
    }
    let cancelled = false;
    unpack(window.location.hash.slice(CARD_PREFIX.length))
      .then((value) => {
        if (cancelled) return;
        const raw = fatten(value);
        // A card made in a look that has since been taken out opens in the one that is left.
        const themeId = typeof raw.t !== 'string' ? null : themes.some((t) => t.id === raw.t) ? raw.t : 'oil';
        if (!Number.isInteger(raw.s) || themeId === null) throw new Error('not a card');
        setSeed(raw.s as number);
        setTheme(themeId);
        setScene(readScene(raw.c));
        setLook(readLook(raw.k));
        setHung(
          (Array.isArray(raw.h) ? raw.h : [])
            .filter(isPlaced)
            .filter((o) => registry.listStickers().some((s) => s.id === o.sticker))
            .slice(0, 80)
            .map((o) => (o.note ? { ...o, note: o.note.slice(0, NOTE_MAX) } : o)),
        );
        setViewing(true);
        setSealed(true);
        setCard('shown');
      })
      .catch(() => {
        if (cancelled) return;
        setCard('none');
        setShared({ text: '这个链接打不开，可能没有复制完整。下面是你自己的树。' });
      });
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', again);
    };
  }, [themes, registry]);

  const share = async (): Promise<void> => {
    try {
      const kept = chosen ? hung.map((o) => (o.id === chosen && draft.trim() ? { ...o, note: draft.trim().slice(0, NOTE_MAX) } : o)) : hung;
      const code = await pack(slim({ s: seed, t: theme, c: scene, k: look, h: kept }, { scene: DEFAULT_SCENE, look: DEFAULT_LOOK }));
      const link = `${window.location.origin}${window.location.pathname}${CARD_PREFIX}${code}`;
      if (code.length > CARD_MAX) {
        setShared({ text: '装饰和藏的话太多，链接太长了，有的聊天软件会截断。可以少挂几件再试。', link });
        return;
      }
      if (await copyText(link)) setShared({ text: '链接已复制，发给对方就能看到这棵树。' });
      else setShared({ text: '没能自动复制，请长按下面的链接，全选后复制：', link });
    } catch {
      setShared({ text: '这个浏览器做不了分享链接。' });
    }
  };

  /** Write the greeting on a copy of the picture, as it is written on the sheet. */
  const writeGreeting = (pen: CanvasRenderingContext2D, width: number, height: number, strength = 1): void => {
    const words = scene.greet.on ? scene.greet.text.trim() || DEFAULT_GREETING : '';
    if (!words || strength <= 0) return;
    const size = ((Math.min(7.7, 120 / Math.max(1, inkLength(words))) * scene.greet.size) / 100) * height;
    const onDark = luminance(picture.theme.palette.paper) < 0.4;
    pen.save();
    pen.globalAlpha = Math.min(1, strength);
    pen.font = `${size}px ${FONTS[scene.greet.font].family}`;
    pen.textBaseline = 'bottom';
    pen.fillStyle = scene.greet.color ?? (onDark ? '#fbf7ff' : '#2a2826');
    if (onDark) {
      pen.shadowColor = 'rgb(214 190 255 / 55%)';
      pen.shadowBlur = size * 0.22;
    }
    const startX = inset === 0 ? scene.greet.x : within((scene.greet.x * WIDE - inset) / sheetWidth, 0.02, 0.95);
    pen.fillText(words, startX * width, scene.greet.y * height);
    pen.restore();
  };

  /*
   * Save the drawing being made, first stroke to last, as a short film. The
   * browser does the recording, and not every browser can: where it cannot
   * (or cannot hand over a file, as inside a chat app) the button is not shown.
   */
  const [filming, setFilming] = useState(false);
  /** On a phone held upright: whether the buttons kept behind 更多 are out. */
  const [more, setMore] = useState(false);
  const saveFilm = (): void => {
    const view = viewRef.current;
    if (!view || filming) return;
    const kind = FILM_KINDS.find((k) => MediaRecorder.isTypeSupported(k));
    const film = document.createElement('canvas');
    // Small enough for any encoder, and even both ways, which some insist on.
    const scale = Math.min(1, 1280 / Math.max(view.canvas.width, view.canvas.height));
    film.width = Math.round((view.canvas.width * scale) / 2) * 2;
    film.height = Math.round((view.canvas.height * scale) / 2) * 2;
    const pen = film.getContext('2d');
    if (!kind || !pen) {
      setShared({ text: '这个浏览器录不了视频。' });
      return;
    }
    try {
      const stream = film.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 4_000_000 });
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) parts.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setFilming(false);
        const type = kind.split(';')[0] ?? 'video/webm';
        const blob = new Blob(parts, { type });
        if (blob.size === 0) {
          setShared({ text: '没能录成视频。' });
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = type === 'video/mp4' ? 'christmas-tree.mp4' : 'christmas-tree.webm';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setShared({ text: '视频存好了。' });
      };
      setFilming(true);
      setSigned(false);
      setOpened(null);
      setShared({ text: '正在录视频：等树画完就存好，这期间别切走页面。' });
      view.replay();
      let doneAt = 0;
      const frame = (now: number): void => {
        if (recorder.state !== 'recording') return;
        if (viewRef.current !== view) {
          recorder.stop();
          return;
        }
        view.drawOnto(pen, film.width, film.height);
        if (view.progress >= 1) {
          doneAt ||= now;
          // The greeting comes up once the tree is done, then the picture is held a moment.
          writeGreeting(pen, film.width, film.height, (now - doneAt) / 700);
          if (now - doneAt > 2400) {
            recorder.stop();
            return;
          }
        }
        requestAnimationFrame(frame);
      };
      recorder.start();
      requestAnimationFrame(frame);
    } catch {
      setFilming(false);
      setShared({ text: '没能录成视频。' });
    }
  };

  /** Save the picture, greeting and all, as an image. */
  /*
   * Save the drawing being made as a moving picture: the tree going up in a few
   * seconds, then held with its greeting. Unlike a film it needs nothing from
   * the browser, so it works inside a chat app too, where it is held up to be
   * pressed and saved like a still.
   */
  const saveGif = async (): Promise<void> => {
    const view = viewRef.current;
    if (!view || filming) return;
    const scale = Math.min(1, 480 / Math.max(view.canvas.width, view.canvas.height));
    const width = Math.round(view.canvas.width * scale);
    const height = Math.round(view.canvas.height * scale);
    const small = document.createElement('canvas');
    small.width = width;
    small.height = height;
    const pen = small.getContext('2d', { willReadFrequently: true });
    if (!pen) {
      setShared({ text: '没能存成动图。' });
      return;
    }
    setFilming(true);
    setOpened(null);
    setShared({ text: '正在做动图，稍等几秒…' });
    // The boil would make every frame differ all over; a moving picture of the drawing is steadier without it.
    const boiling = view.boil;
    view.boil = false;
    try {
      const STEPS = 44;
      const frames: GifFrame[] = [];
      view.seek(0);
      for (let k = 1; k <= STEPS; k++) {
        if (viewRef.current !== view) return;
        view.advanceTo((view.duration * k) / STEPS);
        view.drawOnto(pen, width, height);
        // The last frame carries the greeting and stays up.
        if (k === STEPS) writeGreeting(pen, width, height);
        frames.push({ pixels: pen.getImageData(0, 0, width, height).data, delay: k === STEPS ? 3200 : 130 });
        // Let the page breathe between frames.
        await new Promise((next) => window.setTimeout(next, 0));
      }
      const blob = new Blob([encodeGif(frames, width, height) as BlobPart], { type: 'image/gif' });
      if (mustHoldToSave()) {
        // A data address and not a blob: chat apps' browsers will only save those.
        const reader = new FileReader();
        reader.onload = () => setKeepsake(String(reader.result));
        reader.readAsDataURL(blob);
        setShared(null);
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'christmas-tree.gif';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setShared({ text: '动图存好了。' });
      }
    } catch {
      setShared({ text: '没能存成动图。' });
    } finally {
      if (viewRef.current === view) {
        view.boil = boiling;
        view.finish();
      }
      setFilming(false);
    }
  };

  const saveImage = (): void => {
    const view = viewRef.current;
    if (!view) return;
    try {
      const shot = view.snapshot();
      const pen = shot.getContext('2d');
      if (pen) writeGreeting(pen, shot.width, shot.height);
      if (mustHoldToSave()) {
        // A data address and not a blob: chat apps' browsers will only save those.
        setKeepsake(shot.toDataURL('image/jpeg', 0.92));
        return;
      }
      shot.toBlob((blob) => {
        if (!blob) {
          setShared({ text: '没能存成图片。' });
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'christmas-tree.png';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }, 'image/png');
    } catch {
      setShared({ text: '没能存成图片。' });
    }
  };

  useEffect(() => {
    const changed = (): void => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);

  const toggleFull = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen().catch(() => undefined);
  };

  // Create the view once. The flag covers React's double-invoked effects in development.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let view: TreeView | undefined;

    drawing
      .then(({ TreeView: View }) => View.create(host, { registry, speed: 1.8, onProgress: setProgress }))
      .then((created) => {
        if (cancelled) {
          created.destroy();
          return;
        }
        view = created;
        viewRef.current = created;
        // Handy when poking at the engine from the browser console.
        if (import.meta.env.DEV) Object.assign(window, { __treeView: created });
        setReady(true);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      });

    return () => {
      cancelled = true;
      view?.destroy();
      viewRef.current = null;
      shownSeed.current = null;
      shownPicture.current = null;
      setReady(false);
    };
  }, [registry]);

  const base = useMemo(() => {
    const doc = createDefaultDocument({ seed, theme });
    return { ...doc, canvas: { ...doc.canvas, width: sheetWidth } };
  }, [seed, theme, sheetWidth]);
  const own = useMemo(() => ownOf(base, registry), [base, registry]);
  // Only what changes the painting: moving the greeting about must not repaint the tree.
  const { snow, bokeh, ground, stars, moon, farTrees, snowman, lamp, deer, cabin, aurora, paper: sheetColour } = scene;
  const drawn = useMemo<Drawn>(
    () => ({ snow, bokeh, ground, stars, moon, farTrees, snowman, lamp, deer, cabin, aurora, paper: sheetColour }),
    [snow, bokeh, ground, stars, moon, farTrees, snowman, lamp, deer, cabin, aurora, sheetColour],
  );

  // The tree, with whatever has been hung on it laid over the top.
  const composed = useMemo<TreeDocument>(() => {
    const doc = dress(base, drawn, look, registry);
    const items = inset === 0 ? hung : hung.map((o) => ({ ...o, x: across(o.x) }));
    return { ...doc, layers: [...doc.layers, { type: 'objects', items }] };
  }, [base, drawn, look, hung, registry, inset, across]);
  const picture = useSettled(composed, 70);

  /** Show another tree (or the same one in another look), bringing the ornaments along with it. */
  const retree = (nextSeed: number, nextTheme: string): void => {
    // Colours are chosen for one look; in another they would be somebody else's palette.
    const keepColours = nextTheme === theme;
    const nextLook = keepColours ? look : { ...look, leaf: null, star: null, lights: null };
    const nextScene = keepColours ? scene : { ...scene, paper: null, greet: { ...scene.greet, color: null } };
    try {
      const { greet: _greet, ...nextDrawn } = nextScene;
      void _greet;
      const fresh = createDefaultDocument({ seed: nextSeed, theme: nextTheme });
      const next = dress({ ...fresh, canvas: { ...fresh.canvas, width: sheetWidth } }, nextDrawn, nextLook, registry);
      // Worked out on the sheet in use, kept as on the wide one. Steps back would hang things where the old tree was.
      setPast([]);
      setHung((items) =>
        rehang(
          items.map((o) => ({ ...o, x: across(o.x) })),
          boughs(viewRef.current?.spots ?? []),
          boughs(findHotspots(next, registry)),
        ).map((o) => ({ ...o, x: o.x + inset })),
      );
    } catch {
      // The ornaments simply stay where they are.
    }
    setLook(nextLook);
    setScene(nextScene);
    setSeed(nextSeed);
    setTheme(nextTheme);
  };

  // A new tree is drawn stroke by stroke. Changing only the medium re-renders
  // the same tree at once, because the drawing itself has not changed; and a
  // newly hung ornament is painted on while everything else stays as it was.
  useEffect(() => {
    const view = viewRef.current;
    if (!ready || !view || card === 'opening') return;
    // Nothing has been shown yet and the picture is still catching up with what was just
    // opened (a card from a link): wait for it, or the wrong tree would be drawn first and
    // the right one would then appear all at once instead of being painted.
    if (shownSeed.current === null && picture !== composed) return;
    // A card that came in a link is not painted until its front has been opened.
    if (shownSeed.current === null && sealed) return;
    // Something else brought us here (the front of the card opening or closing): the picture is as it was.
    if (shownPicture.current === picture) return;
    const watch = paintFrom.current;
    paintFrom.current = null;
    try {
      if (shownSeed.current !== picture.seed) {
        setSigned(false);
        view.setDocument(picture);
      } else if (watch !== null) {
        view.setDocument(picture, { from: watch });
      } else {
        view.setDocument(picture, { animate: false });
      }
      shownSeed.current = picture.seed;
      shownPicture.current = picture;
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [ready, picture, composed, card, sealed]);

  // The name of the page, which is what a chat app or a bookmark shows: for a card, whose it is.
  const cardTo = scene.greet.to.trim();
  const cardFrom = scene.greet.from.trim();
  useEffect(() => {
    if (!received) {
      document.title = '手绘圣诞树';
    } else if (cardFrom && cardTo) {
      document.title = `${cardFrom}送给${cardTo}的圣诞树`;
    } else if (cardFrom) {
      document.title = `${cardFrom}送你的圣诞树`;
    } else if (cardTo) {
      document.title = `送给${cardTo}的圣诞树`;
    } else {
      document.title = '有人送了你一棵圣诞树';
    }
  }, [received, cardTo, cardFrom]);

  /** Open the front of the card: the tree is painted from the first stroke. */
  const unseal = (): void => {
    setSealed(false);
    if (sound) play('open');
    // Already painted (the maker trying it out): paint it again. Otherwise the effect above starts it.
    if (shownSeed.current !== null) {
      setSigned(false);
      viewRef.current?.replay();
    }
  };

  useEffect(() => {
    if (ready && viewRef.current) viewRef.current.boil = boil;
  }, [ready, boil]);

  useEffect(() => {
    if (progress >= 1) setSigned(true);
  }, [progress]);

  // Someone else's card is only looked at: it never replaces the tree this browser's owner is making.
  useEffect(() => {
    if (card !== 'none') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(hung));
    } catch {
      // Storage full or switched off: the ornaments simply last until the page is closed.
    }
  }, [hung, card]);

  useEffect(() => {
    if (card !== 'none') return;
    try {
      window.localStorage.setItem(SCENE_KEY, JSON.stringify(scene));
    } catch {
      // As above.
    }
  }, [scene, card]);

  useEffect(() => {
    if (card !== 'none') return;
    try {
      window.localStorage.setItem(LOOK_KEY, JSON.stringify(look));
    } catch {
      // As above.
    }
  }, [look, card]);

  // An ornament that has gone takes its editor and its opened note with it.
  const chosenObject = chosen ? hung.find((o) => o.id === chosen) : undefined;
  const hiddenCount = hung.filter((o) => o.note).length;
  const foundCount = hung.filter((o) => o.note && found.includes(o.id)).length;
  /** Whether the last change was to the ornament being edited: only then is taking it back offered beside it. */
  const chosenBefore = chosen ? past[past.length - 1]?.find((o) => o.id === chosen) : undefined;
  const canUndoChosen =
    chosenObject !== undefined && chosenBefore !== undefined && JSON.stringify(chosenBefore) !== JSON.stringify(chosenObject);
  useEffect(() => {
    if (chosen && !chosenObject && !carrying.current) setChosen(null);
  }, [chosen, chosenObject]);

  const keepNote = useCallback((id: string, text: string): void => {
    const note = text.trim().slice(0, NOTE_MAX);
    const was = hungNow.current.find((o) => o.id === id);
    if (was && (was.note ?? '') !== note) remember(`note:${id}`);
    setHung((items) =>
      items.map((o) => {
        if (o.id !== id || (o.note ?? '') === note) return o;
        const rest: PlacedObject = { ...o };
        delete rest.note;
        return note ? { ...rest, note } : rest;
      }),
    );
  }, [remember]);

  // To whoever receives it: the last of the hidden words found, and the whole picture celebrates.
  const allFound = viewing && hiddenCount > 0 && foundCount === hiddenCount;
  useEffect(() => {
    if (!allFound) return;
    // A moment for the last words to be read first.
    const timer = window.setTimeout(() => {
      const lamps = viewRef.current?.celebrate();
      if (sound && lamps) {
        play('finale');
        ring(lamps);
      }
    }, 1100);
    return () => window.clearTimeout(timer);
    // Whether sound is on is read when the moment comes; switching it must not set the finale off again.
  }, [allFound]);

  // To whoever receives it: now and then an ornament with words in it gives a glint.
  useEffect(() => {
    if (!viewing || !ready) return;
    const timer = window.setInterval(() => {
      const hiding = hung.filter((o) => o.note);
      const one = hiding[Math.floor(Math.random() * hiding.length)];
      if (one && !document.hidden) viewRef.current?.touch(across(one.x), one.y);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [viewing, ready, hung, across]);

  // Where the sheet of paper sits on the stage, so words can be laid over it.
  useEffect(() => {
    const host = hostRef.current;
    const canvas = host?.querySelector('canvas');
    if (!ready || !host || !canvas) return;
    const measure = (): void => {
      const outer = host.getBoundingClientRect();
      const inner = canvas.getBoundingClientRect();
      setPaper({
        left: inner.left - outer.left + host.offsetLeft,
        top: inner.top - outer.top + host.offsetTop,
        width: inner.width,
        height: inner.height,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [ready]);

  /** Screen pixels per document unit, for showing a carried ornament at its true size. */
  const scale = paper ? paper.width / picture.canvas.width : 1;
  const finished = signed || progress >= 1;

  /** Is this point of the page over the sheet? If so, where on the document. */
  const onSheet = useCallback((clientX: number, clientY: number) => {
    const view = viewRef.current;
    if (!view) return null;
    const rect = view.canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    return view.toDocument(clientX, clientY);
  }, []);

  const carry = useCallback((next: Carried | null): void => {
    carrying.current = next;
    setCarried(next);
  }, []);

  // While something is carried, follow the pointer wherever it goes, and let go on release.
  // Ctrl+Z (or ⌘Z) takes back the last change to the ornaments, unless something is being typed.
  useEffect(() => {
    if (viewing) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const where = e.target instanceof HTMLElement ? e.target : null;
      if (where && (where.tagName === 'INPUT' || where.tagName === 'TEXTAREA' || where.isContentEditable)) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewing, undo]);

  const isCarrying = carried !== null;
  useEffect(() => {
    if (!isCarrying) return;
    const move = (e: PointerEvent): void => {
      const now = carrying.current;
      if (now) carry({ ...now, x: e.clientX, y: e.clientY });
    };
    const drop = (e: PointerEvent): void => {
      const held = carrying.current;
      carry(null);
      if (!held) return;
      const at = onSheet(e.clientX, e.clientY);
      // Let go off the sheet: a new one goes back to the tray, a lifted one is taken off the tree.
      if (!at) return;
      const x = at.x + insetNow.current;
      const object: PlacedObject = held.from
        ? { ...held.from, x, y: at.y }
        : {
            id: `o${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
            sticker: held.sticker,
            x,
            y: at.y,
            size: held.size,
            ...(held.color ? { color: held.color } : {}),
            seed: randomSeed(),
          };
      paintFrom.current = object.id;
      // One taken from the tray is a new step; one lifted off the tree was remembered when it was lifted.
      if (!held.from) remember('');
      setHung((items) => [...items.filter((o) => o.id !== object.id), object]);
    };
    const cancel = (): void => {
      // Interrupted (a call, a gesture the system took over): put a lifted ornament back.
      const back = carrying.current?.from;
      carry(null);
      if (back) {
        setHung((items) => [...items, back]);
        // Nothing changed after all: forget the step that lifting it made.
        setPast((steps) => steps.slice(0, -1));
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [isCarrying, carry, onSheet]);

  const pickFromTray = (item: TrayItem, e: ReactPointerEvent): void => {
    if (!finished) return;
    e.preventDefault();
    carry({
      sticker: item.sticker,
      ...(item.color ? { color: item.color } : {}),
      size: registry.sticker(item.sticker).size,
      x: e.clientX,
      y: e.clientY,
    });
  };

  /*
   * Two fingers on the sheet while an ornament is being edited: spreading them
   * makes it larger, turning them turns it. The fingers need not be on the
   * ornament, which is far smaller than two fingertips.
   */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** The wait before a press on the star counts as holding it, and whether the lamps are lit by it now. */
  const holding = useRef(0);
  const kindled = useRef(false);
  const pinch = useRef<{ id: string; apart: number; turned: number; size: number; rotation: number } | null>(null);
  const between = (): { apart: number; turned: number } => {
    const [a, b] = [...fingers.current.values()];
    if (!a || !b) return { apart: 1, turned: 0 };
    return { apart: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), turned: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  const liftFinger = (e: ReactPointerEvent): void => {
    fingers.current.delete(e.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
  };

  const pressSheet = (e: ReactPointerEvent): void => {
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size >= 2) {
      // Two fingers are never a touch or the start of a drag.
      press.current = null;
      if (fingers.current.size === 2 && chosenObject && finished && !viewing && !carrying.current) {
        remember('');
        pinch.current = {
          id: chosenObject.id,
          ...between(),
          size: chosenObject.size,
          rotation: chosenObject.rotation ?? 0,
        };
      }
      return;
    }
    const view = viewRef.current;
    const at = onSheet(e.clientX, e.clientY);
    if (!view || !at) return;
    const spot = view.hitTest(at.x, at.y);
    const object = spot?.object ? hung.find((o) => o.id === spot.object) : undefined;
    setOpened(null);
    press.current = { x: e.clientX, y: e.clientY, ...(object ? { object } : {}) };
    // The star at the top of the tree, held: every lamp lights, from the top down, until the finger lifts.
    // Not while the tree is still being drawn: there would be nothing yet to light.
    if (spot?.kind === 'star' && !spot.object && finished) {
      window.clearTimeout(holding.current);
      holding.current = window.setTimeout(() => {
        if (!press.current) return;
        kindled.current = true;
        const lamps = view.kindle();
        if (sound) ring(lamps);
      }, HOLD);
    }
  };

  /** The finger is off the star, or was never still on it: the lamps it lit die down. */
  const letGo = (): boolean => {
    window.clearTimeout(holding.current);
    if (!kindled.current) return false;
    kindled.current = false;
    viewRef.current?.release();
    return true;
  };

  const moveOverSheet = (e: ReactPointerEvent): void => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const began = pinch.current;
    if (began && fingers.current.size === 2) {
      const turning = hung.find((o) => o.id === began.id);
      if (!turning) return;
      const now = between();
      const usual = registry.sticker(turning.sticker).size;
      const size = within((began.size * now.apart) / began.apart, usual * 0.5, usual * 2.5);
      // Kept between half a turn either way, as the slider has it.
      const turn = began.rotation + now.turned - began.turned;
      const rotation = Math.atan2(Math.sin(turn), Math.cos(turn));
      setHung((items) => items.map((o) => (o.id === began.id ? { ...o, size, rotation } : o)));
      return;
    }
    const held = press.current;
    // A finger that wanders off before the lamps light was not holding the star.
    if (held && !kindled.current && Math.hypot(e.clientX - held.x, e.clientY - held.y) >= DRAG_SLOP) window.clearTimeout(holding.current);
    if (!held?.object || carrying.current || !finished || viewing) return;
    if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < DRAG_SLOP) return;
    // Lifted off the tree: it leaves the picture and rides with the pointer.
    const object = held.object;
    press.current = null;
    remember('');
    setHung((items) => items.filter((o) => o.id !== object.id));
    carry({
      sticker: object.sticker,
      ...(object.color ? { color: object.color } : {}),
      size: object.size,
      from: object,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const releaseSheet = (e: ReactPointerEvent): void => {
    liftFinger(e);
    const held = press.current;
    press.current = null;
    // Letting go of the star after the lamps lit is the end of that, not a touch as well.
    if (letGo()) return;
    if (!held || carrying.current) return;
    // A press that never became a drag is a touch: whatever is there answers.
    const at = onSheet(e.clientX, e.clientY);
    if (!at) return;
    const spot = viewRef.current?.touch(at.x, at.y);
    if (sound) {
      const up = 1 - at.y / 1000;
      if (spot) play(spot.kind, up);
      else play(up < 0.12 ? 'snow' : 'sky');
    }
    const object = held.object;
    if (viewing) {
      if (object?.note) {
        setOpened(object.note);
        setFound((ids) => (ids.includes(object.id) ? ids : [...ids, object.id]));
      }
    } else if (object && finished) {
      if (chosen && chosen !== object.id) keepNote(chosen, draft);
      setChosen(object.id);
      setDraft(object.note ?? '');
    } else if (chosen) {
      keepNote(chosen, draft);
      setChosen(null);
    }
  };

  const greet = scene.greet;
  const greeting = greet.on ? greet.text.trim() || DEFAULT_GREETING : undefined;
  const dark = luminance(picture.theme.palette.paper) < 0.4;
  const surround = picture.theme.palette.paper;
  const ink = greet.color ?? (dark ? '#fbf7ff' : '#2a2826');
  // In hundredths of the sheet's height, so it keeps its size beside the tree on any width of sheet.
  const greetingSize = (greeting ? Math.min(7.7, 120 / Math.max(1, inkLength(greeting))) : 7.7) * greet.size;

  /** Where the greeting starts, across the sheet in use. */
  const greetX = inset === 0 ? greet.x : within((greet.x * WIDE - inset) / sheetWidth, 0.02, 0.95);

  /** Drag the greeting to where it should be written. */
  const moveGreeting = (e: ReactPointerEvent<HTMLParagraphElement>): void => {
    const sheet = paperRef.current?.getBoundingClientRect();
    if (viewing || !sheet) return;
    e.preventDefault();
    const words = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - words.left;
    const dy = e.clientY - words.bottom;
    const move = (m: PointerEvent): void => {
      const seen = Math.min(0.95, Math.max(0, (m.clientX - dx - sheet.left) / sheet.width));
      const x = (seen * sheetWidth + inset) / WIDE;
      const y = Math.min(1, Math.max(0.05, (m.clientY - dy - sheet.top) / sheet.height));
      setScene((now) => ({ ...now, greet: { ...now.greet, x, y } }));
    };
    const stop = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  /** Change the ornament being edited. */
  const reshape = (patch: Partial<PlacedObject>): void => {
    if (!chosen) return;
    remember(`shape:${chosen}:${Object.keys(patch).join()}`);
    setHung((items) => items.map((o) => (o.id === chosen ? { ...o, ...patch } : o)));
  };

  // Written from left to right over the last stretch of the drawing.
  const written = signed ? 1 : Math.min(1, Math.max(0, (progress - (1 - WRITING)) / WRITING));

  return (
    <main className={received ? 'app received' : panel && !viewing ? 'app adjusting' : 'app'}>
      {received ? (
        <header className="toolbar">
          <span className="label lead">有人送了你一棵圣诞树</span>
          <div className="group">
            <button
              type="button"
              className="chip"
              onClick={() => {
                setSigned(false);
                setOpened(null);
                viewRef.current?.replay();
              }}
            >
              再画一遍
            </button>
            <button type="button" className="chip desk" onClick={toggleFull}>
              全屏
            </button>
            <button type="button" className="chip" disabled={!finished} onClick={saveImage}>
              保存图片
            </button>
            {canFilm && (
              <button type="button" className="chip desk" disabled={!finished || filming} onClick={saveFilm}>
                {filming ? '录制中…' : '保存视频'}
              </button>
            )}
            <button type="button" className="chip" disabled={!finished || filming} onClick={() => void saveGif()}>
              保存动图
            </button>
          </div>
          <a className="chip make" href={window.location.pathname}>
            我也做一棵
          </a>
        </header>
      ) : (
      <header className="toolbar">
        {themes.length > 1 && (
        <div className="group desk" role="group" aria-label="画风">
          <span className="label">画风</span>
          {themes.map((t) => (
            <button
              key={t.id}
              type="button"
              className={t.id === theme ? 'chip active' : 'chip'}
              aria-pressed={t.id === theme}
              onClick={() => retree(seed, t.id)}
            >
              {t.label.zh}
            </button>
          ))}
        </div>
        )}

        <div className="group">
          <button type="button" className="chip" onClick={() => retree(randomSeed(), theme)}>
            换一棵
          </button>
          <label className="toggle desk">
            <input type="checkbox" checked={boil} onChange={(e) => setBoil(e.target.checked)} />
            抖动
          </label>
        </div>

        {!viewing && (
          <button type="button" className={panel ? 'chip active' : 'chip'} aria-pressed={panel} onClick={() => setPanel(!panel)}>
            调整
          </button>
        )}

        <button
          type="button"
          className={viewing ? 'chip active' : 'chip'}
          aria-pressed={viewing}
          onClick={() => {
            if (chosen) keepNote(chosen, draft);
            setChosen(null);
            setOpened(null);
            // Trying it out starts where the other person will: at the front of the card.
            setSealed(!viewing);
            setFound([]);
            setViewing(!viewing);
          }}
        >
          {viewing ? (
            '回去继续做'
          ) : (
            <>
              <span className="long">看看对方收到的样子</span>
              <span className="short">预览</span>
            </>
          )}
        </button>
        {/* What is wanted less often: in a row on a wide screen, behind 更多 on a phone held upright. */}
        <div className={more ? 'more open' : 'more'} onClick={() => setMore(false)}>
          <button
            type="button"
            className="chip"
            onClick={() => {
              setSigned(false);
              viewRef.current?.replay();
            }}
          >
            重播
          </button>
          <button type="button" className="chip desk" onClick={toggleFull}>
            全屏
          </button>
          <button type="button" className="chip" disabled={!finished} onClick={saveImage}>
            保存图片
          </button>
          {canFilm && (
            <button type="button" className="chip desk" disabled={!finished || filming} onClick={saveFilm}>
              {filming ? '录制中…' : '保存视频'}
            </button>
          )}
          <button type="button" className="chip" disabled={!finished || filming} onClick={() => void saveGif()}>
            保存动图
          </button>
        </div>
        <button type="button" className="chip send" disabled={!finished} onClick={() => void share()}>
          <span className="long">复制分享链接</span>
          <span className="short">分享链接</span>
        </button>
        <button
          type="button"
          className={more ? 'chip upright active' : 'chip upright'}
          aria-expanded={more}
          aria-label="更多"
          onClick={() => setMore(!more)}
        >
          更多
        </button>

        <span className="seed" title="同一个种子总是画出同一棵树">
          种子 {seed}
        </span>
      </header>
      )}

      {shared && (
        <p className="notice" role="status">
          {shared.text}
          {shared.link && <input className="field wide" readOnly value={shared.link} onFocus={(e) => e.target.select()} />}
          <button type="button" className="chip" onClick={() => setShared(null)}>
            知道了
          </button>
        </p>
      )}

      <div className="progress" aria-hidden="true">
        <div className="bar" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>

      <div className="work">
      {keepsake && (
        <div className="keepsake" role="dialog" aria-label="保存图片" onClick={() => setKeepsake(null)}>
          <p className="keepsake-how">长按图片，选"保存图片"</p>
          <img src={keepsake} alt="画好的圣诞树" onClick={(e) => e.stopPropagation()} />
          <button type="button" className="chip">
            好了
          </button>
        </div>
      )}

      <section
        className={viewing ? 'stage viewing' : 'stage'}
        ref={stageRef}
        // Looking at a card, what is left of the screen around the sheet is more of the same night, not a desk.
        style={viewing ? { background: surround } : undefined}
      >
        <button
          type="button"
          className={sound ? 'sound' : 'sound off'}
          aria-pressed={sound}
          aria-label={sound ? '声音：开' : '声音：关'}
          title={sound ? '点画面有声音 · 点这里关掉' : '声音已关 · 点这里打开'}
          onClick={toggleSound}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
            {sound ? (
              <path d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            ) : (
              <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            )}
          </svg>
        </button>
        <div
          ref={hostRef}
          className="sheet"
          onPointerDown={pressSheet}
          onPointerMove={moveOverSheet}
          onPointerUp={releaseSheet}
          onPointerLeave={(e) => {
            liftFinger(e);
            press.current = null;
            letGo();
          }}
          onPointerCancel={(e) => {
            // The browser took the gesture for itself: not a touch.
            liftFinger(e);
            press.current = null;
            letGo();
          }}
          // A long press is how the star is held; it must not bring up the browser's own menu.
          onContextMenu={(e) => e.preventDefault()}
        />
        {greeting && paper && (
          <div className="paper" style={paper} ref={paperRef} aria-hidden={written < 1}>
            <p
              className={viewing ? 'greeting' : 'greeting movable'}
              style={{
                left: `${greetX * 100}cqw`,
                top: `${greet.y * 100}cqh`,
                fontSize: `${greetingSize}cqh`,
                fontFamily: FONTS[greet.font].family,
                color: ink,
                textShadow: dark ? undefined : 'none',
                clipPath: `inset(-30% ${(1 - written) * 100}% -30% -10%)`,
              }}
              onPointerDown={moveGreeting}
            >
              {greeting}
            </p>
          </div>
        )}
        {opened && paper && (
          <div className="paper" style={paper}>
            <div className="veil" />
            <NoteCard text={opened} />
          </div>
        )}
        {full && (
          <button type="button" className="chip leave" onClick={toggleFull}>
            退出全屏
          </button>
        )}
        {sealed && <Cover to={scene.greet.to.trim()} from={scene.greet.from.trim()} onOpen={unseal} />}
        {!ready && !error && !sealed && <p className="waiting-note">正在铺开画纸…</p>}
        {error && <p className="error">出错了：{error}</p>}
      </section>
      {panel && !viewing && !received && (
        <Customize scene={scene} look={look} own={own} onScene={setScene} onLook={setLook} onClose={() => setPanel(false)}>
          <h2>画风</h2>
          {themes.length > 1 && (
          <div className="swatches" role="group" aria-label="画风">
            {themes.map((t) => (
              <button
                key={t.id}
                type="button"
                className={t.id === theme ? 'chip small active' : 'chip small'}
                aria-pressed={t.id === theme}
                onClick={() => retree(seed, t.id)}
              >
                {t.label.zh}
              </button>
            ))}
          </div>
          )}
          <label className="row check">
            <input type="checkbox" checked={boil} onChange={(e) => setBoil(e.target.checked)} />
            线条轻轻抖动
          </label>
        </Customize>
      )}
      </div>

      {viewing ? (
        <footer className="tray">
          <p className={hiddenCount > 0 && foundCount === hiddenCount ? 'hint all-found' : 'hint'} aria-live="polite">
            {hiddenCount === 0
              ? '点一点树、灯、星星和装饰 · 有的装饰里藏着话'
              : foundCount === hiddenCount
                ? `藏着的 ${hiddenCount} 句话都找到了`
                : `这棵树里藏着 ${hiddenCount} 句话，已找到 ${foundCount} 句 · 点一点装饰找找看`}
          </p>
        </footer>
      ) : chosenObject ? (
        <footer className="tray editing">
          <div className="ornament still">
            <StickerIcon sticker={chosenObject.sticker} color={chosenObject.color} />
          </div>
          <label className="row">
            <span>大小</span>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={chosenObject.size / registry.sticker(chosenObject.sticker).size}
              onChange={(e) => reshape({ size: registry.sticker(chosenObject.sticker).size * Number(e.target.value) })}
            />
          </label>
          <label className="row">
            <span>旋转</span>
            <input
              type="range"
              min={-180}
              max={180}
              step={5}
              value={Math.round(((chosenObject.rotation ?? 0) * 180) / Math.PI)}
              onChange={(e) => reshape({ rotation: (Number(e.target.value) * Math.PI) / 180 })}
            />
          </label>
          <div className="swatches" role="group" aria-label="装饰颜色">
            {ORNAMENT_COLOURS.map((c) => (
              <button
                key={c}
                type="button"
                className={chosenObject.color === c ? 'dot active' : 'dot'}
                aria-label={`颜色 ${c}`}
                aria-pressed={chosenObject.color === c}
                style={{ background: c }}
                onClick={() => reshape({ color: c })}
              />
            ))}
          </div>
          <input
            className="field wide"
            type="text"
            aria-label="藏在这个装饰里的话"
            placeholder="藏一句话，对方点它才看得到"
            maxLength={NOTE_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              keepNote(chosenObject.id, draft);
              setChosen(null);
            }}
          />
          <p className="tip touch">两根手指在画面上张合、转动，也能改它的大小和方向。</p>
          <button type="button" className="chip" disabled={!canUndoChosen} title="撤销对这件装饰的上一步改动" onClick={undo}>
            撤销
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              remember('');
              setHung((items) => items.filter((o) => o.id !== chosenObject.id));
              setChosen(null);
            }}
          >
            摘掉
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              keepNote(chosenObject.id, draft);
              setChosen(null);
            }}
          >
            好了
          </button>
        </footer>
      ) : (
      <footer className={finished ? 'tray' : 'tray waiting'}>
        <div className="shelf" role="group" aria-label="装饰">
          {TRAY.map((item) => (
            <button
              key={item.key}
              type="button"
              className="ornament"
              title={item.name}
              aria-label={item.name}
              disabled={!finished}
              onPointerDown={(e) => pickFromTray(item, e)}
            >
              <StickerIcon sticker={item.sticker} color={item.color} />
            </button>
          ))}
        </div>
        <p className="hint">
          {finished ? (
            <>
              把装饰拖到树上 · 点挂好的装饰可以改<span className="long">大小、旋转、颜色、藏一句话</span>
              <span className="short">它、藏一句话</span>
            </>
          ) : (
            '画完就可以挂装饰了'
          )}
        </p>
        <span className="tray-ends">
          <button type="button" className="chip" disabled={past.length === 0} title="撤销上一步（Ctrl+Z）" onClick={undo}>
            撤销
          </button>
          <button
            type="button"
            className="chip"
            disabled={hung.length === 0}
            onClick={() => {
              remember('');
              setHung([]);
            }}
          >
            全部摘掉
          </button>
        </span>
      </footer>
      )}

      {carried && (
        <div
          className="carried"
          style={{
            left: carried.x,
            top: carried.y,
            width: carried.size * scale,
            height: carried.size * scale,
          }}
        >
          <StickerIcon sticker={carried.sticker} color={carried.color} />
        </div>
      )}
    </main>
  );
}

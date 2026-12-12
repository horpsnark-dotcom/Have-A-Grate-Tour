import React, { useEffect, useMemo, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  EMERGENCIES,
  ITEM_KEYS,
  ITEMS,
  PRICE_STAGES,
  REAL_SHOWS,
  SONGS,
  UPGRADES,
  VENUES,
} from './data/tourData';
import {
  ActiveTab,
  CraftType,
  EmergencyDef,
  GameState,
  ItemKey,
  LocalScore,
  LogEntry,
  UpgradeKey,
  VenueState,
} from './types/game';
import { isMuted, playBustSound, playSaleChime, playShowChime, setMuted } from './utils/audio';
import { CraftingModal } from './components/CraftingModal';
import { ArchiveMusicPlayer } from './components/ArchiveMusicPlayer';
import { StampBookView } from './components/StampBookView';
import { SongbookView } from './components/SongbookView';
import { HighScoresView } from './components/HighScoresView';

const randRange = (a: number, b: number) => a + Math.random() * (b - a);

const formatMoney = (n: number) =>
  '$' + (Math.abs(n) < 10 ? n.toFixed(2) : Math.round(n).toLocaleString());

const inflationAt = (index: number) => 0.25 + (0.75 * (VENUES[index].year - 1965)) / 30;

const lotFactorAt = (index: number) => {
  const yr = VENUES[index].year;
  return yr < 1980 ? 0.35 : Math.min(1, 0.35 + (yr - 1979) * 0.1);
};

const scaledCost = (base: number, index: number) => Math.max(2, Math.round(base * inflationAt(index)));

function makeVenue(i: number): VenueState {
  const m = {} as Record<ItemKey, number>;
  ITEM_KEYS.forEach((k) => {
    m[k] = randRange(0.6, 1.5);
  });
  return {
    i,
    m,
    crowd: randRange(0.8, 1.4),
    ticket: Math.round(2 + (VENUES[i].year - 1965) * 0.9),
  };
}

function createInitialState(): GameState {
  return {
    i: 0,
    cash: 80,
    vibes: 0,
    shows: 0,
    inv: { bracelet: 0, dye: 0, food: 0, party: 0, tape: 0 },
    buy: { bracelet: 0, dye: 0, food: 0, party: 0, tape: 0 },
    st: { bracelet: 1, dye: 1, food: 1, party: 1, tape: 1 },
    ph: 'shop',
    log: [],
    roadLog: [],
    free: false,
    v: makeVenue(0),
    why: '',
    heard: {},
    stamps: [],
    last: { all: [], nw: [] },
    skip: false,
    baby: false,
    van: 100,
    up: {},
    tix: 0,
    saved: false,
    score: 0,
    cr: {},
    em: null,
  };
}

function pickEmergency(state: GameState): EmergencyDef {
  const yr = VENUES[state.i].year;
  const pool = EMERGENCIES.filter((e) => {
    if (e.babyEvent && state.baby) return false;
    if (e.yearRange && (yr < e.yearRange[0] || yr > e.yearRange[1])) return false;
    if (e.requiresTape && (state.inv.tape || 0) <= 0) return false;
    return true;
  });
  const weightOf = (e: EmergencyDef) =>
    e.w *
    (e.carTrouble ? 1 + (100 - state.van) / 40 : 1) *
    (state.up.tires && e.id === 'flat_tire' ? 0.4 : 1);

  const total = pool.reduce((sum, e) => sum + weightOf(e), 0);
  let r = Math.random() * total;
  for (const e of pool) {
    r -= weightOf(e);
    if (r < 0) return e;
  }
  return pool[0];
}

function loadTourName(): string {
  try {
    return localStorage.getItem('gdname') || 'Head';
  } catch {
    return 'Head';
  }
}

function loadScores(): LocalScore[] {
  try {
    const raw = JSON.parse(localStorage.getItem('gdscores_v2') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function loadBestYears(): number {
  try {
    return Number(localStorage.getItem('gdbestyrs') || '0') || 0;
  } catch {
    return 0;
  }
}

function loadSavedGame(): GameState | null {
  try {
    const raw = localStorage.getItem('gd_active_tour');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (typeof parsed?.i !== 'number' || !VENUES[parsed.i]) return null;
    // Rehydrate emergency definition if saved mid-emergency
    if (parsed.ph === 'emerg' && parsed.em?.id) {
      const found = EMERGENCIES.find((e) => e.id === parsed.em?.id);
      if (found) parsed.em = found;
      else parsed.ph = 'shop';
    }
    return parsed;
  } catch {
    return null;
  }
}

export default function App() {
  const [game, setGame] = useState<GameState>(() => loadSavedGame() || createInitialState());
  const [tab, setTab] = useState<ActiveTab>('tour');
  const [craftModal, setCraftModal] = useState<CraftType | null>(null);
  const [tourName, setTourName] = useState<string>(() => loadTourName());
  const [scores, setScores] = useState<LocalScore[]>(() => loadScores());
  const [bestYears, setBestYears] = useState<number>(() => loadBestYears());
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isMuted());

  useEffect(() => {
    try {
      localStorage.setItem('gd_active_tour', JSON.stringify(game));
    } catch {
      // ignore storage errors
    }
  }, [game]);

  const currentVenue = VENUES[game.i];
  const currentRealShow = REAL_SHOWS[`${currentVenue.year}|${currentVenue.name}`];
  const heardCount = Object.keys(game.heard).length;

  const basketCost = useMemo(() => {
    const inf = inflationAt(game.i);
    return ITEM_KEYS.reduce((total, k) => total + game.buy[k] * ITEMS[k].c * inf, 0);
  }, [game.buy, game.i]);

  const shareText = useMemo(() => {
    const yrs = currentVenue.year - 1964;
    let url = '';
    try {
      url = window.location.href;
    } catch {
      url = '';
    }
    return `I toured ${yrs} year${yrs > 1 ? 's' : ''} (1965–${currentVenue.year}) and heard ${heardCount} of ${SONGS.length} songs on Have a Grate Tour! ${game.shows} shows, ${game.stamps.length} stamps, ${game.score} points.${url ? ' ' + url : ''}`;
  }, [currentVenue.year, heardCount, game.shows, game.stamps.length, game.score]);

  const toggleSound = () => {
    const next = !soundMuted;
    setMuted(next);
    setSoundMuted(next);
  };

  const handleTourNameChange = (name: string) => {
    const clean = name.slice(0, 14);
    setTourName(clean);
    try {
      localStorage.setItem('gdname', clean);
    } catch {
      // ignore
    }
  };

  const finalizeTour = (draft: GameState, reason: string) => {
    const endedIdx = draft.i;
    const endedYear = VENUES[endedIdx].year;
    const yrs = endedYear - 1964;
    const songsHeard = Object.keys(draft.heard).length;
    const score = Math.round(yrs * 100 + songsHeard * 5 + draft.shows * 5 + draft.cash / 20);

    draft.why = reason;
    draft.ph = 'end';
    draft.score = score;

    if (!draft.saved) {
      draft.saved = true;
      const newEntry: LocalScore = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: tourName || 'Head',
        score,
        years: yrs,
        shows: draft.shows,
        songs: songsHeard,
        endedYear,
        date: new Date().toLocaleDateString(),
      };
      const updatedScores = [...scores, newEntry].sort((a, b) => b.score - a.score).slice(0, 12);
      setScores(updatedScores);
      try {
        localStorage.setItem('gdscores_v2', JSON.stringify(updatedScores));
      } catch {
        // ignore
      }
      const nextBest = Math.max(bestYears, yrs);
      setBestYears(nextBest);
      try {
        localStorage.setItem('gdbestyrs', String(nextBest));
      } catch {
        // ignore
      }
    }
    return draft;
  };

  const startNewTour = () => {
    setCraftModal(null);
    setTab('tour');
    setGame(createInitialState());
  };

  const changeQty = (k: ItemKey, delta: number) => {
    setGame((prev) => {
      const nextQty = Math.max(0, prev.buy[k] + delta * ITEMS[k].step);
      const nextBuy = { ...prev.buy, [k]: nextQty };
      const inf = inflationAt(prev.i);
      const nextCost = ITEM_KEYS.reduce((t, key) => t + nextBuy[key] * ITEMS[key].c * inf, 0);
      if (nextCost > prev.cash) return prev;
      return { ...prev, buy: nextBuy };
    });
  };

  const tuneUpVan = () => {
    const cost = scaledCost(40, game.i);
    if (game.cash - basketCost < cost || game.van >= 100) return;
    setGame((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      van: Math.min(100, prev.van + 30),
    }));
  };

  const buyUpgrade = (k: UpgradeKey) => {
    const cost = scaledCost(UPGRADES[k].baseCost, game.i);
    if (game.up[k] || game.cash - basketCost < cost) return;
    setGame((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      up: { ...prev.up, [k]: true },
    }));
  };

  const handleCraftComplete = (rewardAmount: number, vibesGain: number) => {
    if (!craftModal) return;
    const type = craftModal;
    setCraftModal(null);
    setGame((prev) => ({
      ...prev,
      inv: {
        ...prev.inv,
        [type === 'dye' ? 'dye' : 'bracelet']:
          prev.inv[type === 'dye' ? 'dye' : 'bracelet'] + rewardAmount,
      },
      vibes: prev.vibes + vibesGain,
      cr: { ...prev.cr, [type]: true },
    }));
  };

  const headToLot = () => {
    setGame((prev) => {
      const inf = inflationAt(prev.i);
      const cost = ITEM_KEYS.reduce((t, k) => t + prev.buy[k] * ITEMS[k].c * inf, 0);
      const nextInv = { ...prev.inv };
      ITEM_KEYS.forEach((k) => {
        nextInv[k] += prev.buy[k];
      });
      return {
        ...prev,
        cash: prev.cash - cost,
        inv: nextInv,
        buy: { bracelet: 0, dye: 0, food: 0, party: 0, tape: 0 },
        ph: 'lot',
      };
    });
  };

  const pickEmergencyOption = (optionIndex: number) => {
    setGame((prev) => {
      if (!prev.em) return prev;
      const draft: GameState = {
        ...prev,
        inv: { ...prev.inv },
        buy: { ...prev.buy },
        st: { ...prev.st },
        up: { ...prev.up },
        cr: { ...prev.cr },
        heard: { ...prev.heard },
        stamps: [...prev.stamps],
        log: [...prev.log],
        roadLog: [...prev.roadLog],
      };
      const opt = prev.em.options[optionIndex];
      const inf = inflationAt(draft.i);
      const cost = opt.baseCost ? scaledCost(opt.baseCost, draft.i) : 0;
      let outcome: { message: string; endReason?: string };
      if (cost > draft.cash && opt.cannotAfford) {
        outcome = opt.cannotAfford(draft);
      } else {
        draft.cash -= cost;
        outcome = opt.apply(draft, inf);
      }

      if (outcome.endReason) {
        draft.i = Math.max(0, draft.i - 1);
        return finalizeTour(draft, outcome.endReason);
      }

      draft.log = [{ text: `${prev.em.emoji} ${outcome.message}`, tone: 'normal' }];
      draft.ph = 'shop';
      draft.em = null;
      return draft;
    });
  };

  const vendOnLot = () => {
    playSaleChime();
    setGame((prev) => {
      const draft: GameState = {
        ...prev,
        inv: { ...prev.inv },
        log: [],
      };
      const inf = inflationAt(draft.i);
      const lf = lotFactorAt(draft.i);
      const L: LogEntry[] = [];
      let evMult: Partial<Record<ItemKey, number>> = {};
      let evText = '';
      let evFree = false;

      const r = Math.random();
      if (r < 0.18) {
        evMult = { food: 0.5, dye: 0.5 };
        evText = '🌧️ Rain rolls through. Dye and burritos slow way down.';
      } else if (r < 0.34) {
        evMult = { bracelet: 1.3, dye: 1.3, food: 1.3, party: 1.3 };
        evText = '✨ Word is it’s a sold-out special one. The lot is packed.';
      } else if (r < 0.48) {
        evMult = { bracelet: 0.6 };
        evText = '😤 A rival vendor undercuts you on bracelets.';
      } else if (r < 0.6) {
        evMult = { food: 1.6 };
        evText = '🌮 The munchies hit hard. Burrito line around the block.';
      } else if (r < 0.7) {
        evText = '🤝 A kind Head trades you a spare ticket for a handshake and a story.';
        evFree = true;
      }

      if (VENUES[draft.i].year < 1980) {
        L.push({
          text: '🅿️ Shakedown Street doesn’t exist yet. It grew up in the early 1980s, so the lot is just a few friends hanging out.',
        });
      }
      if (evText) L.push({ text: evText, tone: 'event' });
      if (evFree) draft.free = true;

      let rev = 0;
      ITEM_KEYS.forEach((k) => {
        const s = draft.inv[k];
        if (!s) return;
        if (k === 'tape' && draft.st[k] >= 3) {
          if (draft.st[k] === 4) {
            const v = Math.ceil(s / 5) * 2;
            draft.vibes += v;
            draft.inv[k] = 0;
            L.push({
              text: `📼 You trade all ${s} tapes with fellow Heads, the old-fashioned way. +${v} vibes`,
              tone: 'good',
            });
          } else {
            L.push({ text: `📼 You keep your ${s} tapes for later.` });
          }
          return;
        }
        const t = ITEMS[k];
        const st = PRICE_STAGES[draft.st[k]];
        const dem =
          t.d *
          draft.v.m[k] *
          draft.v.crowd *
          st.e *
          (1 + draft.vibes / 250) *
          (evMult[k] || 1) *
          lf *
          randRange(0.8, 1.2);
        const sold = Math.min(s, Math.round(dem));
        const got = sold * t.p * inf * st.m;
        draft.inv[k] -= sold;
        rev += got;
        if (k === 'tape' && sold > 0) {
          draft.vibes = Math.max(0, draft.vibes - 2);
        }
        L.push({
          text: `${t.e} ${t.n}: sold ${sold} of ${s} for ${formatMoney(got)}`,
          tone: sold > 0 ? 'good' : 'normal',
        });
      });

      if (draft.inv.food > 0) {
        L.push({ text: `🗑️ ${draft.inv.food} burritos went cold and got tossed.` });
        draft.inv.food = 0;
      }

      draft.cash += rev;

      if (draft.inv.party > 0) {
        const bust = 0.12 + draft.st.party * 0.06 + draft.v.i / 60;
        if (Math.random() < bust) {
          const fine = Math.min(draft.cash, 60 + draft.v.i * 5);
          draft.cash -= fine;
          L.push({
            text: `🚓 Cops sweep the lot. You lose your remaining party stock and pay a ${formatMoney(fine)} fine.`,
            tone: 'bad',
          });
          playBustSound();
          draft.inv.party = 0;
          draft.vibes -= 8;
        }
      }

      draft.vibes = Math.max(0, draft.vibes + 2);
      L.push({ text: `Total today: ${formatMoney(rev)}`, tone: 'good' });
      draft.log = L;
      draft.ph = 'result';
      return draft;
    });
  };

  const buildShowLog = (draft: GameState): LogEntry[] => {
    const v = VENUES[draft.i];
    const real = REAL_SHOWS[`${v.year}|${v.name}`];
    if (real) {
      const nw: string[] = [];
      const allSongs = real.s.flatMap((x) => x[1]);
      allSongs.forEach((n) => {
        if (!draft.heard[n]) {
          draft.heard[n] = 1;
          nw.push(n);
        }
      });
      draft.last = { all: allSongs, nw };
      const entries: LogEntry[] = [
        { text: '🎶 You’re inside for the whole night. +10 vibes', tone: 'good' },
        { text: `✅ Real show: ${real.d} (this is the actual setlist)`, tone: 'event' },
        ...real.s.map((x) => ({ text: `${x[0]}: ${x[1].join(', ')}` })),
        nw.length
          ? { text: `🆕 New in your songbook (${nw.length}): ${nw.join(', ')}`, tone: 'good' }
          : { text: 'Nothing new tonight, but great versions.' },
      ];
      return entries;
    }

    const yr = v.year;
    const count = yr < 1968 ? 10 : yr < 1973 ? 16 : 20;
    const pool = SONGS.filter((s) => s.y <= yr);
    const pick = [];
    for (let k = 0; k < count && pool.length; k++) {
      const weights = pool.map(
        (s) => [0, 6, 3, 1.2, 2.5][s.t] * (s.t > 1 ? 1 + draft.vibes / 60 : 1) * (draft.heard[s.n] ? 1 : 3)
      );
      let r = Math.random() * weights.reduce((a, b) => a + b, 0);
      let j = 0;
      while ((r -= weights[j]) > 0 && j < weights.length - 1) j++;
      pick.push(pool.splice(j, 1)[0]);
    }
    const nw: typeof pick = [];
    pick.forEach((s) => {
      if (!draft.heard[s.n]) {
        draft.heard[s.n] = 1;
        nw.push(s);
      }
    });
    draft.last = { all: pick.map((s) => s.n), nw: nw.map((s) => s.n) };
    return [
      { text: '🎶 You’re inside for the whole night. +10 vibes', tone: 'good' },
      {
        text: `🎲 No setlist survives from this night (the Acid Tests and Trips Festival were never documented), so these songs are an era-based guess: ${pick.map((s) => s.n).join(', ')}`,
      },
      nw.length
        ? {
            text: `🆕 New in your songbook (${nw.length}): ${nw.map((s) => (s.t === 3 ? '⭐ ' : '') + s.n).join(', ')}`,
            tone: 'good',
          }
        : { text: 'Nothing new tonight, but some great versions.' },
    ];
  };

  const enterShow = (payTicket: boolean, extraEntries: LogEntry[] = []) => {
    playShowChime();
    setGame((prev) => {
      const draft: GameState = {
        ...prev,
        heard: { ...prev.heard },
        stamps: [...prev.stamps],
        inv: { ...prev.inv },
      };
      if (payTicket) draft.cash -= draft.v.ticket;
      draft.free = false;
      draft.shows += 1;
      draft.vibes += 10;
      const showEntries = buildShowLog(draft);
      const v = VENUES[draft.i];
      const rv = REAL_SHOWS[`${v.year}|${v.name}`];
      draft.stamps.push({
        i: draft.i,
        v: v.name,
        y: v.year,
        all: draft.last.all,
        nw: draft.last.nw,
        d: rv ? rv.d : '',
        real: Boolean(rv),
      });

      if (draft.stamps.length % 5 === 0) {
        if (draft.stamps.length % 10 === 0) {
          draft.tix = (draft.tix || 0) + 1;
          showEntries.push({
            text: `🎁 Stamp bonus (${draft.stamps.length} stamps): a spare ticket for a future show!`,
            tone: 'good',
          });
        } else {
          draft.vibes += 15;
          showEntries.push({
            text: `🎁 Stamp bonus (${draft.stamps.length} stamps): +15 vibes!`,
            tone: 'good',
          });
        }
      }
      draft.log = [...showEntries, ...extraEntries];
      draft.ph = 'after';
      return draft;
    });
  };

  const buyTaperTicket = () => {
    const tk = Math.round(game.v.ticket * 1.5);
    if (game.cash < tk) return;
    const off = VENUES[game.i].year >= 1984;
    const extraCost = tk - game.v.ticket;
    const extraEntries: LogEntry[] = [];
    let tapeGain = 0;

    if (!off && Math.random() < 0.25) {
      extraEntries.push({
        text: '🎙️ Security spots your mic stand and confiscates your gear. No tape tonight.',
        tone: 'bad',
      });
    } else {
      tapeGain = off ? 25 : 15;
      extraEntries.push({
        text:
          '🎙️ ' +
          (off ? 'You record from the official taper section behind the soundboard' : 'You sneak your deck in') +
          ` and walk out with ${tapeGain} tapes to dub.`,
        tone: 'good',
      });
    }
    extraEntries.push({
      text: '📼 The band let fans tape but not sell. Selling tapes on the lot costs you vibes.',
    });

    playShowChime();
    setGame((prev) => {
      const draft: GameState = {
        ...prev,
        cash: prev.cash - extraCost - (prev.free ? 0 : prev.v.ticket),
        free: false,
        shows: prev.shows + 1,
        vibes: prev.vibes + 10,
        heard: { ...prev.heard },
        stamps: [...prev.stamps],
        inv: { ...prev.inv, tape: (prev.inv.tape || 0) + tapeGain },
      };
      const showEntries = buildShowLog(draft);
      const v = VENUES[draft.i];
      const rv = REAL_SHOWS[`${v.year}|${v.name}`];
      draft.stamps.push({
        i: draft.i,
        v: v.name,
        y: v.year,
        all: draft.last.all,
        nw: draft.last.nw,
        d: rv ? rv.d : '',
        real: Boolean(rv),
      });
      if (draft.stamps.length % 5 === 0) {
        if (draft.stamps.length % 10 === 0) {
          draft.tix = (draft.tix || 0) + 1;
          showEntries.push({
            text: `🎁 Stamp bonus (${draft.stamps.length} stamps): a spare ticket for a future show!`,
            tone: 'good',
          });
        } else {
          draft.vibes += 15;
          showEntries.push({
            text: `🎁 Stamp bonus (${draft.stamps.length} stamps): +15 vibes!`,
            tone: 'good',
          });
        }
      }
      draft.log = [...showEntries, ...extraEntries];
      draft.ph = 'after';
      return draft;
    });
  };

  const tryMiracle = () => {
    setGame((prev) => {
      const p = 0.25 + prev.vibes / 200;
      if (Math.random() < p) {
        return { ...prev, free: true, log: [] };
      }
      return {
        ...prev,
        vibes: Math.max(0, prev.vibes - 2),
        log: [{ text: '🙏 No miracle tonight. You listen from the lot instead.', tone: 'bad' }],
        ph: 'after',
      };
    });
  };

  const skipShow = () => {
    setGame((prev) => ({
      ...prev,
      skip: false,
      free: false,
      log: [
        {
          text: '🔥 You skip the show and hang by the fire, hearing the music drift out of the venue. Cash saved.',
        },
      ],
      ph: 'after',
    }));
  };

  const driveNext = () => {
    setGame((prev) => {
      if (prev.i === VENUES.length - 1) {
        return finalizeTour({ ...prev }, '');
      }

      const draft: GameState = {
        ...prev,
        inv: { ...prev.inv },
        buy: { bracelet: 0, dye: 0, food: 0, party: 0, tape: 0 },
        cr: {},
      };

      const f = inflationAt(draft.i) * (draft.baby ? 1.6 : 1);
      const gas = Math.round(randRange(15, 30) * f);
      const camp = Math.round(10 * f);
      const L: LogEntry[] = [];

      if (draft.cash < gas + camp) {
        let salvage = 0;
        ITEM_KEYS.forEach((k) => {
          salvage += draft.inv[k] * ITEMS[k].c * f * 0.5;
          draft.inv[k] = 0;
        });
        if (salvage > 0) {
          draft.cash += salvage;
          L.push({
            text: `💸 Short on gas money, so you sold your leftover stock at half price for ${formatMoney(salvage)}.`,
            tone: 'event',
          });
        }
      }

      draft.cash -= gas + camp;
      L.push({ text: `⛽ Gas ${formatMoney(gas)} + camp food ${formatMoney(camp)}.` });

      const r = Math.random();
      if (r < 0.18) {
        const bill = Math.min(draft.cash, Math.round(randRange(30, 60) * inflationAt(draft.i)));
        draft.cash -= bill;
        L.push({
          text: `🔧 The van breaks down outside town. Repairs: ${formatMoney(bill)}.`,
          tone: 'bad',
        });
      } else if (r < 0.36) {
        draft.cash += 20;
        L.push({
          text: '🧑‍🎤 A hitchhiker chips in $20 for gas and plays you a tape.',
          tone: 'good',
        });
      }

      if (draft.cash < 0) {
        draft.cash = 0;
        return finalizeTour(draft, 'You ran out of gas money and got stranded on the road.');
      }

      const prevYear = VENUES[draft.i].year;
      draft.i += 1;
      const nextYear = VENUES[draft.i].year;
      draft.v = makeVenue(draft.i);

      if (nextYear > prevYear) {
        L.push({
          text: `🎉 New year on the road: ${nextYear}. Years survived: ${nextYear - 1964}.`,
          tone: 'event',
        });
      }

      draft.van = Math.max(5, draft.van - randRange(4, 10) * (draft.up.engine ? 0.6 : 1));
      if (draft.tix > 0 && !draft.free) {
        draft.tix -= 1;
        draft.free = true;
        L.push({ text: '🎟️ You pull a spare ticket from your stamp bonus for tonight.', tone: 'good' });
      }

      draft.roadLog = L;
      draft.log = L;

      if (Math.random() < 0.3 + (100 - draft.van) / 300) {
        const em = pickEmergency(draft);
        draft.em = em;
        draft.ph = 'emerg';
        if (em.id === 'busted') playBustSound();
      } else {
        draft.ph = 'shop';
      }

      return draft;
    });
  };

  const hotLabel = (k: ItemKey) => {
    const x = game.v.m[k];
    if (x > 1.25) return { text: 'Hot demand', tone: 'text-[#10B981]' };
    if (x < 0.8) return { text: 'Slow demand', tone: 'text-[#F43F5E]' };
    return { text: 'Steady demand', tone: 'text-[#C4B5D6]' };
  };

  const latestStamp = game.stamps[game.stamps.length - 1];
  const yearsSurvived = currentVenue.year - 1964;
  const tourGrade =
    yearsSurvived >= 31
      ? 'Ultimate Deadhead'
      : yearsSurvived >= 22
      ? 'Legend of the lot'
      : yearsSurvived >= 12
      ? 'Seasoned tour rat'
      : yearsSurvived >= 5
      ? 'Solid Deadhead'
      : 'Still learning the lot';

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'tour', label: 'On Tour' },
    { id: 'stamps', label: `Stamp Book (${game.stamps.length})` },
    { id: 'songbook', label: `Songbook (${heardCount})` },
    { id: 'scores', label: 'High Scores' },
  ];

  return (
    <div className="min-h-screen bg-[#120B18] text-[#F8F4FC]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-[#35234A] bg-[#160E1E]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setTab('tour');
            }}
            className="font-display whitespace-nowrap shrink-0 text-xl font-bold tracking-tight text-[#F8F4FC]"
          >
            🌹 Have a Grate Tour
          </a>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors ${
                  tab === item.id
                    ? 'border-[#F59E0B] text-[#F8F4FC]'
                    : 'border-transparent text-[#C4B5D6] hover:text-[#F8F4FC]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={startNewTour}
              className="whitespace-nowrap shrink-0 rounded-lg bg-[#F43F5E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E11D48] focus-visible:outline-2 focus-visible:outline-[#F59E0B]"
            >
              New Tour
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          className="flex items-center gap-4 overflow-x-auto border-t border-[#291B3A] px-4 py-2 md:hidden"
          aria-label="Mobile navigation"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'border-[#F59E0B] text-[#F8F4FC]'
                  : 'border-transparent text-[#C4B5D6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Compact HUD Strip */}
        <div className="mb-6 rounded-2xl border border-[#35234A] bg-[#1C1226] p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#C4B5D6]">
                1965 → 1995 Tour Survival · Fill your stamp book &amp; songbook
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="font-mono-num font-semibold text-[#10B981]">
                  {formatMoney(game.cash)} <span className="font-sans text-xs font-normal text-[#C4B5D6]">cash</span>
                </span>
                <span className="text-[#6F5A8C]">·</span>
                <span className="font-mono-num font-semibold text-[#F8F4FC]">
                  {game.shows} <span className="font-sans text-xs font-normal text-[#C4B5D6]">shows</span>
                </span>
                <span className="text-[#6F5A8C]">·</span>
                <span className="font-mono-num font-semibold text-[#F59E0B]">
                  {Math.round(game.vibes)} <span className="font-sans text-xs font-normal text-[#C4B5D6]">vibes</span>
                </span>
                <span className="text-[#6F5A8C]">·</span>
                <span className="font-mono-num font-semibold text-[#F8F4FC]">
                  {heardCount}/{SONGS.length}{' '}
                  <span className="font-sans text-xs font-normal text-[#C4B5D6]">songs</span>
                </span>
                <span className="text-[#6F5A8C]">·</span>
                <span className="font-mono-num font-semibold text-[#F8F4FC]">
                  {currentVenue.year}{' '}
                  <span className="font-sans text-xs font-normal text-[#C4B5D6]">
                    (Stop {game.i + 1}/{VENUES.length})
                  </span>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleSound}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#35234A] bg-[#261935] px-3 text-xs font-medium text-[#C4B5D6] transition-colors hover:text-white"
              aria-label={soundMuted ? 'Unmute audio effects' : 'Mute audio effects'}
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {soundMuted ? 'Muted' : 'Sound On'}
            </button>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#2E1E42]">
            <div
              className="h-full bg-gradient-to-r from-[#F43F5E] via-[#F59E0B] to-[#10B981] transition-all duration-300"
              style={{ width: `${((game.i + 1) / VENUES.length) * 100}%` }}
            />
          </div>
        </div>

        <ArchiveMusicPlayer />

        {tab === 'stamps' && <StampBookView stamps={game.stamps} />}
        {tab === 'songbook' && <SongbookView heard={game.heard} />}
        {tab === 'scores' && (
          <HighScoresView
            tourName={tourName}
            onChangeTourName={handleTourNameChange}
            scores={scores}
            shareText={shareText}
            currentScore={game.score}
            isEndScreen={game.ph === 'end'}
          />
        )}

        {tab === 'tour' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Primary Play Stage */}
            <div className="space-y-4 lg:col-span-7">
              {game.ph === 'end' ? (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-6 text-center">
                    <div className="text-4xl">🌹💀⚡</div>
                    <h1 className="font-display mt-3 text-2xl font-bold text-[#F8F4FC] text-balance">
                      {game.why ||
                        (yearsSurvived >= 31
                          ? '🏆 You toured all the way to 1995!'
                          : 'The tour is over')}
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-[#C4B5D6]">
                      Years on tour:{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">
                        {yearsSurvived}/31
                      </span>{' '}
                      (1965–{currentVenue.year}) · Longest tour:{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">{bestYears} yrs</span>
                      <br />
                      Stops:{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">
                        {game.i + 1}/{VENUES.length}
                      </span>{' '}
                      · Stamps:{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">
                        {game.stamps.length}
                      </span>
                      {heardCount >= SONGS.length ? ' · 🏆 Songbook complete!' : ''}
                      <br />
                      Shows seen:{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">{game.shows}</span> ·
                      Cash:{' '}
                      <span className="font-mono-num font-semibold text-[#10B981]">
                        {formatMoney(game.cash)}
                      </span>{' '}
                      · Vibes:{' '}
                      <span className="font-mono-num font-semibold text-[#F59E0B]">
                        {Math.round(game.vibes)}
                      </span>
                    </p>

                    <p className="font-display mt-4 text-xl font-bold text-[#10B981]">{tourGrade}</p>
                    <p className="font-mono-num mt-1 text-sm text-[#C4B5D6]">
                      Score: {game.score.toLocaleString()} points
                    </p>

                    <button
                      type="button"
                      onClick={startNewTour}
                      className="mt-5 w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                    >
                      Hit the road again
                    </button>
                  </section>

                  <HighScoresView
                    tourName={tourName}
                    onChangeTourName={handleTourNameChange}
                    scores={scores}
                    shareText={shareText}
                    currentScore={game.score}
                    isEndScreen
                  />
                </div>
              ) : (
                <>
                  {/* Current Stop Card */}
                  <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h1 className="font-display text-2xl font-bold text-[#F8F4FC] text-balance">
                        <span className="font-mono-num text-[#F59E0B]">{currentVenue.year}</span> ·{' '}
                        {currentVenue.name}
                      </h1>
                    </div>
                    <p className="mt-1.5 text-sm text-[#C4B5D6]">
                      {currentVenue.city} · Van{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">
                        {Math.round(game.van)}%
                      </span>{' '}
                      · Ticket{' '}
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">
                        {formatMoney(game.v.ticket)}
                      </span>{' '}
                      · Crowd{' '}
                      {game.v.crowd > 1.15 ? 'huge' : game.v.crowd < 0.95 ? 'light' : 'solid'}
                      {currentRealShow && (
                        <>
                          {' '}
                          · <span className="text-[#10B981]">Real show: {currentRealShow.d}</span>
                        </>
                      )}
                    </p>
                  </section>

                  {/* Phase: Shop */}
                  {game.ph === 'shop' && (
                    <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                      <h2 className="font-display text-xl font-bold text-[#F8F4FC]">Stock up</h2>
                      <p className="mt-1 text-sm text-[#C4B5D6]">
                        Spend your cash on supplies. Unsold goods carry over, except burritos.
                      </p>

                      <div className="mt-4 divide-y divide-[#35234A]">
                        {ITEM_KEYS.map((k) => {
                          const t = ITEMS[k];
                          if (t.nb) return null;
                          const unitCost = t.c * inflationAt(game.i);
                          const demand = hotLabel(k);
                          return (
                            <div
                              key={k}
                              className="flex flex-wrap items-center justify-between gap-3 py-3"
                            >
                              <div className="min-w-[180px] flex-1">
                                <div className="text-sm font-semibold text-[#F8F4FC]">
                                  {t.e} {t.n}
                                </div>
                                <div className="mt-0.5 text-xs text-[#C4B5D6]">
                                  <span className="font-mono-num">{formatMoney(unitCost)}</span> each ·{' '}
                                  {t.note} · <span className={demand.tone}>{demand.text}</span> · have{' '}
                                  <span className="font-mono-num font-semibold text-[#F8F4FC]">
                                    {game.inv[k]}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => changeQty(k, -1)}
                                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#35234A] bg-[#261935] text-base font-bold text-[#F8F4FC] hover:bg-[#322146]"
                                  aria-label={`Remove ${t.n}`}
                                >
                                  −
                                </button>
                                <span className="font-mono-num w-8 text-center text-sm font-bold text-[#F8F4FC]">
                                  {game.buy[k]}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => changeQty(k, 1)}
                                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#35234A] bg-[#261935] text-base font-bold text-[#F8F4FC] hover:bg-[#322146]"
                                  aria-label={`Add ${t.n}`}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#35234A] pt-3 text-sm">
                        <span className="text-[#C4B5D6]">Supply total</span>
                        <span className="font-mono-num font-bold text-[#F8F4FC]">
                          {formatMoney(basketCost)}
                        </span>
                      </div>

                      <div className="mt-4 space-y-2">
                        <button
                          type="button"
                          onClick={tuneUpVan}
                          disabled={game.cash - basketCost < scaledCost(40, game.i) || game.van >= 100}
                          className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#F8F4FC] transition-colors hover:bg-[#322146] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          🔧 Tune up the van (+30%) · {formatMoney(scaledCost(40, game.i))}
                        </button>

                        <button
                          type="button"
                          onClick={() => setCraftModal('dye')}
                          disabled={Boolean(game.cr.dye)}
                          className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#F8F4FC] transition-colors hover:bg-[#322146] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          🌈 Tie-dye workshop (earn free tie-dyes)
                        </button>

                        <button
                          type="button"
                          onClick={() => setCraftModal('brace')}
                          disabled={Boolean(game.cr.brace)}
                          className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#F8F4FC] transition-colors hover:bg-[#322146] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          📿 Hemp bracelet bench (earn free bracelets)
                        </button>

                        {(Object.keys(UPGRADES) as UpgradeKey[])
                          .filter((k) => !game.up[k])
                          .map((k) => {
                            const upCost = scaledCost(UPGRADES[k].baseCost, game.i);
                            return (
                              <button
                                key={k}
                                type="button"
                                onClick={() => buyUpgrade(k)}
                                disabled={game.cash - basketCost < upCost}
                                className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#F8F4FC] transition-colors hover:bg-[#322146] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                🔩 {UPGRADES[k].name} · {formatMoney(upCost)}
                              </button>
                            );
                          })}
                      </div>

                      <button
                        type="button"
                        onClick={headToLot}
                        className="mt-4 w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                      >
                        Head to Shakedown Street →
                      </button>
                    </section>
                  )}

                  {/* Phase: Emergency */}
                  {game.ph === 'emerg' && game.em && (
                    <section className="rounded-2xl border border-[#F43F5E] bg-[#1C1226] p-6">
                      <div className="text-center text-4xl">{game.em.emoji}</div>
                      <h2 className="font-display mt-2 text-center text-2xl font-bold text-[#F43F5E]">
                        {game.em.title}
                      </h2>
                      <p className="mt-2 text-center text-sm text-[#C4B5D6]">{game.em.desc}</p>

                      <div className="mt-5 space-y-2.5">
                        {game.em.options.map((opt, idx) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => pickEmergencyOption(idx)}
                            className="w-full min-h-[44px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-3 text-sm font-semibold text-[#F8F4FC] transition-colors hover:border-[#F59E0B] hover:bg-[#322146]"
                          >
                            {opt.label}
                            {opt.baseCost ? ` (${formatMoney(scaledCost(opt.baseCost, game.i))})` : ''}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Phase: Lot Pricing */}
                  {game.ph === 'lot' && (
                    <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                      <h2 className="font-display text-xl font-bold text-[#F8F4FC]">Set your prices</h2>
                      <p className="mt-1 text-sm text-[#C4B5D6]">
                        Cheap sells more, gouging sells less. Fair is the vibe.
                      </p>

                      <div className="mt-4 divide-y divide-[#35234A]">
                        {ITEM_KEYS.every((k) => !game.inv[k]) ? (
                          <p className="py-4 text-sm text-[#C4B5D6]">
                            Nothing to sell. You’re just hanging in the lot.
                          </p>
                        ) : (
                          ITEM_KEYS.map((k) => {
                            const count = game.inv[k];
                            if (!count) return null;
                            const t = ITEMS[k];
                            const choices =
                              k === 'tape'
                                ? [...PRICE_STAGES.map((s) => s.l), 'Keep', 'Trade']
                                : PRICE_STAGES.map((s) => s.l);
                            return (
                              <div
                                key={k}
                                className="flex flex-wrap items-center justify-between gap-3 py-3"
                              >
                                <div className="min-w-[160px] flex-1">
                                  <div className="text-sm font-semibold text-[#F8F4FC]">
                                    {t.e} {t.n}
                                  </div>
                                  <div className="mt-0.5 text-xs text-[#C4B5D6]">
                                    <span className="font-mono-num">{count}</span> in stock · base{' '}
                                    <span className="font-mono-num">
                                      {formatMoney(t.p * inflationAt(game.i))}
                                    </span>
                                  </div>
                                </div>

                                <div className="inline-flex rounded-lg border border-[#35234A] bg-[#140C1C] p-1">
                                  {choices.map((label, idx) => (
                                    <button
                                      key={label}
                                      type="button"
                                      onClick={() =>
                                        setGame((prev) => ({
                                          ...prev,
                                          st: { ...prev.st, [k]: idx },
                                        }))
                                      }
                                      className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                        game.st[k] === idx
                                          ? 'bg-[#10B981] text-[#05241A]'
                                          : 'text-[#C4B5D6] hover:text-white'
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={vendOnLot}
                        className="mt-4 w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                      >
                        Open the blanket
                      </button>
                    </section>
                  )}

                  {/* Phase: Vending Result */}
                  {game.ph === 'result' && (
                    <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                      <h2 className="font-display text-xl font-bold text-[#F8F4FC]">
                        Shakedown report
                      </h2>
                      <div className="mt-3 space-y-2 text-sm leading-relaxed">
                        {game.log.map((entry, idx) => (
                          <p
                            key={idx}
                            className={
                              entry.tone === 'good'
                                ? 'text-[#10B981]'
                                : entry.tone === 'bad'
                                ? 'text-[#F43F5E]'
                                : entry.tone === 'event'
                                ? 'text-[#F59E0B]'
                                : 'text-[#F8F4FC]'
                            }
                          >
                            {entry.text}
                          </p>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setGame((prev) => ({ ...prev, ph: 'show' }))}
                        className="mt-5 w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                      >
                        Toward the gate →
                      </button>
                    </section>
                  )}

                  {/* Phase: Showtime */}
                  {game.ph === 'show' && game.skip && (
                    <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-6 text-center">
                      <div className="text-4xl">🚫</div>
                      <h2 className="font-display mt-2 text-xl font-bold text-[#F8F4FC]">Stuck</h2>
                      <p className="mt-2 text-sm text-[#F43F5E]">
                        Your emergency means you can’t make tonight’s show.
                      </p>
                      <button
                        type="button"
                        onClick={skipShow}
                        className="mt-5 w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                      >
                        Stay in the lot
                      </button>
                    </section>
                  )}

                  {game.ph === 'show' && !game.skip && (
                    <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-6">
                      <div className="text-center text-4xl">🎸⚡🌹</div>
                      <h2 className="font-display mt-2 text-center text-xl font-bold text-[#F8F4FC]">
                        Showtime
                      </h2>

                      {game.free ? (
                        <div className="mt-4 space-y-3">
                          <p className="text-center text-sm text-[#10B981]">
                            You’ve got a spare ticket in hand. Magic.
                          </p>
                          <button
                            type="button"
                            onClick={() => enterShow(false)}
                            className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                          >
                            Go in and dance
                          </button>
                        </div>
                      ) : (
                        <div className="mt-4 space-y-2.5">
                          <p className="text-center text-sm text-[#C4B5D6]">
                            Ticket is{' '}
                            <span className="font-mono-num font-semibold text-[#F8F4FC]">
                              {formatMoney(game.v.ticket)}
                            </span>
                            . You have{' '}
                            <span className="font-mono-num font-semibold text-[#10B981]">
                              {formatMoney(game.cash)}
                            </span>
                            .
                          </p>
                          {game.cash >= game.v.ticket ? (
                            <button
                              type="button"
                              onClick={() => enterShow(true)}
                              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                            >
                              Buy ticket and go in
                            </button>
                          ) : (
                            <p className="text-center text-sm font-medium text-[#F43F5E]">
                              Not enough cash for a ticket.
                            </p>
                          )}

                          <button
                            type="button"
                            onClick={tryMiracle}
                            className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#F8F4FC] transition-colors hover:bg-[#322146]"
                          >
                            Stand with a finger up: “I need a miracle”
                          </button>
                        </div>
                      )}

                      <div className="mt-2.5 space-y-2.5">
                        <button
                          type="button"
                          onClick={buyTaperTicket}
                          disabled={game.cash < Math.round(game.v.ticket * 1.5)}
                          className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#F8F4FC] transition-colors hover:bg-[#322146] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          📼 Buy a taper ticket and record the show (
                          {formatMoney(Math.round(game.v.ticket * 1.5))})
                        </button>
                        <button
                          type="button"
                          onClick={skipShow}
                          className="w-full min-h-[42px] rounded-xl border border-[#35234A] bg-[#261935] px-4 py-2.5 text-sm font-semibold text-[#C4B5D6] transition-colors hover:bg-[#322146] hover:text-white"
                        >
                          Skip the show, stay in the lot
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Phase: After Show */}
                  {game.ph === 'after' && (
                    <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                      <h2 className="font-display text-xl font-bold text-[#F8F4FC]">Night’s over</h2>

                      {latestStamp && latestStamp.i === game.i && (
                        <div className="mt-4 rounded-xl border border-[#35234A] bg-[#140C1C] p-4">
                          <div className="stamp-animate inline-block rounded-lg border-2 border-double border-[#F43F5E] px-4 py-2 text-center text-[#F43F5E]">
                            <div className="font-mono-num text-xs font-bold">{latestStamp.y}</div>
                            <div className="font-display text-sm font-bold">{latestStamp.v}</div>
                            <div className="text-[11px] opacity-90">
                              {latestStamp.d || 'ADMIT ONE'}
                            </div>
                          </div>
                          <p className="mt-3 text-xs text-[#C4B5D6]">
                            Stamped {latestStamp.all.length} songs in your stamp book
                            {latestStamp.nw.length ? (
                              <span className="font-semibold text-[#10B981]">
                                , {latestStamp.nw.length} new
                              </span>
                            ) : (
                              ''
                            )}
                            .
                          </p>
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                            {latestStamp.all.map((song, idx) => {
                              const isNew = latestStamp.nw.includes(song);
                              return (
                                <span
                                  key={`${song}-${idx}`}
                                  className={isNew ? 'font-semibold text-[#10B981]' : 'text-[#C4B5D6]'}
                                >
                                  {isNew ? `★ ${song}` : song}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="mt-4 space-y-2 text-sm leading-relaxed">
                        {game.log.map((entry, idx) => (
                          <p
                            key={idx}
                            className={
                              entry.tone === 'good'
                                ? 'text-[#10B981]'
                                : entry.tone === 'bad'
                                ? 'text-[#F43F5E]'
                                : entry.tone === 'event'
                                ? 'text-[#F59E0B]'
                                : 'text-[#F8F4FC]'
                            }
                          >
                            {entry.text}
                          </p>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={driveNext}
                        className="mt-5 w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#F43F5E] to-[#7C3AED] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95"
                      >
                        {game.i === VENUES.length - 1
                          ? 'Finish the tour →'
                          : `Drive to ${VENUES[game.i + 1].city} →`}
                      </button>
                    </section>
                  )}
                </>
              )}
            </div>

            {/* Secondary Sidebar: Field Notes, Gear & Progress */}
            <aside className="space-y-4 lg:col-span-5">
              {/* Road Log / Recent Notes */}
              {(game.ph === 'shop' || game.ph === 'emerg') && game.log.length > 0 && (
                <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                  <h2 className="font-display text-lg font-bold text-[#F8F4FC]">On the road</h2>
                  <div className="mt-2.5 space-y-1.5 text-sm leading-relaxed">
                    {game.log.map((entry, idx) => (
                      <p
                        key={idx}
                        className={
                          entry.tone === 'good'
                            ? 'text-[#10B981]'
                            : entry.tone === 'bad'
                            ? 'text-[#F43F5E]'
                            : entry.tone === 'event'
                            ? 'text-[#F59E0B]'
                            : 'text-[#C4B5D6]'
                        }
                      >
                        {entry.text}
                      </p>
                    ))}
                  </div>
                </section>
              )}

              {/* Van & Inventory Summary */}
              <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                <h2 className="font-display text-lg font-bold text-[#F8F4FC]">Van &amp; Inventory</h2>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between text-[#C4B5D6]">
                    <span>Van condition</span>
                    <span className="font-mono-num font-semibold text-[#F8F4FC]">
                      {Math.round(game.van)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2E1E42]">
                    <div
                      className={`h-full transition-all duration-300 ${
                        game.van > 60
                          ? 'bg-[#10B981]'
                          : game.van > 30
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#F43F5E]'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, game.van))}%` }}
                    />
                  </div>

                  <div className="pt-2 text-xs text-[#C4B5D6]">
                    Upgrades:{' '}
                    {Object.keys(game.up).filter((k) => game.up[k as UpgradeKey]).length === 0
                      ? 'None yet'
                      : (Object.keys(game.up) as UpgradeKey[])
                          .filter((k) => game.up[k])
                          .map((k) => UPGRADES[k].name)
                          .join(' · ')}
                    {game.baby ? ' · Baby on board' : ''}
                    {game.tix > 0 ? ` · ${game.tix} bonus ticket${game.tix > 1 ? 's' : ''}` : ''}
                  </div>
                </div>

                <div className="mt-4 divide-y divide-[#35234A] border-t border-[#35234A]">
                  {ITEM_KEYS.map((k) => (
                    <div key={k} className="flex items-center justify-between py-2 text-sm">
                      <span className="text-[#C4B5D6]">
                        {ITEMS[k].e} {ITEMS[k].n}
                      </span>
                      <span className="font-mono-num font-semibold text-[#F8F4FC]">
                        {game.inv[k]}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Quick Collection Status */}
              <section className="rounded-2xl border border-[#35234A] bg-[#1C1226] p-5">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-lg font-bold text-[#F8F4FC]">Collection</h2>
                  <button
                    type="button"
                    onClick={() => setTab('songbook')}
                    className="text-xs font-medium text-[#F59E0B] hover:underline"
                  >
                    Open Songbook →
                  </button>
                </div>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[#C4B5D6]">Songs heard</span>
                    <span className="font-mono-num font-semibold text-[#10B981]">
                      {heardCount} / {SONGS.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#C4B5D6]">Stamp book</span>
                    <button
                      type="button"
                      onClick={() => setTab('stamps')}
                      className="font-mono-num font-semibold text-[#F8F4FC] hover:text-[#F59E0B]"
                    >
                      {game.stamps.length} stamps
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#C4B5D6]">Longest tour</span>
                    <span className="font-mono-num font-semibold text-[#F8F4FC]">
                      {Math.max(bestYears, yearsSurvived)} yrs
                    </span>
                  </div>
                </div>
              </section>
            </aside>
          </div>
        )}
      </main>

      {craftModal && (
        <CraftingModal
          type={craftModal}
          onComplete={handleCraftComplete}
          onClose={() => setCraftModal(null)}
        />
      )}
    </div>
  );
}

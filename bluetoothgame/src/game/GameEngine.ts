import { DEFAULT_GAME_CONFIG, GameAlert, GameConfig, GameState, Player, Role } from './types';

type Listener<T> = (payload: T) => void;

/** Minimal typed pub/sub so this file has zero React/RN dependency. */
class Emitter<Events extends Record<string, unknown>> {
  private listeners: { [K in keyof Events]?: Array<Listener<Events[K]>> } = {};

  on<K extends keyof Events>(event: K, fn: Listener<Events[K]>): () => void {
    (this.listeners[event] ??= []).push(fn);
    return () => this.off(event, fn);
  }

  off<K extends keyof Events>(event: K, fn: Listener<Events[K]>): void {
    const arr = this.listeners[event];
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    (this.listeners[event] ?? []).slice().forEach((fn) => fn(payload));
  }
}

interface GameEngineEvents {
  stateChanged: GameState;
  alert: GameAlert;
  [key: string]: unknown;
}

export interface PickMouseOptions {
  /** Player ids who must not be picked this round (e.g. the mouse who was just caught). */
  exclude?: string[];
  /** How many recent times each player has already been "it"; biases selection toward players picked less often. */
  timesMouse: Record<string, number>;
  /** Last known smoothed RSSI of each player as observed by cats, when available. Farther (weaker/lower) signal is favored, to make the new mouse harder to find. */
  lastKnownRssi?: Record<string, number | null>;
  rng: () => number;
}

/**
 * Chooses the next mouse from the eligible (connected, non-excluded) player pool.
 *
 * "Smart" here means: strongly prefer players who have been mouse least often
 * (fairness + unpredictability — nobody can assume they're safe), with a
 * secondary bias toward whoever currently looks hardest for the cats to find
 * (weakest/least recent RSSI), so the switch actively works against the cats
 * instead of just being uniform noise. A player who was just caught is
 * excluded for one round so the same person doesn't immediately become the
 * target again.
 */
export function pickNextMouse(players: Player[], opts: PickMouseOptions): string | null {
  const exclude = new Set(opts.exclude ?? []);
  const pool = players.filter((p) => p.connected && !exclude.has(p.id));
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0].id;

  const maxTimes = Math.max(1, ...pool.map((p) => opts.timesMouse[p.id] ?? 0));

  const weights = pool.map((p) => {
    const timesMouse = opts.timesMouse[p.id] ?? 0;
    // Inverse-frequency weight: never-mouse players are up to ~4x as likely as the most-frequent one.
    const fairnessWeight = 1 + 3 * (1 - timesMouse / (maxTimes + 1));

    const rssi = opts.lastKnownRssi?.[p.id] ?? null;
    // Unknown/weak signal -> harder to find -> more likely to be picked.
    // Normalize RSSI (-100..-30 typical range) to a 0..1 "elusiveness" score.
    const elusiveness = rssi === null ? 1 : clamp01((-30 - rssi) / 70);
    const smartWeight = 1 + elusiveness;

    return { id: p.id, weight: fairnessWeight * smartWeight };
  });

  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  let roll = opts.rng() * total;
  for (const w of weights) {
    roll -= w.weight;
    if (roll <= 0) return w.id;
  }
  return weights[weights.length - 1].id;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export interface GameEngineDeps {
  now?: () => number;
  rng?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Authoritative game logic. Runs on whichever device is currently "host"
 * (the peer who created the session) — there is no backend server; the host
 * is just one of the players' phones. Host broadcasts the resulting
 * GameState to connected peers over BLE GATT after every change (see
 * src/ble/BleAdapter.ts). Non-host devices don't run this scheduling logic;
 * they only render whatever GameState the host last sent.
 */
export class GameEngine {
  private state: GameState;
  private events = new Emitter<GameEngineEvents>();
  private timesMouse: Record<string, number> = {};
  private switchTimer: unknown = null;
  private missionRevertTimer: unknown = null;

  private readonly now: () => number;
  private readonly rng: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  constructor(sessionId: string, hostId: string, config: Partial<GameConfig> = {}, deps: GameEngineDeps = {}) {
    this.now = deps.now ?? (() => Date.now());
    this.rng = deps.rng ?? Math.random;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));

    this.state = {
      sessionId,
      hostId,
      mission: 'chase_mouse',
      players: {},
      mouseId: null,
      foodId: null,
      startedAt: null,
      config: { ...DEFAULT_GAME_CONFIG, ...config },
    };
  }

  getState(): GameState {
    return this.state;
  }

  onStateChanged(fn: Listener<GameState>): () => void {
    return this.events.on('stateChanged', fn);
  }

  onAlert(fn: Listener<GameAlert>): () => void {
    return this.events.on('alert', fn);
  }

  addPlayer(id: string, name: string): void {
    if (this.state.players[id]) {
      this.state.players[id] = { ...this.state.players[id], connected: true };
    } else {
      this.state.players[id] = { id, name, role: 'cat', lastRssi: null, lastSeenAt: null, connected: true };
    }
    this.publish();
  }

  removePlayer(id: string): void {
    if (!this.state.players[id]) return;
    this.state.players[id] = { ...this.state.players[id], connected: false };
    this.publish();
  }

  /** Host records a fresh RSSI sample for a peer (already smoothed by RssiSmoother) and checks for a catch. */
  reportRssi(observerId: string, targetId: string, smoothedRssi: number): void {
    const target = this.state.players[targetId];
    if (!target) return;
    this.state.players[targetId] = { ...target, lastRssi: smoothedRssi, lastSeenAt: this.now() };

    const isRelevantTarget =
      (this.state.mission === 'chase_mouse' && targetId === this.state.mouseId) ||
      (this.state.mission === 'chase_food' && targetId === this.state.foodId);
    const observerIsCat = this.state.players[observerId]?.role === 'cat';

    if (isRelevantTarget && observerIsCat && smoothedRssi >= this.state.config.catchRssiThreshold) {
      this.handleCatch(observerId, targetId);
      return;
    }
    this.publish();
  }

  start(): void {
    const ids = Object.keys(this.state.players);
    const firstMouse = pickNextMouse(Object.values(this.state.players), {
      timesMouse: this.timesMouse,
      rng: this.rng,
    });
    if (!firstMouse) return;
    this.state = { ...this.state, startedAt: this.now() };
    this.assignMouse(firstMouse, 'game_start');
    this.scheduleNextSwitch();
  }

  stop(): void {
    if (this.switchTimer) this.clearTimer(this.switchTimer);
    if (this.missionRevertTimer) this.clearTimer(this.missionRevertTimer);
    this.switchTimer = null;
    this.missionRevertTimer = null;
  }

  /** Host can force an immediate switch (e.g. a manual "shuffle" button) without waiting for the timer. */
  forceMouseSwitch(): void {
    if (this.switchTimer) this.clearTimer(this.switchTimer);
    this.runScheduledSwitch();
  }

  private handleCatch(catcherId: string, targetId: string): void {
    const targetRole: Role = this.state.mission === 'chase_mouse' ? 'mouse' : 'food';
    this.events.emit('alert', { type: 'you_caught_target', catcherId, targetId, targetRole });
    this.events.emit('alert', { type: 'you_are_caught', by: catcherId });

    if (this.switchTimer) this.clearTimer(this.switchTimer);

    if (this.state.mission === 'chase_mouse') {
      this.assignMouse(this.pickMouseExcluding([targetId]), 'caught');
    } else {
      this.assignFood(this.pickFoodExcluding([targetId]));
    }
    this.scheduleNextSwitch();
    this.publish();
  }

  private pickMouseExcluding(exclude: string[]): string | null {
    return pickNextMouse(Object.values(this.state.players), {
      exclude,
      timesMouse: this.timesMouse,
      lastKnownRssi: this.lastKnownRssiMap(),
      rng: this.rng,
    });
  }

  private pickFoodExcluding(exclude: string[]): string | null {
    const pool = Object.values(this.state.players).filter((p) => p.connected && !exclude.includes(p.id));
    if (pool.length === 0) return null;
    const idx = Math.floor(this.rng() * pool.length);
    return pool[idx].id;
  }

  private lastKnownRssiMap(): Record<string, number | null> {
    const map: Record<string, number | null> = {};
    Object.values(this.state.players).forEach((p) => {
      map[p.id] = p.lastRssi;
    });
    return map;
  }

  private assignMouse(newMouseId: string | null, _reason: 'game_start' | 'caught' | 'scheduled_confuse' | 'host_forced'): void {
    if (!newMouseId) return;
    const previousMouseId = this.state.mouseId;
    const previousMission = this.state.mission;
    const players = { ...this.state.players };
    Object.keys(players).forEach((id) => {
      players[id] = { ...players[id], role: id === newMouseId ? 'mouse' : 'cat' };
    });
    this.timesMouse[newMouseId] = (this.timesMouse[newMouseId] ?? 0) + 1;
    this.state = { ...this.state, players, mouseId: newMouseId, mission: 'chase_mouse', foodId: null };

    if (previousMission !== 'chase_mouse') {
      this.events.emit('alert', { type: 'mission_switched', mission: 'chase_mouse' });
    }
    Object.keys(players).forEach((id) => {
      if (id === newMouseId) {
        this.events.emit('alert', { type: 'you_are_mouse' });
      } else {
        this.events.emit('alert', { type: 'you_are_cat', mouseId: newMouseId });
      }
    });
    if (previousMouseId && previousMouseId !== newMouseId) {
      this.events.emit('alert', { type: 'mouse_switched', newMouseId });
    }
    this.publish();
  }

  private assignFood(foodId: string | null): void {
    if (!foodId) return;
    const players = { ...this.state.players };
    Object.keys(players).forEach((id) => {
      players[id] = { ...players[id], role: id === foodId ? 'food' : 'cat' };
    });
    this.state = { ...this.state, players, mission: 'chase_food', foodId, mouseId: null };
    this.events.emit('alert', { type: 'mission_switched', mission: 'chase_food' });

    if (this.missionRevertTimer) this.clearTimer(this.missionRevertTimer);
    this.missionRevertTimer = this.setTimer(() => {
      const nextMouse = this.pickMouseExcluding([foodId]);
      this.assignMouse(nextMouse, 'scheduled_confuse');
    }, this.state.config.foodMissionDurationMs);

    this.publish();
  }

  private scheduleNextSwitch(): void {
    const { minMouseSwitchIntervalMs, maxMouseSwitchIntervalMs } = this.state.config;
    const delay = minMouseSwitchIntervalMs + this.rng() * (maxMouseSwitchIntervalMs - minMouseSwitchIntervalMs);
    this.switchTimer = this.setTimer(() => this.runScheduledSwitch(), delay);
  }

  private runScheduledSwitch(): void {
    const goToFood = this.state.mission === 'chase_mouse' && this.rng() < this.state.config.foodMissionChance;
    if (goToFood && this.state.mouseId) {
      this.assignFood(this.pickFoodExcluding([this.state.mouseId]));
    } else {
      const exclude = this.state.mouseId ? [this.state.mouseId] : [];
      this.assignMouse(this.pickMouseExcluding(exclude), 'scheduled_confuse');
      this.scheduleNextSwitch();
    }
  }

  private publish(): void {
    this.events.emit('stateChanged', this.state);
  }
}

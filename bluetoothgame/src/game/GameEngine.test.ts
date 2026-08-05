import { GameEngine, pickNextMouse } from './GameEngine';
import { GameAlert, Player } from './types';

function player(id: string, overrides: Partial<Player> = {}): Player {
  return { id, name: id, role: 'cat', lastRssi: null, lastSeenAt: null, connected: true, ...overrides };
}

/** Deterministic RNG: cycles through a fixed sequence of [0,1) values. */
function sequenceRng(values: number[]): () => number {
  let i = 0;
  return () => {
    const v = values[i % values.length];
    i++;
    return v;
  };
}

/** Manually-driven timer double so tests never wait on real wall-clock time. */
function createTestScheduler() {
  let nextId = 1;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  return {
    setTimer: (fn: () => void, ms: number) => {
      const id = nextId++;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimer: (handle: unknown) => {
      pending.delete(handle as number);
    },
    /** Fires the single pending timer (throws if there isn't exactly one, to keep tests unambiguous). */
    runOnly(): void {
      if (pending.size !== 1) {
        throw new Error(`expected exactly 1 pending timer, found ${pending.size}`);
      }
      const [id, entry] = [...pending.entries()][0];
      pending.delete(id);
      entry.fn();
    },
    pendingCount: () => pending.size,
  };
}

describe('pickNextMouse', () => {
  it('returns null when no players are eligible', () => {
    expect(pickNextMouse([], { timesMouse: {}, rng: () => 0 })).toBeNull();
  });

  it('returns the only eligible player without consulting rng', () => {
    const players = [player('a'), player('b', { connected: false })];
    expect(pickNextMouse(players, { timesMouse: {}, rng: () => 0 })).toBe('a');
  });

  it('excludes ids in the exclude list', () => {
    const players = [player('a'), player('b')];
    const result = pickNextMouse(players, { exclude: ['a'], timesMouse: {}, rng: () => 0 });
    expect(result).toBe('b');
  });

  it('strongly favors a player who has never been mouse over one who has been mouse many times', () => {
    const players = [player('frequent'), player('never')];
    // rng=0.99 rolls near the top of the weighted range, landing on the heavier ("never") weight.
    const result = pickNextMouse(players, {
      timesMouse: { frequent: 10, never: 0 },
      rng: () => 0.99,
    });
    expect(result).toBe('never');
  });

  it('favors a player with weaker/unknown RSSI (harder to find) when fairness is tied', () => {
    const players = [player('nearby'), player('elusive')];
    const result = pickNextMouse(players, {
      timesMouse: { nearby: 1, elusive: 1 },
      lastKnownRssi: { nearby: -40, elusive: -95 },
      rng: () => 0.99,
    });
    expect(result).toBe('elusive');
  });
});

describe('GameEngine', () => {
  it('assigns exactly one mouse and the rest cats on start()', () => {
    const scheduler = createTestScheduler();
    const engine = new GameEngine('s1', 'host', {}, { rng: sequenceRng([0.5]), ...scheduler });
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');
    engine.addPlayer('c', 'C');
    engine.start();

    const state = engine.getState();
    const roles = Object.values(state.players).map((p) => p.role);
    expect(roles.filter((r) => r === 'mouse')).toHaveLength(1);
    expect(roles.filter((r) => r === 'cat')).toHaveLength(2);
    expect(state.mouseId).not.toBeNull();
  });

  it('emits you_are_mouse to the chosen mouse and you_are_cat to everyone else', () => {
    const scheduler = createTestScheduler();
    const engine = new GameEngine('s1', 'host', {}, { rng: () => 0, ...scheduler });
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');

    const alerts: GameAlert[] = [];
    engine.onAlert((a) => alerts.push(a));
    engine.start();

    expect(alerts.filter((a) => a.type === 'you_are_mouse')).toHaveLength(1);
    expect(alerts.filter((a) => a.type === 'you_are_cat')).toHaveLength(1);
  });

  it('declares a catch when a cat observes RSSI at/above the threshold on the mouse, and reassigns the mouse', () => {
    const scheduler = createTestScheduler();
    const engine = new GameEngine(
      's1',
      'host',
      { catchRssiThreshold: -55 },
      { rng: sequenceRng([0, 0.99]), ...scheduler }
    );
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');
    engine.start();

    const mouseId = engine.getState().mouseId!;
    const catId = mouseId === 'a' ? 'b' : 'a';

    const alerts: GameAlert[] = [];
    engine.onAlert((a) => alerts.push(a));

    engine.reportRssi(catId, mouseId, -50); // stronger than -55 threshold -> catch

    expect(alerts.some((a) => a.type === 'you_caught_target')).toBe(true);
    // The previously-caught mouse must not immediately become mouse again.
    expect(engine.getState().mouseId).toBe(catId);
    expect(scheduler.pendingCount()).toBe(1); // a fresh switch timer was scheduled
  });

  it('does not trigger a catch when RSSI is weaker than the threshold', () => {
    const scheduler = createTestScheduler();
    const engine = new GameEngine('s1', 'host', { catchRssiThreshold: -55 }, { rng: () => 0, ...scheduler });
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');
    engine.start();

    const mouseId = engine.getState().mouseId!;
    const catId = mouseId === 'a' ? 'b' : 'a';

    const alerts: GameAlert[] = [];
    engine.onAlert((a) => alerts.push(a));
    engine.reportRssi(catId, mouseId, -80);

    expect(alerts.some((a) => a.type === 'you_caught_target')).toBe(false);
    expect(engine.getState().mouseId).toBe(mouseId);
  });

  it('switches mission to chase_food when the scheduled roll favors it, then reverts to chase_mouse after the food timer fires', () => {
    const scheduler = createTestScheduler();
    // rng sequence: [initial mouse pick, switch-interval pick, food-vs-mouse roll (< foodMissionChance => food), food-target pick]
    const engine = new GameEngine(
      's1',
      'host',
      { foodMissionChance: 0.5, minMouseSwitchIntervalMs: 1000, maxMouseSwitchIntervalMs: 1000 },
      { rng: sequenceRng([0, 0.1, 0.2, 0]), ...scheduler }
    );
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');
    engine.start();

    expect(scheduler.pendingCount()).toBe(1);
    scheduler.runOnly(); // fires the scheduled switch -> should roll into chase_food

    expect(engine.getState().mission).toBe('chase_food');
    expect(engine.getState().foodId).not.toBeNull();
    expect(engine.getState().mouseId).toBeNull();

    scheduler.runOnly(); // fires the food-mission revert timer
    expect(engine.getState().mission).toBe('chase_mouse');
    expect(engine.getState().mouseId).not.toBeNull();
  });

  it('forceMouseSwitch() reassigns immediately without waiting for the timer', () => {
    const scheduler = createTestScheduler();
    const engine = new GameEngine(
      's1',
      'host',
      { foodMissionChance: 0, minMouseSwitchIntervalMs: 1000, maxMouseSwitchIntervalMs: 1000 },
      { rng: sequenceRng([0, 0.99, 0]), ...scheduler }
    );
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');
    engine.start();

    const firstMouse = engine.getState().mouseId;
    engine.forceMouseSwitch();
    expect(engine.getState().mouseId).not.toBe(firstMouse);
  });

  it('stop() clears any pending timers', () => {
    const scheduler = createTestScheduler();
    const engine = new GameEngine('s1', 'host', {}, { rng: () => 0, ...scheduler });
    engine.addPlayer('a', 'A');
    engine.addPlayer('b', 'B');
    engine.start();

    expect(scheduler.pendingCount()).toBeGreaterThan(0);
    engine.stop();
    expect(scheduler.pendingCount()).toBe(0);
  });
});

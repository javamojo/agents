import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { MockBleAdapter } from '../ble/MockBleAdapter';
import { RssiSmoother } from '../ble/rssi';
import { BleAdapter, DiscoveredPeer } from '../ble/types';
import { GameAlert, GameState } from '../game/types';
import { GameEngine } from '../game/GameEngine';
import { hapticFor } from '../utils/alerts';
import { randomId } from '../utils/id';

export type Phase = 'home' | 'lobby' | 'game';

interface GameContextValue {
  phase: Phase;
  playerId: string;
  playerName: string;
  setPlayerName: (name: string) => void;
  state: GameState | null;
  latestAlert: GameAlert | null;
  hostGame: () => Promise<void>;
  startGame: () => void;
  forceMouseSwitch: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

/**
 * MVP wiring: this device is always the host, playing alongside a handful of
 * BLE-simulated "virtual" peers (see MockBleAdapter). That's enough to
 * develop and demo the full game loop — lobby, role alerts, proximity
 * meter, mission switching — without needing multiple physical phones or a
 * finished peripheral/GATT-server BLE backend (see src/ble/PeripheralBackend.ts).
 * Swapping in RealBleAdapter here (once that backend is wired up) and adding
 * a "join by host id" flow is the remaining step for real multiplayer.
 */
export function GameProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const playerIdRef = useRef(randomId());
  const engineRef = useRef<GameEngine | null>(null);
  const bleRef = useRef<BleAdapter | null>(null);
  const smoothersRef = useRef(new Map<string, RssiSmoother>());

  const [phase, setPhase] = useState<Phase>('home');
  const [playerName, setPlayerName] = useState('Player');
  const [state, setState] = useState<GameState | null>(null);
  const [latestAlert, setLatestAlert] = useState<GameAlert | null>(null);

  if (!engineRef.current) {
    engineRef.current = new GameEngine(randomId(), playerIdRef.current);
  }
  if (!bleRef.current) {
    bleRef.current = new MockBleAdapter();
  }

  useEffect(() => {
    const engine = engineRef.current!;
    const offState = engine.onStateChanged((s) => setState({ ...s }));
    const offAlert = engine.onAlert((a) => {
      setLatestAlert(a);
      void hapticFor(a);
    });
    return () => {
      offState();
      offAlert();
    };
  }, []);

  const hostGame = useCallback(async () => {
    const engine = engineRef.current!;
    const ble = bleRef.current!;
    const playerId = playerIdRef.current;

    engine.addPlayer(playerId, playerName);

    await ble.requestPermissions();
    await ble.startAdvertising(playerId, 'cat');

    const onDiscover = (peer: DiscoveredPeer) => {
      if (!smoothersRef.current.has(peer.playerId)) {
        smoothersRef.current.set(peer.playerId, new RssiSmoother());
      }
      const smoothed = smoothersRef.current.get(peer.playerId)!.push(peer.rssi);
      engine.reportRssi(playerId, peer.playerId, smoothed);
    };

    await ble.startHosting((report) => {
      if (report.kind === 'join') {
        engine.addPlayer(report.playerId, report.name);
      } else {
        engine.reportRssi(report.observerId, report.targetId, report.rssi);
      }
    });
    await ble.startScanning(onDiscover);

    setPhase('lobby');
  }, [playerName]);

  const startGame = useCallback(() => {
    engineRef.current!.start();
    setPhase('game');
  }, []);

  const forceMouseSwitch = useCallback(() => {
    engineRef.current!.forceMouseSwitch();
  }, []);

  const value: GameContextValue = {
    phase,
    playerId: playerIdRef.current,
    playerName,
    setPlayerName,
    state,
    latestAlert,
    hostGame,
    startGame,
    forceMouseSwitch,
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame() must be used within a GameProvider');
  return ctx;
}

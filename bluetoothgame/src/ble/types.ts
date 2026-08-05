import { GameState, Role } from '../game/types';

/** A nearby device seen via BLE advertisement, before/without a GATT connection. */
export interface DiscoveredPeer {
  /** Stable per-player id, decoded from the advertised local name. */
  playerId: string;
  /** Raw RSSI (dBm) from this scan event; callers should smooth it (see rssi.ts). */
  rssi: number;
  at: number;
}

/** Messages a joined player sends up to the host over the GATT report characteristic. */
export type PlayerReport =
  | { kind: 'rssi'; observerId: string; targetId: string; rssi: number }
  | { kind: 'join'; playerId: string; name: string };

/** What the host broadcasts down to joined players over the GATT state characteristic (or notify). */
export interface HostBroadcast {
  state: GameState;
}

/**
 * Transport-agnostic BLE game adapter. GameEngine/UI code depends only on
 * this interface, never on a concrete BLE library, so the app can run
 * against MockBleAdapter (simulator/web/demo) or RealBleAdapter (on-device)
 * without any other code changing.
 */
export interface BleAdapter {
  /** Requests OS Bluetooth/location permissions; resolves false if denied. */
  requestPermissions(): Promise<boolean>;

  /**
   * Starts advertising this device's presence (playerId + current role) so
   * other devices can discover it and sample its RSSI. Safe to call
   * repeatedly to update the advertised role as it changes.
   */
  startAdvertising(playerId: string, role: Role): Promise<void>;
  stopAdvertising(): Promise<void>;

  /** Starts scanning for other players' advertisements; onDiscover fires on every sighting (unfiltered/unsmoothed). */
  startScanning(onDiscover: (peer: DiscoveredPeer) => void): Promise<void>;
  stopScanning(): Promise<void>;

  /**
   * Becomes the session host: opens a GATT server advertising GAME_SERVICE_UUID
   * so other players can connect, subscribes to their PlayerReports, and
   * exposes broadcast() to push GameState to all connected players.
   */
  startHosting(onReport: (report: PlayerReport) => void): Promise<{ broadcast: (msg: HostBroadcast) => Promise<void> }>;
  stopHosting(): Promise<void>;

  /** Joins an existing host's GATT session by id and starts receiving its broadcasts. */
  connectToHost(hostId: string, onBroadcast: (msg: HostBroadcast) => void): Promise<{ send: (report: PlayerReport) => Promise<void> }>;
  disconnectFromHost(): Promise<void>;
}

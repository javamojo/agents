import { Role } from '../game/types';
import { BleAdapter, DiscoveredPeer, HostBroadcast, PlayerReport } from './types';

export interface VirtualPeer {
  playerId: string;
  name: string;
  /** Starting RSSI (dBm); the mock lets it drift with a random walk to simulate movement. */
  startRssi: number;
}

const DEFAULT_VIRTUAL_PEERS: VirtualPeer[] = [
  { playerId: 'npc-1', name: 'Alex', startRssi: -65 },
  { playerId: 'npc-2', name: 'Bailey', startRssi: -78 },
  { playerId: 'npc-3', name: 'Casey', startRssi: -55 },
];

/**
 * In-process BLE simulator: no real radio involved. Useful for developing
 * and demoing the UI/game flow (including on Expo web, where there is no
 * Bluetooth at all) without needing multiple physical phones. Simulates a
 * handful of "virtual" peers whose RSSI random-walks over time so the
 * proximity meter has something believable to react to.
 */
export class MockBleAdapter implements BleAdapter {
  private rssiByPeer = new Map<string, number>();
  private scanTimer: ReturnType<typeof setInterval> | null = null;
  private advertisedRole: Role | null = null;

  constructor(private readonly virtualPeers: VirtualPeer[] = DEFAULT_VIRTUAL_PEERS, private readonly tickMs = 800) {
    virtualPeers.forEach((p) => this.rssiByPeer.set(p.playerId, p.startRssi));
  }

  async requestPermissions(): Promise<boolean> {
    return true;
  }

  async startAdvertising(_playerId: string, role: Role): Promise<void> {
    this.advertisedRole = role;
  }

  async stopAdvertising(): Promise<void> {
    this.advertisedRole = null;
  }

  async startScanning(onDiscover: (peer: DiscoveredPeer) => void): Promise<void> {
    this.stopScanningInternal();
    this.scanTimer = setInterval(() => {
      for (const peer of this.virtualPeers) {
        const current = this.rssiByPeer.get(peer.playerId) ?? peer.startRssi;
        const drift = (Math.random() - 0.5) * 8;
        const next = clamp(current + drift, -100, -35);
        this.rssiByPeer.set(peer.playerId, next);
        onDiscover({ playerId: peer.playerId, rssi: next, at: Date.now() });
      }
    }, this.tickMs);
  }

  async stopScanning(): Promise<void> {
    this.stopScanningInternal();
  }

  private stopScanningInternal(): void {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
  }

  async startHosting(
    onReport: (report: PlayerReport) => void
  ): Promise<{ broadcast: (msg: HostBroadcast) => Promise<void> }> {
    // Simulate the virtual peers "joining" shortly after hosting starts.
    setTimeout(() => {
      this.virtualPeers.forEach((p) => onReport({ kind: 'join', playerId: p.playerId, name: p.name }));
    }, 200);

    return {
      broadcast: async (_msg: HostBroadcast) => {
        // No real peers to deliver to in the mock; state is read directly
        // from the local GameEngine instance by the UI instead.
      },
    };
  }

  async stopHosting(): Promise<void> {}

  async connectToHost(
    _hostId: string,
    _onBroadcast: (msg: HostBroadcast) => void
  ): Promise<{ send: (report: PlayerReport) => Promise<void> }> {
    return { send: async (_report: PlayerReport) => {} };
  }

  async disconnectFromHost(): Promise<void> {}
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

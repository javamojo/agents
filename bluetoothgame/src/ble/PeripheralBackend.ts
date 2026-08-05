import { HostBroadcast, PlayerReport } from './types';

/**
 * The "be a BLE peripheral" half of the adapter: advertise this device and,
 * when hosting, run a GATT server other players can connect to.
 *
 * This is split out from RealBleAdapter because there is no single mature,
 * actively-maintained RN library that does BLE *peripheral* mode (advertising
 * + GATT server) well on both iOS and Android — unlike central/scanning,
 * where react-native-ble-plx is a solid, widely-used choice. Candidates to
 * evaluate on real devices when wiring this up:
 *   - react-native-ble-peripheral (Android-first; check current iOS support)
 *   - a small custom native module wrapping CBPeripheralManager (iOS) /
 *     BluetoothGattServer (Android) directly, if no JS package is adequate
 *
 * Known platform constraint to design around: iOS's CBPeripheralManager
 * only allows CBAdvertisementDataLocalNameKey and
 * CBAdvertisementDataServiceUUIDsKey in the advertisement packet itself (no
 * manufacturer/service data while advertising as a peripheral). So the
 * *advertisement* can only carry a short local-name token (see
 * encodePresenceToken in protocol.ts); anything bigger (full game state,
 * RSSI reports) has to go over an actual GATT connection after a central
 * connects, which both platforms support fully.
 */
export interface PeripheralBackend {
  requestPermissions(): Promise<boolean>;

  /** Advertises a short presence token (see protocol.ts) so scanners can find and identify this device. */
  startAdvertising(presenceToken: string): Promise<void>;
  stopAdvertising(): Promise<void>;

  /**
   * Opens a GATT server exposing GAME_SERVICE_UUID with a notify
   * characteristic (GAME_STATE_CHARACTERISTIC_UUID) and a write
   * characteristic (PLAYER_REPORT_CHARACTERISTIC_UUID), and starts
   * accepting connections from other players.
   *
   * Wire format (must match RealBleAdapter's reader, see protocol.ts):
   * incoming writes on the report characteristic are
   * base64Utf8(JSON.stringify(chunk)) for each MessageChunk produced by
   * chunkMessage(); feed them through a MessageReassembler<PlayerReport> and
   * call onReport() once a chunk set completes.
   */
  startGattServer(onReport: (report: PlayerReport) => void): Promise<void>;
  /**
   * Publishes a state update: split it with chunkMessage() and notify the
   * state characteristic once per chunk, each as base64Utf8(JSON.stringify(chunk)),
   * so RealBleAdapter's MessageReassembler on the receiving end can reassemble it.
   */
  notifyState(msg: HostBroadcast): Promise<void>;
  stopGattServer(): Promise<void>;
}

/** Placeholder backend so the app can build/run/demo before a peripheral library is wired up on-device. */
export class UnimplementedPeripheralBackend implements PeripheralBackend {
  async requestPermissions(): Promise<boolean> {
    return false;
  }
  async startAdvertising(_presenceToken: string): Promise<void> {
    throw new Error(
      'BLE peripheral advertising is not wired up yet. See src/ble/PeripheralBackend.ts for library candidates.'
    );
  }
  async stopAdvertising(): Promise<void> {}
  async startGattServer(_onReport: (report: PlayerReport) => void): Promise<void> {
    throw new Error(
      'BLE GATT server (hosting) is not wired up yet. See src/ble/PeripheralBackend.ts for library candidates.'
    );
  }
  async notifyState(_msg: HostBroadcast): Promise<void> {}
  async stopGattServer(): Promise<void> {}
}

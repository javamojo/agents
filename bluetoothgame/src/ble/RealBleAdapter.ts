import { BleManager, Device } from 'react-native-ble-plx';
import { Role } from '../game/types';
import { base64DecodeUtf8, base64EncodeUtf8 } from './base64';
import { GAME_SERVICE_UUID, GAME_STATE_CHARACTERISTIC_UUID, PLAYER_REPORT_CHARACTERISTIC_UUID } from './constants';
import { PeripheralBackend, UnimplementedPeripheralBackend } from './PeripheralBackend';
import { chunkMessage, decodePresenceToken, encodePresenceToken, MessageReassembler } from './protocol';
import { BleAdapter, DiscoveredPeer, HostBroadcast, PlayerReport } from './types';

/**
 * On-device BLE adapter. Central/scanning operations (discovering peers,
 * connecting to the host, reading/writing/monitoring characteristics) are
 * backed by react-native-ble-plx, a mature library that covers this half of
 * the Core Bluetooth / Android BLE APIs well on both platforms.
 *
 * Peripheral operations (advertising this device, running a GATT server
 * when hosting) are delegated to a swappable PeripheralBackend — see
 * PeripheralBackend.ts for why that's a separate, less settled piece that
 * needs to be finished and validated on real hardware.
 *
 * NOTE: this class does not request Android's runtime location/Bluetooth
 * permissions itself (ACCESS_FINE_LOCATION pre-Android 12,
 * BLUETOOTH_SCAN/BLUETOOTH_CONNECT/BLUETOOTH_ADVERTISE on Android 12+) —
 * call your app's permission flow (e.g. PermissionsAndroid, or
 * expo-permissions equivalents) before requestPermissions().
 */
export class RealBleAdapter implements BleAdapter {
  private manager = new BleManager();
  private peripheral: PeripheralBackend;
  private msgCounter = 0;
  private hostDevice: Device | null = null;
  private hostBroadcastReassembler = new MessageReassembler<HostBroadcast>();
  private stateMonitorSub: { remove(): void } | null = null;

  constructor(peripheral: PeripheralBackend = new UnimplementedPeripheralBackend()) {
    this.peripheral = peripheral;
  }

  async requestPermissions(): Promise<boolean> {
    return this.peripheral.requestPermissions();
  }

  async startAdvertising(playerId: string, role: Role): Promise<void> {
    await this.peripheral.startAdvertising(encodePresenceToken(playerId, role));
  }

  async stopAdvertising(): Promise<void> {
    await this.peripheral.stopAdvertising();
  }

  async startScanning(onDiscover: (peer: DiscoveredPeer) => void): Promise<void> {
    await this.manager.startDeviceScan([GAME_SERVICE_UUID], { allowDuplicates: true }, (error, device) => {
      if (error || !device) return;
      const token = device.localName ?? device.name;
      if (!token) return;
      const decoded = decodePresenceToken(token);
      if (!decoded || device.rssi === null) return;
      onDiscover({ playerId: decoded.playerIdPrefix, rssi: device.rssi, at: Date.now() });
    });
  }

  async stopScanning(): Promise<void> {
    this.manager.stopDeviceScan();
  }

  async startHosting(
    onReport: (report: PlayerReport) => void
  ): Promise<{ broadcast: (msg: HostBroadcast) => Promise<void> }> {
    await this.peripheral.startGattServer(onReport);
    return {
      broadcast: async (msg: HostBroadcast) => {
        await this.peripheral.notifyState(msg);
      },
    };
  }

  async stopHosting(): Promise<void> {
    await this.peripheral.stopGattServer();
  }

  async connectToHost(
    hostId: string,
    onBroadcast: (msg: HostBroadcast) => void
  ): Promise<{ send: (report: PlayerReport) => Promise<void> }> {
    const device = await this.manager.connectToDevice(hostId);
    await device.discoverAllServicesAndCharacteristics();
    this.hostDevice = device;

    this.stateMonitorSub = this.manager.monitorCharacteristicForDevice(
      hostId,
      GAME_SERVICE_UUID,
      GAME_STATE_CHARACTERISTIC_UUID,
      (error, characteristic) => {
        if (error || !characteristic?.value) return;
        const decoded = JSON.parse(base64DecodeUtf8(characteristic.value));
        const complete = this.hostBroadcastReassembler.push(decoded);
        if (complete) onBroadcast(complete);
      }
    );

    return {
      send: async (report: PlayerReport) => {
        const chunks = chunkMessage(this.msgCounter++, report);
        for (const chunk of chunks) {
          await this.manager.writeCharacteristicWithResponseForDevice(
            hostId,
            GAME_SERVICE_UUID,
            PLAYER_REPORT_CHARACTERISTIC_UUID,
            base64EncodeUtf8(JSON.stringify(chunk))
          );
        }
      },
    };
  }

  async disconnectFromHost(): Promise<void> {
    this.stateMonitorSub?.remove();
    this.stateMonitorSub = null;
    if (this.hostDevice) {
      await this.manager.cancelDeviceConnection(this.hostDevice.id);
      this.hostDevice = null;
    }
  }
}

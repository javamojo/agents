// A random-ish UUID unique to this app, used both as the BLE advertisement
// service UUID (so scanners can filter for "this game" among ambient BLE
// noise) and as the GATT service UUID exposed by the host.
export const GAME_SERVICE_UUID = '7a2e0f10-8c3b-4a5f-9e1d-2f6b1c8a44e0';

export const GAME_STATE_CHARACTERISTIC_UUID = '7a2e0f11-8c3b-4a5f-9e1d-2f6b1c8a44e0';
export const PLAYER_REPORT_CHARACTERISTIC_UUID = '7a2e0f12-8c3b-4a5f-9e1d-2f6b1c8a44e0';

/** How often (ms) each device re-reads and reports RSSI for nearby relevant peers. */
export const RSSI_SAMPLE_INTERVAL_MS = 1000;

/** BLE scan window: how long a discovered peer is considered "still visible" without a fresh advertisement. */
export const PEER_STALE_AFTER_MS = 5000;

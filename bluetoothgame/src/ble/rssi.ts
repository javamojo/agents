import { ProximityLevel } from '../game/types';

/**
 * Exponential moving average smoother for noisy BLE RSSI readings.
 * BLE RSSI fluctuates by several dB sample-to-sample even when the phones
 * aren't moving, so raw values make a jumpy, unusable "hot/cold" meter.
 */
export class RssiSmoother {
  private smoothed: number | null = null;

  constructor(private readonly alpha: number = 0.25) {
    if (alpha <= 0 || alpha > 1) {
      throw new Error('alpha must be in (0, 1]');
    }
  }

  /** Feed a new raw RSSI sample (dBm, typically -100..-30) and get back the smoothed value. */
  push(rawRssi: number): number {
    this.smoothed = this.smoothed === null ? rawRssi : this.alpha * rawRssi + (1 - this.alpha) * this.smoothed;
    return this.smoothed;
  }

  get value(): number | null {
    return this.smoothed;
  }

  reset(): void {
    this.smoothed = null;
  }
}

/**
 * Rough free-space-path-loss distance estimate in meters from RSSI.
 * BLE distance-from-RSSI is inherently noisy (affected by body, walls,
 * device orientation) — this is only ever used for the qualitative
 * hot/cold display, never for exact catch judging.
 *
 * measuredPower is the calibrated RSSI at 1 meter (device/transmitter
 * dependent); -59 dBm is a common default for BLE 4.x class-2 radios.
 */
export function rssiToDistanceMeters(rssi: number, measuredPower = -59, pathLossExponent = 2.2): number {
  if (rssi === 0) return -1;
  const ratio = (measuredPower - rssi) / (10 * pathLossExponent);
  return Math.pow(10, ratio);
}

const PROXIMITY_THRESHOLDS: Array<{ level: ProximityLevel; minRssi: number }> = [
  { level: 'burning', minRssi: -50 },
  { level: 'hot', minRssi: -60 },
  { level: 'warm', minRssi: -70 },
  { level: 'cool', minRssi: -80 },
  { level: 'cold', minRssi: -90 },
  { level: 'frozen', minRssi: -Infinity },
];

/** Maps a (smoothed) RSSI reading to a qualitative hot/cold level for the UI. */
export function rssiToProximityLevel(rssi: number | null): ProximityLevel {
  if (rssi === null) return 'frozen';
  const match = PROXIMITY_THRESHOLDS.find((t) => rssi >= t.minRssi);
  return match ? match.level : 'frozen';
}

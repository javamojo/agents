import { RssiSmoother, rssiToDistanceMeters, rssiToProximityLevel } from './rssi';

describe('RssiSmoother', () => {
  it('returns the first sample unchanged', () => {
    const s = new RssiSmoother(0.25);
    expect(s.push(-70)).toBe(-70);
  });

  it('smooths towards new samples without jumping straight to them', () => {
    const s = new RssiSmoother(0.5);
    s.push(-80);
    const next = s.push(-40);
    expect(next).toBeGreaterThan(-80);
    expect(next).toBeLessThan(-40);
  });

  it('converges towards a steady input', () => {
    const s = new RssiSmoother(0.3);
    let last = s.push(-90);
    for (let i = 0; i < 50; i++) {
      last = s.push(-50);
    }
    expect(last).toBeCloseTo(-50, 0);
  });

  it('reset() clears state so the next push is unsmoothed', () => {
    const s = new RssiSmoother();
    s.push(-90);
    s.reset();
    expect(s.push(-40)).toBe(-40);
  });

  it('rejects invalid alpha', () => {
    expect(() => new RssiSmoother(0)).toThrow();
    expect(() => new RssiSmoother(1.5)).toThrow();
  });
});

describe('rssiToDistanceMeters', () => {
  it('estimates ~1m at the measured power calibration point', () => {
    expect(rssiToDistanceMeters(-59, -59)).toBeCloseTo(1, 5);
  });

  it('estimates farther distance for weaker (more negative) RSSI', () => {
    const near = rssiToDistanceMeters(-50);
    const far = rssiToDistanceMeters(-90);
    expect(far).toBeGreaterThan(near);
  });
});

describe('rssiToProximityLevel', () => {
  it('maps null to frozen', () => {
    expect(rssiToProximityLevel(null)).toBe('frozen');
  });

  it('maps strong signal to burning', () => {
    expect(rssiToProximityLevel(-40)).toBe('burning');
  });

  it('maps weak signal to cold/frozen', () => {
    expect(rssiToProximityLevel(-95)).toBe('frozen');
    expect(rssiToProximityLevel(-85)).toBe('cold');
  });

  it('is monotonic: stronger RSSI never maps to a colder level than weaker RSSI', () => {
    const order = ['frozen', 'cold', 'cool', 'warm', 'hot', 'burning'];
    const samples = [-95, -85, -75, -65, -55, -45];
    const levels = samples.map(rssiToProximityLevel);
    const indices = levels.map((l) => order.indexOf(l));
    for (let i = 1; i < indices.length; i++) {
      expect(indices[i]).toBeGreaterThanOrEqual(indices[i - 1]);
    }
  });
});

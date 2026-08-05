import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ProximityLevel } from '../game/types';

const LEVEL_ORDER: ProximityLevel[] = ['frozen', 'cold', 'cool', 'warm', 'hot', 'burning'];
const LEVEL_LABEL: Record<ProximityLevel, string> = {
  frozen: 'NO SIGNAL',
  cold: 'COLD',
  cool: 'COOL',
  warm: 'WARM',
  hot: 'HOT',
  burning: 'BURNING',
};
const LEVEL_COLOR: Record<ProximityLevel, string> = {
  frozen: '#5b6472',
  cold: '#3b82f6',
  cool: '#22c55e',
  warm: '#eab308',
  hot: '#f97316',
  burning: '#ef4444',
};

export function ProximityMeter({ level }: { level: ProximityLevel }): React.JSX.Element {
  const filled = LEVEL_ORDER.indexOf(level) + 1;
  const color = LEVEL_COLOR[level];

  return (
    <View style={styles.container}>
      <View style={styles.bar}>
        {LEVEL_ORDER.map((l, i) => (
          <View
            key={l}
            style={[
              styles.segment,
              { backgroundColor: i < filled ? LEVEL_COLOR[l] : '#1f2530' },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.label, { color }]}>{LEVEL_LABEL[level]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: 12 },
  bar: { flexDirection: 'row', gap: 6 },
  segment: { width: 28, height: 40, borderRadius: 6 },
  label: { fontSize: 22, fontWeight: '700', letterSpacing: 2 },
});

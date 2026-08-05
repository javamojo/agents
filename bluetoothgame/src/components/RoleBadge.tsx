import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Role } from '../game/types';

const ROLE_LABEL: Record<Role, string> = { mouse: 'MOUSE', cat: 'CAT', food: 'FOOD' };
const ROLE_COLOR: Record<Role, string> = { mouse: '#a855f7', cat: '#0ea5e9', food: '#f59e0b' };

export function RoleBadge({ role }: { role: Role }): React.JSX.Element {
  return (
    <View style={[styles.badge, { borderColor: ROLE_COLOR[role] }]}>
      <Text style={[styles.text, { color: ROLE_COLOR[role] }]}>{ROLE_LABEL[role]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 2,
  },
  text: { fontSize: 16, fontWeight: '800', letterSpacing: 3 },
});

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Player } from '../game/types';

/**
 * Deliberately name-only: during a round this is the only view cats have of
 * who else is in the game. It never shows roles for anyone but the local
 * player (see GameScreen) — the whole point of the hot/cold meter is that
 * you have to physically narrow down *who* the mouse is instead of being
 * told, so leaking role-by-name here would remove the game.
 */
export function PlayerList({ players, selfId }: { players: Player[]; selfId: string }): React.JSX.Element {
  return (
    <View style={styles.container}>
      {players.map((p) => (
        <View key={p.id} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: p.connected ? '#22c55e' : '#5b6472' }]} />
          <Text style={styles.name}>
            {p.name}
            {p.id === selfId ? ' (you)' : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 16, color: '#e5e7eb' },
});

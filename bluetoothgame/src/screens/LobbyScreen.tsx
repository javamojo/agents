import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PlayerList } from '../components/PlayerList';
import { useGame } from '../state/GameContext';

export function LobbyScreen(): React.JSX.Element {
  const { state, playerId, startGame } = useGame();
  const players = state ? Object.values(state.players) : [];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Lobby</Text>
      <Text style={styles.subtitle}>{players.length} player{players.length === 1 ? '' : 's'} connected</Text>

      <View style={styles.list}>
        <PlayerList players={players} selfId={playerId} />
      </View>

      <Pressable style={styles.button} onPress={startGame} disabled={players.length < 2}>
        <Text style={styles.buttonText}>{players.length < 2 ? 'Waiting for players...' : 'Begin Chase'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0e14', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 20 },
  title: { fontSize: 28, fontWeight: '800', color: '#e5e7eb' },
  subtitle: { fontSize: 14, color: '#9ca3af' },
  list: { width: '100%', backgroundColor: '#131722', borderRadius: 14, padding: 20, minHeight: 120 },
  button: { backgroundColor: '#0ea5e9', paddingHorizontal: 32, paddingVertical: 14, borderRadius: 999, marginTop: 8 },
  buttonText: { color: '#0b0e14', fontWeight: '800', fontSize: 16, letterSpacing: 1 },
});

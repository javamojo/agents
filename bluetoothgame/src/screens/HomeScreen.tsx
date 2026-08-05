import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useGame } from '../state/GameContext';

export function HomeScreen(): React.JSX.Element {
  const { playerName, setPlayerName, hostGame } = useGame();
  const [name, setName] = useState(playerName);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Cat &amp; Mouse</Text>
      <Text style={styles.subtitle}>A Bluetooth proximity chase game</Text>

      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="Your name"
        placeholderTextColor="#6b7280"
        maxLength={20}
      />

      <Pressable
        style={styles.button}
        onPress={() => {
          setPlayerName(name.trim() || 'Player');
          void hostGame();
        }}
      >
        <Text style={styles.buttonText}>Start Game</Text>
      </Pressable>

      <Text style={styles.hint}>
        Everyone joining should have this app open nearby with Bluetooth on. One of you will randomly become the
        mouse — the rest are cats using proximity to hunt it down.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0e14', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  title: { fontSize: 32, fontWeight: '800', color: '#e5e7eb' },
  subtitle: { fontSize: 14, color: '#9ca3af', marginBottom: 16 },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#2a3140',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#e5e7eb',
    fontSize: 16,
  },
  button: { backgroundColor: '#a855f7', paddingHorizontal: 32, paddingVertical: 14, borderRadius: 999 },
  buttonText: { color: '#0b0e14', fontWeight: '800', fontSize: 16, letterSpacing: 1 },
  hint: { color: '#6b7280', fontSize: 13, textAlign: 'center', marginTop: 24, lineHeight: 18 },
});

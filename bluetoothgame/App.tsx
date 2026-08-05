import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { GameScreen } from './src/screens/GameScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LobbyScreen } from './src/screens/LobbyScreen';
import { GameProvider, useGame } from './src/state/GameContext';

function Router(): React.JSX.Element {
  const { phase } = useGame();
  switch (phase) {
    case 'lobby':
      return <LobbyScreen />;
    case 'game':
      return <GameScreen />;
    default:
      return <HomeScreen />;
  }
}

export default function App(): React.JSX.Element {
  return (
    <GameProvider>
      <SafeAreaView style={styles.safeArea}>
        <Router />
        <StatusBar style="light" />
      </SafeAreaView>
    </GameProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0b0e14' },
});

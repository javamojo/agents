import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { rssiToProximityLevel } from '../ble/rssi';
import { PlayerList } from '../components/PlayerList';
import { ProximityMeter } from '../components/ProximityMeter';
import { RoleBadge } from '../components/RoleBadge';
import { describeAlert } from '../utils/alerts';
import { useGame } from '../state/GameContext';

export function GameScreen(): React.JSX.Element {
  const { state, playerId, latestAlert, forceMouseSwitch } = useGame();

  if (!state) return <View style={styles.container} />;

  const me = state.players[playerId];
  const myRole = me?.role ?? 'cat';
  const targetId = state.mission === 'chase_mouse' ? state.mouseId : state.foodId;
  const iAmTheTarget = targetId === playerId;
  const targetPlayer = targetId ? state.players[targetId] : null;

  const others = Object.values(state.players).filter((p) => p.id !== playerId);

  return (
    <View style={styles.container}>
      <Text style={styles.mission}>{state.mission === 'chase_mouse' ? 'CHASE THE MOUSE' : 'CHASE THE FOOD'}</Text>

      <RoleBadge role={myRole} />

      {latestAlert ? <Text style={styles.alert}>{describeAlert(latestAlert)}</Text> : null}

      {iAmTheTarget ? (
        <Text style={styles.targetHint}>
          {myRole === 'mouse' ? "You're being hunted. Keep moving!" : 'Everyone is coming for you!'}
        </Text>
      ) : (
        <ProximityMeter level={rssiToProximityLevel(targetPlayer?.lastRssi ?? null)} />
      )}

      <View style={styles.list}>
        <Text style={styles.listTitle}>Players nearby</Text>
        <PlayerList players={others} selfId={playerId} />
      </View>

      <Pressable style={styles.shuffleButton} onPress={forceMouseSwitch}>
        <Text style={styles.shuffleText}>Host: force shuffle</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0e14', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 },
  mission: { color: '#6b7280', fontWeight: '700', letterSpacing: 2, fontSize: 13 },
  alert: { color: '#e5e7eb', fontSize: 15, textAlign: 'center', minHeight: 20 },
  targetHint: { color: '#e5e7eb', fontSize: 18, textAlign: 'center', fontWeight: '600' },
  list: { width: '100%', backgroundColor: '#131722', borderRadius: 14, padding: 20, marginTop: 12 },
  listTitle: { color: '#9ca3af', fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 10 },
  shuffleButton: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: '#2a3140' },
  shuffleText: { color: '#6b7280', fontSize: 12 },
});

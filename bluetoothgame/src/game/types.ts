// Core domain types for the Cat & Mouse Bluetooth game.
// Kept dependency-free (no React Native imports) so the game logic can be
// unit tested without any device/emulator.

export type Role = 'cat' | 'mouse' | 'food';

export type MissionType = 'chase_mouse' | 'chase_food';

/** Qualitative "hot/cold" reading derived from RSSI, shown to cats. */
export type ProximityLevel = 'frozen' | 'cold' | 'cool' | 'warm' | 'hot' | 'burning';

export interface Player {
  id: string;
  name: string;
  role: Role;
  /** Smoothed RSSI (dBm) of this player as last observed by the local device, or null if unseen. */
  lastRssi: number | null;
  /** Epoch ms of the last advertisement seen from this player. */
  lastSeenAt: number | null;
  connected: boolean;
}

export interface CatchEvent {
  catcherId: string;
  targetId: string;
  targetRole: Role;
  at: number;
}

export interface RoleSwitchEvent {
  previousMouseId: string | null;
  newMouseId: string;
  reason: 'game_start' | 'caught' | 'scheduled_confuse' | 'host_forced';
  at: number;
}

export interface MissionSwitchEvent {
  previousMission: MissionType;
  newMission: MissionType;
  foodId: string | null;
  at: number;
}

export interface GameConfig {
  /** RSSI (dBm) at/above which a cat is considered to have caught the target. Closer = less negative. */
  catchRssiThreshold: number;
  /** Minimum ms between automatic mouse role switches. */
  minMouseSwitchIntervalMs: number;
  /** Maximum ms between automatic mouse role switches. */
  maxMouseSwitchIntervalMs: number;
  /** Probability (0-1) that a given scheduled switch swaps mission to chase_food instead of reassigning the mouse. */
  foodMissionChance: number;
  /** How long a chase_food mission lasts before reverting to chase_mouse, in ms. */
  foodMissionDurationMs: number;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  catchRssiThreshold: -55,
  minMouseSwitchIntervalMs: 45_000,
  maxMouseSwitchIntervalMs: 120_000,
  foodMissionChance: 0.3,
  foodMissionDurationMs: 30_000,
};

export interface GameState {
  sessionId: string;
  hostId: string;
  mission: MissionType;
  players: Record<string, Player>;
  mouseId: string | null;
  foodId: string | null;
  startedAt: number | null;
  config: GameConfig;
}

export type GameAlert =
  | { type: 'you_are_mouse' }
  | { type: 'you_are_cat'; mouseId: string }
  | { type: 'mouse_switched'; newMouseId: string }
  | { type: 'mission_switched'; mission: MissionType }
  | { type: 'you_are_caught'; by: string }
  | { type: 'you_caught_target'; catcherId: string; targetId: string; targetRole: Role }
  | { type: 'game_over'; winnerRole: Role };

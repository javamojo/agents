import * as Haptics from 'expo-haptics';
import { GameAlert } from '../game/types';

/** Fires a haptic pulse appropriate to the alert; swallows errors since haptics are best-effort (e.g. unsupported on web). */
export async function hapticFor(alert: GameAlert): Promise<void> {
  try {
    switch (alert.type) {
      case 'you_are_mouse':
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
      case 'you_are_caught':
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
      case 'you_caught_target':
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case 'mouse_switched':
      case 'mission_switched':
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      default:
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Haptics unsupported on this platform (e.g. web) — ignore.
  }
}

/** Human-readable copy shown in the alert banner for each alert type. */
export function describeAlert(alert: GameAlert): string {
  switch (alert.type) {
    case 'you_are_mouse':
      return "You're the mouse now — go hide!";
    case 'you_are_cat':
      return 'A mouse is on the loose. Find it!';
    case 'mouse_switched':
      return 'The mouse just switched to someone else...';
    case 'mission_switched':
      return alert.mission === 'chase_food' ? 'New mission: chase the food!' : 'Back to chasing the mouse!';
    case 'you_are_caught':
      return `Caught! ${alert.by} got you.`;
    case 'you_caught_target':
      return `Nice! You caught the ${alert.targetRole}.`;
    case 'game_over':
      return `Game over — ${alert.winnerRole} wins!`;
  }
}

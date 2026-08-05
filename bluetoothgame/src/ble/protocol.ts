import { Role } from '../game/types';

const ROLE_CODES: Record<Role, string> = { mouse: 'M', cat: 'C', food: 'F' };
const CODE_ROLES: Record<string, Role> = { M: 'mouse', C: 'cat', F: 'food' };

/**
 * Encodes a short presence token for the BLE advertisement's local name.
 * Kept deliberately tiny: iOS peripheral advertising only reliably carries
 * a local name (see PeripheralBackend.ts), and local names are typically
 * capped well under 32 bytes once the OS/library overhead is accounted for.
 * Format: "CM:<8-char playerId prefix>:<role code>", e.g. "CM:a1b2c3d4:C".
 */
export function encodePresenceToken(playerId: string, role: Role): string {
  return `CM:${playerId.slice(0, 8)}:${ROLE_CODES[role]}`;
}

export interface DecodedPresence {
  playerIdPrefix: string;
  role: Role;
}

export function decodePresenceToken(token: string): DecodedPresence | null {
  const match = /^CM:([0-9a-zA-Z_-]{1,8}):([MCF])$/.exec(token);
  if (!match) return null;
  return { playerIdPrefix: match[1], role: CODE_ROLES[match[2]] };
}

const CHUNK_SIZE = 180; // conservative payload size that fits within a negotiated BLE MTU on both platforms.

export interface MessageChunk {
  msgId: number;
  index: number;
  total: number;
  data: string;
}

/** Splits a JSON-serializable message into ordered chunks for transfer over a size-limited GATT characteristic. */
export function chunkMessage(msgId: number, payload: unknown): MessageChunk[] {
  const json = JSON.stringify(payload);
  const total = Math.max(1, Math.ceil(json.length / CHUNK_SIZE));
  const chunks: MessageChunk[] = [];
  for (let i = 0; i < total; i++) {
    chunks.push({ msgId, index: i, total, data: json.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) });
  }
  return chunks;
}

/** Reassembles chunks (possibly arriving out of order, possibly interleaved across message ids) back into typed payloads. */
export class MessageReassembler<T> {
  private inFlight = new Map<number, Map<number, string>>();

  /** Feed a chunk; returns the fully reassembled payload once its message is complete, otherwise null. */
  push(chunk: MessageChunk): T | null {
    let parts = this.inFlight.get(chunk.msgId);
    if (!parts) {
      parts = new Map();
      this.inFlight.set(chunk.msgId, parts);
    }
    parts.set(chunk.index, chunk.data);

    if (parts.size < chunk.total) return null;

    const ordered: string[] = [];
    for (let i = 0; i < chunk.total; i++) {
      const part = parts.get(i);
      if (part === undefined) return null;
      ordered.push(part);
    }
    this.inFlight.delete(chunk.msgId);
    try {
      return JSON.parse(ordered.join('')) as T;
    } catch {
      return null;
    }
  }
}

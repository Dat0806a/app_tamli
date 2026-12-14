/**
 * Ephemeral In-Session Conversation Memory
 * Keeps turns only in volatile server RAM for active conversation continuity.
 * Never persists audio or sensitive psychological data to disk by default.
 */

export class ConversationMemory {
  constructor({ maxTurns = 20, ttlMs = 30 * 60 * 1000 } = {}) {
    this.maxTurns = maxTurns;
    this.ttlMs = ttlMs;
    this.sessions = new Map();
  }

  _pruneExpired(now = Date.now()) {
    for (const [sessionId, session] of this.sessions.entries()) {
      if (now - session.updatedAt > this.ttlMs) {
        this.sessions.delete(sessionId);
      }
    }
  }

  getHistory(sessionId) {
    if (!sessionId) return [];
    this._pruneExpired();
    const session = this.sessions.get(sessionId);
    if (!session) return [];
    session.updatedAt = Date.now();
    return session.turns.slice();
  }

  appendTurn(sessionId, { role, text, characterId }) {
    if (!sessionId || !text) return;
    const now = Date.now();
    this._pruneExpired(now);

    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        characterId: characterId || 'star',
        createdAt: now,
        updatedAt: now,
        turns: []
      };
      this.sessions.set(sessionId, session);
    }

    session.characterId = characterId || session.characterId;
    session.updatedAt = now;
    session.turns.push({
      role,
      text: String(text).trim(),
      timestamp: now
    });

    if (session.turns.length > this.maxTurns) {
      session.turns = session.turns.slice(-this.maxTurns);
    }
  }

  clearSession(sessionId) {
    if (!sessionId) return false;
    return this.sessions.delete(sessionId);
  }

  getActiveSessionCount() {
    this._pruneExpired();
    return this.sessions.size;
  }
}

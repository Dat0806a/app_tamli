import test from 'node:test';
import assert from 'node:assert/strict';
import { ConversationMemory } from '../server/agent/conversationMemory.js';

test('ConversationMemory retains session turns, respects sliding window, and clears cleanly', () => {
  const mem = new ConversationMemory({ maxTurns: 3, ttlMs: 60000 });
  mem.appendTurn('s1', { role: 'user', text: '1', characterId: 'star' });
  mem.appendTurn('s1', { role: 'model', text: '2', characterId: 'star' });
  mem.appendTurn('s1', { role: 'user', text: '3', characterId: 'star' });
  mem.appendTurn('s1', { role: 'model', text: '4', characterId: 'star' });

  const history = mem.getHistory('s1');
  assert.equal(history.length, 3);
  assert.deepEqual(
    history.map((t) => t.text),
    ['2', '3', '4']
  );

  assert.equal(mem.clearSession('s1'), true);
  assert.deepEqual(mem.getHistory('s1'), []);
});

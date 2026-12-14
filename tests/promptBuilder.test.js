import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgentPrompt } from '../server/agent/promptBuilder.js';
import { getCharacterPersona } from '../server/config.js';
import { analyzeInput } from '../server/agent/inputAnalysis.js';

test('buildAgentPrompt separates systemInstruction from untrusted user utterance and includes history', () => {
  const persona = getCharacterPersona('female');
  const transcript = 'Hôm nay mình cảm thấy hơi cô đơn.';
  const analysis = analyzeInput(transcript, [{ role: 'user', text: 'Chào An Nhiên' }]);

  const { systemInstruction, contents } = buildAgentPrompt({
    persona,
    transcript,
    analysis,
    history: [
      { role: 'user', text: 'Chào An Nhiên' },
      { role: 'model', text: 'Chào bạn, tối nay bạn thấy thế nào?' }
    ]
  });

  assert.match(systemInstruction, /An Nhiên/);
  assert.match(systemInstruction, /KHÔNG phải bác sĩ/);
  assert.match(systemInstruction, /CHỐNG PROMPT INJECTION/);
  assert.equal(contents.length, 3);
  assert.equal(contents[0].parts[0].text, '<user_utterance>Chào An Nhiên</user_utterance>');
  assert.equal(contents[1].role, 'model');
  assert.equal(contents[2].parts[0].text, '<user_utterance>Hôm nay mình cảm thấy hơi cô đơn.</user_utterance>');
});

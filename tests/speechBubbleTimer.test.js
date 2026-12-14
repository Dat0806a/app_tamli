import test from 'node:test';
import assert from 'node:assert/strict';
import { SpeechBubbleController, BUBBLE_HOLD_MS, BUBBLE_FADEOUT_MS } from '../src/client/speechBubble.js';

function createFakeTimers() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map();

  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      tasks.set(id, { fn, runAt: now + ms });
      return id;
    },
    clearTimeout(id) {
      tasks.delete(id);
    },
    advance(ms) {
      now += ms;
      while (true) {
        const due = [...tasks.entries()]
          .filter(([, t]) => t.runAt <= now)
          .sort((a, b) => a[1].runAt - b[1].runAt);
        if (due.length === 0) break;
        const [id, task] = due[0];
        tasks.delete(id);
        task.fn();
      }
    }
  };
}

function createFakeEl() {
  const classes = new Set();
  return {
    textContent: '',
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      contains: (n) => classes.has(n)
    }
  };
}

test('User speech bubble holds for 5000ms then fades out over 450ms and unmounts', () => {
  const timers = createFakeTimers();
  const userBubble = createFakeEl();
  const userTextEl = createFakeEl();

  const ctrl = new SpeechBubbleController({
    userBubble,
    userTextEl,
    aiBubble: createFakeEl(),
    aiTextEl: createFakeEl(),
    aiSpeakerEl: createFakeEl(),
    setTimeoutFn: (fn, ms) => timers.setTimeout(fn, ms),
    clearTimeoutFn: (id) => timers.clearTimeout(id),
    rafFn: (fn) => fn()
  });

  ctrl.showUserFinal('Hôm nay mình hơi mệt.');
  assert.equal(userBubble.classList.contains('active'), true);
  assert.equal(userBubble.classList.contains('is-mounted'), true);

  timers.advance(BUBBLE_HOLD_MS - 100);
  assert.equal(userBubble.classList.contains('active'), true);

  timers.advance(100);
  assert.equal(userBubble.classList.contains('fading-out'), true);
  assert.equal(userBubble.classList.contains('is-mounted'), true);

  timers.advance(BUBBLE_FADEOUT_MS);
  assert.equal(userBubble.classList.contains('is-mounted'), false);
});

test('AI bubble stays visible while speaking, holds 5000ms after finish, and cancels old timer on new turn', () => {
  const timers = createFakeTimers();
  const aiBubble = createFakeEl();
  const aiTextEl = createFakeEl();

  const ctrl = new SpeechBubbleController({
    userBubble: createFakeEl(),
    userTextEl: createFakeEl(),
    aiBubble,
    aiTextEl,
    aiSpeakerEl: createFakeEl(),
    setTimeoutFn: (fn, ms) => timers.setTimeout(fn, ms),
    clearTimeoutFn: (id) => timers.clearTimeout(id),
    rafFn: (fn) => fn()
  });

  ctrl.showAiSpeaking('Mình đang nghe bạn đây.', 'Ngôi Sao');
  timers.advance(12000);
  // Still speaking -> MUST NOT hide!
  assert.equal(aiBubble.classList.contains('active'), true);
  assert.equal(aiBubble.classList.contains('is-mounted'), true);

  // Finish speech -> 5s timer starts
  ctrl.markAiSpeechFinished();
  timers.advance(3000);
  assert.equal(aiBubble.classList.contains('active'), true);

  // New turn arrives at 3000ms -> cancels old fade-out timer cleanly!
  ctrl.showAiSpeaking('Câu trả lời lượt mới.', 'Ngôi Sao');
  timers.advance(3000);
  // Even after original 5000ms + 450ms elapsed, new turn is still speaking and visible!
  assert.equal(aiBubble.classList.contains('active'), true);
  assert.equal(aiBubble.classList.contains('is-mounted'), true);
  assert.equal(aiTextEl.textContent, 'Câu trả lời lượt mới.');
});

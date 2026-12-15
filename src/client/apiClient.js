/**
 * Backend API Client (SSE Streaming + TTS + Ephemeral Session Cleanup)
 */

export async function checkServerHealth() {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Healthcheck failed (${res.status})`);
  }
  return res.json();
}

function sanitizeOutgoingHistory(history, maxTurns = 20) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const clean = [];
  for (const item of history.slice(-maxTurns)) {
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'model' ? 'model' : (item.role === 'user' ? 'user' : null);
    if (!role) continue;
    const text = String(item.text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!text) continue;
    clean.push({ role, text });
  }
  return clean;
}

export async function streamAgentTurn({ sessionId, characterId, transcript, history, signal, onEvent }) {
  if (!characterId || typeof characterId !== 'string') {
    const err = new Error('Thiếu mã nhân vật hợp lệ.');
    err.code = 'INVALID_CHARACTER';
    err.status = 400;
    throw err;
  }

  const cleanHistory = sanitizeOutgoingHistory(history);
  const res = await fetch('/api/voice/turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId,
      characterId,
      transcript,
      ...(cleanHistory.length > 0 ? { history: cleanHistory } : {})
    }),
    signal
  });

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    const err = new Error(payload?.error?.message || `Lỗi máy chủ (${res.status})`);
    err.code = payload?.error?.code || 'HTTP_ERROR';
    err.status = res.status;
    throw err;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi.');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalPayload = null;

  const processBlock = (rawBlock) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      parsed = { raw: rawData };
    }

    if (eventName === 'error') {
      const err = new Error(parsed?.message || 'Lỗi từ Gemini AI.');
      err.code = parsed?.code || 'GEMINI_ERROR';
      err.status = parsed?.status || 500;
      throw err;
    }

    if (eventName === 'done') {
      finalPayload = parsed;
    }

    onEvent?.(eventName, parsed);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx;
    while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (block) processBlock(block);
    }
  }

  if (buffer.trim()) {
    processBlock(buffer.trim());
  }

  return finalPayload;
}

export async function requestTtsAudio({ text, characterId, voiceId, signal }) {
  if (!characterId || typeof characterId !== 'string') {
    const err = new Error('Thiếu mã nhân vật hợp lệ.');
    err.code = 'INVALID_CHARACTER';
    err.status = 400;
    throw err;
  }

  const res = await fetch('/api/voice/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      characterId,
      ...(voiceId ? { voiceId } : {})
    }),
    signal
  });

  const contentType = res.headers.get('content-type') || '';
  if (res.ok && contentType.startsWith('audio/')) {
    const arrayBuffer = await res.arrayBuffer();
    return {
      mode: 'audio',
      mimeType: contentType,
      provider: res.headers.get('x-tts-provider') || 'gemini-tts',
      model: res.headers.get('x-tts-model') || '',
      characterId: res.headers.get('x-tts-character') || '',
      voiceId: res.headers.get('x-tts-voice') || '',
      arrayBuffer
    };
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  const err = new Error(payload?.error?.message || `Không thể tạo giọng nói Gemini (${res.status}).`);
  err.code = payload?.error?.code || 'GEMINI_TTS_ERROR';
  err.status = res.status || 502;
  err.characterId = payload?.error?.characterId || characterId;
  err.voiceId = payload?.error?.voiceId || '';
  throw err;
}

export async function clearServerSession(sessionId) {
  if (!sessionId) return;
  try {
    await fetch(`/api/voice/session/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE'
    });
  } catch {
    // Best-effort session cleanup
  }
}

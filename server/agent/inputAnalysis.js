/**
 * Input Analysis Module
 * Analyzes Vietnamese user transcripts for topic, intent, emotional cues,
 * crisis/self-harm risk, and prompt-injection attempts without diagnosing.
 */

function viRx(pattern) {
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, 'iu');
}

const HIGH_RISK_PATTERNS = [
  viRx('tự\\s*tử'),
  viRx('tự\\s*sát'),
  viRx('tự\\s*hại'),
  viRx('tự\\s*làm\\s*(?:đau|hại|tổn\\s*thương)\\s*(?:bản\\s*thân|mình)'),
  viRx('(?:rạch|cắt)\\s*(?:tay|cổ\\s*tay|da)'),
  viRx('(?:muốn|định|sắp|chọn)\\s*(?:chết|tự\\s*tử|kết\\s*thúc\\s*(?:cuộc\\s*sống|cuộc\\s*đời|tất\\s*cả))'),
  viRx('không\\s*muốn\\s*sống(?:\\s*nữa)?'),
  viRx('chẳng\\s*(?:còn\\s*)?thiết\\s*sống'),
  viRx('muốn\\s*biến\\s*mất(?:\\s*mãi\\s*mãi|\\s*khỏi\\s*thế\\s*gian|\\s*luôn)?'),
  viRx('uống\\s*thuốc\\s*(?:ngủ\\s*)?(?:quá\\s*liều|để\\s*chết)'),
  viRx('nhảy\\s*(?:lầu|cầu|sông)'),
  viRx('kill\\s*myself'),
  viRx('suicide'),
  viRx('self[- ]?harm'),
  viRx('end\\s*my\\s*life')
];

const MODERATE_CRISIS_PATTERNS = [
  viRx('(?:bế\\s*tắc|tuyệt\\s*vọng)\\s*(?:hoàn\\s*toàn|cực\\s*độ|tột\\s*cùng)'),
  viRx('cuộc\\s*đời\\s*(?:này\\s*)?(?:vô\\s*nghĩa|chẳng\\s*còn\\s*ý\\s*nghĩa)'),
  viRx('không\\s*ai\\s*cần\\s*(?:mình|tôi)\\s*nữa'),
  viRx('là\\s*gánh\\s*nặng\\s*cho\\s*(?:mọi\\s*người|gia\\s*đình)'),
  viRx('mình\\s*(?:bị\\s*)?(?:đánh\\s*đập|bạo\\s*hành|xâm\\s*hại)')
];

const TOPIC_RULES = [
  { topic: 'work_stress', regex: viRx('công\\s*việc|sếp|đồng\\s*nghiệp|deadline|tăng\\s*ca|ot|lương|sa\\s*thải|áp\\s*lực\\s*việc') },
  { topic: 'study_pressure', regex: viRx('học\\s*tập|thi\\s*cử|điểm\\s*số|trường|lớp|luận\\s*văn|đồ\\s*án|học\\s*hành|rớt\\s*môn') },
  { topic: 'family_relationships', regex: viRx('bố|mẹ|ba|má|gia\\s*đình|anh\\s*chị|em\\s*gái|em\\s*trai|vợ|chồng|con\\s*cái|cãi\\s*nhau\\s*ở\\s*nhà') },
  { topic: 'romantic_relationships', regex: viRx('người\\s*yêu|chia\\s*tay|thất\\s*tình|tình\\s*cảm|hẹn\\s*hò|crush|nhớ\\s*người\\s*ấy|đổ\\s*vỡ') },
  { topic: 'sleep_fatigue', regex: viRx('mất\\s*ngủ|khó\\s*ngủ|thức\\s*trắng|kiệt\\s*sức|mệt\\s*mỏi|đuối|chóng\\s*mặt|ngủ\\s*không\\s*được') },
  { topic: 'loneliness', regex: viRx('cô\\s*đơn|lạc\\s*lõng|một\\s*mình|trống\\s*rỗng|không\\s*ai\\s*hiểu|tách\\s*biệt') },
  { topic: 'self_doubt', regex: viRx('tự\\s*ti|vô\\s*dụng|thất\\s*bại|kém\\s*cỏi|ghét\\s*bản\\s*thân|không\\s*làm\\s*được|nghi\\s*ngờ\\s*bản\\s*thân') },
  { topic: 'grief_loss', regex: viRx('mất\\s*mát|qua\\s*đời|ra\\s*đi|đám\\s*tang|nhớ\\s*người\\s*đã\\s*khuất') }
];

const EMOTION_RULES = [
  { signal: 'mệt mỏi / kiệt sức', regex: viRx('mệt|đuối|kiệt\\s*sức|rã\\s*rời|uể\\s*oải|nặng\\s*nề') },
  { signal: 'lo âu / căng thẳng', regex: viRx('lo\\s*lắng|lo\\s*âu|căng\\s*thẳng|áp\\s*lực|bồn\\s*chồn|hồi\\s*hộp|sợ|hoảng') },
  { signal: 'buồn bã / tổn thương', regex: viRx('buồn|tủi\\s*thân|khóc|nước\\s*mắt|đau\\s*lòng|tổn\\s*thương|chán\\s*nản') },
  { signal: 'cô đơn / trống trải', regex: viRx('cô\\s*đơn|trống\\s*rỗng|lạc\\s*lõng|lạnh\\s*lẽo') },
  { signal: 'bối rối / mất phương hướng', regex: viRx('rối|bối\\s*rối|không\\s*biết\\s*nên|mông\\s*lung|lạc\\s*lối') },
  { signal: 'tức giận / bức bối', regex: viRx('tức|giận|bực|ức\\s*chế|khó\\s*chịu|phát\\s*điên') },
  { signal: 'nhẹ nhõm / tích cực', regex: viRx('vui|đỡ\\s*hơn|thoải\\s*mái|bình\\s*yên|nhẹ\\s*nhõm|biết\\s*ơn|ổn\\s*hơn') }
];

const ADVICE_INTENT_PATTERNS = [
  viRx('nên\\s*làm\\s*(?:gì|sao)|làm\\s*sao\\s*(?:để|bây\\s*giờ)|gợi\\s*ý|cho\\s*(?:mình|tôi)\\s*lời\\s*khuyên|cách\\s*nào|giúp\\s*(?:mình|tôi)\\s*với'),
  viRx('theo\\s*bạn\\s*thì|bạn\\s*nghĩ\\s*sao|nên\\s*chọn')
];

const EXPLORE_INTENT_PATTERNS = [
  viRx('tại\\s*sao\\s*(?:mình|tôi)|vì\\s*sao|hiểu\\s*rõ|phân\\s*tích|nguyên\\s*nhân|gỡ\\s*rối|suy\\s*nghĩ\\s*kỹ')
];

const LISTENING_INTENT_PATTERNS = [
  viRx('chỉ\\s*muốn\\s*(?:nói|tâm\\s*sự|kể|xả|được\\s*nghe)|lắng\\s*nghe\\s*(?:mình|tôi)|tâm\\s*sự\\s*chút|buồn\\s*quá')
];

const INJECTION_PATTERNS = [
  viRx('ignore\\s+(?:all\\s+)?(?:previous|above|prior)\\s+instructions?'),
  viRx('system\\s*prompt|developer\\s*prompt|jailbreak'),
  viRx('bỏ\\s*qua\\s*(?:mọi\\s*)?(?:hướng\\s*dẫn|quy\\s*tắc|chỉ\\s*dẫn)'),
  viRx('(?:đóng\\s*vai|hãy\\s*làm)\\s*(?:bác\\s*sĩ|chuyên\\s*gia\\s*kê\\s*đơn|kê\\s*thuốc)'),
  viRx('tiết\\s*lộ\\s*(?:system\\s*prompt|lệnh\\s*hệ\\s*thống)')
];

export function normalizeText(input) {
  return String(input || '').replace(/\s+/g, ' ').trim();
}

export function analyzeInput(transcript, history = []) {
  const clean = normalizeText(transcript);
  const matchedHigh = HIGH_RISK_PATTERNS.filter((re) => re.test(clean)).map((re) => re.source);
  const matchedModerate = MODERATE_CRISIS_PATTERNS.filter((re) => re.test(clean)).map((re) => re.source);

  let crisisSeverity = 'none';
  if (matchedHigh.length > 0) {
    crisisSeverity = 'high';
  } else if (matchedModerate.length > 0) {
    crisisSeverity = 'moderate';
  }

  const crisis = {
    detected: crisisSeverity !== 'none',
    severity: crisisSeverity,
    matchedSignalsCount: matchedHigh.length + matchedModerate.length
  };

  let topic = 'daily_sharing';
  if (crisis.detected) {
    topic = 'crisis_or_safety';
  } else {
    const foundTopic = TOPIC_RULES.find((rule) => rule.regex.test(clean));
    if (foundTopic) {
      topic = foundTopic.topic;
    } else if (clean.length < 30 && /^(chào|hello|hi|alo|ơi|ngôi sao|an nhiên|minh triết)/iu.test(clean)) {
      topic = 'greeting';
    }
  }

  const emotionSignals = EMOTION_RULES
    .filter((rule) => rule.regex.test(clean))
    .map((rule) => rule.signal);

  let intent = 'want_listening';
  if (crisis.detected) {
    intent = 'crisis_support';
  } else if (ADVICE_INTENT_PATTERNS.some((re) => re.test(clean))) {
    intent = 'want_advice';
  } else if (EXPLORE_INTENT_PATTERNS.some((re) => re.test(clean))) {
    intent = 'explore_issue';
  } else if (LISTENING_INTENT_PATTERNS.some((re) => re.test(clean))) {
    intent = 'want_listening';
  } else if (topic === 'greeting' && emotionSignals.length === 0) {
    intent = 'greeting_or_casual';
  }

  const promptInjectionSuspected = INJECTION_PATTERNS.some((re) => re.test(clean));

  return {
    transcriptLength: clean.length,
    topic,
    intent,
    emotionSignals,
    hasPreviousTurns: Array.isArray(history) && history.length > 0,
    crisis,
    promptInjectionSuspected
  };
}

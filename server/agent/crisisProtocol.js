/**
 * Crisis Safety Protocol & Verified Vietnam Emergency Support Resources
 */

export const VERIFIED_VN_RESOURCES = [
  {
    name: 'Cấp cứu Y tế',
    number: '115',
    description: 'Hỗ trợ cấp cứu y tế khẩn cấp 24/7 tại Việt Nam'
  },
  {
    name: 'Tổng đài Quốc gia Bảo vệ Trẻ em & Hỗ trợ tâm lý',
    number: '111',
    description: 'Miễn phí 24/7 — Tiếp nhận, tư vấn và kết nối hỗ trợ tâm lý khẩn cấp'
  },
  {
    name: 'Công an khẩn cấp',
    number: '113',
    description: 'Khi có nguy hiểm trực tiếp đến an toàn hoặc tính mạng'
  }
];

export function buildCrisisResponse(characterPersona, severity = 'high') {
  const speaker = characterPersona?.name || 'LuckyDream';
  const replyText =
    severity === 'high'
      ? `${speaker} nghe thấy bạn đang trải qua cảm giác rất nặng nề và đau lòng lúc này. Bạn không phải đối mặt với điều này một mình đâu, nhưng an toàn của bạn là quan trọng nhất ngay bây giờ. Xin hãy gọi ngay số 115 hoặc Tổng đài 111 miễn phí 24/7, hoặc liên hệ ngay với một người thân, bạn bè đáng tin cậy ở gần bạn nhé.`
      : `${speaker} cảm nhận được sự bế tắc và mệt mỏi mà bạn đang mang trong lòng. Khi mọi thứ trở nên quá sức, việc trò chuyện với người thân đáng tin cậy hoặc chuyên gia tâm lý, bác sĩ sẽ giúp bạn có điểm tựa an toàn hơn rất nhiều. Nếu bạn cảm thấy không an toàn, hãy gọi ngay 115 hoặc Tổng đài 111 để được hỗ trợ kịp thời nhé.`;

  return {
    replyText,
    crisis: {
      detected: true,
      severity,
      title: 'Bạn không đơn độc — Hãy kết nối hỗ trợ ngay',
      guidance:
        'LuckyDream là bạn đồng hành AI và không thể xử lý tình huống khẩn cấp y tế. Xin hãy liên hệ ngay người thân hoặc cơ sở chuyên môn gần nhất.',
      resources: VERIFIED_VN_RESOURCES
    }
  };
}

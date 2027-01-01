// Only these messages can be shown for API failures. Never display upstream text.
export const summaryMessages = {
  LOGIN: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  ACCOUNT: '로그인 계정이 바뀌었어요. 책을 다시 열어 주세요.',
  INPUT: '책 제목과 회차별 날짜, 책평 내용을 확인해 주세요.',
  TOO_LONG: '요약할 글이 너무 길어요. 입력 분량을 줄여 주세요.',
  CONFIG: 'AI 연결 설정을 확인해야 해요. 서버의 API 키와 접근 권한을 확인해 주세요.',
  MODEL: '설정된 AI 모델로 요약할 수 없어요. 모델 이름과 사용 권한을 확인해 주세요.',
  QUOTA: 'AI 사용 한도에 도달했어요. API 잔액과 사용 한도를 확인해 주세요.',
  RATE_LIMIT: 'AI 요청이 몰렸어요. 잠시 후 다시 시도해 주세요.',
  TIMEOUT: 'AI 응답 시간이 길어졌어요. 잠시 후 다시 시도해 주세요.',
  NETWORK: '서버에 연결할 수 없어요. 네트워크 연결을 확인해 주세요.',
  INCOMPLETE: 'AI 응답이 중간에 끊겼어요. 잠시 후 다시 시도해 주세요.',
  INVALID_RESULT: 'AI 응답 형식이 올바르지 않아요. 다시 시도해 주세요.',
  REFUSED: 'AI가 이 글을 요약하지 못했어요. 책평 내용을 확인해 주세요.',
  UNAVAILABLE: '지금은 AI 서비스를 이용할 수 없어요. 잠시 후 다시 시도해 주세요.',
};

export type SummaryCode = keyof typeof summaryMessages;

export class SummaryRequestError extends Error {
  constructor(code: SummaryCode) {
    super(summaryMessages[code]);
  }
}

export function responseError(status: number, code: unknown) {
  if (typeof code === 'string' && Object.hasOwn(summaryMessages, code)) {
    return new SummaryRequestError(code as SummaryCode);
  }
  switch (status) {
    case 400: return new SummaryRequestError('INPUT');
    case 401: return new SummaryRequestError('LOGIN');
    case 413: return new SummaryRequestError('TOO_LONG');
    case 429: return new SummaryRequestError('RATE_LIMIT');
    case 408:
    case 504: return new SummaryRequestError('TIMEOUT');
    default: return new SummaryRequestError('UNAVAILABLE');
  }
}

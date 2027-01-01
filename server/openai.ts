import { readingModel } from './aiModel.js';
import OpenAI, { APIConnectionTimeoutError, APIError } from 'openai';
import { summaryMessages, type SummaryCode } from '../src/lib/summaryErrors.js';
import { summarizeReviews, SummaryInputError, SummaryOutputError } from './reviewSummary.js';

export interface SummaryInput {
  mode?: unknown;
  rounds?: unknown;
  content?: unknown;
  title?: unknown;
  author?: unknown;
}

interface FlowRecord {
  bookTitle?: unknown;
  authorName?: unknown;
  content?: unknown;
  updatedAt?: unknown;
}

interface ThoughtFlowInput {
  currentSummary?: unknown;
  records?: unknown;
  memberNames?: unknown;
}

interface OpenAIConfig {
  apiKey?: string;
  model?: string;
}

function failure(status: number, code: SummaryCode) {
  return {status, code, message: summaryMessages[code]};
}

export function toPublicOpenAIError(error: unknown) {
  if (error instanceof SummaryInputError) return {...failure(400, error.code), message: error.message};
  if (error instanceof SummaryOutputError) return failure(502, error.code);
  if (error instanceof APIConnectionTimeoutError) return failure(504, 'TIMEOUT');
  if (error instanceof APIError) {
    const {code, status, type} = error;
    if (code === 'insufficient_quota' || type === 'insufficient_quota' || code === 'billing_hard_limit_reached')
      return failure(503, 'QUOTA');
    if (status === 429) return failure(429, 'RATE_LIMIT');
    if (code === 'model_not_found' || error.param === 'model' || status === 404) return failure(503, 'MODEL');
    if (status === 401 || status === 403 || code === 'invalid_api_key') return failure(503, 'CONFIG');
    if (status === 408 || status === 504) return failure(504, 'TIMEOUT');
    if (code === 'context_length_exceeded') return failure(413, 'TOO_LONG');
  }
  if (error instanceof Error && error.message === 'OPENAI_API_KEY가 설정되지 않았습니다.') return failure(503, 'CONFIG');
  if (error instanceof Error && error.message === '기록은 1자 이상 5,000자 이하여야 합니다.')
    return {...failure(400, 'INPUT'), message: error.message};
  return failure(502, 'UNAVAILABLE');
}

export async function createDiscussionSummary(input: SummaryInput, config: OpenAIConfig = {}) {
  if (input?.mode !== undefined) return summarizeReviews(input, config);
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : '';
  const author = typeof input.author === 'string' ? input.author.trim().slice(0, 200) : '';

  if (!content || content.length > 5_000) {
    throw new Error('기록은 1자 이상 5,000자 이하여야 합니다.');
  }

  const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');

  const client = new OpenAI({ apiKey });
  const response = await client.responses.create({
    model: readingModel(config.model, process.env.OPENAI_MODEL),
    store: false,
    max_output_tokens: 220,
    instructions:
      '너는 독서 토론 기록을 정리하는 한국어 편집자다. 사용자가 쓴 내용에만 근거해 1~2문장으로 요약하고, 새로운 사실이나 평가를 지어내지 마라. 요약 본문만 출력해라.',
    input: `도서: ${title || '제목 없음'}${author ? ` (${author})` : ''}\n\n토론 기록:\n${content}`,
  });

  const summary = response.output_text.trim();
  if (!summary) throw new Error('요약 결과가 비어 있습니다.');
  return summary;
}

export async function updateThoughtFlow(input: ThoughtFlowInput, config: OpenAIConfig = {}) {
  const currentSummary = typeof input.currentSummary === 'string'
    ? input.currentSummary.trim().slice(0, 4_000)
    : '';
  const memberNames = Array.isArray(input.memberNames)
    ? input.memberNames.filter((name): name is string => typeof name === 'string').slice(0, 2)
    : [];
  const records = Array.isArray(input.records)
    ? (input.records as FlowRecord[]).slice(-25).map((record) => ({
        bookTitle: typeof record.bookTitle === 'string' ? record.bookTitle.slice(0, 200) : '제목 없음',
        authorName: typeof record.authorName === 'string' ? record.authorName.slice(0, 100) : '기록자',
        content: typeof record.content === 'string' ? record.content.trim().slice(0, 2_000) : '',
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
      })).filter((record) => record.content)
    : [];

  if (records.length === 0) throw new Error('분석할 독서 기록이 없습니다.');

  const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');

  const client = new OpenAI({ apiKey });
  const response = await client.responses.create({
    model: readingModel(config.model, process.env.OPENAI_FLOW_MODEL, 'gpt-5.6-terra'),
    store: false,
    reasoning: { effort: 'low' },
    max_output_tokens: 650,
    instructions: [
      '너는 두 사람이 함께 사용하는 독서 기록 서비스의 생각 정리 편집자다.',
      '생각의 흐름은 라이브러리의 책별 독후감이나 책 요약과 구별된다. 책은 배경으로만 다루고, 기록자의 판단 기준·가치·전제에 대한 의심·관점의 변화와 두 사람의 시각 차이를 중심으로 정리한다.',
      '줄거리나 저자의 주장, 개념 설명을 반복하지 않는다. 자료에 드러나지 않은 가치관이나 변화는 만들어내지 않는다. 이름을 확인할 수 있으면 이름으로 생각의 주체를 구분한다.',
      '기록에 명시된 내용만 근거로 삼고 사용자의 성격이나 정체성을 단정하지 마라.',
      '확신도, 점수, 분류명, 조언, 질문 목록을 출력하지 마라.',
      '현재 요약과 공존 가능한 새로운 관점은 즉시 자연스럽게 통합하고 decision을 update로 정한다.',
      '현재 요약으로는 더 이상 설명할 수 없을 만큼 중심 판단이나 기준이 달라졌을 때만 rewrite로 정한다.',
      '처음 생성할 때는 initialize, 의미 있는 새 내용이 없으면 unchanged로 정한다.',
      'summary는 한국어 2~3개 짧은 문단으로 쓰고, 두 사람의 공통점과 차이 또는 새롭게 드러난 관점을 자연스럽게 포함한다.',
      '사소한 문체 변화나 같은 내용의 반복을 큰 변화로 취급하지 마라.',
    ].join('\n'),
    input: JSON.stringify({
      members: memberNames,
      currentSummary: currentSummary || null,
      newRecords: records,
    }),
    text: {
      format: {
        type: 'json_schema',
        name: 'thought_flow_update',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            decision: { type: 'string', enum: ['initialize', 'update', 'rewrite', 'unchanged'] },
            summary: { type: 'string' },
          },
          required: ['decision', 'summary'],
        },
      },
    },
  });

  const parsed = JSON.parse(response.output_text) as {
    decision: 'initialize' | 'update' | 'rewrite' | 'unchanged';
    summary: string;
  };
  const summary = parsed.summary.trim();
  if (!summary && parsed.decision !== 'unchanged') throw new Error('생각의 흐름 결과가 비어 있습니다.');
  return { decision: parsed.decision, summary: summary || currentSummary };
}

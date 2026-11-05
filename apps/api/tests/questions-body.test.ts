import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { QuestionsService } from '../src/questions/questions.service';

const user = { id: 'u1', name: 'Developer', role: 'user', reputation: 0 };
const category = { id: 'c1', slug: 'programming', name: 'Programming' };
const code = '\n\tconst answer = 42;\n\n';
const blocks = [{ type: 'paragraph', text: 'A reproducible question with enough detail.' }, { type: 'code', code, language: 'typescript' }];
const text = `${blocks[0].text}\n\n${code}`;

function setup() {
  let savedQuestion: any;
  const savedAnswers: any[] = [];
  const notices: any[] = [];
  const question = { id: 'q1', title: 'How can I debug this example?', body: 'An existing plain-text post.', bodyBlocks: null, category, tags: [], author: user, anonymous: false, answers: savedAnswers, media: [], answerCount: 0, viewCount: 0, createdAt: new Date(), isLocked: false, isDeleted: false };
  const prisma = {
    category: { findUnique: async () => category },
    question: {
      create: async ({ data }: any) => { savedQuestion = { ...question, ...data, media: [] }; return savedQuestion; },
      findFirst: async () => savedQuestion || question,
      update: async () => question,
    },
    answer: {
      create: async ({ data }: any) => { const answer = { ...data, id: `a${savedAnswers.length + 1}`, author: user, score: 0, accepted: false, createdAt: new Date(), bodyBlocks: data.bodyBlocks ?? null }; savedAnswers.push(answer); return answer; },
      findFirst: async ({ where }: any) => savedAnswers.find(answer => answer.id === where.id),
      findUnique: async ({ where }: any) => savedAnswers.find(answer => answer.id === where.id),
    },
    $transaction: async (arg: any) => typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
  };
  const service = new QuestionsService(prisma as never, {} as never, { notify: async (notice: any) => { notices.push(notice); } } as never);
  return { service, savedAnswers, notices, question, getSaved: () => savedQuestion };
}

test('question creation stores blocks and derived search text together; detail returns them', async () => {
  const { service, getSaved } = setup();
  await service.create({ title: 'How can I debug this example?', body: 'ignore this stale copy', bodyBlocks: blocks, categorySlug: category.slug, jurisdiction: 'Global' }, user as never);
  const saved = getSaved();
  assert.equal(saved.body, text);
  assert.deepEqual(saved.bodyBlocks, blocks);
  const detail = await service.get('q1');
  assert.equal(detail.body, text);
  assert.deepEqual(detail.bodyBlocks, blocks);
  assert.equal(detail.viewCount, 1);
});

test('answers and nested replies return their blocks and retain notification behavior', async () => {
  const { service, savedAnswers, notices } = setup();
  const answer = await service.addAnswer('q1', { bodyBlocks: blocks }, user as never);
  assert.equal(answer.body, text);
  assert.deepEqual(answer.bodyBlocks, blocks);
  const reply = await service.addAnswer('q1', { parentId: answer.id, bodyBlocks: [{ type: 'code', code: '\tOK\n' }] }, user as never);
  assert.equal(reply.body, '\tOK\n');
  assert.equal(reply.parentId, answer.id);
  assert.deepEqual(reply.bodyBlocks, [{ type: 'code', code: '\tOK\n' }]);
  assert.equal(savedAnswers.length, 2);
  assert.deepEqual(notices.map(notice => notice.type), ['new_answer', 'new_reply']);
  const detail = await service.get('q1');
  assert.deepEqual(detail.answers.find(item => item.id === reply.id)?.bodyBlocks, reply.bodyBlocks);
});

test('legacy plain-text answers remain accepted and locked threads still reject posts', async () => {
  const { service, question } = setup();
  const answer = await service.addAnswer('q1', { body: '  This is a legacy plain-text answer.  ' }, user as never);
  assert.equal(answer.body, 'This is a legacy plain-text answer.');
  assert.equal(answer.bodyBlocks, null);
  question.isLocked = true;
  await assert.rejects(service.addAnswer('q1', { bodyBlocks: blocks }, user as never), /closed/);
});

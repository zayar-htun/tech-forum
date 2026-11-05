import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { validateSync } from 'class-validator';
import { preparePostBody, MAX_BODY_LENGTH, MAX_BODY_BLOCKS } from '../src/questions/post-body';
import { CreateAnswerDto, CreateQuestionDto } from '../src/questions/questions.dto';

test('ordered blocks derive searchable text and preserve exact code whitespace', () => {
  const code = '\n\tconst example = "<script>alert(1)</script>";\n\n  run();\n';
  const result = preparePostBody({ body: 'untrusted search text', bodyBlocks: [
    { type: 'paragraph', text: '  Here is a reproducible example.  ' },
    { type: 'code', code, language: 'typescript', filename: 'example.ts' },
    { type: 'paragraph', text: 'Expected output follows.' },
    { type: 'code', code: '{ "ok": true }', language: 'json' },
  ] }, 20);
  assert.equal(result.body, `Here is a reproducible example.\n\n${code}\n\nExpected output follows.\n\n{ "ok": true }`);
  assert.deepEqual(result.bodyBlocks?.[1], { type: 'code', code, language: 'typescript', filename: 'example.ts' });
  assert.equal(result.bodyBlocks?.length, 4);
});

test('plain-text clients and null blocks remain compatible', () => {
  assert.deepEqual(preparePostBody({ body: '  Older plain-text question.  ' }, 20), { body: 'Older plain-text question.' });
  assert.deepEqual(preparePostBody({ body: 'OK', bodyBlocks: null }, 2), { body: 'OK' });
});

test('code-only posts and extensible language names are supported', () => {
  const code = '  print("hello world")\n';
  const result = preparePostBody({ bodyBlocks: [{ type: 'code', code, language: 'new-language' }] }, 10);
  assert.equal(result.body, code);
  assert.deepEqual(result.bodyBlocks, [{ type: 'code', code, language: 'new-language' }]);
});

test('missing, empty or too short content is rejected for questions, answers and replies', () => {
  for (const min of [20, 10, 2]) {
    for (const input of [{}, { body: ' ' }, { body: 'x' }, { bodyBlocks: [] }, { bodyBlocks: [{ type: 'code', code: '  \n' }] }]) {
      assert.throws(() => preparePostBody(input, min));
    }
  }
});

test('malformed and unsupported block shapes are rejected', () => {
  for (const value of [null, [], 'text', 4, { type: 'html', code: 'anything' }, { type: 'paragraph', text: 7 },
    { type: 'code', code: 'hello', language: 4 }, { type: 'code', code: 'hello', filename: null },
    { type: 'paragraph', text: 'hello', html: '<img>' }, { type: 'code', code: 'hello', text: 'untrusted' },
    { type: 'code', code: 'hello', language: 'a'.repeat(81) }, { type: 'code', code: 'hello', filename: 'a'.repeat(201) }]) {
    assert.throws(() => preparePostBody({ bodyBlocks: [value] }, 2));
  }
  assert.throws(() => preparePostBody({ bodyBlocks: {} }, 2));
});

test('limits include generated separators, code whitespace and total block count', () => {
  assert.equal(preparePostBody({ body: 'x'.repeat(MAX_BODY_LENGTH) }, 2).body.length, MAX_BODY_LENGTH);
  assert.throws(() => preparePostBody({ body: 'x'.repeat(MAX_BODY_LENGTH + 1) }, 2));
  assert.throws(() => preparePostBody({ bodyBlocks: [{ type: 'code', code: 'x'.repeat(MAX_BODY_LENGTH) }, { type: 'paragraph', text: 'x' }] }, 2));
  assert.throws(() => preparePostBody({ bodyBlocks: Array.from({ length: MAX_BODY_BLOCKS + 1 }, () => ({ type: 'paragraph', text: 'OK' })) }, 2));
});

test('DTO whitelist accepts block-only requests, but rejects non-array blocks', () => {
  const answer = Object.assign(new CreateAnswerDto(), { bodyBlocks: [{ type: 'code', code: 'hello world' }] });
  assert.equal(validateSync(answer, { whitelist: true, forbidNonWhitelisted: true }).length, 0);
  const question = Object.assign(new CreateQuestionDto(), { title: 'How do I debug this?', jurisdiction: 'Global', categoryName: 'Programming', bodyBlocks: [{ type: 'paragraph', text: 'My reproducible example.' }] });
  assert.equal(validateSync(question, { whitelist: true, forbidNonWhitelisted: true }).length, 0);
  answer.bodyBlocks = 'invalid' as unknown as unknown[];
  assert.ok(validateSync(answer).length > 0);
});

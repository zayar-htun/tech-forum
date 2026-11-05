import { BadRequestException } from '@nestjs/common';

export const MAX_BODY_LENGTH = 50_000;
export const MAX_BODY_BLOCKS = 100;

export type BodyBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'code'; code: string; language?: string; filename?: string };

/** Structured blocks are authoritative; never trust a separate search-text copy. */
export function preparePostBody(input: { body?: string; bodyBlocks?: unknown }, minLength: number) {
  if (input.bodyBlocks == null) {
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    checkLength(body, minLength);
    return { body };
  }
  if (!Array.isArray(input.bodyBlocks) || !input.bodyBlocks.length || input.bodyBlocks.length > MAX_BODY_BLOCKS) {
    throw new BadRequestException(`Provide between 1 and ${MAX_BODY_BLOCKS} body blocks`);
  }
  let size = 0;
  const bodyBlocks: BodyBlock[] = input.bodyBlocks.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Each body block must be an object');
    }
    const block = value as Record<string, unknown>;
    const allowed = block.type === 'paragraph' ? ['type', 'text'] : ['type', 'code', 'language', 'filename'];
    if (Object.keys(block).some((key) => !allowed.includes(key))) {
      throw new BadRequestException('Unknown field in body block');
    }
    if (block.type !== 'paragraph' && block.type !== 'code') {
      throw new BadRequestException('Body blocks must be paragraphs or code');
    }
    const content = block.type === 'paragraph' ? block.text : block.code;
    if (typeof content !== 'string' || !content.trim()) {
      throw new BadRequestException('Body blocks cannot be empty');
    }
    size += content.length;
    if (size > MAX_BODY_LENGTH) throw new BadRequestException('Post body is too long');
    if (block.type === 'paragraph') return { type: 'paragraph', text: content.trim() };
    const code: BodyBlock = { type: 'code', code: content };
    for (const key of ['language', 'filename'] as const) {
      if (block[key] !== undefined) {
        if (typeof block[key] !== 'string' || block[key].length > (key === 'language' ? 80 : 200)) {
          throw new BadRequestException(`Invalid code block ${key}`);
        }
        code[key] = block[key].trim();
      }
    }
    return code;
  });
  const body = bodyBlocks.map((block) => block.type === 'paragraph' ? block.text : block.code).join('\n\n');
  checkLength(body, minLength);
  return { body, bodyBlocks };
}

function checkLength(body: string, minLength: number) {
  if (body.trim().length < minLength || body.length > MAX_BODY_LENGTH) {
    throw new BadRequestException(`Post body must contain ${minLength} to ${MAX_BODY_LENGTH} characters`);
  }
}

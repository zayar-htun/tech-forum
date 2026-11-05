import type { BodyBlock } from './types';

export const MAX_BODY_LENGTH = 50_000;
export const MAX_BODY_BLOCKS = 100;
export const newParagraph = (): BodyBlock => ({ type: 'paragraph', text: '' });
export const blocksText = (blocks: BodyBlock[]) => blocks.map((block) => block.type === 'paragraph' ? block.text.trim() : block.code).join('\n\n');

export function bodyPayload(blocks: BodyBlock[], minLength: number) {
  if (!blocks.length || blocks.some((block) => !(block.type === 'paragraph' ? block.text : block.code).trim())) {
    throw new Error('Write something in each block, or remove empty blocks.');
  }
  const length = blocksText(blocks).trim().length;
  if (length < minLength || blocksText(blocks).length > MAX_BODY_LENGTH) {
    throw new Error(`Your post needs ${minLength} to ${MAX_BODY_LENGTH.toLocaleString()} characters.`);
  }
  return { bodyBlocks: blocks };
}

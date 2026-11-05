'use client';

import { useId, useState } from 'react';
import type { BodyBlock } from '@/lib/types';
import { blocksText, MAX_BODY_BLOCKS, MAX_BODY_LENGTH, newParagraph } from '@/lib/post-body';
import { PostBody } from './PostBody';

const LANGUAGES = ['typescript', 'javascript', 'tsx', 'jsx', 'python', 'html', 'css', 'sql', 'bash', 'json', 'yaml', 'java', 'csharp', 'cpp', 'go', 'rust', 'php', 'ruby', 'text'];

export function BodyEditor({ value, onChange, label = 'Post body', placeholder = 'Explain the problem and what you have tried…', disabled = false }: {
  value: BodyBlock[];
  onChange: (blocks: BodyBlock[]) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [preview, setPreview] = useState(false);
  const text = blocksText(value);
  const overLimit = text.length > MAX_BODY_LENGTH;
  function update(index: number, block: BodyBlock) { onChange(value.map((old, i) => i === index ? block : old)); }
  function insert(type: BodyBlock['type'], after = value.length - 1) {
    const block: BodyBlock = type === 'paragraph' ? newParagraph() : { type: 'code', language: 'typescript', code: '' };
    onChange([...value.slice(0, after + 1), block, ...value.slice(after + 1)]);
  }
  function move(index: number, direction: number) {
    const next = [...value];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    onChange(next);
  }
  return (
    <fieldset className="body-editor" disabled={disabled}>
      <legend>{label}</legend>
      <div className="editor-toolbar">
        <div className="editor-tabs" role="group" aria-label="Editor mode">
          <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Write</button>
          <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
        </div>
        <span className={`editor-count ${overLimit ? 'is-over' : ''}`} aria-live="polite">{text.length.toLocaleString()} / 50,000</span>
      </div>
      {preview ? <div className="editor-preview"><PostBody body={text || 'Your preview will appear here.'} blocks={text.trim() ? value : null} /></div> : (
        <div className="editor-blocks">
          {value.map((block, index) => (
            <div className={`editor-block editor-${block.type}`} key={index}>
              <div className="editor-block-head">
                <span>{String(index + 1).padStart(2, '0')} <strong>{block.type === 'code' ? '</> Code' : '¶ Paragraph'}</strong></span>
                <div className="editor-block-actions">
                  <button type="button" onClick={() => move(index, -1)} disabled={!index} aria-label={`Move block ${index + 1} up`}>↑</button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === value.length - 1} aria-label={`Move block ${index + 1} down`}>↓</button>
                  <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} disabled={value.length === 1} aria-label={`Remove block ${index + 1}`}>Remove</button>
                </div>
              </div>
              {block.type === 'code' && <div className="editor-code-meta">
                <label>Language<input className="input" list={`${id}-languages`} value={block.language || ''} maxLength={80} placeholder="e.g. typescript" onChange={(event) => update(index, { ...block, language: event.target.value })} /></label>
                <label>Filename <span className="muted">(optional)</span><input className="input" value={block.filename || ''} maxLength={200} placeholder="e.g. app.ts" onChange={(event) => update(index, { ...block, filename: event.target.value })} /></label>
              </div>}
              <textarea
                className={`input ${block.type === 'code' ? 'code-input' : ''}`}
                aria-label={`${block.type === 'code' ? 'Code' : 'Paragraph'} block ${index + 1}`}
                aria-describedby={`${id}-hint`}
                value={block.type === 'code' ? block.code : block.text}
                rows={block.type === 'code' ? 7 : 4}
                placeholder={block.type === 'code' ? '// Paste your code here. Indentation is preserved.' : placeholder}
                spellCheck={block.type !== 'code'}
                autoCapitalize={block.type === 'code' ? 'off' : 'sentences'}
                maxLength={MAX_BODY_LENGTH}
                onChange={(event) => update(index, block.type === 'code' ? { ...block, code: event.target.value } : { ...block, text: event.target.value })}
                onKeyDown={(event) => {
                  if (block.type !== 'code' || event.key !== 'Tab' || event.shiftKey) return;
                  event.preventDefault();
                  const element = event.currentTarget;
                  const start = element.selectionStart;
                  update(index, { ...block, code: block.code.slice(0, start) + '  ' + block.code.slice(element.selectionEnd) });
                  requestAnimationFrame(() => { element.selectionStart = element.selectionEnd = start + 2; });
                }}
              />
              <div className="editor-insert">
                <button type="button" disabled={value.length >= MAX_BODY_BLOCKS} onClick={() => insert('paragraph', index)}>+ Paragraph</button>
                <button type="button" disabled={value.length >= MAX_BODY_BLOCKS} onClick={() => insert('code', index)}>+ Code block</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p id={`${id}-hint`} className={`editor-hint ${overLimit ? 'is-over' : ''}`}>{overLimit ? 'Your post is too long. Shorten it before posting.' : 'Mix paragraphs and code blocks. Use ↑ ↓ to reorder. In code: Tab indents, Shift+Tab leaves the field.'}</p>
      <datalist id={`${id}-languages`}>{LANGUAGES.map((language) => <option key={language} value={language} />)}</datalist>
    </fieldset>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import type { BodyBlock } from '@/lib/types';

function CodeBlock({ block }: { block: Extract<BodyBlock, { type: 'code' }> }) {
  const [status, setStatus] = useState('Copy');
  const codeRef = useRef<HTMLElement>(null);
  useEffect(() => {
    setStatus('Copy');
  }, [block.code]);
  useEffect(() => {
    if (status !== 'Copied!') return;
    const timer = setTimeout(() => setStatus('Copy'), 2000);
    return () => clearTimeout(timer);
  }, [status]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(block.code);
      setStatus('Copied!');
    } catch {
      if (codeRef.current) {
        const range = document.createRange();
        range.selectNodeContents(codeRef.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setStatus('Press Ctrl/Cmd+C');
    }
  }
  return (
    <figure className="code-block" dir="ltr">
      <figcaption className="code-caption">
        <span className="code-language">{block.language || 'plain text'}</span>
        {block.filename && <span className="code-filename">{block.filename}</span>}
        <button type="button" className="code-copy" onClick={copy} aria-label="Copy code to clipboard">
          <span aria-live="polite">{status}</span>
        </button>
      </figcaption>
      <pre tabIndex={0} aria-label={`${block.language || 'Plain text'} code${block.filename ? ` in ${block.filename}` : ''}`}><code ref={codeRef}>{block.code}</code></pre>
    </figure>
  );
}

export function PostBody({ body, blocks }: { body: string; blocks?: BodyBlock[] | null }) {
  return (
    <div className="post-body">
      {blocks?.length ? blocks.map((block, index) => block.type === 'code'
        ? <CodeBlock key={index} block={block} />
        : <p className="prose" key={index}>{block.text}</p>)
        : <p className="prose">{body}</p>}
    </div>
  );
}

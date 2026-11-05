import type { Metadata } from 'next';
import Link from 'next/link';
import { permanentRedirect } from 'next/navigation';
import { getCategories, listMetadata, ListSearch, loadQuestions, QuestionList } from '@/components/QuestionList';
import { topicPath } from '@/lib/urls';

type Search = ListSearch & { category?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  return listMetadata(null, await searchParams);
}

/** Home: hero + latest questions from every topic. */
export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;

  // Old topic links (/?category=property) → /topics/property, permanently
  if (search.category) {
    const rest = new URLSearchParams();
    if (search.q) rest.set('q', search.q);
    if (search.sort) rest.set('sort', search.sort);
    if (search.page) rest.set('page', search.page);
    permanentRedirect(`${topicPath(encodeURIComponent(search.category))}${rest.size ? `?${rest}` : ''}`);
  }

  const [questions, categories] = await Promise.all([loadQuestions(null, search), getCategories()]);
  const showHero = !search.q && (search.page ?? '1') === '1';

  return (
    <>
      {showHero && (
        <section className="hero">
          <div className="hero-content">
          <span className="hero-eyebrow"><span aria-hidden="true" /> A community for people who build</span>
          <h1>Better questions.<br /><span>Better code.</span></h1>
          <p className="hero-lead">
            Debug a tricky error, explore a new stack, or share a solution.
            Build your next breakthrough with the developer community.
          </p>
          <form className="askbox" action="/" role="search">
            <label htmlFor="hero-q" className="sr-only">
              Search questions
            </label>
            <input id="hero-q" name="q" type="search" placeholder="Search errors, frameworks, or a line of code…" autoComplete="off" />
            <button className="btn btn-primary" type="submit">
              Search answers
            </button>
          </form>
          <p className="askbox-alt">
            Stuck on something? <Link href="/ask">Ask the community ↗</Link>
          </p>
          </div>
          <div className="hero-terminal" aria-label="Community code example">
            <div className="terminal-bar"><span aria-hidden="true">● ● ●</span><span>community.ts</span><span>TS</span></div>
            <pre><code><span className="terminal-comment">{'// Great software starts with a question.\n\n'}</span><span className="terminal-purple">{'const '}</span>{'community = {\n  ask: '}<span className="terminal-green">{'"Show what you tried"'}</span>{',\n  share: '}<span className="terminal-green">{'"Make it reproducible"'}</span>{',\n  build: '}<span className="terminal-green">{'"Something better, together"'}</span>{'\n};\n\n'}<span className="terminal-comment">{'// Your next solution is one question away.'}</span></code></pre>
            <div className="terminal-footer"><span className="terminal-green">✓</span> Curiosity belongs here.<span className="terminal-cursor" aria-hidden="true">▌</span></div>
          </div>
        </section>
      )}
      <QuestionList questions={questions} categories={categories} active={null} search={search} />
    </>
  );
}

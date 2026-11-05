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
          <h1>Get a straight answer to your legal question.</h1>
          <p className="hero-lead">
            Ask about work, rent, family or business in the UAE. Lawyers and people who&apos;ve been through it answer
            for free, and you can post without your name.
          </p>
          <form className="askbox" action="/" role="search">
            <label htmlFor="hero-q" className="sr-only">
              Search questions
            </label>
            <input id="hero-q" name="q" type="search" placeholder="e.g. my landlord won't return my deposit" autoComplete="off" />
            <button className="btn btn-primary" type="submit">
              Search answers
            </button>
          </form>
          <p className="askbox-alt">
            Can&apos;t find your situation? <Link href="/ask">Ask a new question</Link>
          </p>
        </section>
      )}
      <QuestionList questions={questions} categories={categories} active={null} search={search} />
    </>
  );
}

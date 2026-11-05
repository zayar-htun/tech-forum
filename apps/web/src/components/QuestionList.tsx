import type { Metadata } from 'next';
import Link from 'next/link';
import { cache, Fragment } from 'react';
import { api } from '@/lib/api';
import { absUrl, clip, jsonLd, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from '@/lib/site';
import { Category, QuestionSummary } from '@/lib/types';
import { questionPath, topicPath } from '@/lib/urls';
import { QuestionRow } from './QuestionRow';
import { SponsoredAd } from './SponsoredAd';
import { ButtonLink, EmptyState } from './ui';

export const PAGE_SIZE = 20; // same as the API

export type ListSearch = { q?: string; sort?: string; page?: string };

const SORTS = [
  { key: 'newest', label: 'Newest' },
  { key: 'top', label: 'Most liked' },
  { key: 'unanswered', label: 'Unanswered' },
];

export const getCategories = cache(() => api<Category[]>('/categories'));
export const pageOf = (s: ListSearch) => Math.min(Math.max(Number.parseInt(s.page ?? '1', 10) || 1, 1), 1000);
const sortOf = (s: ListSearch) => (SORTS.some((x) => x.key === s.sort) ? s.sort! : 'newest');

/** Base path + only the filters that are set ("/topics/family?sort=top") */
function link(base: string, s: ListSearch) {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.sort && s.sort !== 'newest') p.set('sort', s.sort);
  if (s.page && s.page !== '1') p.set('page', s.page);
  return p.size ? `${base}?${p}` : base;
}

/**
 * Titles, descriptions and canonicals for the home page and topic pages.
 *   /  and  /topics/x   → indexed, each with its own title
 *   ?page=2             → indexed (own canonical), so Google reaches older questions
 *   ?q=… and ?sort=…    → not indexed (search results / re-ordered copies), links still followed
 */
export function listMetadata(active: Category | null, search: ListSearch): Metadata {
  const page = pageOf(search);
  const base = active ? topicPath(active.slug) : '/';
  const canonical = page > 1 ? `${base}?page=${page}` : base;
  const pageNote = page > 1 ? ` – page ${page}` : '';

  const title = search.q
    ? `Search: ${search.q} | ${SITE_NAME}`
    : active
      ? `${active.name} legal questions in the UAE${pageNote} | ${SITE_NAME}`
      : `${SITE_TITLE}${pageNote}`;
  const description = active
    ? clip(`${active.description} Ask your ${active.name.toLowerCase()} question and get free answers from verified UAE lawyers and the community.`)
    : SITE_DESCRIPTION;
  const noindex = !!search.q || sortOf(search) !== 'newest';

  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    openGraph: { type: 'website', url: canonical, title, description },
    twitter: { title, description },
    robots: noindex ? { index: false, follow: true } : undefined,
  };
}

/** Loads one page of questions (newest first unless sorted). */
export async function loadQuestions(active: Category | null, search: ListSearch) {
  const params = new URLSearchParams({ sort: sortOf(search) });
  if (active) params.set('category', active.slug);
  if (search.q) params.set('q', search.q);
  const page = pageOf(search);
  if (page > 1) params.set('page', String(page));
  return api<QuestionSummary[]>(`/questions?${params}`);
}

/** The list part of the home page and of every topic page. */
export function QuestionList({
  questions,
  categories,
  active,
  search,
}: {
  questions: QuestionSummary[];
  categories: Category[];
  active: Category | null;
  search: ListSearch;
}) {
  const page = pageOf(search);
  const sort = sortOf(search);
  const base = active ? topicPath(active.slug) : '/';
  const hasMore = questions.length === PAGE_SIZE;
  // the home page's <h1> is the hero; everywhere else the list title is the <h1>
  const Title = active || search.q || page > 1 ? 'h1' : 'h2';

  // Breadcrumb (topic pages) + the questions on this page, for Google
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      ...(active
        ? [
            {
              '@type': 'CollectionPage',
              name: `${active.name} legal questions in the UAE`,
              description: active.description,
              url: absUrl(topicPath(active.slug, page)),
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Questions', item: absUrl('/') },
                { '@type': 'ListItem', position: 2, name: active.name, item: absUrl(topicPath(active.slug)) },
              ],
            },
          ]
        : []),
      {
        '@type': 'ItemList',
        itemListElement: questions.map((q, i) => ({
          '@type': 'ListItem',
          position: (page - 1) * PAGE_SIZE + i + 1,
          url: absUrl(questionPath(q)),
          name: q.title,
        })),
      },
    ],
  };

  return (
    <>
      {questions.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(schema)} />}

      {categories.length > 0 && (
        <nav className="topics" aria-label="Topics">
          <Link href="/" className="topic" aria-current={!active ? 'page' : undefined}>
            All topics
          </Link>
          {categories.map((c) => (
            <Link key={c.slug} href={topicPath(c.slug)} className="topic" aria-current={active?.slug === c.slug ? 'page' : undefined}>
              {c.name} <span className="topic-count">{c.questionCount}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="home-grid">
        <section aria-labelledby="list-title">
          {active && page === 1 && !search.q && <p className="topic-intro">{active.description}</p>}
          <div className="list-head">
            <Title id="list-title" className="list-title">
              {search.q ? 'Search results' : active ? `${active.name} questions` : 'Latest questions'}
              {page > 1 && <span className="list-page"> · page {page}</span>}
            </Title>
            <nav className="sort" aria-label="Sort questions">
              {SORTS.map((s) => (
                <Link
                  key={s.key}
                  href={link(base, { q: search.q, sort: s.key })}
                  aria-current={sort === s.key ? 'page' : undefined}
                  rel={s.key === 'newest' ? undefined : 'nofollow'}
                >
                  {s.label}
                </Link>
              ))}
            </nav>
          </div>

          {search.q && (
            <p className="search-note">
              {questions.length} result{questions.length === 1 ? '' : 's'} for “{search.q}”.{' '}
              <Link href={link(base, { sort: search.sort })}>Clear search</Link>
            </p>
          )}

          <div className="qlist">
            {questions.length === 0 ? (
              <EmptyState title={search.q ? 'No questions match your search' : 'No questions here yet'}>
                <p>Ask yours. It only takes a minute, and you can stay anonymous.</p>
                <ButtonLink href="/ask">Ask a question</ButtonLink>
              </EmptyState>
            ) : (
              questions.map((q, i) => (
                <Fragment key={q.id}>
                  <QuestionRow q={q} />
                  {/* one sponsored ad after the 3rd question (or after the last, on short lists) */}
                  {i === Math.min(2, questions.length - 1) && !search.q && (
                    <SponsoredAd placement="question_list_inline" category={active?.slug} variant="row" />
                  )}
                </Fragment>
              ))
            )}
          </div>

          {(page > 1 || hasMore) && (
            <nav className="pager" aria-label="Pages">
              {page > 1 ? (
                <Link href={link(base, { q: search.q, sort: search.sort, page: String(page - 1) })} rel="prev">
                  ← Newer questions
                </Link>
              ) : (
                <span />
              )}
              {hasMore && (
                <Link href={link(base, { q: search.q, sort: search.sort, page: String(page + 1) })} rel="next">
                  Older questions →
                </Link>
              )}
            </nav>
          )}
        </section>

        <aside className="side">
          <div className="panel">
            <h2 className="panel-title">How it works</h2>
            <ol className="steps">
              <li>
                <span>
                  <strong>Ask your question</strong>
                  Describe what happened. Leave out names and ID numbers.
                </span>
              </li>
              <li>
                <span>
                  <strong>Get answers</strong>
                  Lawyers and the community reply. Verified lawyers are marked.
                </span>
              </li>
              <li>
                <span>
                  <strong>Pick the best answer</strong>
                  It helps the next person with the same problem.
                </span>
              </li>
            </ol>
          </div>
          <div className="panel panel-dark">
            <h2 className="panel-title">Your name stays private</h2>
            <p>Turn on “Post anonymously” and only your question is shown, never who asked it.</p>
            <ButtonLink href="/ask">Ask a question</ButtonLink>
          </div>
        </aside>
      </div>
    </>
  );
}

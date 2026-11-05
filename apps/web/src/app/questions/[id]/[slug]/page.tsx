import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { QuestionThread } from '@/components/QuestionThread';
import { api, ApiError } from '@/lib/api';
import { absUrl, clip, jsonLd, SITE_NAME } from '@/lib/site';
import { Answer, PublicUser, QuestionDetail } from '@/lib/types';
import { questionPath, slugify, topicPath } from '@/lib/urls';

type Props = { params: Promise<{ id: string; slug: string }> };

/** Loads the question once per request (shared by the metadata and the page). */
const load = cache(async (id: string) => {
  try {
    return await api<QuestionDetail>(`/questions/${id}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
});

/** Title, description, canonical link and social preview for this question. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const q = await load((await params).id);
  const path = questionPath(q);
  const answers = q.answers.filter((a) => a.parentId === null).length;
  const description = clip(
    answers > 0
      ? `${q.body} · ${answers} answer${answers === 1 ? '' : 's'}${q.hasLawyerAnswer ? ' incl. a verified lawyer' : ''} on ${SITE_NAME}.`
      : q.body,
  );

  return {
    title: q.title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'article',
      url: path,
      title: q.title,
      description,
      siteName: SITE_NAME,
      publishedTime: q.createdAt,
      section: q.category?.name,
      tags: [q.category?.name, q.jurisdiction].filter(Boolean) as string[],
      // the share image comes from opengraph-image.tsx (title, topic, answers)
    },
    twitter: { card: 'summary_large_image', title: q.title, description },
  };
}

const person = (u: PublicUser | null) =>
  u
    ? { '@type': 'Person', name: u.name, ...(u.role === 'lawyer' && u.verified ? { jobTitle: 'Verified lawyer' } : {}) }
    : { '@type': 'Person', name: 'Anonymous' };

/**
 * Structured data Google reads for forum questions (QAPage) and the
 * "Questions › Topic › Question" breadcrumb shown in search results.
 */
function schema(q: QuestionDetail) {
  const url = absUrl(questionPath(q));
  const top = q.answers.filter((a) => a.parentId === null && a.body.trim());
  const replies = (a: Answer) => q.answers.filter((r) => r.parentId === a.id && r.body.trim());
  const answer = (a: Answer) => ({
    '@type': 'Answer',
    text: a.body,
    dateCreated: a.createdAt,
    upvoteCount: a.score,
    url: `${url}#answer-${a.id}`,
    author: person(a.author),
    // direct replies, as comments on the answer
    ...(replies(a).length
      ? { comment: replies(a).map((r) => ({ '@type': 'Comment', text: r.body, dateCreated: r.createdAt, author: person(r.author) })) }
      : {}),
  });
  const accepted = top.find((a) => a.accepted);

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Questions', item: absUrl('/') },
        ...(q.category ? [{ '@type': 'ListItem', position: 2, name: q.category.name, item: absUrl(topicPath(q.category.slug)) }] : []),
        { '@type': 'ListItem', position: q.category ? 3 : 2, name: q.title, item: url },
      ],
    },
  ];

  // Google only accepts QAPage when there is at least one answer.
  if (top.length > 0) {
    const images = q.media.filter((m) => m.type === 'image').map((m) => m.url);
    graph.push({
      '@type': 'QAPage',
      url,
      inLanguage: 'en',
      mainEntity: {
        '@type': 'Question',
        name: q.title,
        text: q.body,
        answerCount: top.length,
        upvoteCount: q.score,
        dateCreated: q.createdAt,
        author: person(q.author),
        ...(images.length ? { image: images } : {}),
        ...(accepted ? { acceptedAnswer: answer(accepted) } : {}),
        suggestedAnswer: top.filter((a) => a !== accepted).map(answer),
      },
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** /questions/<id>/<title-words> */
export default async function QuestionPage({ params }: Props) {
  const { id, slug } = await params;
  const question = await load(id);
  // Wrong or old title words (e.g. the title was edited) → the one correct address
  if (decodeURIComponent(slug) !== slugify(question.title)) permanentRedirect(questionPath(question));

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(schema(question))} />
      <QuestionThread question={question} />
    </>
  );
}

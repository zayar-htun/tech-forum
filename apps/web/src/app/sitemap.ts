import type { MetadataRoute } from 'next';
import { api } from '@/lib/api';
import { absUrl } from '@/lib/site';
import { questionPath, topicPath } from '@/lib/urls';
import { Category, QuestionSummary } from '@/lib/types';

const PAGE_SIZE = 20; // questions per API page
const MAX_URLS = 50_000; // Google's limit for one sitemap file

/**
 * /sitemap.xml — every public page Google should know about:
 * the home page, each topic page and every question.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, questions] = await Promise.all([
    api<Category[]>('/categories').catch(() => [] as Category[]),
    allQuestions(),
  ]);

  return [
    { url: absUrl('/'), changeFrequency: 'hourly', priority: 1 },
    ...categories.map((c) => ({
      url: absUrl(topicPath(c.slug)),
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    ...questions.map((q) => ({
      url: absUrl(questionPath(q)),
      lastModified: new Date(q.createdAt),
      changeFrequency: q.answerCount > 0 ? ('weekly' as const) : ('daily' as const),
      priority: q.hasAcceptedAnswer || q.hasLawyerAnswer ? 0.7 : 0.6,
      images: q.media.filter((m) => m.type === 'image').map((m) => m.url),
    })),
  ];
}

/** Reads the newest-first list page by page (5 pages at a time) until it runs out. */
async function allQuestions() {
  const out: QuestionSummary[] = [];
  for (let page = 1; out.length < MAX_URLS; page += 5) {
    const batch = await Promise.all(
      [0, 1, 2, 3, 4].map((i) => api<QuestionSummary[]>(`/questions?sort=newest&page=${page + i}`).catch(() => [])),
    );
    for (const list of batch) out.push(...list);
    if (batch.some((list) => list.length < PAGE_SIZE) || page + 5 > 1000) break;
  }
  return out.slice(0, MAX_URLS);
}

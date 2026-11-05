// Every public URL is built here, so links, canonicals, sitemap and structured data always match.
//
//   /                                      home (latest questions)
//   /topics/property                       a topic
//   /topics/property?page=2                older questions in a topic
//   /questions/<id>/<words-from-the-title> a question (old /questions/<id> links redirect here)

/**
 * "Is my employer allowed to hold my passport?" → "is-my-employer-allowed-to-hold-my-passport"
 * Keeps Arabic and other letters; cuts at a word, max ~80 characters.
 */
export function slugify(text: string, max = 80): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // é → e
    .toLowerCase()
    .replace(/['’]/g, '') // don't → dont
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= max) return slug || 'question';
  const cut = slug.slice(0, max);
  return cut.slice(0, cut.lastIndexOf('-') > 30 ? cut.lastIndexOf('-') : max).replace(/-+$/, '');
}

export const questionPath = (q: { id: string; title: string }) => `/questions/${q.id}/${slugify(q.title)}`;

export const topicPath = (slug: string, page = 1) => `/topics/${slug}${page > 1 ? `?page=${page}` : ''}`;

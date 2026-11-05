import { notFound, permanentRedirect } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { QuestionDetail } from '@/lib/types';
import { questionPath } from '@/lib/urls';

/**
 * Old/short links (/questions/<id>, e.g. from emails and notifications)
 * → permanent redirect (308) to the full address with the title words.
 */
export default async function ShortQuestionLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let q: QuestionDetail;
  try {
    q = await api<QuestionDetail>(`/questions/${id}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
  permanentRedirect(questionPath(q));
}

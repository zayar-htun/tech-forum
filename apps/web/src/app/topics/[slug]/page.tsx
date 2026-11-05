import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCategories, listMetadata, ListSearch, loadQuestions, QuestionList } from '@/components/QuestionList';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<ListSearch> };

async function topic(slug: string) {
  const categories = await getCategories();
  const active = categories.find((c) => c.slug === decodeURIComponent(slug));
  if (!active) notFound(); // unknown topic → real 404
  return { categories, active };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { active } = await topic((await params).slug);
  return listMetadata(active, await searchParams);
}

/** /topics/property — every question in one topic, newest first. */
export default async function TopicPage({ params, searchParams }: Props) {
  const [{ categories, active }, search] = await Promise.all([topic((await params).slug), searchParams]);
  const questions = await loadQuestions(active, search);
  return <QuestionList questions={questions} categories={categories} active={active} search={search} />;
}

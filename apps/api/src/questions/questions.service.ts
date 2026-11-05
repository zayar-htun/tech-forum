import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { fileUrl } from '../storage/file-url';
import { ALLOWED_MEDIA, MAX_FILES_PER_POST } from '../storage/media-rules';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { authorSelect, isVerifiedLawyer, toPublicUser } from '../database/public-user';
import { User } from '../models';
import { CreateAnswerDto, CreateQuestionDto, ListQuestionsQuery, MediaRefDto } from './questions.dto';
import { preparePostBody } from './post-body';

const PAGE_SIZE = 20;
/** How deep replies can go (answer = level 1, reply to it = level 2, …). */
const MAX_DEPTH = 8;
/** Reputation points given to the author when their answer is marked best. */
const ACCEPT_POINTS = 15;

/** What we load for every question shown in a list. */
const summaryInclude = {
  category: { select: { slug: true, name: true } },
  tags: { select: { id: true, slug: true, name: true, nameAr: true }, orderBy: { name: 'asc' } },
  author: { select: authorSelect },
  // only the answers needed for the "Lawyer answered" / "accepted" flags
  answers: {
    where: { isDeleted: false },
    select: { accepted: true, author: { select: authorSelect } },
  },
  media: { select: { id: true, key: true, type: true, mimeType: true }, orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.QuestionInclude;

type QuestionWithSummary = Prisma.QuestionGetPayload<{ include: typeof summaryInclude }>;

@Injectable()
export class QuestionsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private notifications: NotificationsService,
  ) {}

  async list(query: ListQuestionsQuery) {
    const search = query.q?.trim();
    const where: Prisma.QuestionWhereInput = {
      isDeleted: false,
      ...(query.category && { category: { slug: query.category } }),
      ...(query.sort === 'unanswered' && { answerCount: 0 }),
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { body: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };
    const orderBy: Prisma.QuestionOrderByWithRelationInput[] =
      query.sort === 'top' ? [{ score: 'desc' }, { createdAt: 'desc' }] : [{ createdAt: 'desc' }];

    const page = query.page ?? 1;
    const questions = await this.prisma.question.findMany({
      where,
      orderBy,
      include: summaryInclude,
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    });
    return questions.map((q) => this.summary(q));
  }

  /**
   * Questions asked by one person (their profile page).
   * Anonymous questions are only listed for the author themselves.
   */
  async listByUser(userId: string, query: ListQuestionsQuery, viewer?: { id: string } | null) {
    const own = viewer?.id === userId;
    const where: Prisma.QuestionWhereInput = {
      isDeleted: false,
      authorId: userId,
      ...(!own && { anonymous: false }),
      ...(query.category && { category: { slug: query.category } }),
      ...(query.sort === 'unanswered' && { answerCount: 0 }),
    };
    const orderBy: Prisma.QuestionOrderByWithRelationInput[] =
      query.sort === 'top' ? [{ score: 'desc' }, { createdAt: 'desc' }] : [{ createdAt: 'desc' }];

    const page = query.page ?? 1;
    const questions = await this.prisma.question.findMany({
      where,
      orderBy,
      include: summaryInclude,
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    });
    return questions.map((q) => {
      const s = this.summary(q);
      // the author sees their own name on their anonymous posts
      return own && q.anonymous ? { ...s, author: toPublicUser(q.author) } : s;
    });
  }

  async get(id: string) {
    const q = await this.prisma.question.findFirst({
      where: { id, isDeleted: false },
      include: {
        ...summaryInclude,
        answers: { where: { isDeleted: false }, include: { author: { select: authorSelect } } },
      },
    });
    if (!q) throw new NotFoundException('Question not found');

    await this.prisma.question.update({ where: { id }, data: { viewCount: { increment: 1 } } });

    const answers = q.answers
      .map((a) => this.answerView(a))
      // accepted answer first, then verified lawyers, then highest score.
      // (The website builds the reply tree from parentId; replies keep this order too.)
      .sort(
        (a, b) =>
          Number(b.accepted) - Number(a.accepted) ||
          Number(!!b.author?.verified) - Number(!!a.author?.verified) ||
          b.score - a.score,
      );

    return { ...this.summary(q), body: q.body, bodyBlocks: q.bodyBlocks, viewCount: q.viewCount + 1, answers };
  }

  /** What the logged-in viewer has done in this thread. Kept separate so public data never reveals who voted. */
  async viewer(id: string, user: User) {
    const q = await this.findQuestion(id);
    const [questionVote, answerVotes] = await Promise.all([
      this.prisma.questionVote.findUnique({ where: { userId_questionId: { userId: user.id, questionId: id } } }),
      this.prisma.answerVote.findMany({ where: { userId: user.id, answer: { questionId: id } } }),
    ]);
    return {
      isAuthor: q.authorId === user.id,
      questionVote: questionVote?.value ?? 0,
      answerVotes: Object.fromEntries(answerVotes.map((v) => [v.answerId, v.value])),
    };
  }

  async create(dto: CreateQuestionDto, user: User) {
    const postBody = preparePostBody(dto, 20);
    const tags = new Map<string, string>();
    for (const value of dto.tags ?? []) {
      const name = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
      const slug = name.toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
      if (!slug || name.length > 50) throw new BadRequestException('Tags must contain letters or numbers and be at most 50 characters');
      if (!tags.has(slug)) tags.set(slug, name);
    }
    if (!!dto.categorySlug === !!dto.categoryName) {
      throw new BadRequestException('Choose exactly one category');
    }
    const categoryName = dto.categoryName?.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    const categorySlug = categoryName?.toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '');
    if (dto.categoryName && (!categorySlug || !categoryName || categoryName.length > 50)) {
      throw new BadRequestException('Category must contain letters or numbers and be at most 50 characters');
    }
    const existingCategory = dto.categorySlug
      ? await this.prisma.category.findUnique({ where: { slug: dto.categorySlug } })
      : null;
    if (dto.categorySlug && !existingCategory) throw new BadRequestException('Unknown category');
    const media = await this.checkMedia(dto.media ?? [], user);

    const q = await this.prisma.$transaction(async (tx) => {
      const category = existingCategory ?? await tx.category.upsert({
        where: { slug: categorySlug! },
        create: { slug: categorySlug!, name: categoryName!, description: '' },
        update: { slug: categorySlug! },
      });
      const tagIds: { id: string }[] = [];
      // Upserts reuse unique slugs; consistent ordering avoids conflicting tag creation order.
      for (const [slug, name] of [...tags].sort(([a], [b]) => a.localeCompare(b))) {
        const tag = await tx.tag.upsert({
          where: { slug },
          create: { slug, name },
          update: { slug },
          select: { id: true },
        });
        tagIds.push(tag);
      }
      return tx.question.create({
        data: {
          title: dto.title.trim(),
          ...postBody,
          jurisdiction: dto.jurisdiction.trim(),
          anonymous: dto.anonymous ?? false,
          categoryId: category.id,
          authorId: user.id,
          media: { create: media },
          tags: { connect: tagIds },
        },
        include: summaryInclude,
      });
    });
    return this.summary(q);
  }

  /** Post a top-level answer, or a reply when dto.parentId is set. */
  async addAnswer(questionId: string, dto: CreateAnswerDto, user: User) {
    const q = await this.findQuestion(questionId);
    if (q.isLocked) throw new ForbiddenException('This question is closed to new answers');

    const isReply = !!dto.parentId;
    const postBody = preparePostBody(dto, isReply ? 2 : 10);

    let parentAuthorId: string | null = null;
    if (isReply) {
      const parent = await this.findAnswer(dto.parentId!);
      parentAuthorId = parent.authorId;
      if (parent.questionId !== questionId) throw new BadRequestException('You can only reply inside the same question');
      if ((await this.depthOf(parent.id)) >= MAX_DEPTH) {
        throw new BadRequestException('This thread is too deep. Reply to an earlier comment instead.');
      }
    }

    const create = this.prisma.answer.create({
      data: { questionId, ...postBody, authorId: user.id, parentId: dto.parentId ?? null },
      include: { author: { select: authorSelect } },
    });
    // answerCount counts top-level answers only (shown in the question list)
    const [answer] = isReply
      ? [await create]
      : await this.prisma.$transaction([
          create,
          this.prisma.question.update({ where: { id: questionId }, data: { answerCount: { increment: 1 } } }),
        ]);

    // 🔔 tell the asker about a new answer, or the parent's author about a reply
    await this.notifications.notify(
      isReply
        ? { userId: parentAuthorId!, type: 'new_reply', actorId: user.id, questionId, answerId: answer.id }
        : { userId: q.authorId, type: 'new_answer', actorId: user.id, questionId, answerId: answer.id },
    );
    return this.answerView(answer);
  }

  async voteQuestion(id: string, value: 1 | -1 | 0, user: User) {
    const q = await this.findQuestion(id);
    if (q.authorId === user.id) throw new ForbiddenException('You cannot vote on your own question');

    const result = await this.prisma.$transaction(async (tx) => {
      const key = { userId_questionId: { userId: user.id, questionId: id } };
      const old = (await tx.questionVote.findUnique({ where: key }))?.value ?? 0;
      const delta = value - old;

      if (value === 0) await tx.questionVote.deleteMany({ where: { userId: user.id, questionId: id } });
      else await tx.questionVote.upsert({ where: key, create: { userId: user.id, questionId: id, value }, update: { value } });

      const updated = await tx.question.update({ where: { id }, data: { score: { increment: delta } } });
      await tx.user.update({ where: { id: q.authorId }, data: { reputation: { increment: delta } } });
      return { score: updated.score, myVote: value, newLike: value === 1 && old !== 1 };
    });
    if (result.newLike) {
      await this.notifications.notify({ userId: q.authorId, type: 'like', actorId: user.id, questionId: id });
    }
    return { score: result.score, myVote: result.myVote };
  }

  async voteAnswer(id: string, value: 1 | -1 | 0, user: User) {
    const a = await this.findAnswer(id);
    if (a.authorId === user.id) throw new ForbiddenException('You cannot vote on your own answer');

    const result = await this.prisma.$transaction(async (tx) => {
      const key = { userId_answerId: { userId: user.id, answerId: id } };
      const old = (await tx.answerVote.findUnique({ where: key }))?.value ?? 0;
      const delta = value - old;

      if (value === 0) await tx.answerVote.deleteMany({ where: { userId: user.id, answerId: id } });
      else await tx.answerVote.upsert({ where: key, create: { userId: user.id, answerId: id, value }, update: { value } });

      const updated = await tx.answer.update({ where: { id }, data: { score: { increment: delta } } });
      await tx.user.update({ where: { id: a.authorId }, data: { reputation: { increment: delta } } });
      return { score: updated.score, myVote: value, newLike: value === 1 && old !== 1 };
    });
    if (result.newLike) {
      await this.notifications.notify({ userId: a.authorId, type: 'like', actorId: user.id, questionId: a.questionId, answerId: id });
    }
    return { score: result.score, myVote: result.myVote };
  }

  /** Only the person who asked can mark (or unmark) the best answer. */
  async acceptAnswer(id: string, user: User) {
    const a = await this.findAnswer(id);
    const q = await this.findQuestion(a.questionId);
    if (q.authorId !== user.id) throw new ForbiddenException('Only the asker can accept an answer');
    if (a.parentId) throw new BadRequestException('Only a top-level answer can be the best answer');

    const result = await this.prisma.$transaction(async (tx) => {
      const previous = await tx.answer.findFirst({ where: { questionId: q.id, accepted: true } });
      if (previous) {
        await tx.answer.update({ where: { id: previous.id }, data: { accepted: false } });
        await tx.user.update({ where: { id: previous.authorId }, data: { reputation: { decrement: ACCEPT_POINTS } } });
      }
      // clicking the already-accepted answer just unmarks it
      if (previous?.id === id) return { id, accepted: false };

      await tx.answer.update({ where: { id }, data: { accepted: true } });
      await tx.user.update({ where: { id: a.authorId }, data: { reputation: { increment: ACCEPT_POINTS } } });
      return { id, accepted: true };
    });
    if (result.accepted) {
      await this.notifications.notify({ userId: a.authorId, type: 'best_answer', actorId: user.id, questionId: q.id, answerId: id });
    }
    return result;
  }

  // ---------- helpers ----------

  /**
   * Check files the user uploaded before attaching them:
   * the key must be theirs, unused, really uploaded, an allowed type and within the size limit.
   */
  private async checkMedia(refs: MediaRefDto[], user: User) {
    if (refs.length > MAX_FILES_PER_POST) throw new BadRequestException(`You can attach up to ${MAX_FILES_PER_POST} files`);
    const keys = refs.map((r) => r.key);
    if (new Set(keys).size !== keys.length) throw new BadRequestException('The same file was attached twice');
    if (keys.some((k) => !k.startsWith(`media/${user.id}/`))) throw new BadRequestException('You can only attach files you uploaded');
    if (keys.length && (await this.prisma.media.count({ where: { key: { in: keys } } }))) {
      throw new BadRequestException('One of these files is already attached to another post');
    }

    return Promise.all(
      keys.map(async (key, i) => {
        const file = await this.storage.inspect(key);
        if (!file) throw new BadRequestException('A file did not finish uploading. Remove it and try again.');
        const rule = ALLOWED_MEDIA[file.contentType];
        if (!rule) throw new BadRequestException('One of the files is not an allowed image or video type');
        if (file.size > rule.maxBytes) throw new BadRequestException('One of the files is too big');
        return {
          key,
          url: this.storage.publicUrl(key),
          type: rule.type,
          mimeType: file.contentType,
          size: file.size,
          uploaderId: user.id,
          sortOrder: i,
        };
      }),
    );
  }

  /** Level of an answer in its thread: top-level answer = 1. */
  private async depthOf(id: string) {
    let depth = 0;
    let current: string | null = id;
    while (current && depth <= MAX_DEPTH) {
      const row: { parentId: string | null } | null = await this.prisma.answer.findUnique({
        where: { id: current },
        select: { parentId: true },
      });
      current = row?.parentId ?? null;
      depth++;
    }
    return depth;
  }

  private answerView(a: {
    id: string;
    parentId: string | null;
    body: string;
    bodyBlocks: Prisma.JsonValue;
    score: number;
    accepted: boolean;
    createdAt: Date;
    author: Parameters<typeof toPublicUser>[0];
  }) {
    return {
      id: a.id,
      parentId: a.parentId,
      body: a.body,
      bodyBlocks: a.bodyBlocks,
      author: toPublicUser(a.author),
      score: a.score,
      accepted: a.accepted,
      createdAt: a.createdAt,
    };
  }

  private async findQuestion(id: string) {
    const q = await this.prisma.question.findFirst({ where: { id, isDeleted: false } });
    if (!q) throw new NotFoundException('Question not found');
    return q;
  }

  private async findAnswer(id: string) {
    const a = await this.prisma.answer.findFirst({ where: { id, isDeleted: false } });
    if (!a) throw new NotFoundException('Answer not found');
    return a;
  }

  private summary(q: QuestionWithSummary) {
    return {
      id: q.id,
      title: q.title,
      excerpt: q.body.length > 180 ? q.body.slice(0, 180) + '…' : q.body,
      category: q.category,
      tags: q.tags,
      jurisdiction: q.jurisdiction,
      // hide the author's identity on anonymous posts
      author: q.anonymous ? null : toPublicUser(q.author),
      anonymous: q.anonymous,
      score: q.score,
      answerCount: q.answerCount,
      hasLawyerAnswer: q.answers.some((a) => isVerifiedLawyer(a.author)),
      hasAcceptedAnswer: q.answers.some((a) => a.accepted),
      media: q.media.map(({ key, ...m }) => ({ ...m, url: fileUrl(key) })),
      createdAt: q.createdAt,
    };
  }
}

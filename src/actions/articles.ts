'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth/session';
import { articleSchema } from '@/lib/validation/article';
import { slugify } from '@/lib/slug';
import { readingTimeMinutes } from '@/lib/reading-time';
import { isLocale } from '@/i18n/locales';
import { articleModifiedAt } from '@/lib/site';
import articleAppendices from '../../prisma/content/seo-rev3/appendices.json';
import {
  additionalArticleCategories,
  editorialCategoryAssignments,
} from '@/content/additional-article-categories';

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/admin');
  }
  return user;
}

export type ArticleFormState = {
  status: 'idle' | 'error' | 'success';
  errorCode?: 'validation' | 'slug-taken' | 'generic' | 'translation-conflict' | 'not-found';
  fieldErrors?: Partial<Record<'title' | 'slug' | 'summary' | 'contentMd', string>>;
};

export type EditorialCategorySetupState = {
  status: 'idle' | 'success' | 'error';
  errorCode?: 'missing-articles' | 'generic';
  updatedArticles?: number;
};

export type SeoArticleAppendixState = {
  status: 'idle' | 'success' | 'error';
  errorCode?: 'missing-articles' | 'partial-articles' | 'generic';
  updatedArticles?: number;
  alreadyPresent?: number;
};

/** Apply the three planned SEO addenda to their existing Turkish articles. */
export async function applySeoArticleAppendices(
  _previousState: SeoArticleAppendixState,
  _formData: FormData,
): Promise<SeoArticleAppendixState> {
  await requireAdmin();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const targets = await tx.article.findMany({
        where: { locale: 'tr', slug: { in: articleAppendices.map((item) => item.slug) } },
        select: { id: true, slug: true, contentMd: true, publishedAt: true },
      });
      const targetBySlug = new Map(targets.map((article) => [article.slug, article]));
      if (articleAppendices.some((item) => !targetBySlug.has(item.slug))) {
        throw new Error('MISSING_APPENDIX_ARTICLES');
      }

      const pending: { id: string; contentMd: string; publishedAt: Date | null }[] = [];
      let alreadyPresent = 0;
      for (const appendix of articleAppendices) {
        const article = targetBySlug.get(appendix.slug);
        if (!article) throw new Error('MISSING_APPENDIX_ARTICLES');
        const normalizedAppendix = appendix.markdown.trim();
        if (article.contentMd.includes(normalizedAppendix)) {
          alreadyPresent += 1;
          continue;
        }
        if (article.contentMd.includes(appendix.heading)) {
          throw new Error('PARTIAL_APPENDIX_ARTICLE');
        }
        pending.push({
          id: article.id,
          contentMd: `${article.contentMd.trimEnd()}\n\n${normalizedAppendix}\n`,
          publishedAt: article.publishedAt,
        });
      }

      for (const article of pending) {
        const now = new Date();
        await tx.article.update({
          where: { id: article.id },
          data: {
            contentMd: article.contentMd,
            readMinutes: readingTimeMinutes(article.contentMd, 'tr'),
            updatedAt: articleModifiedAt(article.publishedAt, now),
          },
        });
      }
      return { updatedArticles: pending.length, alreadyPresent };
    });

    revalidatePath('/[locale]/admin/panel/makaleler', 'page');
    revalidatePath('/[locale]/makaleler/[slug]', 'page');
    revalidatePath('/[locale]/makaleler', 'page');
    revalidatePath('/sitemap.xml');
    return { status: 'success', ...result };
  } catch (error) {
    return {
      status: 'error',
      errorCode:
        error instanceof Error && error.message === 'MISSING_APPENDIX_ARTICLES'
          ? 'missing-articles'
          : error instanceof Error && error.message === 'PARTIAL_APPENDIX_ARTICLE'
            ? 'partial-articles'
            : 'generic',
    };
  }
}

/**
 * Adds the missing editorial categories and repairs the category links for
 * the three recently published SEO articles. This is intentionally separate
 * from the full seed so an admin can safely run it on the live database.
 */
export async function prepareEditorialCategories(
  _previousState: EditorialCategorySetupState,
  _formData: FormData,
): Promise<EditorialCategorySetupState> {
  await requireAdmin();

  try {
    const updatedArticles = await prisma.$transaction(async (tx) => {
      const articles = await tx.article.findMany({
        where: { locale: 'tr' },
        select: { id: true, slug: true, title: true },
      });
      const targetBySlug = new Map(articles.map((article) => [article.slug, article]));
      const coreAssignments = editorialCategoryAssignments.filter(
        (item) => item.categorySlug !== 'kentsel-donusum-hukuku',
      );
      const missing = coreAssignments.filter((item) => !targetBySlug.has(item.articleSlug));
      const urbanArticles = articles.filter((article) => {
        const title = article.title.toLocaleLowerCase('tr');
        return article.slug.includes('kentsel-donusum') || title.includes('kentsel dönüşüm');
      });
      if (missing.length > 0 || urbanArticles.length === 0) throw new Error('MISSING_EDITORIAL_ARTICLES');

      const assignments = [
        ...coreAssignments,
        ...urbanArticles.map((article) => ({
          articleSlug: article.slug,
          categorySlug: 'kentsel-donusum-hukuku',
        })),
      ];

      const categoryIds = new Map<string, string>();
      for (const category of additionalArticleCategories) {
        const record = await tx.category.upsert({
          where: { slug: category.slug },
          update: { position: category.position },
          create: { slug: category.slug, position: category.position },
          select: { id: true },
        });
        categoryIds.set(category.slug, record.id);

        for (const locale of ['tr', 'en', 'ar'] as const) {
          await tx.categoryTr.upsert({
            where: { categoryId_locale: { categoryId: record.id, locale } },
            update: { name: category.names[locale] },
            create: { categoryId: record.id, locale, name: category.names[locale] },
          });
        }
      }

      for (const assignment of assignments) {
        const article = targetBySlug.get(assignment.articleSlug);
        const categoryId = categoryIds.get(assignment.categorySlug);
        if (!article || !categoryId) throw new Error('EDITORIAL_CATEGORY_SETUP_INCOMPLETE');

        await tx.articleCategory.deleteMany({ where: { articleId: article.id } });
        await tx.articleCategory.create({ data: { articleId: article.id, categoryId } });
      }
      return assignments.length;
    });

    revalidatePath('/[locale]/admin/panel/makaleler', 'page');
    revalidatePath('/[locale]', 'page');
    revalidatePath('/[locale]/makaleler', 'page');
    revalidatePath('/[locale]/makaleler/[slug]', 'page');
    revalidatePath('/[locale]/calisma-alanlari/[slug]', 'page');
    revalidatePath('/[locale]/bolgeler/[slug]', 'page');
    revalidatePath('/sitemap.xml');

    return { status: 'success', updatedArticles };
  } catch (error) {
    return {
      status: 'error',
      errorCode:
        error instanceof Error && error.message === 'MISSING_EDITORIAL_ARTICLES'
          ? 'missing-articles'
          : 'generic',
    };
  }
}

function parseForm(formData: FormData) {
  return articleSchema.safeParse({
    locale: formData.get('locale'),
    title: formData.get('title'),
    slug: slugify(String(formData.get('slug') ?? '')),
    summary: formData.get('summary'),
    contentMd: formData.get('contentMd'),
    status: formData.get('status'),
    categoryIds: formData.getAll('categoryIds'),
    translationOfId: formData.get('translationOfId'),
  });
}

function fieldErrorsFrom(issues: { path: PropertyKey[]; message: string }[]): ArticleFormState['fieldErrors'] {
  const fieldErrors: ArticleFormState['fieldErrors'] = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (
      (key === 'title' || key === 'slug' || key === 'summary' || key === 'contentMd') &&
      !fieldErrors[key]
    ) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export async function createArticle(
  _prevState: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  await requireAdmin();

  const parsed = parseForm(formData);
  if (!parsed.success) {
    return { status: 'error', errorCode: 'validation', fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  }
  const data = parsed.data;
  const readMinutes = readingTimeMinutes(data.contentMd, isLocale(data.locale) ? data.locale : 'tr');

  // "Translation of" joins this article to an existing ArticleGroup instead
  // of starting a new one, so hreflang/`getArticleAlternates` can find it as
  // a sibling rendering of the same piece. Resolved here (not trusted from
  // the form) so a tampered groupId can't be posted directly.
  let groupId: string | undefined;
  if (data.translationOfId) {
    const target = await prisma.article.findUnique({
      where: { id: data.translationOfId },
      select: { groupId: true },
    });
    if (!target) {
      return { status: 'error', errorCode: 'generic' };
    }
    const conflict = await prisma.article.findFirst({
      where: { groupId: target.groupId, locale: data.locale },
      select: { id: true },
    });
    if (conflict) {
      return { status: 'error', errorCode: 'translation-conflict' };
    }
    groupId = target.groupId;
  }

  let articleId: string;
  try {
    const article = await prisma.article.create({
      data: {
        locale: data.locale,
        slug: data.slug,
        title: data.title,
        summary: data.summary,
        contentMd: data.contentMd,
        status: data.status,
        publishedAt: data.status === 'PUBLISHED' ? new Date() : null,
        readMinutes,
        group: groupId ? { connect: { id: groupId } } : { create: {} },
        categories: { create: data.categoryIds.map((categoryId) => ({ categoryId })) },
      },
    });
    articleId = article.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { status: 'error', errorCode: 'slug-taken', fieldErrors: { slug: 'slug_taken' } };
    }
    return { status: 'error', errorCode: 'generic' };
  }

  // `redirect()` throws internally to interrupt rendering - it must not sit
  // inside the try block above, or this would (incorrectly) report the
  // navigation itself as a failed save.
  revalidatePath('/[locale]/admin/panel/makaleler', 'page');
  redirect(`/admin/panel/makaleler/${articleId}`);
}

export async function updateArticle(
  id: string,
  _prevState: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  await requireAdmin();

  const parsed = parseForm(formData);
  if (!parsed.success) {
    return { status: 'error', errorCode: 'validation', fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  }
  const data = parsed.data;
  const readMinutes = readingTimeMinutes(data.contentMd, isLocale(data.locale) ? data.locale : 'tr');

  try {
    const existing = await prisma.article.findUnique({
      where: { id },
      select: { publishedAt: true, categories: { select: { categoryId: true } } },
    });
    if (!existing) return { status: 'error', errorCode: 'not-found' };

    const now = new Date();
    const publishedAt = data.status === 'PUBLISHED' && !existing.publishedAt ? now : existing.publishedAt;
    const currentCategoryIds = existing.categories.map(({ categoryId }) => categoryId).sort();
    const nextCategoryIds = [...data.categoryIds].sort();
    const categoriesChanged =
      currentCategoryIds.length !== nextCategoryIds.length ||
      currentCategoryIds.some((categoryId, index) => categoryId !== nextCategoryIds[index]);
    const articleData = {
      slug: data.slug,
      title: data.title,
      summary: data.summary,
      contentMd: data.contentMd,
      status: data.status,
      readMinutes,
      // A first publish stamps the date; re-saving an already-published
      // or still-draft article never moves it.
      publishedAt,
      updatedAt: articleModifiedAt(publishedAt ?? null, now),
    };

    if (categoriesChanged) {
      await prisma.$transaction(async (tx) => {
        await tx.article.update({ where: { id }, data: articleData });
        await tx.articleCategory.deleteMany({ where: { articleId: id } });
        if (nextCategoryIds.length > 0) {
          await tx.articleCategory.createMany({
            data: nextCategoryIds.map((categoryId) => ({ articleId: id, categoryId })),
          });
        }
      });
    } else {
      // Most edits only change text. Avoid rewriting join rows or opening a
      // multi-operation transaction when the selected categories are intact.
      await prisma.article.update({
        where: { id },
        data: articleData,
      });
    }

    revalidatePath('/[locale]/admin/panel/makaleler', 'page');
    revalidatePath('/[locale]/admin/panel/makaleler/[id]', 'page');
    revalidatePath('/[locale]/makaleler', 'page');
    revalidatePath('/[locale]/makaleler/[slug]', 'page');
    revalidatePath('/[locale]', 'page');
    revalidatePath('/sitemap.xml');
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { status: 'error', errorCode: 'slug-taken', fieldErrors: { slug: 'slug_taken' } };
    }
    console.error('[admin:updateArticle] update failed', {
      articleId: id,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      prismaCode: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    return { status: 'error', errorCode: 'generic' };
  }

  return { status: 'success' };
}

/**
 * Deletes the article and, if that was the only rendering left in its
 * group, the now-empty `ArticleGroup` too - otherwise every deletion of a
 * standalone (non-translated) article would leave an orphaned, invisible
 * group row behind forever. A group with other locales still in it
 * (created via "translation of", see `createArticle` above) is left intact.
 */
export async function deleteArticle(id: string): Promise<void> {
  await requireAdmin();

  const article = await prisma.article.findUnique({ where: { id }, select: { groupId: true } });
  if (!article) redirect('/admin/panel/makaleler');

  await prisma.article.delete({ where: { id } });

  const remaining = await prisma.article.count({ where: { groupId: article.groupId } });
  if (remaining === 0) {
    await prisma.articleGroup.delete({ where: { id: article.groupId } }).catch(() => undefined);
  }

  revalidatePath('/[locale]/admin/panel/makaleler', 'page');
  redirect('/admin/panel/makaleler');
}

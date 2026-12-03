import 'server-only';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { isLocale, type Locale } from '@/i18n/locales';
import { articleEditorial } from '@/content/article-editorial';

/**
 * Read model for published articles.
 *
 * Every query here filters on both `locale` and `status`, which is what the
 * `[locale, status]` index in the schema exists for. Drafts are never visible
 * to the public site - the admin reads through its own queries.
 */

export type ArticleCard = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  readMinutes: number;
  publishedAt: Date | null;
  coverImage: string | null;
  categories: { slug: string; name: string }[];
};

export type ArticleDetail = ArticleCard & {
  sourceTitle: string;
  contentMd: string;
  metaTitle: string | null;
  metaDescription: string | null;
  groupId: string;
  updatedAt: Date;
};

const cardSelect = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  readMinutes: true,
  publishedAt: true,
  coverImage: true,
  categories: {
    select: {
      category: {
        select: {
          slug: true,
          translations: { select: { name: true, locale: true } },
        },
      },
    },
  },
} as const;

const detailSelect = {
  ...cardSelect,
  contentMd: true,
  metaTitle: true,
  metaDescription: true,
  groupId: true,
  updatedAt: true,
} as const;

type RawCard = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  readMinutes: number;
  publishedAt: Date | null;
  coverImage: string | null;
  categories: {
    category: { slug: string; translations: { name: string; locale: string }[] };
  }[];
};

type RawDetail = RawCard & {
  contentMd: string;
  metaTitle: string | null;
  metaDescription: string | null;
  groupId: string;
  updatedAt: Date;
};

function toCard(row: RawCard, locale: Locale): ArticleCard {
  return {
    id: row.id,
    slug: row.slug,
    title: articleEditorial(locale, row.slug)?.title ?? row.title,
    summary: row.summary,
    readMinutes: row.readMinutes,
    publishedAt: row.publishedAt,
    coverImage: row.coverImage,
    categories: row.categories.map(({ category }) => ({
      slug: category.slug,
      // A category translation should always exist for a published locale, but
      // falling back to the slug is better than rendering "undefined".
      name: category.translations.find((tr) => tr.locale === locale)?.name ?? category.slug,
    })),
  };
}

// The Next.js Data Cache stores values as JSON. Restore Date instances after
// cache reads because public article views pass these values to Intl formatters.
function restoreCardDate(article: ArticleCard): ArticleCard {
  const publishedAt = article.publishedAt;
  return {
    ...article,
    publishedAt:
      publishedAt && !(publishedAt instanceof Date)
        ? new Date(publishedAt as unknown as string)
        : publishedAt,
  };
}

function restoreDetailDates(article: ArticleDetail): ArticleDetail {
  return {
    ...article,
    publishedAt: restoreCardDate(article).publishedAt,
    updatedAt:
      article.updatedAt instanceof Date
        ? article.updatedAt
        : new Date(article.updatedAt as unknown as string),
  };
}

const getLatestArticlesCached = unstable_cache(async (locale: Locale, take: number): Promise<ArticleCard[]> => {
  const rows = await prisma.article.findMany({
    where: { locale, status: 'PUBLISHED' },
    orderBy: { publishedAt: 'desc' },
    take,
    select: cardSelect,
  });

  return rows.map((row) => toCard(row, locale));
}, ['public-articles-latest-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getLatestArticles(locale: Locale, take = 3): Promise<ArticleCard[]> {
  return (await getLatestArticlesCached(locale, take)).map(restoreCardDate);
}

export type ArticlesQuery = {
  category?: string;
  page?: number;
  pageSize?: number;
  q?: string;
};

export type ArticlesResult = {
  items: ArticleCard[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

/** Paginated article list without a free-text query; cacheable by its finite filters. */
const getArticlesCached = unstable_cache(async (
  locale: Locale,
  category: string | undefined,
  page: number,
  pageSize: number,
): Promise<ArticlesResult> => {
  const where = {
    locale,
    status: 'PUBLISHED',
    ...(category ? { categories: { some: { category: { slug: category } } } } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: cardSelect,
    }),
    prisma.article.count({ where }),
  ]);

  return {
    items: rows.map((row) => toCard(row, locale)),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}, ['public-article-index-v1'], { revalidate: 120, tags: ['public-articles'] });

/** Paginated, optionally category- and keyword-filtered article list. */
export async function getArticles(locale: Locale, opts: ArticlesQuery = {}): Promise<ArticlesResult> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = opts.pageSize ?? 9;
  const q = opts.q?.trim();

  // Search terms are unbounded user input, so keep those requests uncached
  // instead of creating arbitrary persistent cache entries.
  if (!q) {
    const result = await getArticlesCached(locale, opts.category, page, pageSize);
    return { ...result, items: result.items.map(restoreCardDate) };
  }

  const where = {
    locale,
    status: 'PUBLISHED',
    ...(opts.category ? { categories: { some: { category: { slug: opts.category } } } } : {}),
    OR: [{ title: { contains: q } }, { summary: { contains: q } }],
  };
  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: cardSelect,
    }),
    prisma.article.count({ where }),
  ]);
  return {
    items: rows.map((row) => toCard(row, locale)),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

const getArticleBySlugCached = unstable_cache(async (locale: Locale, slug: string): Promise<ArticleDetail | null> => {
  const row: RawDetail | null = await prisma.article.findFirst({
    where: { locale, slug, status: 'PUBLISHED' },
    select: detailSelect,
  });
  if (!row) return null;

  return {
    ...toCard(row, locale),
    sourceTitle: row.title,
    contentMd: row.contentMd,
    metaTitle: articleEditorial(locale, row.slug)?.metaTitle ?? row.metaTitle,
    metaDescription: row.metaDescription,
    groupId: row.groupId,
    updatedAt: row.updatedAt,
  };
}, ['public-article-detail-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getArticleBySlug(locale: Locale, slug: string): Promise<ArticleDetail | null> {
  const article = await getArticleBySlugCached(locale, slug);
  return article ? restoreDetailDates(article) : null;
}

/** Slug per locale for the sibling renderings of the same article, for hreflang. */
const getArticleAlternatesCached = unstable_cache(async (groupId: string): Promise<Partial<Record<Locale, string>>> => {
  const rows = await prisma.article.findMany({
    where: { groupId, status: 'PUBLISHED' },
    select: { locale: true, slug: true },
  });

  const result: Partial<Record<Locale, string>> = {};
  for (const row of rows) {
    if (isLocale(row.locale)) result[row.locale] = row.slug;
  }
  return result;
}, ['public-article-alternates-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getArticleAlternates(groupId: string): Promise<Partial<Record<Locale, string>>> {
  return getArticleAlternatesCached(groupId);
}

const getArticlesByCategoryCached = unstable_cache(async (
  locale: Locale,
  categorySlug: string,
  take: number,
): Promise<ArticleCard[]> => {
  const rows = await prisma.article.findMany({
    where: { locale, status: 'PUBLISHED', categories: { some: { category: { slug: categorySlug } } } },
    orderBy: { publishedAt: 'desc' },
    take,
    select: cardSelect,
  });
  return rows.map((row) => toCard(row, locale));
}, ['public-articles-by-category-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getArticlesByCategory(
  locale: Locale,
  categorySlug: string,
  take = 3,
): Promise<ArticleCard[]> {
  return (await getArticlesByCategoryCached(locale, categorySlug, take)).map(restoreCardDate);
}

export type RegionArticle = ArticleCard & { referenceSlug?: string };

/** Only published translations of the curated articles are linked; no guessed EN/AR slugs. */
const getRegionArticlesCached = unstable_cache(async (
  locale: Locale,
  preferredSlugs: string[],
  take: number,
): Promise<RegionArticle[]> => {
  const originals = await prisma.article.findMany({
    where: { locale: 'tr', status: 'PUBLISHED', slug: { in: [...preferredSlugs] } },
    select: { groupId: true, slug: true },
  });
  if (!originals.length) return [];
  const rows = await prisma.article.findMany({
    where: { locale, status: 'PUBLISHED', groupId: { in: originals.map((article) => article.groupId) } },
    select: { ...cardSelect, groupId: true },
  });
  return rows.map((row) => ({ ...toCard(row, locale), referenceSlug: originals.find((article) => article.groupId === row.groupId)?.slug }))
    .sort((a, b) => preferredSlugs.indexOf(a.referenceSlug ?? '') - preferredSlugs.indexOf(b.referenceSlug ?? ''))
    .slice(0, take);
}, ['public-region-articles-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getRegionArticles(locale: Locale, preferredSlugs: readonly string[], take = 5): Promise<RegionArticle[]> {
  return (await getRegionArticlesCached(locale, [...preferredSlugs], take)).map(restoreCardDate);
}

/** Other published articles sharing at least one category, for "related articles". */
const getRelatedArticlesCached = unstable_cache(async (
  locale: Locale,
  categorySlugs: string[],
  excludeId: string,
  take: number,
): Promise<ArticleCard[]> => {
  if (categorySlugs.length === 0) return [];

  const rows = await prisma.article.findMany({
    where: {
      locale,
      status: 'PUBLISHED',
      id: { not: excludeId },
      categories: { some: { category: { slug: { in: categorySlugs } } } },
    },
    orderBy: { publishedAt: 'desc' },
    take,
    select: cardSelect,
  });
  return rows.map((row) => toCard(row, locale));
}, ['public-related-articles-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getRelatedArticles(
  locale: Locale,
  categorySlugs: string[],
  excludeId: string,
  take = 3,
): Promise<ArticleCard[]> {
  if (categorySlugs.length === 0) return [];
  return (await getRelatedArticlesCached(locale, categorySlugs, excludeId, take)).map(restoreCardDate);
}

export type CategoryOption = { slug: string; name: string };

const getCategoriesCached = unstable_cache(async (locale: Locale): Promise<CategoryOption[]> => {
  const rows = await prisma.category.findMany({
    orderBy: { position: 'asc' },
    select: { slug: true, translations: { select: { locale: true, name: true } } },
  });

  return rows.map((row) => ({
    slug: row.slug,
    name: row.translations.find((tr) => tr.locale === locale)?.name ?? row.slug,
  }));
}, ['public-article-categories-v1'], { revalidate: 120, tags: ['public-articles'] });

export async function getCategories(locale: Locale): Promise<CategoryOption[]> {
  return getCategoriesCached(locale);
}

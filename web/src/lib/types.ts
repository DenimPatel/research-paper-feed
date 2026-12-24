export interface Paper {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  abstractTruncated: boolean;
  published: string;
  updated: string;
  categories: string[];
  /**
   * The last three read `getattr(result, …, None)` in `record_from_result`
   * (`scripts/build_index.py:118-120`), so arXiv omitting one of them reaches
   * the wire as JSON `null` rather than a missing key. `arxiv` 4.x types
   * `Result.pdf_url` and `Result.entry_id` as `str | None` and
   * `Result.primary_category` as `str | None`, and nothing on the TS side ever
   * normalises them to a string, so `null` is declared here rather than
   * asserted away. A runtime guard and this type are separate tools: the guards
   * in `collections.ts` and `PaperCard`'s `safeHref` still have to do their work
   * because a shard is a bare cast and an import is a file read off disk.
   */
  primaryCategory: string | null;
  absUrl: string | null;
  pdfUrl: string | null;
}

/**
 * Keys inherited from `Object.prototype`. An untrusted `id` matching one of
 * these resolves through the prototype chain instead of being an own snapshot,
 * so it must never be stored or resolved as a paper.
 */
export const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * The record gate for untrusted papers, shared by the collections import path
 * (`collections.ts`) and shard loading (`paperIndex.ts`). `PaperCard`
 * dereferences every one of these fields without a guard, and the whole-app
 * error boundary in `main.tsx` would blank the entire app rather than degrade
 * a single card, so a snapshot missing one must be dropped here instead of
 * reaching the renderer. `build_index.py` emits all eleven keys on every
 * record, so the strict checks below reject malformed records only.
 * `absUrl`/`pdfUrl` stay out of it on purpose: the producer emits `null` for
 * those, and `hasSafeUrls` is the guard for them.
 */
export function isPaper(value: unknown): value is Paper {
  if (!value || typeof value !== "object") {
    return false;
  }
  const paper = value as Partial<Paper>;
  return (
    typeof paper.id === "string" &&
    !PROTOTYPE_KEYS.has(paper.id) &&
    typeof paper.title === "string" &&
    Array.isArray(paper.authors) &&
    typeof paper.abstract === "string" &&
    Array.isArray(paper.categories) &&
    paper.categories.every((category) => typeof category === "string") &&
    // `record_from_result` reads this with `getattr(result, …, None)`, so an
    // explicit `null` is a real producer record, not a malformed one — and
    // rejecting it here would drop a paper the index actually published. The
    // key must still be *present*: `undefined` (absent) stays rejected, because
    // that is the field-missing case this gate exists for. A null is safe to
    // keep because every read of it is now null-aware. The parentheses matter:
    // `&&` binds tighter than `||`, so an ungrouped disjunction here would
    // silently turn every check above it into an alternative rather than a
    // requirement.
    (typeof paper.primaryCategory === "string" ||
      paper.primaryCategory === null) &&
    typeof paper.published === "string"
  );
}

export interface ShardManifestEntry {
  week: string;
  from: string;
  to: string;
  count: number;
  file: string;
}

export interface IndexManifest {
  generatedAt: string;
  retentionDays: number;
  categories: string[];
  shards: ShardManifestEntry[];
  totalPapers: number;
  /**
   * Categories whose query did not complete, so the index has no papers for
   * them at all. They are deliberately *not* in `categories`: that list drives
   * the filter chips, and a chip for an absent category leads the reader to an
   * empty feed that reads as their own filter being wrong. Named here so the
   * site can say what is missing instead.
   */
  failedCategories?: string[];
  /**
   * Categories that used up their per-category result allowance, so older
   * papers inside the retention window may be missing. They *are* in
   * `categories` — they have papers — but they are not complete.
   */
  truncatedCategories?: string[];
}

export interface ShardFile {
  week: string;
  from: string;
  to: string;
  papers: Paper[];
}

export type RecencyDays = 7 | 30 | 60;

export type SortMode = "newest" | "relevance";

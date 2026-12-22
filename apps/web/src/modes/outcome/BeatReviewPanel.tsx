import { REVIEW_CATEGORIES, type BeatReview, type ReviewCategory } from "@beatroom/shared";
import { cx } from "../../components/ui/cx";

const LABELS: Record<ReviewCategory, string> = {
  groove: "Groove",
  variety: "Variety",
  melody: "Melody",
  energy: "Energy",
};
const PADS = [1, 2, 3, 4, 5] as const;

/**
 * The beat review (#141, plan §2.5, §7): the server's words and ratings, rendered as sent.
 * Feedback only, so it is its own panel and never sits with scores or votes. Energy is a
 * level rather than a grade, so its pads have their own color.
 */
export function BeatReviewPanel({ review }: { review: BeatReview }) {
  return (
    <section
      aria-labelledby="beat-review-title"
      className="flex min-w-0 flex-col gap-4 rounded-panel bg-surface-900 p-4 shadow-panel md:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="beat-review-title" className="text-sm font-semibold text-ink-muted">
          Beat review
        </h3>
        <p className="text-xs text-ink-subtle">Just feedback. It never changes a score.</p>
      </div>
      <p className="max-w-prose text-lg text-pretty">{review.text}</p>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {REVIEW_CATEGORIES.map((category) => {
          const { value, reason } = review.ratings[category];
          return (
            <div key={category} className="flex min-w-0 flex-col gap-2">
              <dt className="text-sm font-medium">{LABELS[category]}</dt>
              <dd className="flex flex-col gap-2">
                <span className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex gap-1">
                    {PADS.map((pad) => (
                      <span
                        key={pad}
                        className={cx(
                          "h-2 w-5 rounded-[2px]",
                          pad > value
                            ? "bg-surface-600"
                            : category === "energy"
                              ? "bg-terra"
                              : "bg-brass",
                        )}
                      />
                    ))}
                  </span>
                  <span className="font-mono text-xs text-ink-muted">{value} of 5</span>
                </span>
                <span className="text-sm text-ink-subtle">{reason}</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

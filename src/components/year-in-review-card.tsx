/**
 * The invitation to open a year's review (a static page in public/<year>/report),
 * shown on the year's report page. Its picture is the review's own share image.
 */
export const YEAR_IN_REVIEW: Record<string, { stats: [string, string][] }> = {
  "2026": {
    stats: [
      ["2,251", "room-hours booked"],
      ["65", "paying organisations"],
      ["19", "renting in several months"],
    ],
  },
};

export function YearInReviewCard({ year }: { year: string }) {
  const review = YEAR_IN_REVIEW[year];
  if (!review) return null;
  const href = `/${year}/report`;
  return (
    // A plain link: the review is a static page, not a route of the app.
    <a
      href={href}
      className="group grid overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition hover:border-primary hover:shadow-md md:grid-cols-[1.1fr_1fr]"
    >
      {/* On the review's own background, so the picture blends in when the text is taller. */}
      <div className="flex items-center overflow-hidden bg-[#faf4ef]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`${href}/og.png`}
          alt={`The ${year} year in review: “A year in common”, with photos of the Commons Hub`}
          width={1200}
          height={630}
          className="aspect-[1200/630] w-full transition duration-300 group-hover:scale-[1.02]"
        />
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-3 p-6 sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">
          {year} in review
        </p>
        <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-foreground">
          A year in common
        </h2>
        <p className="text-muted-foreground">
          The year in photos, rooms, communities and money, compared with the
          year before.
        </p>
        <ul className="mt-1 grid grid-cols-3 gap-3">
          {review.stats.map(([big, small]) => (
            <li key={small} className="min-w-0">
              <span className="block text-2xl font-bold text-foreground">
                {big}
              </span>
              <span className="block text-xs text-muted-foreground">
                {small}
              </span>
            </li>
          ))}
        </ul>
        <span className="mt-2 inline-flex h-11 w-fit items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground">
          Open the year in review →
        </span>
      </div>
    </a>
  );
}

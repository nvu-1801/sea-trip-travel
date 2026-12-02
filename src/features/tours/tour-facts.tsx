import type { Tour } from "@/domain/tour";
import { format, getMessages } from "@/i18n/server";
import type { Locale } from "@/i18n/config";
import {
  formatDuration,
  formatPriceFrom,
  formatMoney,
  hasPublishedPrice,
} from "@/lib/format";
import { pricePairDiscount, tourPrice } from "@/lib/tour-price";
import { SectionHeading } from "@/components/ui/layout";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import {
  CheckIcon,
  CloseIcon,
  ClockIcon,
  InfoIcon,
  MapPinIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/**
 * The headline facts strip.
 *
 * This is a FULL-WIDTH, three-up strip (grid-cols-3 from `sm` up). Do not drop
 * it into a narrow grid column — at ~200px per cell the values wrap to pieces.
 */
export function TourKeyFacts({ tour, locale }: { tour: Tour; locale: Locale }) {
  const m = getMessages(locale);
  const facts = [
    {
      icon: ClockIcon,
      label: m.common.duration,
      value: formatDuration(tour.duration, locale),
    },
    {
      icon: MapPinIcon,
      label: m.common.destinationsCount,
      value:
        tour.destinationIds.length > 0
          ? format(m.tour.destinationsCountValue, {
              count: tour.destinationIds.length,
            })
          : m.common.updating,
    },
    {
      icon: UsersIcon,
      label: m.common.departure,
      value: tour.departurePoints.join(", ") || m.common.departureFallback,
    },
  ];

  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {facts.map((fact) => (
        <div
          key={fact.label}
          className="flex items-start gap-3 rounded-xl border border-border bg-surface-muted px-4 py-3.5"
        >
          <fact.icon className="mt-0.5 h-4.5 w-4.5 shrink-0 text-primary-strong" />
          <div className="min-w-0">
            <dt className="text-[0.6875rem] font-bold uppercase tracking-wider text-foreground-subtle">
              {fact.label}
            </dt>
            <dd className="text-sm font-semibold text-foreground">
              {fact.value}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/** Price + booking-condition block. */
export function TourPriceBlock({
  tour,
  locale,
}: {
  tour: Tour;
  locale: Locale;
}) {
  const m = getMessages(locale);
  const hasPrice = hasPublishedPrice(tour.priceFrom);
  const discount = tourPrice(tour);
  const hasDiscount = Boolean(discount && discount.percent && discount.original);

  return (
    <div className="tour-card-accent rounded-2xl border border-border bg-surface p-5 shadow-soft">
      <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-foreground-subtle">
        {hasPrice ? m.common.priceLabelFrom : m.common.priceLabelContact}
      </p>
      {hasDiscount ? (
        <div className="tour-price-discount">
          <span
            className="tour-price-discount-badge"
            aria-label={format(m.common.discountAria, {
              percent: discount!.percent!,
            })}
          >
            {format(m.common.discountBadge, {
              percent: discount!.percent!,
            })}
          </span>
          <span
            className="tour-price-original"
            aria-label={`${m.common.originalPrice}: ${formatMoney(
              { amount: discount!.original!, currency: "VND" },
              locale,
            )}`}
          >
            {formatMoney(
              { amount: discount!.original!, currency: "VND" },
              locale,
            )}
          </span>
        </div>
      ) : null}
      <p
        className={cn(
          "mt-1 font-extrabold text-foreground",
          hasPrice ? "text-display-sm" : "text-xl text-primary-strong",
        )}
      >
        {formatPriceFrom(tour.priceFrom, locale)}
      </p>
      <RichTextContent
        as="p"
        className="mt-2 text-xs leading-relaxed text-foreground-muted"
        text={
          tour.priceNote ??
          (hasPrice ? m.common.priceNoteKnown : m.common.priceNoteUnknown)
        }
      />
      <p className="mt-3 flex items-start gap-1.5 text-xs text-foreground-subtle">
        <InfoIcon className="mt-px h-3.5 w-3.5 shrink-0" />
        {m.common.noOnlineBooking}
      </p>
      {hasPrice && tour.pricingOptions.length > 0 ? (
        <a
          href="#bang-gia"
          className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-primary-strong underline underline-offset-4"
        >
          {m.tour.packages.title}
        </a>
      ) : null}
    </div>
  );
}

/** A responsive comparison; no checkout or inferred package entitlements. */
export function TourPackages({ tour, locale }: { tour: Tour; locale: Locale }) {
  // "Liên hệ tư vấn" hides the table but keeps the packages in the record, so
  // switching back to a published price never loses pricing data.
  if (!hasPublishedPrice(tour.priceFrom) || tour.pricingOptions.length === 0)
    return null;
  const isKyCo = tour.slug === "quy-nhon-ky-co-eo-gio-1-ngay";
  const packageLabel = (label: string) => {
    if (!isKyCo) return label;
    const group = /^đi riêng (2\s*-\s*3|4\s*-\s*6|7\s*-\s*10) khách$/i.exec(label.trim());
    if (group) {
      const range = group[1].replace(/\s*-\s*/, "–");
      return locale === "en" ? `Private tour for ${range} guests` : `Đi riêng ${range} khách`;
    }
    return locale === "en" && label.trim() === "Từ 11 khách trở lên"
      ? "Groups of 11 or more"
      : label;
  };
  const m = getMessages(locale).tour.packages;
  const common = getMessages(locale).common;
  const money = (amount: number) =>
    formatMoney({ amount, currency: "VND" }, locale);
  return (
    <section
      id="bang-gia"
      aria-labelledby="packages-title"
      className="scroll-mt-28 rounded-3xl border border-border bg-surface p-5 shadow-soft sm:p-8"
    >
      <SectionHeading
        title={<span id="packages-title">{m.title}</span>}
        description={isKyCo ? m.groupDescription : m.description}
        as="h2"
      />
      <div className="mt-6 overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="bg-surface-muted text-foreground-muted">
            <tr>
              <th scope="col" className="p-3 sm:p-4">
                {m.accommodation}
              </th>
              <th scope="col" className="p-3 sm:p-4">
                {m.adult}
              </th>
              <th scope="col" className="p-3 sm:p-4">
                {m.child}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {tour.pricingOptions.map((option) => {
              const adult = pricePairDiscount(
                option.adultPrice,
                option.originalAdultPrice,
              );
              const child = pricePairDiscount(
                option.childPrice,
                option.originalChildPrice,
              );
              return (
                <tr key={option.id} className="even:bg-surface-muted/40">
                  <th scope="row" className="p-3 font-semibold sm:p-4">
                    {packageLabel(option.label)}
                  </th>
                  <td className="whitespace-nowrap p-3 font-bold tabular-nums text-primary-strong sm:p-4">
                    <span className="tour-package-price">
                      {adult.percent ? (
                        <span
                          className="tour-package-original"
                          aria-label={`${common.originalPrice}: ${money(adult.original!)}`}
                        >
                          {money(adult.original!)}
                        </span>
                      ) : null}
                      <strong>{money(option.adultPrice)}</strong>
                      {adult.percent ? (
                        <span
                          className="tour-package-badge"
                          aria-label={format(common.discountAria, {
                            percent: adult.percent,
                          })}
                        >
                          {format(common.discountBadge, {
                            percent: adult.percent,
                          })}
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="whitespace-nowrap p-3 tabular-nums sm:p-4">
                    <span className="tour-package-price">
                      {child.percent ? (
                        <span
                          className="tour-package-original"
                          aria-label={`${common.originalPrice}: ${money(child.original!)}`}
                        >
                          {money(child.original!)}
                        </span>
                      ) : null}
                      <strong>{money(option.childPrice)}</strong>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <RichTextContent
        as="p"
        className="mt-4 text-sm leading-relaxed text-foreground-muted"
        text={tour.priceNote ?? ""}
      />
    </section>
  );
}

/** Included / excluded services. */
export function TourServices({ tour, locale }: { tour: Tour; locale: Locale }) {
  const m = getMessages(locale);
  if (tour.included.length === 0 && tour.excluded.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {tour.included.length > 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success-soft">
              <CheckIcon className="h-3.5 w-3.5 text-success" />
            </span>
            {m.tour.includedTitle}
          </h3>
          <ul className="mt-4 flex flex-col gap-2.5">
            {tour.included.map((item) => (
              <li
                key={item}
                className="flex gap-2.5 text-[0.9375rem] leading-relaxed text-foreground-muted"
              >
                <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-success" />
                <RichTextContent as="div" text={item} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {tour.excluded.length > 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-sunken">
              <CloseIcon className="h-3.5 w-3.5 text-foreground-subtle" />
            </span>
            {m.tour.excludedTitle}
          </h3>
          <ul className="mt-4 flex flex-col gap-2.5">
            {tour.excluded.map((item) => (
              <li
                key={item}
                className="flex gap-2.5 text-[0.9375rem] leading-relaxed text-foreground-muted"
              >
                <CloseIcon className="mt-1 h-4 w-4 shrink-0 text-foreground-subtle" />
                <RichTextContent as="div" text={item} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {tour.gifts.length > 0 ? (
        <div className="rounded-2xl border border-border bg-primary-soft p-5 md:col-span-2">
          <h3 className="text-base font-bold text-foreground">
            {m.tour.packages.gift}
          </h3>
          <ul className="mt-3 grid gap-3 text-sm leading-relaxed sm:grid-cols-2">
            {tour.gifts.map((gift) => (
              <li key={gift} className="flex gap-2">
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary-strong" />
                <RichTextContent as="div" text={gift} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Practical notes ("Lưu ý"). */
export function TourNotes({ tour, locale }: { tour: Tour; locale: Locale }) {
  const m = getMessages(locale);
  if (tour.notes.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-200 bg-warning-soft p-5 sm:p-6">
      <h3 className="text-base font-bold text-foreground">
        {m.tour.notesTitle}
      </h3>
      <ul className="mt-4 flex flex-col gap-2.5">
        {tour.notes.map((note) => (
          <li
            key={note}
            className="flex gap-2.5 text-[0.9375rem] leading-relaxed text-foreground"
          >
            <span
              aria-hidden="true"
              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
            />
            <RichTextContent as="div" text={note} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Cancellation / payment terms.
 * Rendered only when the owner has supplied verified wording — an empty array
 * hides the block entirely rather than showing invented policy text.
 */
export function TourPolicies({ tour, locale }: { tour: Tour; locale: Locale }) {
  const m = getMessages(locale);
  if (tour.policies.length === 0) return null;

  return (
    <section aria-labelledby="tour-policies" className="flex flex-col gap-4">
      <h2
        id="tour-policies"
        className="text-display-sm font-display font-semibold text-foreground"
      >
        {m.tour.policiesTitle}
      </h2>
      <ul className="flex flex-col gap-2.5">
        {tour.policies.map((policy) => (
          <RichTextContent
            as="li"
            key={policy}
            className="text-[0.9375rem] leading-relaxed text-foreground-muted"
            text={policy}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * "Điểm nổi bật".
 *
 * Rendered as a numbered editorial list in one or two columns. A plain card grid
 * looked sparse with only a handful of short lines; numbering gives the eye a
 * path and the hairline rules keep two columns from reading as one long list.
 */
export function TourHighlights({
  tour,
  locale,
}: {
  tour: Tour;
  locale: Locale;
}) {
  const m = getMessages(locale);
  if (tour.highlights.length === 0) return null;

  return (
    <section aria-labelledby="tour-highlights" className="flex flex-col gap-6">
      <SectionHeading
        eyebrow={m.tour.highlightsEyebrow}
        title={<span id="tour-highlights">{m.tour.highlightsTitle}</span>}
        as="h2"
      />

      <ol className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
        {tour.highlights.map((highlight, index) => (
          <li
            key={highlight}
            className="flex items-start gap-4 border-b border-border py-4 first:border-t sm:[&:nth-child(2)]:border-t"
          >
            <span
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-xs font-extrabold tabular-nums tracking-tight text-brand-400"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <RichTextContent
              as="span"
              className="text-[0.9375rem] leading-relaxed text-foreground"
              text={highlight}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

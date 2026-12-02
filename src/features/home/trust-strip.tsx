import { Container } from "@/components/ui/layout";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { RevealGroup } from "@/components/ui/reveal";
import {
  CalendarIcon,
  CompassIcon,
  ShieldIcon,
  UsersIcon,
} from "@/components/ui/icons";
import type { Locale } from "@/i18n/config";
import { landingSections } from "@/server/cms/store";

const iconByKey = {
  calendar: CalendarIcon,
  compass: CompassIcon,
  shield: ShieldIcon,
  users: UsersIcon,
} as const;

/**
 * Commitment strip.
 *
 * Sits where reference sites put a stats band — but every item here is a
 * checkable service promise, never an invented customer count, rating or
 * award (see the same rule in `ValuesSection`).
 *
 * Content prefers the CMS `landing.trust.items` list so the admin can edit
 * it; the hardcoded list below is only the fallback when nothing is saved.
 */
export function TrustStrip({ locale }: { locale: Locale }) {
  const en = locale === "en";
  let saved: { icon: keyof typeof iconByKey; title: string; body: string }[] = [];
  try {
    const items = landingSections().trust.items;
    if (items.length > 0) {
      saved = items.map((item) => ({
        icon: item.icon,
        title: en ? item.titleEn || item.title : item.title,
        body: en ? item.bodyEn || item.body : item.body,
      }));
    }
  } catch {
    // fallback below
  }
  const items = saved.length > 0
    ? saved.map((item) => ({ icon: iconByKey[item.icon], title: item.title, body: item.body }))
    : en
    ? [
        {
          icon: CalendarIcon,
          title: "Day-by-day itinerary",
          body: "Every tour page lists what happens each day.",
        },
        {
          icon: ShieldIcon,
          title: "Prices are listed up front",
          body: "Prices are listed before you ask for advice.",
        },
        {
          icon: CompassIcon,
          title: "Free consultation",
          body: "Route and timing advice costs nothing.",
        },
        {
          icon: UsersIcon,
          title: "Our team on the road with you",
          body: "A real team stays close to your trip from start to finish.",
        },
      ]
    : [
        {
          icon: CalendarIcon,
          title: "Lịch trình rõ từng ngày",
          body: "Mỗi trang tour ghi rõ ngày nào đi đâu.",
        },
        {
          icon: ShieldIcon,
          title: "Giá công khai",
          body: "Niêm yết giá trước khi tư vấn.",
        },
        {
          icon: CompassIcon,
          title: "Tư vấn miễn phí",
          body: "Gợi ý tuyến và thời điểm, không mất phí.",
        },
        {
          icon: UsersIcon,
          title: "Đồng hành suốt chuyến",
          body: "Đội ngũ thật theo sát hành trình của bạn.",
        },
      ];
  return (
    <section
      aria-label={en ? "Our commitments" : "Cam kết của SEA TRIP"}
      className="border-y border-border bg-surface"
    >
      <Container>
        <RevealGroup
          as="ul"
          className="grid grid-cols-1 gap-x-8 gap-y-5 py-8 sm:grid-cols-2 sm:py-9 lg:grid-cols-4"
        >
          {items.map((item) => (
            <li key={item.title} className="flex items-start gap-3.5">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft"
              >
                <item.icon className="h-5 w-5 text-primary-strong" />
              </span>
              <span>
                <span className="block font-bold text-foreground">
                  {item.title}
                </span>
                <RichTextContent
                  as="span"
                  className="mt-0.5 block text-sm leading-relaxed text-foreground-muted"
                  text={item.body}
                />
              </span>
            </li>
          ))}
        </RevealGroup>
      </Container>
    </section>
  );
}

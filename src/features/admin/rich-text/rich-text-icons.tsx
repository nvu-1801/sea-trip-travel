import type { SVGProps } from "react";

/** 16px stroke icons for the editor toolbar. */
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const BoldIcon = () => (
  <Icon>
    <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z" />
    <path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z" />
  </Icon>
);
export const ItalicIcon = () => (
  <Icon>
    <path d="M15 5H9m6 14H9m4-14-2 14" />
  </Icon>
);
export const UnderlineIcon = () => (
  <Icon>
    <path d="M7 5v6a5 5 0 0 0 10 0V5" />
    <path d="M5 19h14" />
  </Icon>
);
export const StrikeIcon = () => (
  <Icon>
    <path d="M5 12h14" />
    <path d="M8 6a4 4 0 0 1 8 0c0 2-2 3-4 3" />
    <path d="M16 18a4 4 0 0 1-8 0c0-2 2-3 4-3" />
  </Icon>
);
export const AlignLeftIcon = () => (
  <Icon>
    <path d="M4 7h16M4 12h10M4 17h13" />
  </Icon>
);
export const AlignCenterIcon = () => (
  <Icon>
    <path d="M4 7h16M7 12h10M6 17h12" />
  </Icon>
);
export const AlignRightIcon = () => (
  <Icon>
    <path d="M4 7h16M10 12h10M7 17h13" />
  </Icon>
);
export const AlignJustifyIcon = () => (
  <Icon>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
);
export const BulletListIcon = () => (
  <Icon>
    <path d="M9 7h11M9 12h11M9 17h11" />
    <circle cx="5" cy="7" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="17" r="1" fill="currentColor" stroke="none" />
  </Icon>
);
export const OrderedListIcon = () => (
  <Icon>
    <path d="M10 7h10M10 12h10M10 17h10" />
    <path d="M4 6h1v2M4 12h2l-2 2h2M4 16h2v2H4" />
  </Icon>
);
export const QuoteIcon = () => (
  <Icon>
    <path d="M7 7h4v4a4 4 0 0 1-4 4zM14 7h4v4a4 4 0 0 1-4 4z" />
  </Icon>
);
export const LinkIcon = () => (
  <Icon>
    <path d="M10 14a4 4 0 0 0 6 .4l2-2a4 4 0 0 0-5.6-5.6l-1 1" />
    <path d="M14 10a4 4 0 0 0-6-.4l-2 2a4 4 0 0 0 5.6 5.6l1-1" />
  </Icon>
);
export const UnlinkIcon = () => (
  <Icon>
    <path d="M10 14a4 4 0 0 0 6 .4l1-.9" />
    <path d="M14 10a4 4 0 0 0-6-.4l-1 .9" />
    <path d="M4 4l16 16" />
  </Icon>
);
export const RuleIcon = () => (
  <Icon>
    <path d="M4 12h16" />
  </Icon>
);
export const ClearIcon = () => (
  <Icon>
    <path d="M4 20h16" />
    <path d="M15 4l4 4-9 9H6v-4z" />
    <path d="M11 8l5 5" />
  </Icon>
);
export const UndoIcon = () => (
  <Icon>
    <path d="M9 7 4 12l5 5" />
    <path d="M4 12h9a6 6 0 0 1 6 6" />
  </Icon>
);
export const RedoIcon = () => (
  <Icon>
    <path d="m15 7 5 5-5 5" />
    <path d="M20 12h-9a6 6 0 0 0-6 6" />
  </Icon>
);
export const ImageIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m5 18 5-5 3 3 3-3 3 3" />
  </Icon>
);
export const TableIcon = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="14" rx="1.5" />
    <path d="M3 10h18M3 15h18M9 5v14M15 5v14" />
  </Icon>
);

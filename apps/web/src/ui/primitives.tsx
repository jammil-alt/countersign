// Mezonas primitives used by both shells: thin wrappers over the design system's component classes
// (ds-btn, ds-pill, ds-tag, ds-card, ds-avatar, ds-banner, ds-empty), so screens say `<Badge>` and
// `<Button>` and get the brand. Colours come only from the token theme in styles.css (bg-surface,
// text-ink-muted, border-line, …), never raw values.
import {
  type ButtonHTMLAttributes,
  createContext,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { useI18n } from "../i18n/i18n";
import { cx } from "./cx";
import { Icon, type IconName } from "./icons";
import { Skeleton, SkeletonLine, SkeletonText } from "./skeleton";

export { cx } from "./cx";

/**
 * What a status means (brand book): neutral = nothing happened yet; accent (slate) = the team is on
 * it; positive = done, signed, approved; warning (signal gold) = waiting on you; risk = failed;
 * person (copper) = a person's touch. Every pill is a word, never colour alone.
 */
export type Tone = "neutral" | "accent" | "positive" | "warning" | "risk" | "person";

const PILL: Record<Tone, string> = {
  neutral: "ds-pill--neutral",
  accent: "ds-pill--accent",
  positive: "ds-pill--positive",
  warning: "ds-pill--warning",
  // DECISION: the design system's StatusPill has no risk or copper tone; these two compose the
  // pill from the risk and copper tokens (Banner's risk-ink/risk-tint/risk-line, the lead's
  // copper-ink on copper-tint) rather than adding colours.
  risk: "border-risk-line bg-risk-tint text-risk-ink",
  person: "border-copper-tint bg-copper-tint text-copper-ink",
};

/** The StatusPill classes for a tone. */
export function pillClass(tone: Tone): string {
  return cx("ds-pill", PILL[tone]);
}

/** A status pill (StatusPill): "Live · v4", "Draft", "Needs approval", "Failed". */
export function Badge({
  tone = "neutral",
  children,
  className,
  testId,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <span data-testid={testId} className={cx("ds-pill", PILL[tone], className)}>
      {children}
    </span>
  );
}

/**
 * A descriptive label for a kind of work (Tag): "Trigger", "Action", "QuickBooks". Not a status.
 * `person` marks work a person does (a person step): copper, the brand's colour for people.
 */
export function Tag({
  children,
  tone = "neutral",
  className,
  testId,
}: {
  children: ReactNode;
  tone?: "neutral" | "person";
  className?: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cx(
        "ds-tag whitespace-nowrap",
        tone === "person" && "border-copper-tint bg-copper-tint text-copper-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A step's kind as a Tag: person steps in copper, every other kind (the agents' work) in ink. */
export function StepKindTag({ kind, label }: { kind: string; label: string }) {
  return <Tag tone={kind === "person" ? "person" : "neutral"}>{label}</Tag>;
}

/**
 * A count badge (Inbox 5). Waiting-on-you counts use the signal tone; a zero count stays neutral,
 * since nothing waits.
 */
export function Count({
  n,
  tone = "neutral",
  small = false,
}: {
  n: number;
  tone?: Tone;
  /** On an icon's corner (the folded sidebar): smaller, so the icon stays clear. */
  small?: boolean;
}) {
  return (
    <span
      className={cx(
        "ds-pill justify-center figures",
        small ? "h-4 min-w-4 px-1 py-0 text-[10px] leading-4" : "min-w-6 px-1.5 py-[3px] text-xs",
        PILL[n === 0 ? "neutral" : tone],
      )}
    >
      {n}
    </span>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "link";

/**
 * The chevron that marks a whole card or tile as something to open (owner, 2026-11-30: everything
 * clickable looks clickable). It sits at the card's top right, beside any status chip; the card
 * itself carries `ui-cardlink`, which turns the chevron and the border slate on hover.
 */
export function CardGo({ className }: { className?: string }) {
  return <Icon name="chevron-right" size={16} className={cx("ui-cardgo", className)} />;
}

/** For links that look like buttons (a <button> inside an <a> is invalid). */
export function buttonClass(
  variant: ButtonVariant = "secondary",
  className?: string,
  size?: "sm",
): string {
  // A link has no size: `ds-btn--sm` would give it a button's padding and push it in from the
  // text it sits under (staging, 2026-11-29: the Directory's "Runs").
  return cx(
    "ds-btn",
    `ds-btn--${variant}`,
    size === "sm" && variant !== "link" && "ds-btn--sm",
    className,
  );
}

/**
 * `working`: this button's own action is under way (owner, 2026-11-19: a busy button only greyed
 * out and read as stuck). It stays at full strength, is off and `aria-busy`, and a slate line runs
 * along its foot; the line stops under reduced motion and the label still says it.
 */
export function Button({
  variant = "secondary",
  size,
  className,
  working,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm";
  working?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || working}
      aria-busy={working || rest["aria-busy"] || undefined}
      className={buttonClass(variant, cx(working && "ui-btn--working", className), size)}
    />
  );
}

/**
 * A sheet on the table: `surface` with a `line` hairline, `radius-md`, no shadow. With a `title`
 * (and a right-side `meta`) it gets the card's head row; a `footer` gets a foot row; `pad` pads the
 * body (20px 24px) for cards that aren't lists.
 */
export function Card({
  children,
  className,
  dashed,
  testId,
  title,
  meta,
  footer,
  flush,
  compact,
  bodyClassName,
  titleAbove,
  fold,
}: {
  children: ReactNode;
  className?: string;
  dashed?: boolean;
  testId?: string;
  title?: ReactNode;
  meta?: ReactNode;
  footer?: ReactNode;
  /**
   * Padding is the default (owner, 2026-11-30: cards kept turning up with their content against
   * the border, because padding was something each screen had to remember). `flush` is for a
   * table or a list of rows that pads itself, edge to edge; `compact` for a small card in a grid.
   * Never pad a card with utility classes (`p-5` on `className`): `ui/cards.test.ts` holds it.
   */
  flush?: boolean;
  compact?: boolean;
  /** Layout for the padded body (`flex flex-col gap-3`): the body, not the card, lays it out. */
  bodyClassName?: string;
  /**
   * A table or a list of rows: the title (and meta) sit above the card, not in a header band
   * inside it. `testId` goes on the whole group, `className` on the card.
   */
  titleAbove?: boolean;
  /**
   * The title folds the card: closed, only its head shows (title and meta, so the counts stay in
   * sight). The caller keeps whether it is open.
   */
  fold?: { open: boolean; onToggle(): void; testId?: string } | undefined;
}) {
  // DECISION: tables and row lists carry a plain title above them, not a bordered header band
  // (2026-11-10, the owner's call); cards about one thing keep their header inside.
  if (titleAbove && (title || meta)) {
    return (
      <section data-testid={testId} className="ui-cardgroup">
        <div className="ui-section__head">
          {title ? <h3 className="type-subheading text-ink">{title}</h3> : <span />}
          {meta ? <div className="ui-card__meta">{meta}</div> : null}
        </div>
        <div className={cx("ds-card", dashed && "border-dashed border-line-strong", className)}>
          {flush ? (
            children
          ) : (
            <div
              className={cx("ui-card__body", compact && "ui-card__body--compact", bodyClassName)}
            >
              {children}
            </div>
          )}
          {footer ? <div className="ui-card__foot">{footer}</div> : null}
        </div>
      </section>
    );
  }
  const shut = fold ? !fold.open : false;
  return (
    <div
      data-testid={testId}
      data-folded={shut || undefined}
      className={cx("ds-card", dashed && "border-dashed border-line-strong", className)}
    >
      {title || meta ? (
        <div className={cx("ui-card__head", shut && "ui-card__head--shut")}>
          {title && fold ? (
            <h3 className="type-subheading text-ink">
              <button
                type="button"
                className="ui-card__fold"
                aria-expanded={fold.open}
                onClick={fold.onToggle}
                data-testid={fold.testId}
              >
                <Icon name={fold.open ? "chevron-down" : "chevron-right"} size={16} />
                {title}
              </button>
            </h3>
          ) : title ? (
            <h3 className="type-subheading text-ink">{title}</h3>
          ) : (
            <span />
          )}
          {meta ? <div className="ui-card__meta">{meta}</div> : null}
        </div>
      ) : null}
      {shut ? null : flush ? (
        children
      ) : (
        <div className={cx("ui-card__body", compact && "ui-card__body--compact", bodyClassName)}>
          {children}
        </div>
      )}
      {footer && !shut ? <div className="ui-card__foot">{footer}</div> : null}
    </div>
  );
}

/** "YOUR AGENTS", "NEEDS YOU": the eyebrow above a block. */
export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h2 className="eyebrow text-ink-muted">{children}</h2>
      {action}
    </div>
  );
}

/**
 * A whole screen shown as one section of another page (a pack's report on an agent's page): its
 * PageHeader becomes a section head, so the page doesn't get a second page title, and the screen
 * sits on the page as its other sections do, not squeezed inside a card (staging, 2026-11-30).
 * `link` opens the screen on its own.
 */
const EmbeddedPageContext = createContext<{ link?: { to: string; label: string } } | null>(null);

export function EmbeddedPage({
  link,
  children,
}: {
  link?: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <EmbeddedPageContext.Provider value={link ? { link } : {}}>
      {children}
    </EmbeddedPageContext.Provider>
  );
}

/**
 * The route's `:id` for a screen, or none when the screen is embedded in another page: there the
 * id is the page's (an agent's), not the screen's (a vendor's, a request's).
 */
export function useScreenId(): string | undefined {
  const { id } = useParams();
  return useContext(EmbeddedPageContext) ? undefined : id;
}

export function PageHeader({
  title,
  subtitle,
  actions,
  leading,
  badge,
  eyebrow,
  beside,
  below,
}: {
  /** "THURSDAY, NOVEMBER 5", "RUNS / R-2287": a kicker above the title. */
  eyebrow?: ReactNode;
  /** After the eyebrow, as the next step of a breadcrumb (the agent switcher). */
  beside?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  leading?: ReactNode;
  badge?: ReactNode;
  /** A row under the subtitle (an agent's state and id). */
  below?: ReactNode;
}) {
  const embedded = useContext(EmbeddedPageContext);
  if (embedded) {
    return (
      <header className="ui-section__head mb-4 flex-wrap gap-y-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="type-subheading text-ink">{title}</h2>
            {badge}
          </div>
          {subtitle ? <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p> : null}
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-3">
          {embedded.link ? (
            <Link to={embedded.link.to} className="ui-link text-sm">
              {embedded.link.label}
            </Link>
          ) : null}
          {actions}
        </div>
      </header>
    );
  }
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 items-start gap-4">
        {leading}
        <div className="min-w-0">
          {eyebrow && beside ? (
            <div className="ui-crumbs mb-2">
              <p className="eyebrow text-ink-muted">{eyebrow}</p>
              {beside}
            </div>
          ) : eyebrow ? (
            <p className="eyebrow mb-2 text-ink-muted">{eyebrow}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="type-title text-ink">{title}</h1>
            {badge}
          </div>
          {subtitle ? <p className="mt-1 text-ink-muted">{subtitle}</p> : null}
          {below ? <div className="mt-2.5">{below}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex max-w-full shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

/** "MC" for Material costs; one word gives its first two letters. */
export function agentInitials(name: string): string {
  const words = name.split(/[\s_-]+/).filter(Boolean);
  const letters =
    words.length > 1
      ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`
      : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Underlined tabs (Tabs) as on the agent page; each tab is a route. */
export function Tabs({
  items,
}: {
  /** `active` overrides the URL match (a tab that owns several routes). */
  items: { to: string; label: string; count?: number; end?: boolean; active?: boolean }[];
}) {
  const { t } = useI18n();
  // On a phone the row scrolls sideways inside itself, not the page. The hairline under it is
  // drawn as its background, so the active tab's underline covers it without a negative margin
  // (which would make a scrolling row scroll a pixel down too).
  return (
    <nav
      className="flex gap-5 overflow-x-auto bg-[linear-gradient(var(--line),var(--line))] bg-[length:100%_1px] bg-bottom bg-no-repeat"
      aria-label={t("common.sections")}
    >
      {items.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end ?? false}
          className={({ isActive }) =>
            cx(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 text-sm leading-none font-medium",
              (t.active ?? isActive)
                ? "border-slate text-ink"
                : "border-transparent text-ink-muted hover:text-ink",
            )
          }
        >
          {t.label}
          {t.count !== undefined ? (
            <span className="text-xs text-ink-muted figures">{t.count}</span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * A small switch between the pages of one tab (the Segmented, ds-seg), each a route: the client
 * page's Data (Documents, Records) and Setup (Connections, Messaging, …), instead of more top tabs.
 */
export function SubTabs({
  items,
  label,
  testId,
}: {
  items: { to: string; label: string; active: boolean; testId?: string }[];
  /** What the switch chooses, for screen readers. */
  label: string;
  testId?: string;
}) {
  return (
    <nav className="ds-seg ui-subtabs" aria-label={label} data-testid={testId}>
      {items.map((i) => (
        <Link
          key={i.to}
          to={i.to}
          aria-current={i.active ? "page" : undefined}
          data-testid={i.testId}
          className="ui-subtabs__item"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Something still loading, as a skeleton (./skeleton.tsx), never a line of text: three lines of
 * text by default (a panel, a card, a section), or `size="line"` for a small slot beside other
 * words. `label` says what loads, for screen readers only ("Loading the price…"); without one
 * they hear "Loading…". A screen that knows its content's shape passes it to `Loaded` instead.
 *
 * `progress` is for work the person started (a save, a connection): its `label` is shown in
 * words, since a write is never shown as a grey shape ("The rules for every screen" 7).
 */
// DECISION: a data load's label is read, not shown (docs/audit-plan.md 1.3: no loading text after
// the frame is up); progress on a write or a connection shows its words (`progress`).
export function Loading({
  label,
  size = "block",
  progress,
}: {
  label?: string;
  size?: "block" | "line";
  progress?: boolean;
}) {
  const { t } = useI18n();
  if (progress) {
    return (
      <p role="status" className="ui-progress">
        {label ?? t("common.loading")}
      </p>
    );
  }
  return (
    <Skeleton label={label} className={`ui-skel-wrap--${size}`}>
      {size === "line" ? <SkeletonLine /> : <SkeletonText lines={3} />}
    </Skeleton>
  );
}

/**
 * What a failed load says, as a risk Banner, in the reader's language (by the error's code).
 * Plain words only: the server's code ("tenant_forbidden") never shows; it stays on the element
 * (`data-error-code`) for support and tests.
 */
// DECISION: the code was shown so a contract break was recognisable; people read it as part of
// the message ("You don't have access to this. tenant_forbidden"), so it moved to an attribute.
// A page that failed to load: by the failure (not found, forbidden, or our failure), with the way
// back and "Report an issue" (./ErrorState.tsx).
export { ErrorNotice } from "./ErrorState";

/**
 * An address no screen answers (each surface's catch-all route): "Page not found" and the way
 * Home. "Not built yet" (`Placeholder`) stays for a screen that really is still to come.
 */
export function NotFoundPage({ home }: { home: string }) {
  const { t } = useI18n();
  return (
    <div data-testid="page-not-found">
      <PageHeader title={t("common.notFoundTitle")} />
      <div className="ds-empty ui-empty">
        <span className="ui-empty__icon" aria-hidden="true">
          <Icon name="info" size={20} />
        </span>
        <div className="ui-empty__text">
          <p className="ui-empty__line">{t("common.notFoundBody")}</p>
        </div>
        <Link
          to={home}
          className={buttonClass("primary", undefined, "sm")}
          data-testid="not-found-home"
        >
          {t("errorPage.back.home")}
        </Link>
      </div>
    </div>
  );
}

/** A screen from ARCHITECTURE §15 that later milestones fill in. */
export function Placeholder({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div data-testid="placeholder">
      <PageHeader title={title} />
      <div className="ds-empty">
        <span className="eyebrow text-ink-muted">{t("common.notBuiltTitle")}</span>
        <span className="text-ink-muted">{children ?? t("common.notBuiltBody")}</span>
      </div>
    </div>
  );
}

/** What an empty state offers to do: a link to where it fills, or a button. */
export type EmptyAction =
  | { label: string; to: string; testId?: string }
  | { label: string; onClick: () => void; testId?: string };

/**
 * Says what will appear here and how it fills (EmptyState): an icon in a soft tile, an optional
 * `title`, the line (`line` or `children`), and an optional `action` (a link or a button), all
 * centred. `tone="done"` is good news (nothing waits: a check in the positive tint); `compact`
 * fits inside a card or a side panel. `<EmptyState>No runs yet.</EmptyState>` still works.
 * DECISION: one empty state for the app (2026-11-10): centred, with an icon tile and a solid
 * hairline instead of the pattern's dashed box, which read as "drop something here".
 */
export function EmptyState({
  title,
  line,
  action,
  icon,
  tone = "neutral",
  compact = false,
  testId,
  children,
}: {
  title?: ReactNode;
  line?: ReactNode;
  action?: EmptyAction | undefined;
  /** The tile's icon: what would be here (runs, clients, documents…). Defaults to info, or a check when done. */
  icon?: IconName;
  tone?: "neutral" | "done";
  /** Inside a card or panel: no border of its own, less room. */
  compact?: boolean;
  testId?: string;
  children?: ReactNode;
}) {
  const text = line ?? children;
  return (
    <div
      className={cx(
        "ds-empty ui-empty",
        tone === "done" && "ui-empty--done",
        compact && "ui-empty--compact",
      )}
      data-testid={testId}
    >
      <span className="ui-empty__icon" aria-hidden="true">
        <Icon name={icon ?? (tone === "done" ? "check" : "info")} size={compact ? 16 : 20} />
      </span>
      {title || text ? (
        <div className="ui-empty__text">
          {title ? <p className="ui-empty__title">{title}</p> : null}
          {text ? <div className="ui-empty__line">{text}</div> : null}
        </div>
      ) : null}
      {action ? (
        "to" in action ? (
          <Link
            to={action.to}
            className={buttonClass("secondary", undefined, "sm")}
            data-testid={action.testId}
          >
            {action.label}
          </Link>
        ) : (
          <Button size="sm" onClick={action.onClick} data-testid={action.testId}>
            {action.label}
          </Button>
        )
      ) : null}
    </div>
  );
}

/**
 * "More details": the rest of an item, folded under its summary (owner, 2026-11-30: tell people
 * what they need to see in simple terms, then let them drill into all the context). A text link
 * with a chevron that turns when open; `hint` says in grey what is inside. The folded content
 * stays in the page (a `<details>`), so search in the page still finds it.
 */
export function MoreDetails({
  hint,
  children,
  defaultOpen = false,
  testId,
  className,
}: {
  hint?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  testId?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      className={cx("ui-detail", className)}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid={testId}
    >
      <summary data-testid={testId ? `${testId}-toggle` : undefined}>
        <Icon name="chevron-right" size={14} className="ui-detail__chev" />
        <span className="ui-link">{open ? t("ui.fewerDetails") : t("ui.moreDetails")}</span>
        {hint && !open ? <span className="ui-detail__hint">· {hint}</span> : null}
      </summary>
      <div className="ui-detail__body">{children}</div>
    </details>
  );
}

/**
 * Long words cut to `chars`, with "Show all" to read the rest in place (an agent's reasoning, an
 * email's text). Short words show whole.
 */
export function ShowAll({ text, chars = 280 }: { text: string; chars?: number }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  if (text.length <= chars + 40) return <>{text}</>;
  const cut = text.slice(0, chars).replace(/\s+\S*$/, "");
  return (
    <>
      {all ? text : `${cut} …`}{" "}
      <button type="button" className="ui-link" onClick={() => setAll(!all)}>
        {all ? t("ui.showLess") : t("ui.showAll")}
      </button>
    </>
  );
}

/**
 * Copy a value in one click (owner, 2026-11-30: an agent's email address and numbers). Says
 * "Copied" for two seconds after.
 */
/**
 * A record's id, whole, in small type, copied with one click (owner, 2026-12-01: "add the agent ID
 * in all of the agent profiles both in their cards and their profiles"). Quiet: the id is for
 * looking things up, not reading.
 */
export function IdCopy({
  id,
  testId,
  plain,
}: {
  id: string;
  testId?: string;
  /** Text only, for inside a link (a whole card that opens the agent): no button in a link. */
  plain?: boolean;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  if (plain) {
    return (
      <span className="ui-idcopy" data-testid={testId}>
        <span className="ui-idcopy__label">ID</span>
        <span className="ui-idcopy__value">{id}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="ui-idcopy"
      data-testid={testId}
      title={t("common.copy")}
      aria-label={`${t("common.copy")} ID ${id}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void navigator.clipboard?.writeText(id).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      <span className="ui-idcopy__label">ID</span>
      <span className="ui-idcopy__value">{id}</span>
      <Icon name={copied ? "check" : "copy"} size={14} />
      {copied ? <span className="sr-only">{t("common.copied")}</span> : null}
    </button>
  );
}

export function CopyButton({
  text,
  testId,
  label,
}: {
  text: string;
  testId?: string;
  /** What is copied, for screen readers ("Copy the email address"). */
  label?: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("secondary", "shrink-0 gap-1", "sm")}
      data-testid={testId}
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      <Icon name={copied ? "check" : "copy"} size={14} />
      {copied ? t("common.copied") : t("common.copy")}
    </button>
  );
}

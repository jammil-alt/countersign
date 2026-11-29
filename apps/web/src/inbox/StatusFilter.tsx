import { useI18n } from "../i18n/i18n";

/** The back office's (English) open / resolved. */
export const OPEN_RESOLVED: ["open" | "resolved", string][] = [
  ["open", "Open"],
  ["resolved", "Resolved"],
];

export function StatusFilter<S extends string>({
  value,
  onChange,
  area,
  options,
  label,
}: {
  value: S;
  onChange: (s: S) => void;
  /** testids are `<area>-filter-<option>`. */
  area: string;
  options: [S, string][];
  label?: string;
}) {
  const { t } = useI18n();
  return (
    <fieldset className="ds-seg m-0">
      <legend className="sr-only">{label ?? t("common.filter")}</legend>
      {options.map(([s, text]) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          data-testid={`${area}-filter-${s}`}
          onClick={() => onChange(s)}
          className="hover:text-ink"
        >
          {text}
        </button>
      ))}
    </fieldset>
  );
}

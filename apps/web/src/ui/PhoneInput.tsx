// A phone number field (owner, 2026-11-27: "users enter just the 10 digits but it sets it up as a
// (###) ###-####"). A US or Canadian number is typed as its ten digits, in any form, and shown as
// (512) 555-0177 once the field is left; another country's number is typed with its code (+44 …)
// and left as typed. What is sent is E.164 (`phoneForApi`), so the API's strict check, which never
// guesses a country (packages/core's normalizePhone), is unchanged.
import { formatPhone, normalizeSignupPhone } from "@countersign/core";
import type { InputHTMLAttributes } from "react";
import { TextInput } from "./forms";

/** A stored number (E.164) as the field shows it. */
export function phoneForField(stored: string | null | undefined): string {
  return stored ? formatPhone(stored) : "";
}

/**
 * The number to send: E.164 when it reads as one (ten digits are taken as +1), else what was typed,
 * trimmed, for the API to refuse with its own words; empty stays empty.
 */
export function phoneForApi(typed: string): string {
  const t = typed.trim();
  if (!t) return "";
  return normalizeSignupPhone(t) ?? t;
}

/** What the field shows once it is left: (###) ###-#### for a US or Canadian number. */
export function tidyPhone(typed: string): string {
  const e164 = normalizeSignupPhone(typed.trim());
  return e164 ? formatPhone(e164) : typed;
}

export function PhoneInput({
  value,
  onChange,
  onBlur,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onChange(value: string): void;
}) {
  return (
    <TextInput
      {...rest}
      type="tel"
      inputMode="tel"
      autoComplete={rest.autoComplete ?? "tel"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const tidy = tidyPhone(value);
        if (tidy !== value) onChange(tidy);
        onBlur?.(e);
      }}
    />
  );
}

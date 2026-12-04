export const SHIFT_PRIVAT_CUTOVER = "2026-12-03";

export const SHIFT_LEGACY_ACCOUNTS = [
  "Каса, грн",
  "Рахунок А-Банк, грн",
  "Рахунок Моно, грн",
  "Сейф"
] as const;

export const SHIFT_PRIVAT_ACCOUNT =
  "Рахунок Приват Банк, грн" as const;

export const SHIFT_ALL_ACCOUNTS = [
  ...SHIFT_LEGACY_ACCOUNTS,
  SHIFT_PRIVAT_ACCOUNT
] as const;

export type ShiftAccountKey =
  (typeof SHIFT_ALL_ACCOUNTS)[number];

export function shiftAccountsForDate(
  date: string
): readonly ShiftAccountKey[] {
  return date.slice(0, 4) === "2026" &&
    date >= SHIFT_PRIVAT_CUTOVER
    ? SHIFT_ALL_ACCOUNTS
    : SHIFT_LEGACY_ACCOUNTS;
}
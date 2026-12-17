import type { OperationFieldOption } from "@/lib/contracts/operations";

function normalizeClientSearch(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("uk-UA").trim();
}

export function filterClientOptions(
  options: OperationFieldOption[],
  query: string,
  limit = 60
): OperationFieldOption[] {
  const tokens = normalizeClientSearch(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  return options.filter(option => {
    const name = normalizeClientSearch(option.label);
    return tokens.every(token => name.includes(token));
  }).slice(0, limit);
}

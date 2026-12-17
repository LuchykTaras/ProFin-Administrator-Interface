import type {
  OperationFieldOption,
  OperationFormSchema,
  OperationFormSection
} from "@/lib/contracts/operations";
import type {
  DictionariesData,
  DictionaryFormRule
} from "@/lib/client/dictionaries-api";

export type OperationFormDynamicOptions = {
  patients?: OperationFieldOption[];
  storedVaccines?: OperationFieldOption[];
  inventory?: OperationFieldOption[];
};

function options(values: string[]): OperationFieldOption[] {
  return values.map(value => ({ value, label: value }));
}

function todayInTimezone(timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function resolveRule(
  data: DictionariesData,
  operationType: string,
  category: string,
  article: string
): DictionaryFormRule | null {
  const candidates = data.formRules.rules.filter(rule =>
    rule.operationType === operationType && rule.category === category
  );
  if (!candidates.length) return null;

  if (article) {
    const exact = candidates.find(rule => rule.article === article);
    if (exact) return exact;
  }

  return candidates.find(rule => !rule.article) ?? null;
}

export function buildLocalOperationFormSchema(
  data: DictionariesData,
  selection: { operationType: string; category?: string | null; article?: string | null },
  timezone: string,
  dynamic: OperationFormDynamicOptions = {}
): OperationFormSchema | null {
  const type = selection.operationType.trim();
  const category = selection.category?.trim() ?? "";
  const article = selection.article?.trim() ?? "";
  const rule = resolveRule(data, type, category, article);
  if (!rule) return null;

  const group = data.groups.find(item => item.operationType === type);
  const categoryRule = group?.categories.find(item => item.category === category);
  const articleOptions = categoryRule?.articleMode === "LIST"
    ? options(categoryRule.articles)
    : [];
  const staticStatuses = options(data.formRules.statusArticles);
  const controls = rule.fields.map(field => {
    let fieldOptions: OperationFieldOption[] = [];
    if (field.key === "type") fieldOptions = options(data.operationTypes);
    else if (field.key === "category") fieldOptions = options(group?.categories.map(item => item.category) ?? []);
    else if (field.key === "article") fieldOptions = articleOptions;
    else if (field.key === "account" || field.key === "transferTo") fieldOptions = options(data.accounts);
    else if (field.key === "doctor") fieldOptions = options(data.doctors);
    else if (field.key === "newStatus") fieldOptions = staticStatuses;
    else if (field.key === "inventoryName" && type && article) {
      fieldOptions = rule.requiresInventory
        ? dynamic.inventory ?? []
        : options(data.formRules.inventoryReceiptOptions[article] ?? []);
    } else if (field.dynamicOptions === "PATIENTS") fieldOptions = dynamic.patients ?? [];
    else if (field.dynamicOptions === "STORED_VACCINES") fieldOptions = dynamic.storedVaccines ?? [];

    let enabled = field.enabled;
    if (field.dynamicOptions) enabled = fieldOptions.length > 0;

    let defaultValue = field.defaultValue ?? undefined;
    if (field.key === "date") defaultValue = todayInTimezone(timezone);
    if (field.key === "type") defaultValue = type;
    if (field.key === "category") defaultValue = category || undefined;
    if (field.key === "article") defaultValue = article || undefined;
    if (field.key === "vaccineName" || field.key === "assetName") defaultValue = article || undefined;
    if (field.key === "assetCategory") defaultValue = category || undefined;
    if (field.key === "newStatus") defaultValue = article || undefined;

    return {
      key: field.key as OperationFormSection["fields"][number]["key"],
      label: field.label,
      kind: field.kind as OperationFormSection["fields"][number]["kind"],
      required: field.required,
      visible: field.visible,
      enabled,
      source: "DOMAIN" as const,
      ...(field.placeholder ? { placeholder: field.placeholder } : {}),
      ...(defaultValue !== undefined ? { defaultValue } : {}),
      ...(field.kind === "select" || field.kind === "entity-select" ? { options: fieldOptions } : {})
    };
  });

  const sections = rule.sections.map(section => ({
    id: section.id as OperationFormSection["id"],
    title: section.title,
    description: section.description ?? undefined,
    visible: section.visible,
    domainControlled: section.domainControlled,
    fields: controls
      .filter(field => rule.fields.find(item => item.key === field.key)?.section === section.id)
  }));

  const storedReady = !rule.requiresStoredVaccines || Boolean(dynamic.storedVaccines?.length);
  return {
    version: "PROFIN_OPERATION_FORM_UI_V3",
    schemaChecksum: null,
    source: "DOMAIN",
    domainOptionsReady: true,
    patientOptionsDeferred: true,
    operationTypes: data.operationTypes.map(value => ({ value, label: value, enabled: true, source: "DOMAIN" })),
    selectedOperationType: type,
    sections,
    canSubmit: rule.staticWriteEnabled && storedReady,
    unavailableReason: rule.unavailableReason ?? (rule.requiresStoredVaccines && !storedReady ? "Немає доступних вакцин на зберіганні." : null)
  };
}

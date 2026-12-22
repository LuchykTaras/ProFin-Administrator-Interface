const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const crypto = require("node:crypto");
const path = require("node:path");

const SCRIPT_ROOT = process.env.PROFIN_APPS_SCRIPT_SOURCE_ROOT
  ? path.resolve(process.env.PROFIN_APPS_SCRIPT_SOURCE_ROOT)
  : path.resolve(__dirname, "../../");
const ALT = path.join(SCRIPT_ROOT, "Alternatyva/webAdapterOperationCorrections.js");
const BAB = path.join(SCRIPT_ROOT, "Baburka/webAdapterOperationCorrections.js");
const source = fs.readFileSync(ALT, "utf8");
const VERCEL_ROOT = path.resolve(__dirname, "..");

class FakeSheet {
  constructor(name, rows) { this.name = name; this.rows = rows.map(row => [...row]); }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(1, ...this.rows.map(row => row.length)); }
  getMaxColumns() { return Math.max(15, this.getLastColumn()); }
  getName() { return this.name; }
  getRange(row, col, height = 1, width = 1) { return new FakeRange(this, row, col, height, width); }
}

class FakeRange {
  constructor(sheet, row, col, height, width) { Object.assign(this, { sheet, row, col, height, width }); }
  getValues() { return Array.from({ length: this.height }, (_, y) => Array.from({ length: this.width }, (_, x) => this.sheet.rows[this.row - 1 + y]?.[this.col - 1 + x] ?? "")); }
  getDisplayValues() { return this.getValues().map(row => row.map(value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value))); }
  getDisplayValue() { return this.getDisplayValues()[0][0]; }
  getValue() { return this.getValues()[0][0]; }
  setValue(value) { this.sheet.rows[this.row - 1] ??= []; this.sheet.rows[this.row - 1][this.col - 1] = value; return this; }
  setValues(values) { values.forEach((row, y) => row.forEach((value, x) => { this.sheet.rows[this.row - 1 + y] ??= []; this.sheet.rows[this.row - 1 + y][this.col - 1 + x] = value; })); return this; }
  setNumberFormat() { return this; }
  setFontWeight() { return this; }
}

function makeContext({ duplicate = false, accepted = 8, auditHeaders = true } = {}) {
  const stockHeaders = ["ID партії", "ID операції надходження", "Тип запасу", "Найменування", "Серія", "Термін придатності", "Дата надходження", "Постачальник", "Прийнято", "Собівартість одиниці", "Загальна закупівельна вартість", "Продано / використано", "Передано на зберігання", "Списано", "Поточний залишок", "Мінімальний залишок", "Статус", "Користувач", "Дата і час створення"];
  const lot = ["LOT-ONE", "OP-1", "Тест", "Тестовий товар", "SER-1", new Date("2027-05-31T12:00:00Z"), new Date("2026-12-01T12:00:00Z"), "Постачальник", accepted, 1, accepted, 0, 0, 0, accepted, 1, "Активна", "", new Date("2026-12-01T12:00:00Z")];
  const stockRows = [stockHeaders, lot];
  if (duplicate) stockRows.push([...lot]);
  const journalHeaders = ["ID події", "Час", "Користувач", "Дія", "ID операції", "Аркуш", "Рядок", "Стан до", "Стан після", "Checksum", "Статус", "Дані", ...(auditHeaders ? ["Дані до", "Дані після", "Причина"] : ["", "", ""])];
  const sheets = {
    "Склад медичних запасів": new FakeSheet("Склад медичних запасів", stockRows),
    "Журнал життєвого циклу": new FakeSheet("Журнал життєвого циклу", [journalHeaders])
  };
  let sequence = 0;
  const ctx = {
    profinWebAdapterError_: (status, code, userMessage, technicalMessage, retryable) => Object.assign(new Error(technicalMessage || code), { status, code, userMessage, retryable }),
    profinWebOperationalClean_: value => String(value ?? "").trim(),
    profinWebOperationalRequirePayload_: request => request.payload,
    profinWebOperationalRequireString_: (obj, key, code, message) => { const value = String(obj?.[key] ?? "").trim(); if (!value) throw Object.assign(new Error(code), { code, userMessage: message }); return value; },
    SpreadsheetApp: { flush() {} },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      formatDate: (date, _timezone, format) => format === "yyyyMMdd-HHmmss" ? date.toISOString().replace(/[-:T]/g, "").slice(0, 15) : date.toISOString().slice(0, 10),
      getUuid: () => `00000000-0000-0000-0000-${String(++sequence).padStart(12, "0")}`,
      DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      computeDigest: (_algorithm, value) => [...crypto.createHash("sha256").update(value).digest()].map(byte => byte > 127 ? byte - 256 : byte)
    }
  };
  ctx.ss = { getSheetByName: name => sheets[name] || null, getSpreadsheetTimeZone: () => "UTC" };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  const request = (payload, userId = "user-1") => ({ payload, context: { role: "SENIOR_ADMIN", userId } });
  const route = { spreadsheet: ctx.ss };
  return { ctx, route, request, stock: sheets["Склад медичних запасів"], journal: sheets["Журнал життєвого циклу"] };
}

test("ALT and BAB use the identical expiry correction module", () => {
  assert.equal(fs.readFileSync(ALT, "utf8"), fs.readFileSync(BAB, "utf8"));
});

test("Vercel correction modal calls the preview and idempotent apply APIs", () => {
  const modal = fs.readFileSync(path.join(VERCEL_ROOT, "components/operation-correction-modal.tsx"), "utf8");
  const api = fs.readFileSync(path.join(VERCEL_ROOT, "lib/client/operational-commands-api.ts"), "utf8");
  const page = fs.readFileSync(path.join(VERCEL_ROOT, "app/page.tsx"), "utf8");
  assert.match(modal, /getExpiryCorrectionPreview\(normalized\)/);
  assert.match(modal, /requestExpiryCorrection\(/);
  assert.match(modal, /expectedExpiry:\s*preview\.expiryDate/);
  assert.match(api, /"\/api\/operations\/correction\/preview"/);
  assert.match(api, /"\/api\/operations\/correction"/);
  assert.match(page, /title="Корекція операцій"/);
  assert.match(page, /<OperationCorrectionModal/);
});

test("Vercel input form keeps conditional blocks server-driven", () => {
  const form = fs.readFileSync(path.join(VERCEL_ROOT, "components/operation-form-modal.tsx"), "utf8");
  assert.match(form, /getOperationFormSchema\(/);
  assert.match(form, /section\?\.visible\s*&&\s*section\.fields\.some/);
  assert.match(form, /operation-condition-grid-live/);
  assert.doesNotMatch(form, /buildLocalOperationFormSchema/);
});

test("simple operation correction is limited to dependency-free income/expense and uses live schema", () => {
  const adapter = fs.readFileSync(ALT, "utf8");
  const modal = fs.readFileSync(path.join(VERCEL_ROOT, "components/operation-correction-modal.tsx"), "utf8");
  const schemaRoute = fs.readFileSync(path.join(VERCEL_ROOT, "app/api/operations/form-schema/route.ts"), "utf8");
  const previewRoute = fs.readFileSync(path.join(VERCEL_ROOT, "app/api/operations/correction/preview/route.ts"), "utf8");
  const applyRoute = fs.readFileSync(path.join(VERCEL_ROOT, "app/api/operations/correction/route.ts"), "utf8");
  assert.match(adapter, /lifecycle\.status !== 'SAFE_SIMPLE_CANDIDATE'/);
  assert.match(adapter, /type !== 'Доходи' && type !== 'Витрати'/);
  assert.match(adapter, /OPERATION_TYPE_CHANGE_NOT_ALLOWED/);
  assert.match(adapter, /FAILED_ROLLBACK_REQUIRED/);
  assert.match(modal, /getOperationFormSchema\(\{/);
  assert.match(modal, /purpose: "correction"/);
  assert.match(modal, /<FormSection/);
  assert.match(schemaRoute, /purpose === "correction" \? "correction:request"/);
  assert.match(previewRoute, /kind === "SIMPLE_OPERATION"/);
  assert.match(applyRoute, /operationType !== "Доходи" && operationType !== "Витрати"/);
  assert.doesNotMatch(modal, /Інкасація/);
});

test("preview returns only accepted local lot details", () => {
  const { ctx, route, request } = makeContext();
  const result = ctx.profinWebAdapterGetCorrectionPreview_(request({ kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE" }), route);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE", inventoryType: "Тест",
    inventoryName: "Тестовий товар", series: "SER-1", acceptedQuantity: 8,
    expiryDate: "2027-05-31", canApply: true
  });
});

test("apply checks preview date, updates expiry, and writes audit event", () => {
  const { ctx, route, request, stock, journal } = makeContext();
  const result = ctx.profinWebAdapterRequestCorrection_(request({
    kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE", expectedExpiry: "2027-05-31",
    newExpiry: "2027-06-30", reason: "Виправлення за маркуванням"
  }), route);
  assert.equal(result.status, "COMPLETED");
  assert.equal(stock.getRange(2, 6).getValue().toISOString().slice(0, 10), "2027-06-30");
  assert.equal(journal.getRange(2, 4).getValue(), "CORRECT_EXPIRY");
  assert.equal(journal.getRange(2, 11).getValue(), "COMPLETED");
  assert.equal(journal.getRange(2, 15).getValue(), "Виправлення за маркуванням");
});

test("stale preview is rejected without changing the lot", () => {
  const { ctx, route, request, stock } = makeContext();
  assert.throws(() => ctx.profinWebAdapterRequestCorrection_(request({
    kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE", expectedExpiry: "2027-05-30",
    newExpiry: "2027-06-30", reason: "Виправлення"
  }), route), error => error.code === "EXPIRY_CHANGED_SINCE_PREVIEW");
  assert.equal(stock.getRange(2, 6).getValue().toISOString().slice(0, 10), "2027-05-31");
});

test("no-op expiry correction is rejected", () => {
  const { ctx, route, request, stock } = makeContext();
  assert.throws(() => ctx.profinWebAdapterRequestCorrection_(request({
    kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE", expectedExpiry: "2027-05-31",
    newExpiry: "2027-05-31", reason: "Перевірка"
  }), route), error => error.code === "EXPIRY_CORRECTION_NO_CHANGE");
  assert.equal(stock.getRange(2, 6).getValue().toISOString().slice(0, 10), "2027-05-31");
});

test("formula-like correction reason is rejected before writing", () => {
  const { ctx, route, request, stock, journal } = makeContext();
  assert.throws(() => ctx.profinWebAdapterRequestCorrection_(request({
    kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE", expectedExpiry: "2027-05-31",
    newExpiry: "2027-06-30", reason: "=IMPORTXML(\"x\")"
  }), route), error => error.code === "CORRECTION_REASON_FORMULA_FORBIDDEN");
  assert.equal(stock.getRange(2, 6).getValue().toISOString().slice(0, 10), "2027-05-31");
  assert.equal(journal.getLastRow(), 1);
});

test("unaccepted and duplicate lot IDs are rejected", () => {
  const unaccepted = makeContext({ accepted: 0 });
  assert.throws(() => unaccepted.ctx.profinWebAdapterGetCorrectionPreview_(
    unaccepted.request({ kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE" }), unaccepted.route
  ), error => error.code === "LOT_NOT_ACCEPTED_IN_LOCAL_STOCK");
  const duplicate = makeContext({ duplicate: true });
  assert.throws(() => duplicate.ctx.profinWebAdapterGetCorrectionPreview_(
    duplicate.request({ kind: "INVENTORY_EXPIRY", lotId: "LOT-ONE" }), duplicate.route
  ), error => error.code === "DUPLICATE_LOT_ID");
});

function addPurchaseCostStubs(context, { checksum = "CHECK-1", blockers = [] } = {}) {
  context.journal.rows[0] = [
    "ID події", "Дата і час", "Користувач", "Дія", "ID операції", "Лист", "Рядок",
    "Статус до", "Статус після", "Checksum до зміни", "Результат",
    "ID події відкату", "Знімок до", "Зміни після", "Причина"
  ];
  context.ctx.SpreadsheetApp = {
    flush() {}, getActiveSpreadsheet: () => context.route.spreadsheet,
    setActiveSpreadsheet() {}
  };
  context.route.spreadsheet.getId = () => "TEST-BOOK";
  context.ctx.buildPurchaseCostCorrectionStateBaburka_ = operationId => ({
    operationId, branchName: "Альтернатива", currentUnitCost: 10,
    currentQuantity: 4, currentAmount: 40, financialOnly: true,
    outstandingTransferred: 0, blockers, warnings: [], checksum
  });
  context.ctx.buildPurchaseCostWritePlanBaburka_ = (state, newUnitCost) => ({
    newUnitCost, newPurchaseAmount: state.currentQuantity * newUnitCost,
    changes: blockers.length ? [] : [{ sheet: "База операцій", row: 10, col: 5 }], blockers: []
  });
  context.ctx.executePurchaseCostCorrectionBaburka_ = (state, plan, reason) => ({
    ok: true, eventId: "EVT-COST-1", operationId: state.operationId,
    oldUnitCost: state.currentUnitCost, newUnitCost: plan.newUnitCost,
    changedCellCount: 2, affectedVaccineOperations: [], financialOnly: true,
    reason, actor: context.ctx.PROFIN_WEB_CORRECTION_ACTOR_OVERRIDE_
  });
}

test("purchase-cost preview returns a checksummed write plan without applying it", () => {
  const context = makeContext();
  addPurchaseCostStubs(context);
  const result = context.ctx.profinWebAdapterGetCorrectionPreview_(context.request({
    kind: "PURCHASE_COST", operationId: "L-2026-001", newUnitCost: 12
  }), context.route);
  assert.equal(result.kind, "PURCHASE_COST");
  assert.equal(result.currentUnitCost, 10);
  assert.equal(result.newUnitCost, 12);
  assert.equal(result.changeCount, 1);
  assert.equal(result.checksum, "CHECK-1");
  assert.equal(result.canApply, true);
});

test("purchase-cost correction rejects stale preview and logs user actor on success", () => {
  const stale = makeContext();
  addPurchaseCostStubs(stale, { checksum: "CURRENT" });
  assert.throws(() => stale.ctx.profinWebAdapterRequestCorrection_(stale.request({
    kind: "PURCHASE_COST", operationId: "L-2026-001", expectedChecksum: "OLD",
    newUnitCost: 12, reason: "Звірка документа"
  }), stale.route), error => error.code === "PURCHASE_CHANGED_SINCE_PREVIEW");

  const current = makeContext();
  addPurchaseCostStubs(current);
  const result = current.ctx.profinWebAdapterRequestCorrection_(current.request({
    kind: "PURCHASE_COST", operationId: "L-2026-001", expectedChecksum: "CHECK-1",
    newUnitCost: 12, reason: "Звірка документа"
  }, "admin@example.test"), current.route);
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.newUnitCost, 12);
  assert.equal(current.ctx.PROFIN_WEB_CORRECTION_ACTOR_OVERRIDE_, "");
});

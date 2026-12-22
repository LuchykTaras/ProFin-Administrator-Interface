export const OPERATIONAL_COMMANDS_CONTRACT_VERSION =
  "PROFIN_OPERATIONAL_COMMANDS_PATCH_35_2026" as const;

export type CancelOperationInput = {
  operationId: string;
};

export type CancelOperationResult = {
  version: string;
  operationId: string;
  operationKind: string;
  eventId: string | null;
  status: "CANCELLED";
  warnings: string[];
};

export type ExpiryCorrectionPreviewInput = {
  kind: "INVENTORY_EXPIRY";
  lotId: string;
};

export type ExpiryCorrectionPreviewResult = {
  kind: "INVENTORY_EXPIRY";
  lotId: string;
  inventoryType: string;
  inventoryName: string;
  series: string;
  acceptedQuantity: number;
  expiryDate: string;
  canApply: boolean;
};

export type ExpiryCorrectionInput = {
  kind: "INVENTORY_EXPIRY";
  lotId: string;
  expectedExpiry: string;
  newExpiry: string;
  reason: string;
};

export type ExpiryCorrectionResult = {
  version: string;
  kind: "INVENTORY_EXPIRY";
  lotId: string;
  oldExpiry: string;
  newExpiry: string;
  eventId: string;
  status: "COMPLETED";
};

export type PurchaseCostCorrectionPreviewInput = {
  kind: "PURCHASE_COST";
  operationId: string;
  newUnitCost: number;
};

export type PurchaseCostCorrectionPreviewResult = {
  kind: "PURCHASE_COST";
  operationId: string;
  branchName: string;
  currentUnitCost: number;
  currentQuantity: number;
  currentAmount: number;
  newUnitCost: number;
  newPurchaseAmount: number;
  financialOnly: boolean;
  outstandingTransferred: number;
  blockers: string[];
  warnings: string[];
  changeCount: number;
  changesBySheet: Record<string, number>;
  checksum: string;
  canApply: boolean;
};

export type PurchaseCostCorrectionInput = {
  kind: "PURCHASE_COST";
  operationId: string;
  expectedChecksum: string;
  newUnitCost: number;
  reason: string;
};

export type PurchaseCostCorrectionResult = {
  kind: "PURCHASE_COST";
  status: "COMPLETED";
  eventId: string;
  operationId: string;
  oldUnitCost: number;
  newUnitCost: number;
  changedCellCount: number;
  affectedVaccineOperations: string[];
  financialOnly: boolean;
};

export type SimpleOperationCorrectionValues = {
  date: string;
  account: string;
  transferTo?: string;
  type: "Доходи" | "Витрати";
  category: string;
  article: string;
  doctor?: string;
  patientId?: string;
  unitPrice?: number | string | null;
  quantity?: number | string | null;
  amount: number | string;
  comment?: string;
};

export type SimpleOperationCorrectionPreviewInput = {
  kind: "SIMPLE_OPERATION";
  operationId: string;
};

export type SimpleOperationCorrectionPreviewResult = {
  kind: "SIMPLE_OPERATION";
  operationId: string;
  checksum: string;
  branchName: string;
  canApply: boolean;
  editableTypes: Array<"Доходи" | "Витрати">;
  operation: SimpleOperationCorrectionValues;
};

export type SimpleOperationCorrectionInput = {
  kind: "SIMPLE_OPERATION";
  operationId: string;
  expectedChecksum: string;
  operation: SimpleOperationCorrectionValues;
  reason: string;
};

export type SimpleOperationCorrectionResult = {
  kind: "SIMPLE_OPERATION";
  status: "COMPLETED";
  operationId: string;
  eventId: string;
  changedFieldCount: number;
};

export type CreateTransferInput = {
  routeId: string;
  sourceLotId: string;
  quantity: number;
  operationDate: string;
  expectedSourceBalance: number;
};

export type TransferRouteOption = {
  routeId: string;
  direction: "OUTGOING" | "INCOMING";
  counterpartyLocationId: string;
  counterpartyLocationName: string;
  counterpartyCode: string;
};

export type CreateTransferResult = {
  version: string;
  transferId: string;
  receiverLotId: string;
  sourceBranch: string;
  destinationBranch: string;
  inventoryType: string;
  inventoryName: string;
  quantity: number;
  status: string;
  warnings: string[];
};

export type AcceptTransferInput = {
  routeId: string;
  transferId: string;
};

export type AcceptTransferResult = {
  version: string;
  transferId: string;
  receiverLotId: string;
  sourceBranch: string;
  destinationBranch: string;
  inventoryType: string;
  inventoryName: string;
  quantity: number;
  transferStatus: string;
  warnings: string[];
};

export type CloseShiftInput = {
  actualCash: number;
  comment?: string | null;
};

export type CloseShiftStatus =
  | "MATCHED"
  | "NEEDS_REVIEW"
  | "INCOMPLETE"
  | "BLOCKED";

export type CloseShiftResult = {
  version: string;
  shiftId: string;
  shiftDate: string;
  periodStart: string;
  periodEnd: string;
  openingCash: number;
  cashIncome: number;
  cashExpense: number;
  collection: number;
  calculatedCash: number;
  actualCash: number;
  difference: number;
  status: CloseShiftStatus;
  sourceChecksum: string;
  sourceRowCount: number;
  problemOperationCount: number;
  helsiStatus: "NOT_CONNECTED" | "NOT_REQUIRED";
  warnings: string[];
};


export type IdempotentCommandResult<T> = {
  result: T;
  idempotencyReplayed: boolean;
};


// ============================================================
// Transfer planning
// ============================================================

export type TransferPlanInput = Omit<
  CreateTransferInput,
  "expectedSourceBalance"
>;

export type TransferPlanResult = {
  sourceLotId: string;

  inventoryName: string;
  inventoryType: string;

  series: string | null;
  expiryDate: string | null;

  sourceBranch: string;
  destinationBranch: string;

  quantity: number;
  sourceBalanceBefore: number;
  sourceBalanceAfter: number;

  operationDate: string;
  warnings: string[];
};


// ============================================================
// Incoming transfers
// ============================================================

export type IncomingTransferItem = {
  routeId: string;
  transferId: string;

  sourceLotId: string;
  receiverLotId: string;

  inventoryName: string;
  inventoryType: string;

  series: string | null;
  expiryDate: string | null;

  quantity: number;

  sourceBranch: string;
  destinationBranch: string;

  status: string;

  canAccept: boolean;
  canReturn: boolean;
};

export type TransferInboxResult = {
  checkedAt: string;
  items: IncomingTransferItem[];
};


// ============================================================
// Outgoing transfers
// ============================================================

export type OutgoingTransferItem = {
  routeId: string;
  transferId: string;

  sourceLotId: string;
  receiverLotId: string;

  inventoryName: string;
  inventoryType: string;

  series: string | null;
  quantity: number;

  sourceBranch: string;
  destinationBranch: string;

  status: string;
  pairedVerified: boolean;
};

export type TransferOutboxResult = {
  checkedAt: string;
  items: OutgoingTransferItem[];
};


// ============================================================
// Transfer returns
// ============================================================

export type ReturnTransferInput = {
  routeId: string;
  transferId: string;
};

export type ReturnTransferResult = {
  transferId: string;
  status: string;
  warnings: string[];
};

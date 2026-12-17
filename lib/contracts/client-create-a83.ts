export const CLIENT_CREATE_A83_VERSION =
  "PROFIN_CLIENT_CREATE_A83_PROD_V1" as const;

export type CreateClientA83Input = {
  name: string;
  birthDate: string;
  trustedPerson: string;
  trustedPhone: string;
};
export type ClientCreateA83Mode = "DRY_RUN" | "COMMIT";
export type ClientCreateA83Request = { mode: ClientCreateA83Mode; client: CreateClientA83Input };
export type ClientCreateA83DryRun = {
  version: typeof CLIENT_CREATE_A83_VERSION; mode: "DRY_RUN"; locationId: "main" | "alternatyva";
  sourceSheet: "Клієнтська база"; duplicateFound: boolean; destinationFree: boolean;
  ledgerReady: boolean; writeEnabled: boolean; readyForCommit: boolean; writesPerformed: false;
};
export type ClientCreateA83Committed = {
  version: typeof CLIENT_CREATE_A83_VERSION; mode: "COMMIT"; clientId: string;
  locationId: "main" | "alternatyva"; sourceSheet: "Клієнтська база"; replayed: boolean;
};
export type ClientCreateA83Result = ClientCreateA83DryRun | ClientCreateA83Committed;

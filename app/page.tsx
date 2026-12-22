"use client";

import Image
  from "next/image";

import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Boxes,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
  WalletCards
} from "lucide-react";

import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import type {
  ComponentType,
  ReactNode
} from "react";

import {
  OperationFormModal
} from "@/components/operation-form-modal";

import {
  ClientBirthdaysTopbar
} from "@/components/client-birthdays-topbar";

import {
  CancelOperationModal
} from "@/components/cancel-operation-modal";

import {
  OperationCorrectionModal
} from "@/components/operation-correction-modal";

import {
  ConnectedClientsPage
} from "@/components/clients/connected-clients-page";

import {
  Inventory
} from "@/components/inventory/inventory";

import {
  TransfersPage
} from "@/components/transfers/transfers-page";

import {
  getApiErrorMessage
} from "@/lib/client/api-client";

import {
  logoutSession
} from "@/lib/client/auth-api";

import {
  getInterfaceBootstrap,
  switchInterfaceLocation
} from "@/lib/client/interface-api";

import {
  getDictionaries,
  getCachedDictionaries,
  getDictionariesCacheStatus,
  clearDictionariesCache
} from "@/lib/client/dictionaries-api";
import { invalidateOperationPatientOptionsCache } from "@/lib/client/operation-patients-api";

import {
  BranchDictionaries
} from "@/components/dictionaries/branch-dictionaries";

import {
  cancelOperation
} from "@/lib/client/operational-commands-api";

import type {
  InterfaceBootstrapData,
  InterfaceServiceStatus
} from "@/lib/contracts/interface";

import type {
  OperationTypeOption
} from "@/lib/contracts/operations";

import OperationJournal from "@/components/journal/operation-journal";

import {
  ShiftClosingWorkspace
} from "@/components/shifts/shift-closing-workspace";


type NavKey =
  | "cash"
  | "journal"
  | "inventory"
  | "transfers"
  | "shift-close"
  | "clients"
  | "account"
  | "access";


type StatusTone =
  | "ok"
  | "warning"
  | "error"
  | "neutral";


type IconComponent =
  ComponentType<{
    size?: number;
    strokeWidth?: number;
  }>;


const navItems: Array<{
  key: NavKey;
  label: string;
  icon: IconComponent;
}> = [
  {
    key:
      "cash",

    label:
      "Каса",

    icon:
      WalletCards
  },

  {
    key:
      "journal",

    label:
      "Журнал операцій",

    icon:
      ClipboardList
  },

  {
    key:
      "inventory",

    label:
      "Склад",

    icon:
      Boxes
  },

  {
  key:
    "transfers",

  label:
    "Переміщення",

  icon:
    ArrowLeftRight
},

  {
    key:
      "shift-close",

    label:
      "Закриття зміни",

    icon:
      ClipboardCheck
  },

  {
    key:
      "clients",

    label:
      "База клієнтів",

    icon:
      Users
  },

  {
    key:
      "account",

    label:
      "Мій кабінет",

    icon:
      UserRound
  }
];


const accessNavItem: {
  key: NavKey;
  label: string;
  icon: IconComponent;
} = {
  key:
    "access",

  label:
    "Керування доступом",

  icon:
    ShieldCheck
};


const roleLabels = {
  CASHIER:
    "Касир",

  SENIOR_ADMIN:
    "Старший адміністратор",

  OWNER:
    "Власник",

  SYSTEM:
    "Системний сервіс"
} as const;


function AppLogo() {
  return (
    <div
      className="brand"

      style={{
        display:
          "flex",

        flexDirection:
          "column",

        alignItems:
          "flex-start",

        justifyContent:
          "center",

        gap:
          7,

        minHeight:
          86
      }}
    >
      <div
  style={{
    width:
      "175px",

    height:
      "74px",

    display:
      "flex",

    alignItems:
      "center",

    justifyContent:
      "center",

    borderRadius:
      "12px",

    background:
      "#ffffff",

    border:
      "1px solid rgba(0, 0, 0, 0.08)",

    boxShadow:
      "0 2px 8px rgba(0, 0, 0, 0.08)",

    padding:
      "4px 8px",

    overflow:
      "hidden"
  }}
>
        <Image
          src=
            "/profin-logo.png"

          alt=
            "ProFin"

          width={
            1766
          }

          height={
            724
          }

          priority

          style={{
            display:
              "block",

            width:
              "155px",

            height:
              "auto",

            objectFit:
              "contain"
          }}
        />
      </div>

      <span
        style={{
          fontSize:
            10,

          opacity:
            0.62,

          letterSpacing:
            "0.08em"
        }}
      >
        PROFIN OS
      </span>
    </div>
  );
}


function StatusPill({
  children,
  tone = "ok"
}: {
  children:
    ReactNode;

  tone?:
    StatusTone;
}) {
  return (
    <span
      className={
        `status-pill status-${tone}`
      }
    >
      <span
        className=
          "status-dot"
      />

      {
        children
      }
    </span>
  );
}


function MetricCard({
  icon: Icon,
  label,
  value,
  helper,
  accent = "green"
}: {
  icon:
    IconComponent;

  label:
    string;

  value:
    string;

  helper:
    string;

  accent?:
    "green" |
    "orange" |
    "red" |
    "blue";
}) {
  return (
    <article
      className={
        `metric-card accent-${accent}`
      }
    >
      <div
        className=
          "metric-label"
      >
        <Icon
          size={19}
        />

        <span>
          {
            label
          }
        </span>
      </div>

      <strong>
        {
          value
        }
      </strong>

      <span
        className=
          "metric-helper"
      >
        {
          helper
        }
      </span>
    </article>
  );
}


function QuickAction({
  icon: Icon,
  title,
  subtitle,
  tone,
  disabled = false,
  onClick,
  onIntent
}: {
  icon:
    IconComponent;

  title:
    string;

  subtitle:
    string;

  tone:
    string;

  disabled?:
    boolean;

  onClick?:
    () => void;

  onIntent?:
    () => void;
}) {
  return (
    <button
      type="button"

      className=
        "quick-action"

      disabled={
        disabled
      }

      onClick={
        onClick
      }

      onPointerEnter={
        onIntent
      }

    onPointerDown={
     onIntent
     }

    onFocus={
     onIntent
     }
    >
      <span
        className={
          `quick-icon ${tone}`
        }
      >
        <Icon
          size={24}
        />
      </span>

      <strong>
        {
          title
        }
      </strong>

      <span>
        {
          subtitle
        }
      </span>
    </button>
  );
}


function getLocationDisplayName(
  locationName: string
): string {
  const name = locationName.trim();

  if (
    name === "Основна" ||
    name === "Бабурка"
  ) {
    return "Бабурка";
  }

  if (
    name === "Альтернатива Бабурка" ||
    name === "Альтернатива"
  ) {
    return "Альтернатива";
  }

  return name;
}


function formatDate(
  date: Date,
  timezone: string
) {
  return new Intl
    .DateTimeFormat(
      "uk-UA",
      {
        timeZone:
          timezone,

        day:
          "2-digit",

        month:
          "2-digit",

        year:
          "numeric"
      }
    )
    .format(
      date
    );
}


function formatDateTime(
  value: string,
  timezone: string
) {
  const date =
    new Date(
      value
    );


  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "—";
  }


  return new Intl
    .DateTimeFormat(
      "uk-UA",
      {
        timeZone:
          timezone,

        day:
          "2-digit",

        month:
          "2-digit",

        year:
          "numeric",

        hour:
          "2-digit",

        minute:
          "2-digit"
      }
    )
    .format(
      date
    );
}


function serviceTone(
  status:
    InterfaceServiceStatus
): StatusTone {
  if (
    status ===
    "OK"
  ) {
    return "ok";
  }


  if (
    status ===
    "NOT_CONNECTED"
  ) {
    return "warning";
  }


  return "error";
}


export default function Home() {
  const [
    active,
    setActive
  ] =
    useState<NavKey>(
      "cash"
    );


  const [
    operationModalOpen,
    setOperationModalOpen
  ] =
    useState(
      false
    );


  const [
    selectedOperationType,
    setSelectedOperationType
  ] =
    useState<
      string |
      null
    >(
      null
    );

const [
  newClientMode,
  setNewClientMode
] =
  useState(
    false
  );


const [
  birthdayRefreshKey,
  setBirthdayRefreshKey
] =
  useState(
    0
  );

const [clientRefreshKey, setClientRefreshKey] = useState(0);

/*
 * PATCH A8.5.2
 * Client directory connection status.
 * Independent from Cash domain adapter.
 */
const [
  clientDirectoryConnection,
  setClientDirectoryConnection
] = useState<{
  contextKey: string;
  ready: boolean;
} | null>(null);

const [
  transferConnection,
  setTransferConnection
] = useState<{
  contextKey: string;
  readReady: boolean;
  writeReady: boolean;
} | null>(null);

const reportTransferConnection = useCallback(
  (
    contextKey: string,
    readReady: boolean,
    writeReady: boolean
  ) => {
    setTransferConnection(previous => {
      if (
        previous?.contextKey === contextKey &&
        previous.readReady === readReady &&
        previous.writeReady === writeReady
      ) {
        return previous;
      }

      return {
        contextKey,
        readReady,
        writeReady
      };
    });
  },
  []
);

  const [
    operationTypes,
    setOperationTypes
  ] =
    useState<
      OperationTypeOption[]
    >(
      []
    );


  const [
    operationTypesLoading,
    setOperationTypesLoading
  ] =
    useState(
      true
    );


  const [
    operationTypesError,
    setOperationTypesError
  ] =
    useState(
      ""
    );


  const [
    domainAdapterStatus,
    setDomainAdapterStatus
  ] =
    useState<
      InterfaceServiceStatus
    >(
      "NOT_CONNECTED"
    );


  const [
    bootstrap,
    setBootstrap
  ] =
    useState<
      InterfaceBootstrapData |
      null
    >(
      null
    );

    const dictionariesStartedRef =
  useRef<string | null>(null);

  const [
    loading,
    setLoading
  ] =
    useState(
      true
    );


    const [
    loggingOut,
    setLoggingOut
  ] =
    useState(
      false
    );


  const [
    switchingLocation,
    setSwitchingLocation
  ] =
    useState(
      false
    );


  const [
    locationSwitchError,
    setLocationSwitchError
  ] =
    useState(
      ""
    );


  const [
  cancelModalOpen,
  setCancelModalOpen
] =
  useState(
    false
  );


const [
  correctionModalOpen,
  setCorrectionModalOpen
] =
  useState(false);


const [
  cancellingOperation,
  setCancellingOperation
] =
  useState(
    false
  );


  const [
    cancelOperationMessage,
    setCancelOperationMessage
  ] =
    useState(
      ""
    );


  const [
    cancelOperationError,
    setCancelOperationError
  ] =
    useState(
      ""
    );


  const [
    error,
    setError
  ] =
    useState(
      ""
    );

    const markDomainAdapterReady =
    useCallback(
      () => {
        setDomainAdapterStatus(
          "OK"
        );
      },
      []
    );

  useEffect(
    () => {
      const controller =
        new AbortController();


      async function loadBootstrap() {
        try {
          const data =
            await getInterfaceBootstrap(
              controller.signal
            );


          if (
            controller
              .signal
              .aborted
          ) {
            return;
          }


          setBootstrap(
            data
          );
        } catch (
          loadError
        ) {
          if (
            controller
              .signal
              .aborted
          ) {
            return;
          }


          console.error(
            loadError
          );


          const message =
            getApiErrorMessage(
              loadError,

              "Не вдалося отримати контекст інтерфейсу."
            );


          if (
            message ===
              "Сесія відсутня або завершилася."
          ) {
            window.location.replace(
              "/login"
            );

            return;
          }


          setError(
            message
          );
        } finally {
          if (
            !controller
              .signal
              .aborted
          ) {
            setLoading(
              false
            );
          }
        }
      }


      void loadBootstrap();


      return () => {
        controller.abort();
      };
    },
    []
  );


    useEffect(

    () => {

      if (

        !bootstrap

      ) {

        return;

      }

      /*
       * PATCH 46
       *
       * Схему проведення операцій
       * завантажуємо тільки для Каси.
       *
       * Journal не повинен чекати або
       * конкурувати з form-schema
       * Apps Script READ-запитами.
       */
            if (
        active !==
          "cash"
      ) {
        setOperationTypesLoading(
          false
        );

        return;
      }

      /*
       * Schema вже отримана.
       *
       * При поверненні Journal → Cash
       * повторно Apps Script не чіпаємо.
       */
      if (
        operationTypes.length >
          0 &&
        domainAdapterStatus ===
          "OK"
      ) {
        setOperationTypesLoading(
          false
        );

        return;
      }

      const dictionaryBootstrap = bootstrap;
      if (!dictionaryBootstrap || !dictionaryBootstrap.permissions.operationCreate) {
        setOperationTypes(
          []
        );

        setDomainAdapterStatus(
          "NOT_CONNECTED"
        );

        setOperationTypesLoading(
          false
        );

        return;
      }


      const controller =
        new AbortController();


      async function loadOperationTypes() {
  setOperationTypesLoading(true);
  setOperationTypesError("");

        try {
          const dictionaries =
            await getDictionaries(dictionaryBootstrap);


          if (
            controller
              .signal
              .aborted
          ) {
            return;
          }


          const enabledTypes: OperationTypeOption[] =
            dictionaries.operationTypes.map(value => ({
              value,
              label: value,
              enabled: true,
              source: "DOMAIN"
            }));


          setOperationTypes(
            enabledTypes
          );


          setDomainAdapterStatus(
            "OK"
          );

      } catch (
  loadError
) {
  if (
    controller
      .signal
      .aborted
  ) {
    return;
  }


  const message =
    getApiErrorMessage(
      loadError,

      "Не вдалося отримати доступні типи операцій."
    );


  console.warn(
    "[DOMAIN_ADAPTER_ERROR]",
    message
  );


  setOperationTypes(
    []
  );


  setDomainAdapterStatus(
    "ERROR"
  );


  setOperationTypesError(
    message
  );

} finally {
          if (
            !controller
              .signal
              .aborted
          ) {
            setOperationTypesLoading(
              false
            );
          }
        }
      }

      void loadOperationTypes();

      return () => {
        controller.abort();
      };
    },
        [
      bootstrap,
      active
    ]
  );

  useEffect(() => {
    if (!bootstrap || !bootstrap.permissions.operationCreate) {
      dictionariesStartedRef.current = null;
      clearDictionariesCache();
      return;
    }

    if (loading || operationTypesLoading) {
      return;
    }

    const current = bootstrap;
    const context = current.context;

    const key = JSON.stringify([
      context.userId,
      context.role,
      context.sessionExpiresAt,
      context.projectId,
      context.locationId,
      context.activeYear
    ]);

    if (dictionariesStartedRef.current === key) {
      return;
    }

    dictionariesStartedRef.current = key;

    const diagnostics =
      new URLSearchParams(window.location.search)
        .get("perf16diag") === "1";

    async function loadDictionaries() {
      try {
        if (!diagnostics) {
          await getDictionaries(current);
          return;
        }

        const startedAt = performance.now();

        const [first, second, third] =
          await Promise.all([
            getDictionaries(current),
            getDictionaries(current),
            getDictionaries(current)
          ]);

        const firstLoadMs =
          performance.now() - startedAt;

        if (dictionariesStartedRef.current !== key) {
          return;
        }

        const cached = getCachedDictionaries(current);

        if (!cached) {
          return;
        }

        const ramStartedAt = performance.now();

        const repeated = await getDictionaries(current);

        const ramReadMs =
          performance.now() - ramStartedAt;

        if (dictionariesStartedRef.current !== key) {
          return;
        }

        console.table({
          test: "PERF16.5",
          ...getDictionariesCacheStatus(),
          concurrentCalls: 3,
          identical:
            JSON.stringify(first) === JSON.stringify(second) &&
            JSON.stringify(first) === JSON.stringify(third) &&
            JSON.stringify(first) === JSON.stringify(repeated),
          independentCopies:
            first !== second && first !== repeated,
          firstLoadMs: Number(firstLoadMs.toFixed(2)),
          ramReadMs: Number(ramReadMs.toFixed(3)),
          appsScriptMs: first.durationMs,
          serverTotalMs: first.totalDurationMs
        });
      } catch (error) {
        if (
          dictionariesStartedRef.current !== key ||
          (error instanceof DOMException &&
            error.name === "AbortError")
        ) {
          return;
        }

        console.warn(
          "[PROFIN_DICTIONARIES_ERROR]",
          getApiErrorMessage(
            error,
            "Не вдалося завантажити довідники."
          )
        );
      }
    }

    void loadDictionaries();
  }, [bootstrap, loading, operationTypesLoading]);

  useEffect(() => {
    if (!bootstrap?.permissions.operationCreate) return;
    const timer = window.setInterval(() => {
      void getDictionaries(bootstrap).catch(() => undefined);
    }, 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [bootstrap]);

  useEffect(() => {
    if (!bootstrap?.permissions.operationCreate) return;
    const onDictionariesUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ locationId?: string }>).detail;
      if (detail?.locationId && detail.locationId !== bootstrap.context.locationId) return;
      const current = getCachedDictionaries(bootstrap);
      if (!current) return;
      setOperationTypes(current.operationTypes.map(value => ({
        value, label: value, enabled: true, source: "DOMAIN"
      })));
    };
    window.addEventListener("profin:dictionaries-updated", onDictionariesUpdated);
    return () => window.removeEventListener("profin:dictionaries-updated", onDictionariesUpdated);
  }, [bootstrap]);

  async function logout() {
    if (
      loggingOut
    ) {
      return;
    }


    setLoggingOut(
      true
    );

    setError(
      ""
    );


    try {
      await logoutSession();


      window.location.href =
        "/login";
    } catch (
      logoutError
    ) {
      console.error(
        logoutError
      );


      setError(
        getApiErrorMessage(
          logoutError,

          "Не вдалося завершити сесію."
        )
      );
        } finally {
      setLoggingOut(
        false
      );
    }
  }


  async function switchLocation(
    locationId: string
  ) {
    if (
      switchingLocation ||
      locationId ===
        bootstrap?.context
          .locationId
    ) {
      return;
    }


    setSwitchingLocation(
      true
    );


    setLocationSwitchError(
      ""
    );


    try {
      await switchInterfaceLocation(
        locationId
      );


      /*
       * Повний reload тут навмисний.
       *
       * Після зміни session.location_id
       * потрібно заново отримати:
       *
       * - bootstrap;
       * - schema;
       * - journal;
       * - birthdays;
       * - permissions/context;
       * - domain adapter state.
       *
       * Нічого від попередньої
       * філії не залишаємо у React state.
       */
      window.location.reload();

    } catch (
      switchError
    ) {
      console.error(
        switchError
      );


      setLocationSwitchError(
        getApiErrorMessage(
          switchError,
          "Не вдалося перемкнути філію."
        )
      );


      setSwitchingLocation(
        false
      );
    }
  }


  async function requestOperationCancellation(
  operationId: string
) {
  if (
    cancellingOperation
  ) {
    return;
  }


  const normalizedOperationId =
    operationId.trim();


  setCancelOperationError(
    ""
  );


  setCancelOperationMessage(
    ""
  );


  if (
    !normalizedOperationId
  ) {
    setCancelOperationError(
      "Вкажіть точний ID операції."
    );

    return;
  }


  setCancellingOperation(
    true
  );


  try {
    const response =
      await cancelOperation({
        input: {
          operationId:
            normalizedOperationId
        },

        idempotencyKey:
          `profin-web-cancel-${normalizedOperationId}`
      });


    const warnings =
      response
        .result
        .warnings
        ?.filter(
          warning =>
            Boolean(
              warning?.trim()
            )
        ) ??
      [];


    setCancelOperationMessage(
      [
        `Операцію ${response.result.operationId} скасовано.`,

        response.idempotencyReplayed
          ? "Повторний запит оброблено без дубля."
          : "",

        ...warnings
      ]
        .filter(
          Boolean
        )
        .join(
          " "
        )
    );

  } catch (
    cancelError
  ) {
    setCancelOperationError(
      getApiErrorMessage(
        cancelError,
        "Не вдалося скасувати операцію."
      )
    );

  } finally {
    setCancellingOperation(
      false
    );
  }
}



  if (
    loading
  ) {
    return (
      <main
        className=
          "bootstrap-state"
      >
        <div
          className=
            "bootstrap-card"
        >
          <Activity
            size={28}
          />

          <h1>
            ProFin OS
          </h1>

          <p>
            Завантажуємо
            дозволений контекст
            сесії…
          </p>
        </div>
      </main>
    );
  }


  if (
    error ||
    !bootstrap
  ) {
    return (
      <main
        className=
          "bootstrap-state"
      >
        <div
          className=
            "bootstrap-card error"
        >
          <AlertTriangle
            size={28}
          />

          <h1>
            Доступ недоступний
          </h1>

          <p>
            {
              error ||
              "Сесія відсутня або завершилася."
            }
          </p>

          <small>
            Для продовження роботи
            увійдіть у свій обліковий
            запис через сторінку входу.

            Якщо проблема повторюється,
            зверніться до адміністратора
            ProFin OS.
          </small>
        </div>
      </main>
    );
  }


    const context =
    bootstrap.context;


  const currentRoute =
    bootstrap
      .availableLocations
      .find(
        location =>
          location.locationId ===
            context.locationId
      ) ??
    null;


  /*
   * OWNER та SYSTEM мають
   * окремий пункт меню для
   * керування користувачами.
   *
   * CASHIER та SENIOR_ADMIN
   * цей пункт узагалі не бачать.
   */
  const canManageAccess =
    context.role ===
      "OWNER" ||
    context.role ===
      "SYSTEM";


  const visibleNavItems =
    canManageAccess
      ? [
          ...navItems,
          accessNavItem
        ]
      : navItems;


  const roleLabel =
    roleLabels[
      context.role
    ];


  const avatarLetter =
    context
      .displayName
      .trim()
      .charAt(0)
      .toUpperCase() ||
    "П";


    const currentDate =
    formatDate(
      new Date(),
      context.timezone
    );

  /*
   * PATCH A8.5.2
   * Current authorized branch context.
   */
  const activeContextKey =
    `${context.projectId}:${context.locationId}:${context.activeYear}`;

  /*
   * Client-directory HTTP readiness.
   * Never reuse another branch status.
   */
  const clientsReadReady =
    clientDirectoryConnection?.contextKey === activeContextKey &&
    clientDirectoryConnection.ready;

  const domainReady =
    bootstrap
      .domainCommandsReady ||
    domainAdapterStatus ===
      "OK";

      const transferReadReady =
  transferConnection?.contextKey === activeContextKey &&
  transferConnection?.readReady === true;

     const transferWriteReady =
  transferReadReady &&
  transferConnection?.writeReady === true;


    const domainUnavailableText =
    operationTypesError
      ? (
          currentRoute
            ?.routeMode ===
            "TEST"
            ? "TEST adapter недоступний"
            : "Domain adapter недоступний"
        )
      : "Очікує domain adapter";


  return (
    <div
      className=
        "app-shell"
    >
      <aside
        className=
          "sidebar"
      >
        <AppLogo />


        <nav
          className=
            "nav"
        >
          {
            visibleNavItems.map(
              ({
                key,
                label,
                icon: Icon
              }) => (
                <button
                  type="button"

                  key={
                    key
                  }

                  onClick={
                    () => {
                      /*
                       * Керування доступом —
                       * окрема OWNER/SYSTEM
                       * сторінка.
                       */
                      if (
                        key ===
                          "access"
                      ) {
                        window.location.href =
                          "/admin/users";

                        return;
                      }


                      setActive(
                        key
                      );
                    }
                  }

                  className={
                    active === key
                      ? "nav-item active"
                      : "nav-item"
                  }
                >
                  <Icon
                    size={20}
                    strokeWidth={2}
                  />

                  <span>
                    {
                      label
                    }
                  </span>
                </button>
              )
            )
          }
        </nav>


        <div
          className=
            "session-card"
        >
          <div
            className=
              "session-title"
          >
            <ShieldCheck
              size={18}
            />

            <strong>
              Сесія активна
            </strong>
          </div>

          <span>
            Діє до:
          </span>

          <span>
            {
              formatDateTime(
                context
                  .sessionExpiresAt,

                context
                  .timezone
              )
            }
          </span>
        </div>


        <div
          className=
            "sidebar-footer"
        >
          <span>
            ProFin OS 2026
          </span>

          <span>
            Administrator Interface
          </span>
        </div>
      </aside>


      <main
        className=
          "main"
      >
        <header
          className=
            "topbar"
        >
          <div
            className=
              "topbar-title"
          >
            <button
              type="button"

              className=
                "icon-button mobile-menu"

              aria-label=
                "Меню"
            >
              <Menu
                size={21}
              />
            </button>

            <h1>
              {
                visibleNavItems.find(
                  item =>
                    item.key ===
                    active
                )?.label ??
                "Каса"
              }
            </h1>
          </div>


          <div
            className=
              "topbar-controls"
          >
                        <label
              className={
                currentRoute
                  ?.routeMode ===
                    "TEST"
                  ? "selector branch-selector selector-test"
                  : "selector branch-selector"
              }
              title=
                "Активна філія"
            >
              <Building2
                size={17}
              />


              <span
                className=
                  "branch-selector-label"
              >
                Філія:
              </span>


              <select
                aria-label=
                  "Активна філія"

                value={
                  context
                    .locationId
                }

                disabled={
                  switchingLocation ||
                  bootstrap
                    .availableLocations
                    .length <= 1
                }

                onChange={
                  event => {
                    void switchLocation(
                      event.target.value
                    );
                  }
                }
              >
                {
                  bootstrap
                    .availableLocations
                    .map(
                      location => (
                        <option
                          key={
                            location.locationId
                          }

                          value={
                            location.locationId
                          }
                                                >
                          {
                            getLocationDisplayName(
                              location.locationName
                            )
                          }

                          {
                            location.routeMode ===
                              "TEST"
                              ? " [TEST]"
                              : ""
                          }
                        </option>
                      )
                    )
                }
              </select>


                            {
                currentRoute
                  ?.routeMode ===
                    "TEST" &&
                (
                  <span
                    className=
                      "route-mode-badge"
                  >
                    TEST
                  </span>
                )
              }
            </label>


            <div
  className=
    "selector selector-locked"
>
  <CalendarDays
    size={17}
  />

  <span>
    {
      currentDate
    }
  </span>
</div>


<ClientBirthdaysTopbar
  refreshKey={
    birthdayRefreshKey
  }
/>


<button
  type="button"

  className=
    "bell"

  aria-label=
    "Повідомлення"
>
  <Bell
    size={20}
  />
</button>


            <button
              type="button"

              className=
                "profile"
            >
              <span
                className=
                  "avatar"
              >
                {
                  avatarLetter
                }
              </span>

              <span>
                <strong>
                  {
                    context
                      .displayName
                  }
                </strong>

                <small>
                  {
                    roleLabel
                  }
                </small>
              </span>
            </button>
                    </div>
        </header>


        {
          locationSwitchError &&
          (
            <div
              className=
                "route-switch-error"

              role=
                "alert"
            >
              <AlertTriangle
                size={17}
              />

              <span>
                {
                  locationSwitchError
                }
              </span>
            </div>
          )
        }


        {
          active ===
            "cash" &&
          (
            <div
              className=
          "dashboard cash-dashboard"
            >
              {
                !domainReady &&
                (
                  <section
                    className=
                      "integration-banner"
                  >
                    <AlertTriangle
                      size={18}
                    />

                    <div>
                      <strong>
                        Доменне ядро ще
                        не підключене
                        до вебінтерфейсу
                      </strong>

                      <span>
                        Контекст сесії
                        вже працює.
                        Реальні
                        операції не
                        підміняються
                        mock-даними.
                      </span>
                    </div>
                  </section>
                )
              }


              <section
                className=
                  "metric-grid"
              >
                <MetricCard
                  icon={
                    ClipboardList
                  }

                  label=
                    "Операцій сьогодні"

                  value="—"

                  helper={
                    domainUnavailableText
                  }
                />


                <MetricCard
                  icon={
                    ClipboardCheck
                  }

                  label=
                    "Очікують дії"

                  value="—"

                  helper={
                    domainUnavailableText
                  }

                  accent=
                    "orange"
                />


                <MetricCard
                  icon={
                    Boxes
                  }

                  label=
                    "Переміщення"

                  value="—"

                  helper={
                    domainUnavailableText
                  }

                  accent=
                    "blue"
                />


                <MetricCard
                  icon={
                    AlertTriangle
                  }

                  label=
                    "Низький залишок"

                  value="—"

                  helper={
                    domainUnavailableText
                  }

                  accent=
                    "red"
                />
              </section>


              <section
                className=
                  "quick-section card"
              >
                <div
                  className=
                    "section-heading"
                >
                  <h2>
                    Швидкі дії
                  </h2>
                </div>


                {
                  operationTypesLoading &&
                  (
                    <div
                      className=
                        "data-empty-state compact"
                    >
                      <Activity
                        size={24}
                      />

                      <strong>
                        Завантажуємо
                        типи операцій
                      </strong>
                    </div>
                  )
                }


                {
                  !operationTypesLoading &&
                  operationTypesError &&
                  (
                    <div
                      className=
                        "data-empty-state compact"
                    >
                      <AlertTriangle
                        size={24}
                      />

                      <strong>
                        Не вдалося
                        отримати типи
                        операцій
                      </strong>

                      <span>
                        {
                          operationTypesError
                        }
                      </span>
                    </div>
                  )
                }


                {
                  !operationTypesLoading &&
                  !operationTypesError &&
                  (
                    <>
                      <div
                        className=
                          "quick-grid"

                        style={{
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(190px, 1fr))"
                        }}
                      >
                        {
                          operationTypes.map(
                            operationType => (
                              <QuickAction
                                key={
                                  operationType.value
                                }

                                icon={
                                  Plus
                                }

                                title={
                                  operationType.label
                                }

                                subtitle=
                                  "Відкрити форму"

                                tone=
                                  "green"

                              onClick={
                                   () => {
                                     setNewClientMode(false);

                                    setSelectedOperationType(
                                      operationType.value
                                    );

                                    setOperationModalOpen(
                                      true
                                    );
                                  }
                                }
                              />
                            )
                                                    )
                        }


                        <QuickAction
                          icon={
                            UserPlus
                          }

                          title=
                            "Додати нового пацієнта у Базу клієнтів"

                          subtitle={
                            bootstrap
                              .permissions
                              .operationCreate
                              ? (
                                  domainReady
                                    ? "Створити картку пацієнта"
                                    : "Очікує domain adapter"
                                )
                              : "Недостатньо прав"
                          }

                          tone=
                            "purple"

                          disabled={
                            !bootstrap
                              .permissions
                              .operationCreate ||
                            !domainReady
                          }

                          onClick={
                            () => {
                              setSelectedOperationType(
                                null
                              );


                              setNewClientMode(
                                true
                              );


                              setOperationModalOpen(
                                true
                              );
                            }
                          }
                        />
                      </div>





                      <div
  className=
    "cash-cancel-action"

  style={{
    width:
      "min(280px, 100%)",

    marginTop:
      14
  }}
>
  <QuickAction
    icon={
      RotateCcw
    }

    title={
      cancellingOperation
        ? "Скасування…"
        : "Скасувати операцію"
    }

    subtitle={
      bootstrap
        .permissions
        .cancellationRequest
        ? (
            domainReady
              ? "Скасувати проведену операцію за ID"
              : "Очікує domain adapter"
          )
        : "Недостатньо прав"
    }

    tone=
      "red"

    disabled={
      !bootstrap
        .permissions
        .cancellationRequest ||
      !domainReady ||
      cancellingOperation
    }

    onClick={
      () => {
        setCancelOperationError(
          ""
        );


        setCancelOperationMessage(
          ""
        );


        setCancelModalOpen(
          true
        );
      }
    }
  />
</div>
<div
  className="cash-correction-action"
  style={{ width: "min(280px, 100%)", marginTop: 10 }}
>
  <QuickAction
    icon={CalendarDays}
    title="Корекція операцій"
    subtitle={
      bootstrap.permissions.correctionRequest
        ? (domainReady ? "Корекція терміну прийнятої партії" : "Очікує domain adapter")
        : "Недостатньо прав"
    }
    tone="green"
    disabled={!bootstrap.permissions.correctionRequest || !domainReady}
    onClick={() => setCorrectionModalOpen(true)}
  />
</div>
</>
                  )
                }
              </section>


              <div
                className=
                  "content-grid"
              >
                <section
                  className=
                    "card operations-card"
                >
                  <div
                    className=
                      "section-heading"
                  >
                    <div>
                      <h2>
                        Останні операції
                      </h2>

                      <p>
                        Поточна
                        дозволена
                        локація
                      </p>
                    </div>
                  </div>


                  <div
                    className=
                      "data-empty-state"
                  >
                    <ClipboardList
                      size={26}
                    />

                    <strong>
                      Журнал ще не
                      підключений
                    </strong>

                    <span>
                      Дані з «Бази
                      операцій»
                      зʼявляться через
                      дозволений
                      server API.
                    </span>
                  </div>
                </section>


                <aside
                  className=
                    "right-column"
                >
                  <section
                    className=
                      "card inventory-card"
                  >
                    <div
                      className=
                        "section-heading compact"
                    >
                      <h2>
                        Склад —
                        оперативні
                        залишки
                      </h2>
                    </div>

                    <div
                      className=
                        "data-empty-state compact"
                    >
                      <Boxes
                        size={26}
                      />

                      <strong>
                        Склад ще не
                        підключений
                      </strong>

                      <span>
                        Партії та FEFO
                        будуть отримані
                        із чинного
                        domain core.
                      </span>
                    </div>
                  </section>


                  <section
                    className=
                      "card notifications"
                  >
                    <div
                      className=
                        "section-heading compact"
                    >
                      <h2>
                        Стан інтеграції
                      </h2>
                    </div>

                    <div
                      className=
                        "integration-list"
                    >
                      <StatusPill
                        tone="ok"
                      >
                        Server API
                      </StatusPill>

                      <StatusPill
                        tone="ok"
                      >
                        Control-plane DB
                      </StatusPill>

                      <StatusPill
                        tone={
                          serviceTone(
                            domainAdapterStatus
                          )
                        }
                      >
                        Apps Script adapter
                      </StatusPill>
                    </div>
                  </section>
                </aside>
              </div>
            </div>
          )
        }


          <div
  className=
    "dashboard"

  hidden={
    active !==
      "journal"
  }

  aria-hidden={
    active !==
      "journal"
  }
>
  <OperationJournal
    active={
      active ===
        "journal"
    }

    onAdapterReady={
      markDomainAdapterReady
    }
  />
</div>


  <div
  className=
    "dashboard"

  hidden={
    active !==
      "inventory"
  }

  aria-hidden={
    active !==
      "inventory"
  }
>
  <Inventory
    active={
      active ===
        "inventory"
    }

    onAdapterReady={
      markDomainAdapterReady
    }
  />
</div>

<div
  className=
    "dashboard"

  hidden={
    active !==
      "transfers"
  }

  aria-hidden={
    active !==
      "transfers"
  }
>
 <TransfersPage
  active={active === "transfers"}
  contextKey={activeContextKey}
  onConnectionStatus={reportTransferConnection}
/>
</div>

<div
  className=
    "dashboard"

  hidden={
    active !==
      "clients"
  }

  aria-hidden={
    active !==
      "clients"
  }

>
    <ConnectedClientsPage
    onClientCreated={() => {
      setBirthdayRefreshKey(value => value + 1);
    }}

    onDirectoryReadStatus={(ready) => {
      setClientDirectoryConnection({
        contextKey: activeContextKey,
        ready
      });
    }}

    key={activeContextKey}
    contextKey={activeContextKey}
    refreshKey={clientRefreshKey}
    active={
      active ===
        "clients"
    }

    canCreateClient={
      bootstrap.permissions.operationCreate &&
      context.role !== "CASHIER"
    }

onAdapterReady={
  markDomainAdapterReady
}

    onCreateClient={
  () => {
    /*
     * PATCH A6-ASYNC
     *
     * ConnectedClientsPage вже виконав
     * асинхронну перевірку LIGHT schema.
     *
     * Повторний prefetch тут заборонений.
     */

    setSelectedOperationType(
      null
    );

    setNewClientMode(
      true
    );

    setOperationModalOpen(
      true
    );
  }
}
    />
</div>

{
  active === "shift-close" &&
  (
    <ShiftClosingWorkspace
  active={active === "shift-close"}
  activeYear={context.activeYear}
  contextKey={[
    context.projectId,
    context.locationId,
    context.activeYear
  ].join(":")}
  branch={getLocationDisplayName(context.locationName)}
  administrator={context.displayName}
  role={context.role}
/>
  )
}

{
  active !==
    "cash" &&
  active !==
    "access" &&
  active !==
    "journal" &&
  active !==
    "inventory" &&
  active !==
    "transfers" &&
  active !==
    "clients" &&
  active !==
    "shift-close" &&
  (
            <section
              className=
                "placeholder-page card"
            >
              <div
                className=
                  "placeholder-icon"
              >
             <UserRound
             size={34}
             />
              </div>


              <span
                className=
                  "eyebrow"
              >
                Server-side context
              </span>


              <h2>
                {
                  visibleNavItems.find(
                    item =>
                      item.key ===
                      active
                  )?.label
                }
              </h2>

              {
              active ===
              "account" &&
                (
                  <div
                    className=
                      "access-card"
                  >
                    <div>
                      <span>
                        Користувач
                      </span>

                      <strong>
                        {
                          context
                            .displayName
                        }
                      </strong>
                    </div>


                    <div>
                      <span>
                        Роль
                      </span>

                      <strong>
                        {
                          roleLabel
                        }
                      </strong>
                    </div>


                    <div>
                      <span>
                        Локація
                      </span>

                        <strong>
                        {
                          getLocationDisplayName(
                            context.locationName
                          )
                        }
                      </strong>
                    </div>


                    <div>
                      <span>
                        Проєкт
                      </span>

                      <strong>
                        {
                          context
                            .projectName
                        }
                      </strong>
                    </div>


                    <div>
                      <span>
                        Активний рік
                      </span>

                      <strong>
                        {
                          context
                            .activeYear
                        }
                      </strong>
                    </div>


                    <div>
                      <span>
                        Сесія
                      </span>

                      <StatusPill>
                        Активна
                      </StatusPill>
                    </div>


                    <button
                      type="button"
                      className=
                        "danger-button"
                      onClick={
                        logout
                      }
                      disabled={
                        loggingOut
                      }
                    >
                      <LogOut
                        size={18}
                      />

                      {
                        loggingOut
                          ? "Вихід…"
                          : "Вийти"
                      }
                                        </button>
                  </div>
                )
              }

              {active === "account" &&
                bootstrap.permissions.operationCreate && (
                  <BranchDictionaries
                    key={JSON.stringify([
                      context.userId,
                      context.role,
                      context.sessionExpiresAt,
                      context.projectId,
                      context.locationId,
                      context.activeYear
                    ])}
                    bootstrap={bootstrap}
                    branchName={getLocationDisplayName(
                      context.locationName
                    )}
                  />
                )}

            </section>
          )
        }




        <footer
          className=
            "system-footer"
        >
          <div
            className=
              "footer-segment"
          >
            <span
              className=
                "footer-label"
            >
              Підключення
            </span>

            <div
              className=
                "footer-items"
            >
              <StatusPill
                tone="ok"
              >
                <Database
                  size={14}
                />

                API / DB
              </StatusPill>

                            <StatusPill
  tone={
    active === "clients"
      ? (
          clientsReadReady
            ? "ok"
            : "warning"
        )
      : active === "transfers"
        ? (
            transferReadReady
              ? "ok"
              : "warning"
          )
        : serviceTone(
            domainAdapterStatus
          )
  }
>
  <FileSpreadsheet
    size={14}
  />

  {
    active === "clients"
      ? "Клієнтська база · Apps Script"
      : active === "transfers"
        ? "Переміщення · Apps Script"
        : "Apps Script adapter"
  }
</StatusPill>
            </div>
          </div>


          <div
            className=
              "footer-segment"
          >
            <span
              className=
                "footer-label"
            >
              Поточний контекст
            </span>

            <strong>
              {
                context.projectName
              }

              {" — "}

                {
                getLocationDisplayName(
                  context.locationName
                )
              }
            </strong>

            <small>
              Рік:{" "}
              {
                context.activeYear
              }
            </small>
          </div>


          <div
            className=
              "footer-segment"
          >
            <span
              className=
                "footer-label"
            >
              Стан системи
            </span>

                        <StatusPill
  tone={
    active === "clients"
      ? (
          clientsReadReady
            ? "ok"
            : "warning"
        )
      : active === "transfers"
        ? (
            transferWriteReady
              ? "ok"
              : "warning"
          )
        : (
            domainReady
              ? "ok"
              : "warning"
          )
  }
>
  {
    active === "clients"
      ? (
          clientsReadReady
            ? "Клієнтську базу підключено"
            : "Очікує клієнтську базу"
        )
      : active === "transfers"
        ? (
            transferReadReady
              ? (
                  transferWriteReady
                    ? "Переміщення підключено · запис дозволено"
                    : "Переміщення підключено · лише читання"
                )
              : "Очікує вебадаптер переміщень"
          )
        : (
            domainReady
              ? "Доменні команди доступні"
              : "Очікує domain adapter"
          )
  }
</StatusPill>
          </div>
        </footer>
                <CancelOperationModal
          open={
            cancelModalOpen
          }

          submitting={
            cancellingOperation
          }

          error={
            cancelOperationError
          }

          successMessage={
            cancelOperationMessage
          }

          onSubmit={
            operationId => {
              void requestOperationCancellation(
                operationId
              );
            }
          }

          onClose={
            () => {
              if (
                cancellingOperation
              ) {
                return;
              }


              setCancelModalOpen(
                false
              );


              setCancelOperationError(
                ""
              );


              setCancelOperationMessage(
                ""
              );
            }
          }
        />


        <OperationCorrectionModal
          open={correctionModalOpen}
          onClose={() => setCorrectionModalOpen(false)}
        />


        <OperationFormModal
  bootstrap={bootstrap}
  key={
    operationModalOpen
      ? newClientMode
        ? "new-client"
        : `operation:${selectedOperationType ?? ""}`
      : "closed"
  }

  open={
    operationModalOpen
  }

  domainReady={
    domainReady
  }

          initialOperationType={
            selectedOperationType
          }

          initialNewClient={
            newClientMode
          }

          onSuccess={
            result => {
              if (
                result.clientCreated
              ) {
                invalidateOperationPatientOptionsCache();
                setBirthdayRefreshKey(
                  value =>
                    value + 1
                );
                setClientRefreshKey(value => value + 1);
              }
            }
          }

          onClose={
            () => {
              setOperationModalOpen(
                false
              );


              setSelectedOperationType(
                null
              );


              setNewClientMode(
                false
              );
            }
          }
        />
      </main>
    </div>
  );
}

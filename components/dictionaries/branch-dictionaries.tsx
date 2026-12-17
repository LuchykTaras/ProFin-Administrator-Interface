"use client";

import { useEffect, useState } from "react";

import {
  getDictionaries,
  getCachedDictionaries,
  refreshDictionaries,
  type DictionariesData
} from "@/lib/client/dictionaries-api";

import { getApiErrorMessage } from "@/lib/client/api-client";

import type {
  InterfaceBootstrapData
} from "@/lib/contracts/interface";

type Props = {
  bootstrap: InterfaceBootstrapData;
  branchName: string;
};

export function BranchDictionaries({
  bootstrap,
  branchName
}: Props) {
  const [data, setData] =
    useState<DictionariesData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");
      setData(null);

      try {
        const result =
          getCachedDictionaries(bootstrap) ??
          await getDictionaries(bootstrap);

        if (active) {
          setData(result);
        }
      } catch (error) {
        if (active) {
          setError(
            getApiErrorMessage(
              error,
              "Не вдалося завантажити довідники філії."
            )
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [bootstrap, attempt]);

  if (!bootstrap.permissions.operationCreate) {
    return null;
  }

  const categories =
    data?.groups.reduce(
      (sum, group) => sum + group.categories.length,
      0
    ) ?? 0;

  const articles =
    data?.groups.reduce(
      (sum, group) =>
        sum + group.categories.reduce(
          (count, category) =>
            count + category.articles.length,
          0
        ),
      0
    ) ?? 0;

  return (
    <section className="branch-dictionaries card">
      <h3>Довідники філії</h3>
      <button type="button" className="secondary-button" disabled={loading}
        onClick={async () => {
          setLoading(true); setError("");
          try { setData(await refreshDictionaries(bootstrap)); }
          catch (loadError) { setError(getApiErrorMessage(loadError, "Не вдалося оновити довідники.")); }
          finally { setLoading(false); }
        }}>
        Оновити довідники
      </button>

      <p className="branch-dictionaries-meta">
        {branchName} · {bootstrap.context.activeYear}
        {" · Тільки перегляд"}
      </p>

      {loading && (
        <p role="status">
          Завантажуємо довідники філії…
        </p>
      )}

      {error && (
        <div role="alert">
          <p>{error}</p>

          <button
            type="button"
            className="secondary-button"
            onClick={() => setAttempt(value => value + 1)}
          >
            Повторити
          </button>
        </div>
      )}

      {data && !loading && !error && (
        <>
          <div className="branch-dictionaries-metrics">
            {[
              ["Рахунки", data.accounts.length],
              ["Категорії", categories],
              ["Статті", articles],
              ["Лікарі", data.doctors.length]
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>

          <details>
            <summary>
              Рахунки ({data.accounts.length})
            </summary>

            <ul>
              {data.accounts.map(account => (
                <li key={account}>{account}</li>
              ))}
            </ul>
          </details>

          <details>
            <summary>
              Лікарі ({data.doctors.length})
            </summary>

            <ul>
              {data.doctors.map(doctor => (
                <li key={doctor}>{doctor}</li>
              ))}
            </ul>
          </details>

          {data.groups.map(group => (
            <details key={group.operationType}>
              <summary>
                {group.operationType}
                {" "}({group.categories.length})
              </summary>

              {group.categories.map(category => (
                <details
                  key={category.category}
                  className="branch-dictionary-category"
                >
                  <summary>
                    {category.category}
                    {" "}({category.articles.length})
                  </summary>

                  {category.articleMode === "MANUAL" ? (
                    <p>Ручне введення статті</p>
                  ) : (
                    <ul>
                      {category.articles.map(article => (
                        <li key={article}>{article}</li>
                      ))}
                    </ul>
                  )}
                </details>
              ))}
            </details>
          ))}

          <p className="branch-dictionaries-meta">
            Дані отримано:{" "}
            {new Date(data.checkedAt).toLocaleString(
              "uk-UA",
              {
                timeZone: bootstrap.context.timezone
              }
            )}
          </p>
        </>
      )}
    </section>
  );
}

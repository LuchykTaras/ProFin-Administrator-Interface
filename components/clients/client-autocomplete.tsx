"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { OperationFieldOption } from "@/lib/contracts/operations";
import styles from "./client-autocomplete.module.css";

type Props = {
  options: OperationFieldOption[];
  value: string;
  onChange: (clientId: string) => void;
  disabled?: boolean;
  placeholder?: string | null;
  label: string;
};

export function ClientAutocomplete({ options, value, onChange, disabled = false, placeholder, label }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const editingRef = useRef(false);
  const listId = useId();
  const selected = options.find(option => option.value === value);
  const normalizedOptions = useMemo(
    () => options.map(option => ({ option, name: option.label.normalize("NFKC").toLocaleLowerCase("uk-UA") })),
    [options]
  );

  useEffect(() => {
    if (value) {
      setQuery(selected?.label ?? "");
      setOpen(false);
      editingRef.current = false;
    } else if (!editingRef.current) {
      setQuery("");
      setOpen(false);
    } else {
      editingRef.current = false;
    }
  }, [value, selected?.label]);

  const tokens = query.normalize("NFKC").toLocaleLowerCase("uk-UA").trim().split(/\s+/).filter(Boolean);
  const matches = tokens.length ? normalizedOptions
    .filter(item => tokens.every(token => item.name.includes(token)))
    .slice(0, 60).map(item => item.option) : [];
  const activeOption = matches[activeIndex];

  useEffect(() => {
    if (!open || !activeOption) return;
    document.getElementById(`${listId}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, activeOption, listId]);

  function choose(option: OperationFieldOption) {
    editingRef.current = false;
    setQuery(option.label);
    setOpen(false);
    setActiveIndex(0);
    onChange(option.value);
  }

  function clear() {
    editingRef.current = false;
    setQuery("");
    setOpen(false);
    setActiveIndex(0);
    onChange("");
    inputRef.current?.focus();
  }

  return (
    <div className={styles.root}>
      <div className={styles.control}>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={open && matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && activeOption ? `${listId}-option-${activeIndex}` : undefined}
          autoComplete="off"
          value={query}
          disabled={disabled}
          placeholder={placeholder || "Почніть вводити ПІБ клієнта"}
          onFocus={() => { if (!value) setOpen(Boolean(query)); }}
          onChange={event => {
            editingRef.current = true;
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
            if (value) onChange("");
          }}
          onKeyDown={event => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (!open) setActiveIndex(0);
              setOpen(true);
              if (open) setActiveIndex(index => matches.length ? (index + 1) % matches.length : 0);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) setActiveIndex(Math.max(0, matches.length - 1));
              setOpen(true);
              if (open) setActiveIndex(index => matches.length ? (index - 1 + matches.length) % matches.length : 0);
            } else if (event.key === "Enter" && open && activeOption) {
              event.preventDefault();
              choose(activeOption);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 200)}
        />
        {value && !disabled ? (
          <button type="button" className={styles.clear} aria-label="Очистити вибір клієнта" onMouseDown={event => event.preventDefault()} onClick={clear}>
            ×
          </button>
        ) : null}
      </div>
      {open && tokens.length > 0 ? (
        <ul id={listId} role="listbox" className={styles.options}>
          {matches.map((option, index) => (
            <li
              id={`${listId}-option-${index}`}
              key={option.value}
              role="option"
              aria-selected={index === activeIndex}
              className={index === activeIndex ? `${styles.option} ${styles.active}` : styles.option}
              onMouseDown={event => event.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.label}
            </li>
          ))}
          {!matches.length ? <li className={styles.empty} role="status">Клієнта не знайдено. Оберіть наявний запис зі списку.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

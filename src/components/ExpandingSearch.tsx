"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/cn";

// Matches the h-8 (32px) height, so the collapsed state is a true circle.
const COLLAPSED = 32;
const EXPAND = { type: "spring", visualDuration: 0.28, bounce: 0 } as const;
const COLLAPSE = { type: "spring", visualDuration: 0.2, bounce: 0 } as const;
const INSTANT = { duration: 0 } as const;
const ICON_SWAP = { type: "spring", duration: 0.3, bounce: 0 } as const;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const PLACEHOLDER_IN = { duration: 0.15, delay: 0.16, ease: EASE_OUT };
const PLACEHOLDER_OUT = { duration: 0.08, ease: EASE_OUT };

function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

export function ExpandingSearch({
  label = "Search",
  placeholder = "Search projects",
  width = 210,
  shortcut = "/",
  value,
  onQueryChange,
  onSearch,
  onOpenChange,
  className,
}: {
  label?: string;
  placeholder?: string;
  width?: number;
  shortcut?: string | null;
  value?: string;
  onQueryChange?: (query: string) => void;
  onSearch?: (query: string) => void;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [internalQuery, setInternalQuery] = useState("");
  const query = value !== undefined ? value : internalQuery;
  const rootRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const updateQuery = (next: string) => {
    if (value === undefined) setInternalQuery(next);
    onQueryChange?.(next);
  };

  const change = (next: boolean) => {
    flushSync(() => {
      setOpen(next);
      if (!next) updateQuery("");
    });
    onOpenChange?.(next);
  };

  const expand = () => {
    change(true);
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== shortcut || open || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
      if (rootRef.current?.closest("[inert]")) return;
      e.preventDefault();
      expand();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const widthTransition = reduceMotion ? INSTANT : open ? EXPAND : COLLAPSE;
  const hiddenIcon = reduceMotion
    ? { opacity: 0 }
    : { scale: 0.25, opacity: 0, filter: "blur(4px)" };

  return (
    <div
      className={cn("flex justify-end shrink-0", className)}
      style={{ width: open ? width : COLLAPSED, transition: "width 240ms cubic-bezier(0.23, 1, 0.32, 1)" }}
    >
      <motion.form
        ref={rootRef}
        role="search"
        initial={false}
        animate={{ width: open ? width : COLLAPSED }}
        transition={widthTransition}
        onSubmit={(e) => {
          e.preventDefault();
          onSearch?.(query);
        }}
        onBlur={(e) => {
          if (!open || query !== "") return;
          if (rootRef.current?.contains(e.relatedTarget as Node | null)) return;
          change(false);
        }}
        className={cn(
          "relative h-8 shrink-0 overflow-hidden rounded-full bg-[#161616] hover:bg-[#1e1e1e] border border-white/5 text-zinc-200 shadow-sm transition-[scale,background-color] duration-150 ease-out motion-reduce:transition-none",
          "has-[:focus-visible]:border-zinc-500",
          "[&:has(>[data-trigger]:active)]:scale-[0.96]"
        )}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          style={{ width: "14px", height: "14px", top: "9px", left: "9px" }}
          className={cn(
            "pointer-events-none absolute transition-[color] duration-150 ease-out",
            open ? "text-zinc-400" : "text-zinc-300"
          )}
        >
          <circle cx="7" cy="7" r="4.25" />
          <path d="m10.25 10.25 3 3" />
        </svg>

        <button
          ref={triggerRef}
          type="button"
          data-trigger
          aria-label={label}
          aria-expanded={open}
          aria-controls={id}
          aria-keyshortcuts={shortcut ?? undefined}
          onClick={expand}
          title="Search projects (/)"
          className={cn(
            "absolute inset-0 rounded-full outline-hidden cursor-pointer",
            open && "invisible"
          )}
        />

        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <input
          ref={inputRef}
          id={id}
          type="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => updateQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            change(false);
            triggerRef.current?.focus();
          }}
          style={{
            width,
            height: "32px",
            paddingLeft: "30px",
            paddingRight: "30px",
            lineHeight: "32px",
          }}
          className={cn(
            "absolute inset-y-0 left-0 bg-transparent text-[12px] text-zinc-200 outline-hidden [&::-webkit-search-cancel-button]:appearance-none",
            !open && "invisible"
          )}
        />
        <motion.span
          aria-hidden
          initial={false}
          animate={{ opacity: open && query === "" ? 1 : 0 }}
          transition={
            query !== ""
              ? INSTANT
              : open
                ? PLACEHOLDER_IN
                : PLACEHOLDER_OUT
          }
          style={{ left: "30px", top: "50%", transform: "translateY(-50%)", lineHeight: "1" }}
          className="pointer-events-none absolute text-[12px] whitespace-nowrap text-zinc-500"
        >
          {placeholder}
        </motion.span>

        <AnimatePresence initial={false}>
          {open && query !== "" && (
            <motion.button
              key="clear"
              type="button"
              aria-label="Clear search"
              initial={hiddenIcon}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              exit={hiddenIcon}
              transition={ICON_SWAP}
              onClick={() => {
                updateQuery("");
                inputRef.current?.focus();
              }}
              style={{ top: "4px", right: "4px", width: "24px", height: "24px" }}
              className="absolute flex items-center justify-center rounded-full text-zinc-400 outline-hidden transition-[color] duration-150 ease-out hover:text-white active:scale-[0.96] cursor-pointer"
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                aria-hidden
                style={{ width: "12px", height: "12px" }}
              >
                <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
              </svg>
            </motion.button>
          )}
        </AnimatePresence>
      </motion.form>
    </div>
  );
}

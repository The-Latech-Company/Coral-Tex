"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/cn";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const OPEN = { duration: 0.2, ease: EASE_OUT };
const CLOSE = { duration: 0.15, ease: EASE_OUT };

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let scrollLocks = 0;
let savedBody = { overflow: "", paddingRight: "" };

function lockScroll() {
  if (scrollLocks++ > 0) return;
  const body = document.body;
  const gap = window.innerWidth - document.documentElement.clientWidth;
  const padding = parseFloat(getComputedStyle(body).paddingRight) || 0;
  savedBody = {
    overflow: body.style.overflow,
    paddingRight: body.style.paddingRight,
  };
  body.style.overflow = "hidden";
  if (gap > 0) body.style.paddingRight = `${padding + gap}px`;
}

function unlockScroll() {
  if (--scrollLocks > 0) return;
  document.body.style.overflow = savedBody.overflow;
  document.body.style.paddingRight = savedBody.paddingRight;
}

const subscribeNoop = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

type Parent = {
  setChildOpen: (open: boolean) => void;
  openRef: React.RefObject<boolean>;
};
const ParentContext = createContext<Parent | null>(null);

export const dialogButtonBase =
  "inline-flex h-9 touch-manipulation items-center justify-center rounded-full px-4 text-xs font-medium outline-hidden transition-[scale,background-color] duration-150 ease-out select-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-white/40 active:scale-[0.96] motion-reduce:transition-[background-color] cursor-pointer disabled:opacity-50 disabled:pointer-events-none";

export const dialogSecondaryBtn = cn(
  dialogButtonBase,
  "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12] border border-white/10"
);

export const dialogPrimaryBtn = cn(
  dialogButtonBase,
  "bg-white text-black font-semibold hover:bg-zinc-200 shadow-sm"
);

export const dialogDangerBtn = cn(
  dialogButtonBase,
  "bg-[#dc2626] text-white font-semibold hover:bg-red-700 shadow-sm"
);

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  role = "dialog",
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  role?: "dialog" | "alertdialog";
  className?: string;
  children?: React.ReactNode;
}) {
  const isClient = useIsClient();
  const reduceMotion = useReducedMotion();
  const id = useId();
  const parent = useContext(ParentContext);
  const panelRef = useRef<HTMLDivElement>(null);
  const [childOpen, setChildOpenState] = useState(false);
  const childOpenRef = useRef(false);
  const openRef = useRef(open);

  const setChildOpen = useCallback((next: boolean) => {
    childOpenRef.current = next;
    setChildOpenState(next);
  }, []);
  const context = useMemo(() => ({ setChildOpen, openRef }), [setChildOpen]);

  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || !parent) return;
    parent.setChildOpen(true);
    return () => parent.setChildOpen(false);
  }, [open, parent]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const initial =
      panel?.querySelector<HTMLElement>("[data-autofocus]") ??
      panel?.querySelector<HTMLElement>(FOCUSABLE) ??
      panel;
    initial?.focus({ preventScroll: true });
    lockScroll();

    const onKeyDown = (e: KeyboardEvent) => {
      if (childOpenRef.current || e.key !== "Escape") return;
      e.preventDefault();
      onOpenChange(false);
    };
    const onFocusIn = (e: FocusEvent) => {
      if (childOpenRef.current || !panel) return;
      if (!panel.contains(e.target as Node))
        panel.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      unlockScroll();
      if (parent && !parent.openRef.current) return;
      const restore = () => previous?.focus({ preventScroll: true });
      if (previous?.closest("[inert]")) requestAnimationFrame(restore);
      else restore();
    };
  }, [open, onOpenChange, parent]);

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <Layer
          key="layer"
          panelRef={panelRef}
          id={id}
          role={role}
          title={title}
          description={description}
          receded={childOpen}
          reduceMotion={!!reduceMotion}
          onClose={() => onOpenChange(false)}
          className={className}
        >
          <ParentContext.Provider value={context}>
            {children}
          </ParentContext.Provider>
        </Layer>
      )}
    </AnimatePresence>,
    document.body
  );
}

function Layer({
  panelRef,
  id,
  role,
  title,
  description,
  receded,
  reduceMotion,
  onClose,
  className,
  children,
}: {
  panelRef: React.RefObject<HTMLDivElement | null>;
  id: string;
  role: "dialog" | "alertdialog";
  title: React.ReactNode;
  description?: React.ReactNode;
  receded: boolean;
  reduceMotion: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const isPresent = useIsPresent();
  const pressedBackdrop = useRef(false);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const items = [
      ...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE),
    ].filter((el) => el.getClientRects().length > 0);
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === e.currentTarget)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className={cn("fixed inset-0 z-50", !isPresent && "pointer-events-none")}
    >
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-black/70 backdrop-blur-[4px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: OPEN }}
        exit={{ opacity: 0, transition: CLOSE }}
        onPointerDown={(e) => {
          pressedBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (pressedBackdrop.current && e.target === e.currentTarget)
            onClose();
          pressedBackdrop.current = false;
        }}
      />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
        <motion.div
          ref={panelRef}
          role={role}
          aria-modal="true"
          aria-labelledby={`${id}-title`}
          aria-describedby={description ? `${id}-description` : undefined}
          tabIndex={-1}
          inert={receded || !isPresent}
          onKeyDown={onKeyDown}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
          animate={{
            opacity: 1,
            scale: receded && !reduceMotion ? 0.97 : 1,
            transition: OPEN,
          }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: CLOSE }
              : { opacity: 0, scale: 0.98, transition: CLOSE }
          }
          className={cn(
            "pointer-events-auto w-[440px] max-w-full rounded-2xl bg-[#181818] border border-white/10 p-6 shadow-2xl outline-hidden text-zinc-100",
            className
          )}
        >
          <h2
            id={`${id}-title`}
            className="text-[16px] font-semibold tracking-tight text-white"
          >
            {title}
          </h2>
          {description && (
            <p
              id={`${id}-description`}
              className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-400"
            >
              {description}
            </p>
          )}
          {children}
        </motion.div>
      </div>
    </div>
  );
}

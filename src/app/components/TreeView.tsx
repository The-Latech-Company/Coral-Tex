"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";

export interface TreeNode {
  name: string;
  fullPath?: string;
  isFolder?: boolean;
  children?: TreeNode[];
}

type Item = {
  id: string;
  name: string;
  parent: string | null;
  folder: boolean;
};

// Each level steps in by 14px so child chevrons sit just right of parent guides
const INDENT = 14;
const ROW_PAD = 6;
const TYPEAHEAD_RESET = 500;

const joinPath = (parent: string | null, name: string) =>
  parent ? `${parent}/${name}` : name;

// The rows a keyboard user can reach: everything not inside a closed folder
function flatten(
  nodes: TreeNode[],
  open: Set<string>,
  parent: string | null = null
): Item[] {
  return nodes.flatMap((node) => {
    const id = node.fullPath || joinPath(parent, node.name);
    const isFolder = node.isFolder ?? !!node.children;
    const item: Item = { id, name: node.name, parent, folder: isFolder };
    return isFolder && open.has(id) && node.children
      ? [item, ...flatten(node.children, open, id)]
      : [item];
  });
}

export function TreeView({
  nodes,
  label = "Project Files",
  selectedId,
  onSelect,
  onDelete,
  onNewFileInFolder,
  className,
}: {
  nodes: TreeNode[];
  label?: string;
  selectedId?: string;
  onSelect?: (path: string) => void;
  onDelete?: (path: string, isFolder?: boolean) => void;
  onNewFileInFolder?: (folderPath: string) => void;
  className?: string;
}) {
  const group = useId();

  // Initialize all folders open by default
  const [open, setOpen] = useState<Set<string>>(() => {
    const allFolderIds = new Set<string>();
    const collectFolders = (list: TreeNode[], parent: string | null = null) => {
      for (const node of list) {
        const id = node.fullPath || joinPath(parent, node.name);
        if (node.isFolder || node.children) {
          allFolderIds.add(id);
          if (node.children) collectFolders(node.children, id);
        }
      }
    };
    collectFolders(nodes);
    return allFolderIds;
  });

  const visible = useMemo(() => flatten(nodes, open), [nodes, open]);
  const [focused, setFocused] = useState<string | null>(
    () => selectedId ?? visible[0]?.id ?? null
  );
  const items = useRef(new Map<string, HTMLElement>());
  const typed = useRef("");
  const typedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(typedTimer.current), []);

  // Update focused when selectedId changes externally
  useEffect(() => {
    if (selectedId) {
      setFocused(selectedId);
      // Ensure all ancestor folders of selectedId are open
      if (selectedId.includes("/")) {
        const parts = selectedId.split("/");
        setOpen((current) => {
          const next = new Set(current);
          let acc = "";
          for (let i = 0; i < parts.length - 1; i++) {
            acc = acc ? `${acc}/${parts[i]}` : parts[i];
            next.add(acc);
          }
          return next;
        });
      }
    }
  }, [selectedId]);

  const focus = (id: string) => {
    setFocused(id);
    items.current.get(id)?.focus();
  };

  const setFolder = (id: string, next: boolean) =>
    setOpen((current) => {
      const copy = new Set(current);
      if (next) copy.add(id);
      else copy.delete(id);
      return copy;
    });

  const activate = (item: Item) => {
    if (item.folder) {
      return setFolder(item.id, !open.has(item.id));
    }
    if (onSelect) {
      onSelect(item.id);
    }
  };

  const typeahead = (key: string, from: number) => {
    clearTimeout(typedTimer.current);
    typedTimer.current = setTimeout(
      () => (typed.current = ""),
      TYPEAHEAD_RESET
    );
    const next = typed.current + key.toLowerCase();
    const repeat = [...next].every((c) => c === next[0]);
    typed.current = repeat ? next[0] : next;
    const start = repeat ? from + 1 : from;
    for (let n = 0; n < visible.length; n++) {
      const item = visible[(start + n) % visible.length];
      if (item.name.toLowerCase().startsWith(typed.current)) {
        return focus(item.id);
      }
    }
  };

  const onKeyDown = (e: React.KeyboardEvent, item: Item) => {
    const index = visible.findIndex((v) => v.id === item.id);
    const isOpen = open.has(item.id);
    const go = (i: number) => {
      const target = visible[i];
      if (target) focus(target.id);
    };
    switch (e.key) {
      case "ArrowDown":
        go(index + 1);
        break;
      case "ArrowUp":
        go(index - 1);
        break;
      case "Home":
        go(0);
        break;
      case "End":
        go(visible.length - 1);
        break;
      case "ArrowRight":
        if (item.folder && isOpen) go(index + 1);
        else if (item.folder) setFolder(item.id, true);
        break;
      case "ArrowLeft":
        if (item.folder && isOpen) setFolder(item.id, false);
        else if (item.parent) focus(item.parent);
        break;
      case "Enter":
      case " ":
        activate(item);
        break;
      case "Delete":
      case "Backspace":
        if (onDelete && (item.folder || item.id !== "main.tex")) {
          onDelete(item.id, item.folder);
        }
        break;
      default:
        if (
          e.key.length !== 1 ||
          e.key === " " ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey
        )
          return;
        typeahead(e.key, index);
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const selectedFolder =
    selectedId && selectedId.includes("/")
      ? selectedId.slice(0, selectedId.lastIndexOf("/"))
      : null;

  const render = (
    list: TreeNode[],
    depth: number,
    parent: string | null
  ): React.ReactNode =>
    list.map((node) => {
      const id = node.fullPath || joinPath(parent, node.name);
      const isFolder = node.isFolder ?? !!node.children;
      const item: Item = { id, name: node.name, parent, folder: isFolder };
      const isOpen = open.has(id);
      const isSelected = selectedId === id;

      return (
        <li
          key={id}
          ref={(el) => {
            if (el) items.current.set(id, el);
            else items.current.delete(id);
          }}
          role="treeitem"
          aria-expanded={item.folder ? isOpen : undefined}
          aria-selected={item.folder ? undefined : isSelected}
          tabIndex={focused === id ? 0 : -1}
          onKeyDown={(e) => onKeyDown(e, item)}
          onFocus={(e) => {
            if (e.target === e.currentTarget) setFocused(id);
          }}
          className="outline-none group/item list-none"
        >
          <div
            onClick={() => activate(item)}
            style={{ paddingLeft: `${ROW_PAD + depth * INDENT}px` }}
            className={cn(
              "group relative z-10 flex h-7 cursor-pointer items-center gap-1.5 rounded-lg pr-2 text-[12.5px] transition-all duration-150 ease-out select-none",
              isSelected
                ? "bg-[#252525] text-white font-medium shadow-sm"
                : item.folder
                ? "text-zinc-300 hover:text-white hover:bg-white/[0.05]"
                : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
            )}
          >
            {/* Chevron column for folders */}
            <span className="relative flex size-3.5 shrink-0 items-center justify-center text-zinc-500">
              {item.folder && (
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden
                  className={cn(
                    "size-3 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    isOpen ? "rotate-90 text-zinc-300" : "rotate-0 text-zinc-500"
                  )}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m6 4 4 4-4 4" />
                </svg>
              )}
            </span>

            {/* Folder (open/closed) or File SVG Icon */}
            <svg
              viewBox="0 0 16 16"
              aria-hidden
              className={cn(
                "relative size-3.5 shrink-0 transition-colors duration-150",
                isSelected
                  ? "text-zinc-100"
                  : item.folder
                  ? isOpen
                    ? "text-zinc-200"
                    : "text-zinc-400"
                  : "text-zinc-500 group-hover:text-zinc-300"
              )}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {item.folder ? (
                isOpen ? (
                  <>
                    <path d="M2.25 4.5A1.25 1.25 0 0 1 3.5 3.25h2.4l1.25 1.35h4.6a1.25 1.25 0 0 1 1.25 1.25v1.15H3.9a1.25 1.25 0 0 0-1.2.92L2 11.25V4.5z" />
                    <path d="M2.2 11.75 3.25 7.4a1 1 0 0 1 .97-.75h9.53a.9.9 0 0 1 .87 1.13l-.98 3.85a1.25 1.25 0 0 1-1.21.94H3.2a1 1 0 0 1-1-1.25z" />
                  </>
                ) : (
                  <path d="M2.25 4.5A1.25 1.25 0 0 1 3.5 3.25h2.6l1.4 1.5h5a1.25 1.25 0 0 1 1.25 1.25v5.5a1.25 1.25 0 0 1-1.25 1.25h-9A1.25 1.25 0 0 1 2.25 11.5z" />
                )
              ) : (
                <path d="M4.25 2.25h4.5l3 3v7.25a1.25 1.25 0 0 1-1.25 1.25h-6.25A1.25 1.25 0 0 1 3 12.5v-9a1.25 1.25 0 0 1 1.25-1.25zM8.5 2.5v3h3" />
              )}
            </svg>

            {/* Name */}
            <span className="relative truncate leading-none pt-0.5">
              {node.name}
            </span>

            {/* Folder & File actions on hover */}
            <div className="ml-auto flex items-center gap-0.5 shrink-0">
              {item.folder && onNewFileInFolder && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFolder(item.id, true);
                    onNewFileInFolder(item.id);
                  }}
                  title={`New file in ${node.name}`}
                  className="opacity-0 group-hover:opacity-100 hover:text-white text-zinc-500 transition-opacity p-0.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
              {onDelete && (item.folder || item.id !== "main.tex") && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item.id, item.folder);
                  }}
                  title={`Delete ${node.name}`}
                  className="opacity-0 group-hover:opacity-100 hover:text-rose-400 text-zinc-500 transition-opacity p-0.5 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Children and Indentation Guide Lines */}
          {node.children && node.children.length > 0 && (
            <Collapse open={isOpen}>
              <ul role="group" className="relative pl-0 m-0 pt-0.5">
                {/* 1px Indentation guide line positioned behind rows under the parent's chevron */}
                <span
                  aria-hidden
                  style={{ left: `${ROW_PAD + depth * INDENT + 6.5}px` }}
                  className={cn(
                    "pointer-events-none absolute top-1 bottom-1 z-0 w-px rounded-full transition-colors duration-200 ease-out",
                    selectedFolder === id ? "bg-white/15" : "bg-white/[0.06]"
                  )}
                />
                {render(node.children, depth + 1, id)}
              </ul>
            </Collapse>
          )}
        </li>
      );
    });

  return (
    <ul
      role="tree"
      aria-label={label}
      id={group}
      className={cn("flex flex-col space-y-0.5 p-0 m-0 select-none", className)}
    >
      {render(nodes, 0, null)}
    </ul>
  );
}

// Smooth grid-rows + slide-fade transition for collapsible folders
function Collapse({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      )}
    >
      <div
        className={cn(
          "min-h-0 overflow-hidden transition-[opacity,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          open
            ? "opacity-100 translate-y-0"
            : "opacity-0 -translate-y-1 pointer-events-none"
        )}
      >
        {children}
      </div>
    </div>
  );
}

export default TreeView;

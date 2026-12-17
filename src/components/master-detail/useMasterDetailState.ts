import { useCallback, useMemo, useRef, useState } from "react";
import type { WorkspaceMode } from "./types";

interface UseMasterDetailStateOptions<T> {
  items: T[];
  getId: (item: T) => string;
  autoSelectFirst?: boolean;
  initialSelectedId?: string | null;
}

export function useMasterDetailState<T>({
  items,
  getId,
  autoSelectFirst = true,
  initialSelectedId = null,
}: UseMasterDetailStateOptions<T>) {
  const [rawSelectedId, setRawSelectedId] = useState<string | null>(initialSelectedId);
  const [rawMode, setRawMode] = useState<WorkspaceMode>("view");
  const [isDirty, setIsDirty] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);

  // Derive active selection synchronously so filter/delete updates never trigger cascading renders
  const selectedId = useMemo(() => {
    if (rawMode === "create") return rawSelectedId;
    if (items.length === 0) return null;
    if (
      rawSelectedId !== null &&
      items.some((item) => getId(item) === rawSelectedId)
    ) {
      return rawSelectedId;
    }
    return autoSelectFirst ? getId(items[0]) : null;
  }, [items, getId, rawSelectedId, rawMode, autoSelectFirst]);

  const mode: WorkspaceMode =
    rawMode === "edit" && selectedId === null ? "view" : rawMode;

  const selectedItem =
    selectedId !== null
      ? items.find((item) => getId(item) === selectedId) ?? null
      : null;

  const setSelectedId = setRawSelectedId;
  const setMode = setRawMode;

  const runWithUnsavedGuard = useCallback(
    (action: () => void) => {
      if (isDirty && (mode === "create" || mode === "edit")) {
        pendingActionRef.current = action;
        setShowUnsavedDialog(true);
      } else {
        action();
      }
    },
    [isDirty, mode]
  );

  const selectItem = useCallback(
    (id: string | null) => {
      if (id === selectedId && mode === "view") return;
      runWithUnsavedGuard(() => {
        setRawSelectedId(id);
        setRawMode("view");
        setIsDirty(false);
      });
    },
    [selectedId, mode, runWithUnsavedGuard]
  );

  const startCreate = useCallback(() => {
    if (mode === "create") return;
    runWithUnsavedGuard(() => {
      setRawMode("create");
      setIsDirty(false);
    });
  }, [mode, runWithUnsavedGuard]);

  const startEdit = useCallback(
    (id?: string) => {
      const targetId = id ?? selectedId;
      if (!targetId) return;
      if (mode === "edit" && selectedId === targetId) return;
      runWithUnsavedGuard(() => {
        setRawSelectedId(targetId);
        setRawMode("edit");
        setIsDirty(false);
      });
    },
    [mode, selectedId, runWithUnsavedGuard]
  );

  const cancelForm = useCallback(() => {
    runWithUnsavedGuard(() => {
      setRawMode("view");
      setIsDirty(false);
    });
  }, [runWithUnsavedGuard]);

  const completeSave = useCallback((savedId?: string | null) => {
    setIsDirty(false);
    setRawMode("view");
    if (savedId) {
      setRawSelectedId(savedId);
    }
  }, []);

  const confirmDiscard = useCallback(() => {
    setShowUnsavedDialog(false);
    setIsDirty(false);
    const next = pendingActionRef.current;
    pendingActionRef.current = null;
    next?.();
  }, []);

  const dismissUnsavedDialog = useCallback(() => {
    setShowUnsavedDialog(false);
    pendingActionRef.current = null;
  }, []);

  const handleListKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (items.length === 0) return;
      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "Home" &&
        e.key !== "End"
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      e.preventDefault();
      const currentIndex =
        selectedId !== null
          ? items.findIndex((item) => getId(item) === selectedId)
          : -1;

      let nextIndex = currentIndex;
      if (e.key === "ArrowDown") {
        nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
      } else if (e.key === "ArrowUp") {
        nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
      } else if (e.key === "Home") {
        nextIndex = 0;
      } else if (e.key === "End") {
        nextIndex = items.length - 1;
      }

      const nextItem = items[nextIndex];
      if (nextItem) {
        selectItem(getId(nextItem));
      }
    },
    [items, selectedId, getId, selectItem]
  );

  return {
    selectedId,
    selectedItem,
    setSelectedId,
    mode,
    setMode,
    isDirty,
    setIsDirty,
    showUnsavedDialog,
    selectItem,
    startCreate,
    startEdit,
    cancelForm,
    completeSave,
    confirmDiscard,
    dismissUnsavedDialog,
    runWithUnsavedGuard,
    handleListKeyDown,
  };
}

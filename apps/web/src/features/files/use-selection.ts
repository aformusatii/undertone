import { useCallback, useEffect, useMemo, useState } from 'react';

export type SelectionApi = {
  /** Paths currently selected (files and folders alike). */
  selected: ReadonlySet<string>;
  count: number;
  /** Checkbox mode: taps toggle rows instead of playing/opening (FR-022). */
  selecting: boolean;
  setSelecting: (value: boolean) => void;
  isSelected: (path: string) => boolean;
  selectOnly: (path: string) => void;
  toggle: (path: string) => void;
  /** Shift+click range between the anchor and `path`. */
  selectRange: (order: string[], path: string) => void;
  selectAll: (order: string[]) => void;
  clear: () => void;
  selectedPaths: string[];
};

/**
 * Multi-selection for the folder view (FR-022): click, Ctrl/Cmd+click,
 * Shift+click ranges, Select all, and an explicit checkbox mode that touch
 * devices use. Selection is per folder: opening another folder clears it.
 */
export function useSelection(resetKey: string): SelectionApi {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: selection belongs to one folder; opening another clears it.
  useEffect(() => {
    setSelected(new Set());
    setAnchor(null);
    setSelecting(false);
  }, [resetKey]);

  const clear = useCallback(() => {
    setSelected(new Set());
    setAnchor(null);
  }, []);

  const selectOnly = useCallback((path: string) => {
    setSelected(new Set([path]));
    setAnchor(path);
  }, []);

  const toggle = useCallback((path: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
    setAnchor(path);
  }, []);

  const selectRange = useCallback(
    (order: string[], path: string) => {
      setSelected((current) => {
        const base = anchor ?? [...current][current.size - 1] ?? path;
        const from = order.indexOf(base);
        const to = order.indexOf(path);
        if (from === -1 || to === -1) return new Set([path]);

        const next = new Set(current);
        const [start, end] = from <= to ? [from, to] : [to, from];
        for (let index = start; index <= end; index++) {
          const item = order[index];
          if (item !== undefined) next.add(item);
        }
        return next;
      });
      setAnchor((current) => current ?? path);
    },
    [anchor],
  );

  const selectAll = useCallback((order: string[]) => {
    setSelected(new Set(order));
    setAnchor(order[0] ?? null);
  }, []);

  const isSelected = useCallback((path: string) => selected.has(path), [selected]);

  const selectedPaths = useMemo(() => [...selected], [selected]);

  return {
    selected,
    count: selected.size,
    selecting,
    setSelecting,
    isSelected,
    selectOnly,
    toggle,
    selectRange,
    selectAll,
    clear,
    selectedPaths,
  };
}

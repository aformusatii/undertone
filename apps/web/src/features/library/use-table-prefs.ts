import { useCallback, useState } from 'react';
import { loadDeviceState, saveDeviceState } from '@/player/device-state.ts';
import { DEFAULT_LIBRARY_COLUMNS, type LibraryColumnId, resolveColumnIds, resolveWidth } from './columns.ts';

/**
 * Per-device table preferences (acceptance 2: "column choice, order, widths and
 * sort are remembered on that device"). They live in the existing device state,
 * never on the server, and are shared by the Library and folder views so the
 * same columns apply everywhere (T087).
 */

export type TablePrefs = {
  columns: LibraryColumnId[];
  widths: Record<string, number>;
};

function readPrefs(): TablePrefs {
  const state = loadDeviceState();
  return { columns: resolveColumnIds(state.columns), widths: state.columnWidths };
}

export type TablePrefsApi = TablePrefs & {
  widthOf: (id: LibraryColumnId) => number;
  toggleColumn: (id: LibraryColumnId, visible: boolean) => void;
  moveColumn: (id: LibraryColumnId, direction: -1 | 1) => void;
  resizeColumn: (id: LibraryColumnId, width: number) => void;
  reset: () => void;
};

export function useTablePrefs(): TablePrefsApi {
  const [prefs, setPrefs] = useState<TablePrefs>(readPrefs);

  const commit = useCallback((next: TablePrefs) => {
    setPrefs(next);
    saveDeviceState({ columns: next.columns, columnWidths: next.widths });
  }, []);

  const toggleColumn = useCallback((id: LibraryColumnId, visible: boolean) => {
    setPrefs((current) => {
      let columns: LibraryColumnId[];
      if (visible) {
        columns = current.columns.includes(id) ? current.columns : [...current.columns, id];
      } else {
        // A table with no columns shows nothing; keep at least one.
        if (current.columns.length <= 1) return current;
        columns = current.columns.filter((column) => column !== id);
      }
      const next = { ...current, columns };
      saveDeviceState({ columns: next.columns, columnWidths: next.widths });
      return next;
    });
  }, []);

  const moveColumn = useCallback((id: LibraryColumnId, direction: -1 | 1) => {
    setPrefs((current) => {
      const index = current.columns.indexOf(id);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= current.columns.length) return current;
      const columns = [...current.columns];
      columns.splice(index, 1);
      columns.splice(target, 0, id);
      const next = { ...current, columns };
      saveDeviceState({ columns: next.columns, columnWidths: next.widths });
      return next;
    });
  }, []);

  const resizeColumn = useCallback((id: LibraryColumnId, width: number) => {
    setPrefs((current) => {
      const next = { ...current, widths: { ...current.widths, [id]: width } };
      saveDeviceState({ columns: next.columns, columnWidths: next.widths });
      return next;
    });
  }, []);

  const reset = useCallback(() => commit({ columns: [...DEFAULT_LIBRARY_COLUMNS], widths: {} }), [commit]);

  const widthOf = useCallback((id: LibraryColumnId) => resolveWidth(id, prefs.widths), [prefs.widths]);

  return { ...prefs, widthOf, toggleColumn, moveColumn, resizeColumn, reset };
}

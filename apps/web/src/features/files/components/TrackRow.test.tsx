// @vitest-environment jsdom
import type { FolderEntry, Track } from '@app/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FolderTableRow, TrackListItem, TrackTableRow } from '../pages/FilesPage.tsx';
import type { SelectionApi } from '../use-selection.ts';

/**
 * US1#11 / FR-022: a row has two independent states. Playing is the accent
 * marker (`aria-current` + accent title/icon, no background); selected is the
 * selection background. Selecting a track must never make the playing track
 * look selected (the bug the owner reported), and the row checkbox must toggle
 * selection exactly once per click (the row click must not toggle it again).
 */

afterEach(cleanup);

const track = (id: number, title: string, path = `Album/${title}.mp3`): Track => ({
  id,
  path,
  name: `${title}.mp3`,
  format: 'MP3',
  durationMs: 61_000,
  title,
  artist: 'Artist',
  album: 'Album',
  addedAt: '2026-01-01T00:00:00.000Z',
  modifiedAt: '2026-01-01T00:00:00.000Z',
});

const alpha = track(1, 'Alpha');
const beta = track(2, 'Beta');
const gamma = track(3, 'Gamma');

function selectionMock(selected: string[], selecting = false) {
  const set = new Set(selected);
  const api: SelectionApi = {
    selected: set,
    count: set.size,
    selecting,
    setSelecting: vi.fn(),
    isSelected: (path) => set.has(path),
    selectOnly: vi.fn(),
    toggle: vi.fn(),
    selectRange: vi.fn(),
    selectAll: vi.fn(),
    clear: vi.fn(),
    selectedPaths: selected,
  };
  return api;
}

function actions(selection: SelectionApi) {
  return {
    selection,
    columns: ['title' as const],
    items: [alpha.path, beta.path, gamma.path],
    selectedTrackIds: [],
    onMenu: vi.fn(),
    onPlay: vi.fn(),
    onMove: vi.fn(),
  };
}

function rowAt(rows: HTMLElement[], index: number): HTMLElement {
  const row = rows[index];
  if (row === undefined) throw new Error(`No row rendered at index ${index}`);
  return row;
}

function renderRows(currentId: number | null, selection: SelectionApi) {
  render(
    <table>
      <tbody>
        {[alpha, beta, gamma].map((entry) => (
          <TrackTableRow
            key={entry.id}
            track={entry}
            index={entry.id - 1}
            tracks={[alpha, beta, gamma]}
            actions={actions(selection)}
            currentId={currentId}
          />
        ))}
      </tbody>
    </table>,
  );
  return screen.getAllByTestId('track-row');
}

describe('Files track rows: playing vs. selected', () => {
  it('marks the playing row with the accent marker and leaves it unselected', () => {
    const selection = selectionMock([beta.path]);
    const rows = renderRows(alpha.id, selection);
    const alphaRow = rowAt(rows, 0);
    const betaRow = rowAt(rows, 1);

    expect(alphaRow.getAttribute('aria-current')).toBe('true');
    expect(alphaRow.getAttribute('data-playing')).toBe('true');
    expect(alphaRow.getAttribute('data-selected')).not.toBe('true');
    expect(alphaRow.classList.contains('bg-selection')).toBe(false);

    expect(betaRow.getAttribute('data-selected')).toBe('true');
    expect(betaRow.classList.contains('bg-selection')).toBe(true);
    expect(betaRow.getAttribute('aria-current')).toBeNull();

    // The accent lives on the icon and the title cell, so playing is visually
    // distinct from the selection background of the other row.
    const alphaTitle = within(alphaRow).getByText('Alpha');
    expect(alphaTitle.closest('td')?.className).toContain('text-brand');
    const betaTitle = within(betaRow).getByText('Beta');
    expect(betaTitle.closest('td')?.className).not.toContain('text-brand');
  });

  it('can show a row that is both playing and selected', () => {
    const selection = selectionMock([alpha.path]);
    const alphaRow = rowAt(renderRows(alpha.id, selection), 0);

    expect(alphaRow.getAttribute('data-playing')).toBe('true');
    expect(alphaRow.getAttribute('data-selected')).toBe('true');
    expect(alphaRow.classList.contains('bg-selection')).toBe(true);
  });

  it('never changes the selection when it renders the playing marker', () => {
    const selection = selectionMock([]);
    renderRows(alpha.id, selection);

    expect(selection.toggle).not.toHaveBeenCalled();
    expect(selection.selectOnly).not.toHaveBeenCalled();
    expect(selection.selectRange).not.toHaveBeenCalled();
  });

  it('marks the playing row on the phone list without a selection background', () => {
    const selection = selectionMock([beta.path]);
    render(
      <ul>
        {[alpha, beta].map((entry) => (
          <TrackListItem
            key={entry.id}
            track={entry}
            index={entry.id - 1}
            tracks={[alpha, beta]}
            actions={actions(selection)}
            currentId={alpha.id}
          />
        ))}
      </ul>,
    );
    const rows = screen.getAllByTestId('track-row');
    const alphaRow = rowAt(rows, 0);
    const betaRow = rowAt(rows, 1);

    expect(alphaRow.getAttribute('data-playing')).toBe('true');
    expect(alphaRow.classList.contains('bg-selection')).toBe(false);
    expect(within(alphaRow).getByText('Alpha').className).toContain('text-brand');
    expect(betaRow.getAttribute('data-selected')).toBe('true');
    expect(betaRow.classList.contains('bg-selection')).toBe(true);
  });
});

describe('Files track rows: checkbox selection', () => {
  it('toggles once when the checkbox itself is clicked', () => {
    const selection = selectionMock([], true);
    renderRows(null, selection);
    const box = screen.getByRole('checkbox', { name: 'Select Alpha' });

    fireEvent.click(box);

    expect(selection.toggle).toHaveBeenCalledTimes(1);
    expect(selection.toggle).toHaveBeenCalledWith(alpha.path);
    expect(selection.selectOnly).not.toHaveBeenCalled();
    expect(selection.selectRange).not.toHaveBeenCalled();
  });

  it('toggles once when the checkbox hit area is clicked', () => {
    const selection = selectionMock([], true);
    renderRows(null, selection);
    const label = screen.getByRole('checkbox', { name: 'Select Alpha' }).closest('label');
    expect(label).not.toBeNull();

    fireEvent.click(label as HTMLElement);

    expect(selection.toggle).toHaveBeenCalledTimes(1);
    expect(selection.toggle).toHaveBeenCalledWith(alpha.path);
  });

  it('keeps Shift range, Ctrl toggle and plain-click select-only behaviour', () => {
    const selection = selectionMock([], false);
    const rows = renderRows(null, selection);

    fireEvent.click(rowAt(rows, 1), { shiftKey: true });
    expect(selection.selectRange).toHaveBeenCalledTimes(1);
    expect(selection.toggle).not.toHaveBeenCalled();

    fireEvent.click(rowAt(rows, 1), { ctrlKey: true });
    expect(selection.toggle).toHaveBeenCalledTimes(1);
    expect(selection.selectRange).toHaveBeenCalledTimes(1);

    fireEvent.click(rowAt(rows, 2));
    expect(selection.selectOnly).toHaveBeenCalledTimes(1);
    expect(selection.selectOnly).toHaveBeenCalledWith(gamma.path);
  });

  it('never plays or selects a row when its checkbox is clicked', () => {
    const selection = selectionMock([], true);
    const listActions = actions(selection);
    render(
      <table>
        <tbody>
          <TrackTableRow track={alpha} index={0} tracks={[alpha]} actions={listActions} currentId={null} />
        </tbody>
      </table>,
    );

    const row = screen.getByTestId('track-row');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Alpha' }));

    expect(selection.toggle).toHaveBeenCalledTimes(1);
    expect(selection.selectOnly).not.toHaveBeenCalled();
    expect(listActions.onPlay).not.toHaveBeenCalled();

    // Double-clicking the row itself still plays (US1#2), untouched by the fix.
    fireEvent.doubleClick(row);
    expect(listActions.onPlay).toHaveBeenCalledTimes(1);
  });

  it('toggles the folder checkbox exactly once on the desktop table', () => {
    const selection = selectionMock([], true);
    const folder: FolderEntry = { path: 'Album/Sub', name: 'Sub', trackCount: 2 };
    render(
      <table>
        <tbody>
          <FolderTableRow
            folder={folder}
            actions={actions(selection)}
            dropTarget={null}
            onDropTarget={vi.fn()}
            onDropInto={vi.fn()}
            onDropOs={vi.fn()}
          />
        </tbody>
      </table>,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Sub' }));

    expect(selection.toggle).toHaveBeenCalledTimes(1);
    expect(selection.toggle).toHaveBeenCalledWith(folder.path);
  });

  it('toggles the phone row once when its visual checkbox is tapped', () => {
    const selection = selectionMock([], true);
    render(
      <ul>
        <TrackListItem
          track={alpha}
          index={0}
          tracks={[alpha]}
          actions={actions(selection)}
          currentId={null}
        />
      </ul>,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Alpha' }));

    expect(selection.toggle).toHaveBeenCalledTimes(1);
  });
});

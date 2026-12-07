// @vitest-environment jsdom
import type { Track } from '@app/shared';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibraryListRow, LibraryTableRow } from './TrackRow.tsx';

/**
 * US1#11 / FR-022: the Library marks the playing track with the accent colour
 * (icon/title) and `aria-current`, not with the selection background, and never
 * claims `aria-selected` — the table has no multi-selection, and "selected"
 * must keep meaning a file-manager selection.
 */

afterEach(cleanup);

const track: Track = {
  id: 7,
  path: 'Album/Tone.mp3',
  name: 'Tone.mp3',
  format: 'MP3',
  durationMs: 65_000,
  title: 'Tone',
  artist: 'Artist',
  album: 'Album',
  addedAt: '2026-01-01T00:00:00.000Z',
  modifiedAt: '2026-01-01T00:00:00.000Z',
};

const noop = () => undefined;

describe('Library rows: playing marker', () => {
  it('uses the accent title and aria-current, never the selection background', () => {
    render(
      <table>
        <tbody>
          <LibraryTableRow
            track={track}
            index={0}
            columns={['title', 'artist']}
            isCurrent
            onPlay={noop}
            onFilter={vi.fn()}
            onProperties={vi.fn()}
          />
        </tbody>
      </table>,
    );

    const row = screen.getByTestId('track-row');
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(row.getAttribute('data-playing')).toBe('true');
    expect(row.getAttribute('aria-selected')).toBeNull();
    expect(row.classList.contains('bg-selection')).toBe(false);

    const title = within(row).getByText('Tone');
    expect(title.closest('td')?.className).toContain('text-brand');
  });

  it('leaves other rows plain', () => {
    render(
      <table>
        <tbody>
          <LibraryTableRow
            track={track}
            index={0}
            columns={['title']}
            isCurrent={false}
            onPlay={noop}
            onFilter={vi.fn()}
            onProperties={vi.fn()}
          />
        </tbody>
      </table>,
    );

    const row = screen.getByTestId('track-row');
    expect(row.getAttribute('aria-current')).toBeNull();
    expect(row.getAttribute('data-playing')).not.toBe('true');
    expect(within(row).getByText('Tone').closest('td')?.className).not.toContain('text-brand');
  });

  it('marks the phone Library row with the accent title and no background', () => {
    render(
      <ul>
        <LibraryListRow
          track={track}
          index={0}
          isCurrent
          onPlay={noop}
          onFilter={vi.fn()}
          onProperties={vi.fn()}
        />
      </ul>,
    );

    const row = screen.getByTestId('track-row');
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(row.getAttribute('data-playing')).toBe('true');
    expect(row.classList.contains('bg-selection')).toBe(false);
    expect(within(row).getByText('Tone').className).toContain('text-brand');
  });
});

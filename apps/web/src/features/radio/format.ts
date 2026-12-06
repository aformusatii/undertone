import type { RadioStation } from '@app/shared';

/**
 * "Info" column (design/screens/Radio.dc.html): directory facts first, the
 * owner's note last. Nothing here invents metadata when the directory had none.
 */
export function stationInfo(
  station: Pick<RadioStation, 'genreTags' | 'country' | 'codec' | 'bitrateKbps' | 'note'>,
): string {
  const parts: string[] = [];
  if (station.genreTags && station.genreTags.length > 0) parts.push(station.genreTags.join(', '));
  if (station.country) parts.push(station.country);
  if (station.codec) {
    parts.push(
      station.bitrateKbps === null || station.bitrateKbps === undefined
        ? station.codec
        : `${station.codec} ${station.bitrateKbps}k`,
    );
  } else if (station.bitrateKbps !== null && station.bitrateKbps !== undefined) {
    parts.push(`${station.bitrateKbps}k`);
  }
  if (station.note) parts.push(station.note);
  return parts.length === 0 ? '—' : parts.join(' · ');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Stable "28 Nov 2026" format, independent of the server's locale. */
export function formatAddedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** The directory result's two-line label. */
export function directoryInfo(entry: {
  genreTags?: string[];
  country?: string | null;
  codec?: string | null;
  bitrateKbps?: number | null;
}): string {
  return stationInfo({
    genreTags: entry.genreTags ?? [],
    country: entry.country ?? null,
    codec: entry.codec ?? null,
    bitrateKbps: entry.bitrateKbps ?? null,
    note: null,
  });
}

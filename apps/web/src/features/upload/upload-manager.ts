import type { BulkResult, ConflictStrategy } from '@app/shared';
import { requestConflict } from '@/features/files/conflict-store.ts';
import { queryClient } from '@/lib/query-client.ts';

export type UploadStatus = 'waiting' | 'uploading' | 'done' | 'failed' | 'skipped' | 'cancelled';

export type UploadItem = {
  id: string;
  /** The file name, also shown as the fallback title. */
  name: string;
  /** Path relative to the destination (keeps a dropped folder's structure). */
  relativePath: string;
  destination: string;
  size: number;
  uploaded: number;
  /** 0…1, for the per-file progress line. */
  progress: number;
  status: UploadStatus;
  reason: string | null;
  /** A conflict choice made for this file only. */
  conflict: 'replace' | 'keepBoth' | 'skip' | null;
  batchId: number;
};

export type UploadSnapshot = {
  items: UploadItem[];
  open: boolean;
};

export type DroppedFile = { file: File; relativePath: string };

export type EnqueueInput = {
  files: DroppedFile[];
  destination: string;
};

/**
 * The client upload queue (US4, FR-030–033). It lives outside React, in a
 * module singleton, so uploads keep running while the owner navigates (the app
 * shell mounts only the panel, never the queue). One file is sent at a time:
 * that keeps memory flat for a 2 GB file (the browser streams the File from
 * disk) and makes per-file progress and cancel unambiguous.
 */

const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav'];

function isAudioFile(name: string): boolean {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  return AUDIO_EXTENSIONS.includes(extension);
}

let nextId = 1;
let state: UploadSnapshot = { items: [], open: false };
const listeners = new Set<() => void>();

/** Strategy chosen with "apply to all" for one enqueue batch. */
const batchStrategies = new Map<number, ConflictStrategy>();

type ActiveRequest = { id: string; xhr: XMLHttpRequest };
let active: ActiveRequest | null = null;
let running = false;

function emit(): void {
  for (const listener of listeners) listener();
}

function setState(next: Partial<UploadSnapshot>): void {
  state = { ...state, ...next };
  emit();
}

function updateItem(id: string, changes: Partial<UploadItem>): void {
  setState({
    items: state.items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
  });
}

function itemById(id: string): UploadItem | undefined {
  return state.items.find((item) => item.id === id);
}

function uploadUrl(): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api/files/upload`;
}

function fileNameOf(relativePath: string): string {
  return relativePath.split('/').pop() ?? relativePath;
}

/** Adds a batch to the queue and opens the panel. Non-audio is skipped at once. */
export function enqueueUploads({ files, destination }: EnqueueInput): void {
  if (files.length === 0) return;
  const batchId = nextId++;

  const items: UploadItem[] = files.map(({ file, relativePath }) => ({
    id: `upload-${batchId}-${Math.random().toString(36).slice(2, 9)}`,
    name: fileNameOf(relativePath),
    relativePath,
    destination,
    size: file.size,
    uploaded: 0,
    progress: 0,
    status: isAudioFile(relativePath) ? 'waiting' : 'skipped',
    reason: isAudioFile(relativePath) ? null : 'Not a supported audio file.',
    conflict: null,
    batchId,
  }));

  // Keep the File next to the item without putting it in the render snapshot.
  for (const [index, item] of items.entries()) {
    const source = files[index];
    if (source) filesByItem.set(item.id, source.file);
  }

  setState({ items: [...state.items, ...items], open: true });
  void pump();
}

/** File handles live outside the snapshot: they are never rendered. */
const filesByItem = new Map<string, File>();

function requestUpload(
  item: UploadItem,
  conflict: ConflictStrategy | null,
): Promise<{
  status: number;
  body: unknown;
}> {
  const file = filesByItem.get(item.id);
  if (!file) return Promise.resolve({ status: 0, body: null });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    active = { id: item.id, xhr };
    xhr.open('POST', uploadUrl());
    xhr.responseType = 'text';

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      updateItem(item.id, {
        uploaded: event.loaded,
        progress: event.total === 0 ? 0 : event.loaded / event.total,
      });
    };

    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText === '' ? null : JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(new Error('Could not reach the server.'));
    xhr.onabort = () => resolve({ status: 0, body: null });

    const form = new FormData();
    form.append('destination', item.destination);
    form.append('paths', JSON.stringify([item.relativePath]));
    if (conflict) form.append('conflict', conflict);
    form.append('files', file, item.name);
    xhr.send(form);
  });
}

function summaryReason(body: unknown): string {
  if (typeof body === 'object' && body !== null) {
    const candidate = body as { error?: { message?: unknown }; items?: { reason?: unknown }[] };
    if (candidate.items?.[0]?.reason) return String(candidate.items[0].reason);
    if (typeof candidate.error?.message === 'string') return candidate.error.message;
  }
  return 'The upload failed.';
}

/** Re-reads the open folder, the sidebar tree and the library after a file lands. */
function refreshLibraryQueries(): void {
  void queryClient.invalidateQueries({ queryKey: ['files'] });
  void queryClient.invalidateQueries({ queryKey: ['library'] });
}

async function runItem(item: UploadItem): Promise<void> {
  updateItem(item.id, { status: 'uploading', progress: 0, uploaded: 0 });
  const conflict = item.conflict ?? batchStrategies.get(item.batchId) ?? null;

  let response: { status: number; body: unknown };
  try {
    response = await requestUpload(item, conflict);
  } catch {
    if (itemById(item.id)?.status !== 'cancelled') {
      updateItem(item.id, { status: 'failed', reason: 'Could not reach the server.' });
    }
    return;
  } finally {
    active = null;
  }

  if (itemById(item.id)?.status === 'cancelled') return;

  // Acceptance 4: ask on the first conflict, then reuse the choice.
  if (response.status === 409) {
    const remaining = state.items.filter(
      (other) => other.batchId === item.batchId && other.id !== item.id && other.status === 'waiting',
    ).length;
    const choice = await requestConflict(summaryReason(response.body), remaining);
    if (choice === null) {
      updateItem(item.id, { status: 'cancelled', reason: 'The name conflict was not resolved.' });
      return;
    }
    if (choice.applyToAll) batchStrategies.set(item.batchId, choice.strategy);
    if (choice.strategy === 'skip') {
      updateItem(item.id, {
        status: 'skipped',
        reason: 'A file with this name already exists.',
        progress: 0,
      });
      return;
    }
    updateItem(item.id, { conflict: choice.strategy, status: 'waiting', progress: 0 });
    await pump();
    return;
  }

  if (response.status < 200 || response.status >= 300) {
    updateItem(item.id, { status: 'failed', reason: summaryReason(response.body) });
    return;
  }

  const result = response.body as BulkResult | null;
  const outcome = result?.items?.[0];
  if (!outcome) {
    updateItem(item.id, { status: 'failed', reason: 'The server returned no result for this file.' });
    return;
  }

  if (outcome.status === 'done') {
    updateItem(item.id, { status: 'done', progress: 1, reason: null });
    refreshLibraryQueries();
    return;
  }
  updateItem(item.id, {
    status: outcome.status === 'skipped' ? 'skipped' : 'failed',
    reason: outcome.reason ?? (outcome.status === 'skipped' ? 'The file was skipped.' : 'The upload failed.'),
  });
}

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = state.items.find((item) => item.status === 'waiting');
      if (!next) break;
      await runItem(next);
    }
  } finally {
    running = false;
  }
}

/** Cancels one queued or running file. */
export function cancelUpload(id: string): void {
  const item = itemById(id);
  if (!item || (item.status !== 'waiting' && item.status !== 'uploading')) return;
  if (active?.id === id) {
    active.xhr.abort();
    active = null;
  }
  updateItem(id, { status: 'cancelled', reason: 'Cancelled by you.' });
}

/** Cancels everything not finished yet. */
export function cancelAllUploads(): void {
  for (const item of state.items) {
    if (item.status === 'waiting' || item.status === 'uploading') cancelUpload(item.id);
  }
}

export function openUploadPanel(): void {
  setState({ open: true });
}

export function closeUploadPanel(): void {
  setState({ open: false });
}

/** Drops finished rows from the panel; any active upload keeps running. */
export function clearFinishedUploads(): void {
  const items = state.items.filter((item) => item.status === 'waiting' || item.status === 'uploading');
  for (const item of state.items) {
    if (!items.includes(item)) filesByItem.delete(item.id);
  }
  setState({ items });
}

export const uploadStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): UploadSnapshot {
    return state;
  },
};

/** Reads OS files and folders from a drop, preserving `webkitRelativePath`. */
export async function readDroppedFiles(dataTransfer: DataTransfer): Promise<DroppedFile[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) => (item.kind === 'file' ? item.webkitGetAsEntry?.() : null))
    .filter((entry): entry is FileSystemEntry => entry !== null && entry !== undefined);

  if (entries.length > 0) {
    const collected: DroppedFile[] = [];
    for (const entry of entries) await walkEntry(entry, '', collected);
    if (collected.length > 0) return collected;
  }

  return Array.from(dataTransfer.files).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
}

async function walkEntry(entry: FileSystemEntry, prefix: string, out: DroppedFile[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    out.push({ file, relativePath: prefix === '' ? file.name : `${prefix}/${file.name}` });
    return;
  }
  if (!entry.isDirectory) return;

  const directory = entry as FileSystemDirectoryEntry;
  const reader = directory.createReader();
  const children: FileSystemEntry[] = [];
  // readEntries returns at most 100 entries per call, so keep reading.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) break;
    children.push(...batch);
  }
  const childPrefix = prefix === '' ? directory.name : `${prefix}/${directory.name}`;
  for (const child of children) await walkEntry(child, childPrefix, out);
}

/** The relative paths of a picker selection (`webkitRelativePath` for folders). */
export function filesFromInput(input: HTMLInputElement): DroppedFile[] {
  return Array.from(input.files ?? []).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
}

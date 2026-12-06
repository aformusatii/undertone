/**
 * The keyboard shortcut map from ux.md §4 (fr-? / US2). Pure: takes the key
 * event fields, returns the action. The hook that performs the action lives in
 * `use-keyboard-shortcuts.ts`, so the map itself is unit-tested in Node.
 *
 * Selection-dependent file actions (F2 rename, Delete, Alt+Enter properties,
 * Ctrl/Cmd+X/V cut/paste) are wired together with the Files selection model in
 * US3; until a row can be selected there is nothing for them to act on.
 */

export type ShortcutAction =
  | 'toggle-playback'
  | 'seek-backward'
  | 'seek-forward'
  | 'previous'
  | 'next'
  | 'stop'
  | 'volume-up'
  | 'volume-down'
  | 'mute'
  | 'shuffle'
  | 'repeat'
  | 'focus-search'
  | 'go-parent'
  | 'queue'
  | 'help';

export type KeyEventLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

export function shortcutAction(event: KeyEventLike): ShortcutAction | null {
  const { key } = event;
  const command = event.ctrlKey || event.metaKey;

  // Keyboard media keys work regardless of focus, including when a form field
  // has focus (the OS sends them to control playback, not text).
  switch (key) {
    case 'MediaPlayPause':
      return 'toggle-playback';
    case 'MediaTrackNext':
      return 'next';
    case 'MediaTrackPrevious':
      return 'previous';
    case 'MediaStop':
      return 'stop';
    default:
      break;
  }

  if (key === ' ') return command || event.altKey ? null : 'toggle-playback';

  if (key === 'ArrowLeft') {
    if (command) return 'previous';
    return event.altKey ? null : 'seek-backward';
  }
  if (key === 'ArrowRight') {
    if (command) return 'next';
    return event.altKey ? null : 'seek-forward';
  }
  if (key === 'ArrowUp') {
    if (command) return 'volume-up';
    return event.altKey ? 'go-parent' : null;
  }
  if (key === 'ArrowDown') return command ? 'volume-down' : null;

  if (key === 'Backspace') return 'go-parent';
  if (key === '?') return command || event.altKey ? null : 'help';
  if (key === '/') return command || event.altKey ? null : 'focus-search';

  // Letter shortcuts never fire with a modifier: Ctrl+M and friends belong to
  // the browser, and typing "s" in a field is handled by the guard below.
  if (command || event.altKey) {
    if (key.toLowerCase() === 'k') return 'focus-search';
    return null;
  }

  switch (key.toLowerCase()) {
    case 'm':
      return 'mute';
    case 's':
      return 'shuffle';
    case 'r':
      return 'repeat';
    case 'q':
      return 'queue';
    default:
      return null;
  }
}

export type ShortcutTarget = {
  tagName: string;
  isContentEditable?: boolean;
  getAttribute(name: string): string | null;
} | null;

const TEXT_ENTRY_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const ACTIVATION_ROLES = new Set([
  'button',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'tab',
  'checkbox',
  'radio',
  'switch',
  'slider',
]);

/** A focused text field must receive the keystroke itself, not a shortcut. */
export function isTextEntryTarget(target: ShortcutTarget): boolean {
  if (target === null) return false;
  if (target.isContentEditable === true) return true;
  return TEXT_ENTRY_TAGS.has(target.tagName.toUpperCase());
}

/** Space/Enter on these already activates them natively; do not double-fire. */
export function isNativeActivationTarget(target: ShortcutTarget): boolean {
  if (target === null) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
  const role = target.getAttribute('role');
  return role !== null && ACTIVATION_ROLES.has(role);
}

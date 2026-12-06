import { describe, expect, it } from 'vitest';
import { isNativeActivationTarget, isTextEntryTarget, shortcutAction } from './shortcuts.ts';

type KeyInput = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
};

function key(input: KeyInput) {
  return {
    key: input.key,
    ctrlKey: input.ctrlKey ?? false,
    metaKey: input.metaKey ?? false,
    altKey: input.altKey ?? false,
    shiftKey: input.shiftKey ?? false,
  };
}

describe('shortcut map', () => {
  it('maps the player shortcuts from ux.md §4', () => {
    expect(shortcutAction(key({ key: ' ' }))).toBe('toggle-playback');
    expect(shortcutAction(key({ key: 'ArrowLeft' }))).toBe('seek-backward');
    expect(shortcutAction(key({ key: 'ArrowRight' }))).toBe('seek-forward');
    expect(shortcutAction(key({ key: 'ArrowLeft', ctrlKey: true }))).toBe('previous');
    expect(shortcutAction(key({ key: 'ArrowRight', metaKey: true }))).toBe('next');
    expect(shortcutAction(key({ key: 'ArrowUp', ctrlKey: true }))).toBe('volume-up');
    expect(shortcutAction(key({ key: 'ArrowDown', metaKey: true }))).toBe('volume-down');
    expect(shortcutAction(key({ key: 'm' }))).toBe('mute');
    expect(shortcutAction(key({ key: 'M' }))).toBe('mute');
    expect(shortcutAction(key({ key: 's' }))).toBe('shuffle');
    expect(shortcutAction(key({ key: 'r' }))).toBe('repeat');
    expect(shortcutAction(key({ key: 'q' }))).toBe('queue');
    expect(shortcutAction(key({ key: '?' }))).toBe('help');
  });

  it('maps search and parent-folder navigation', () => {
    expect(shortcutAction(key({ key: '/' }))).toBe('focus-search');
    expect(shortcutAction(key({ key: 'k', ctrlKey: true }))).toBe('focus-search');
    expect(shortcutAction(key({ key: 'K', metaKey: true }))).toBe('focus-search');
    expect(shortcutAction(key({ key: 'Backspace' }))).toBe('go-parent');
    expect(shortcutAction(key({ key: 'ArrowUp', altKey: true }))).toBe('go-parent');
  });

  it('maps the keyboard media keys (desktop, acceptance 5)', () => {
    expect(shortcutAction(key({ key: 'MediaPlayPause' }))).toBe('toggle-playback');
    expect(shortcutAction(key({ key: 'MediaTrackNext' }))).toBe('next');
    expect(shortcutAction(key({ key: 'MediaTrackPrevious' }))).toBe('previous');
    expect(shortcutAction(key({ key: 'MediaStop' }))).toBe('stop');
  });

  it('leaves ordinary typing and unrelated shortcuts alone', () => {
    expect(shortcutAction(key({ key: 'a' }))).toBeNull();
    expect(shortcutAction(key({ key: 'Enter' }))).toBeNull();
    expect(shortcutAction(key({ key: ' ', ctrlKey: true }))).toBeNull();
    expect(shortcutAction(key({ key: 'm', ctrlKey: true }))).toBeNull();
    expect(shortcutAction(key({ key: 's', altKey: true }))).toBeNull();
  });
});

describe('shortcut guards', () => {
  const element = (tagName: string, attributes: Record<string, string> = {}, editable = false) => ({
    tagName,
    isContentEditable: editable,
    getAttribute: (name: string) => attributes[name] ?? null,
  });

  it('never treats typing in a form field as a shortcut', () => {
    expect(isTextEntryTarget(element('INPUT'))).toBe(true);
    expect(isTextEntryTarget(element('TEXTAREA'))).toBe(true);
    expect(isTextEntryTarget(element('SELECT'))).toBe(true);
    expect(isTextEntryTarget(element('DIV', {}, true))).toBe(true);
    expect(isTextEntryTarget(element('DIV'))).toBe(false);
  });

  it('defers Space and Enter to natively activatable elements', () => {
    expect(isNativeActivationTarget(element('BUTTON'))).toBe(true);
    expect(isNativeActivationTarget(element('A', { href: '/files' }))).toBe(true);
    expect(isNativeActivationTarget(element('DIV', { role: 'slider' }))).toBe(true);
    expect(isNativeActivationTarget(element('DIV', { role: 'menuitem' }))).toBe(true);
    expect(isNativeActivationTarget(element('DIV'))).toBe(false);
    expect(isNativeActivationTarget(null)).toBe(false);
  });
});

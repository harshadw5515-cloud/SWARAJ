import type React from 'react';

const ENDS_WITH_DIMENSION_NUMBER = /\d(?:['"])?$/;
const STARTS_WITH_X_SEPARATOR = /^\s*[xX×]/;

/**
 * Smart space-to-" x " key handler for dimension/size inputs (desktop keyboards).
 * Typing a dimension number (e.g. "6") and pressing Space inserts " x " so "6" + Space + "6"
 * becomes "6 x 6", while Backspace, cursor edits, and duplicate spaces work naturally.
 */
export function handleSmartSizeKeyDown(
  e: React.KeyboardEvent<HTMLInputElement>,
  currentValue: string,
  onUpdate: (nextValue: string) => void
): void {
  if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;

  const input = e.currentTarget;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  if (start === null || end === null) return;

  const before = currentValue.slice(0, start);
  const after = currentValue.slice(end);

  if (ENDS_WITH_DIMENSION_NUMBER.test(before) && !STARTS_WITH_X_SEPARATOR.test(after)) {
    const insertText = ' x ';
    const nextValue = `${before}${insertText}${after}`;
    if (input.maxLength > 0 && nextValue.length > input.maxLength) return;

    e.preventDefault();
    onUpdate(nextValue);
    const nextCaret = start + insertText.length;
    requestAnimationFrame(() => {
      input.setSelectionRange(nextCaret, nextCaret);
    });
  }
}

/**
 * Smart space-to-" x " change handler with mobile virtual-keyboard support.
 * Only converts a newly inserted single Space character right after a dimension number
 * (never triggers on Backspace/deletion or when an "x"/"×" separator is already present).
 */
export function handleSmartSizeChange(
  e: React.ChangeEvent<HTMLInputElement>,
  prevValue: string,
  onUpdate: (nextValue: string) => void
): void {
  const input = e.currentTarget;
  const nextValue = e.target.value;

  if (nextValue.length === prevValue.length + 1) {
    const caretPos = input.selectionStart ?? nextValue.length;
    if (caretPos >= 2 && nextValue[caretPos - 1] === ' ') {
      const beforeSpace = nextValue.slice(0, caretPos - 1);
      const afterSpace = nextValue.slice(caretPos);

      if (
        ENDS_WITH_DIMENSION_NUMBER.test(beforeSpace) &&
        !STARTS_WITH_X_SEPARATOR.test(afterSpace)
      ) {
        const formatted = `${beforeSpace} x ${afterSpace}`;
        if (!(input.maxLength > 0 && formatted.length > input.maxLength)) {
          onUpdate(formatted);
          const nextCaret = beforeSpace.length + 3;
          requestAnimationFrame(() => {
            input.setSelectionRange(nextCaret, nextCaret);
          });
          return;
        }
      }
    }
  }

  onUpdate(nextValue);
}

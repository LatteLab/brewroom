'use client';

import { useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & { value: number; onValue: (value: number) => void };

/**
 * A number field that shows what is typed while it has focus. A controlled `type="number"` input fed straight from a
 * number snaps an emptied field to "0", so typing 8 next gives "08". Here an empty field stays empty (and counts as 0,
 * or fails `required` in a form) until focus leaves, when it shows the number again.
 */
export function NumberInput({ value, onValue, onBlur, ...props }: Props) {
  const [text, setText] = useState<string | null>(null);
  return <input {...props} type="number" value={text ?? String(value)}
    onChange={event => { setText(event.target.value); onValue(Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : 0); }}
    onBlur={event => { setText(null); onBlur?.(event); }} />;
}

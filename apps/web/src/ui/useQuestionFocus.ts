import { useEffect, useRef } from "react";

/**
 * Focus for a sheet that swaps its content for a question ("Remove this passkey?"):
 * to the way back ("Keep it") when the question appears, and to the button that asked
 * it when the question is put away. Without it focus falls to the page behind.
 */
export function useQuestionFocus<Key extends string>(asking: Key | null) {
  const back = useRef<HTMLButtonElement>(null);
  const openers = useRef(new Map<Key, HTMLButtonElement | null>());
  const last = useRef<Key | null>(null);
  useEffect(() => {
    if (asking !== null) {
      back.current?.focus();
    } else if (last.current !== null) {
      openers.current.get(last.current)?.focus();
    }
    last.current = asking;
  }, [asking]);
  return {
    back,
    /** The ref for the button that asks `key`. */
    opener: (key: Key) => (element: HTMLButtonElement | null) => {
      openers.current.set(key, element);
    },
  };
}

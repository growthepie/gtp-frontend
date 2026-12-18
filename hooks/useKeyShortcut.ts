import { useEffect, useRef } from "react";

/**
 * Runs `onPress` when the given character is typed anywhere outside a text field.
 * `key` is matched against the typed character, so Shift and AltGr/Option combinations
 * needed to produce it on some keyboard layouts (e.g. "|" on German keyboards) work.
 * Pass a function instead to match other properties of the event, such as `code` for a physical key.
 */
export function useKeyShortcut(key: string | ((event: KeyboardEvent) => boolean), onPress: () => void) {
  const onPressRef = useRef(onPress);
  useEffect(() => {
    onPressRef.current = onPress;
  }, [onPress]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const matches = typeof key === "string" ? event.key === key : key(event);
      if (!matches || event.repeat || event.metaKey) return;
      // AltGr is reported as Ctrl+Alt on Windows, so only Ctrl on its own is a different shortcut
      if (event.ctrlKey && !event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }
      onPressRef.current();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [key]);
}

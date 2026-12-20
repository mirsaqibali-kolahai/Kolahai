import { useCallback, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { playClickSound } from "@/lib/click-sound";

/**
 * Makes a control feel like a physical key: it reports when it is being held so
 * the styling can sink it, and it clicks on the press itself rather than on
 * release, so the feedback lands the instant the customer touches it.
 */
export function usePressSound() {
  const [pressed, setPressed] = useState(false);

  const press = useCallback(() => {
    setPressed(true);
    playClickSound();
  }, []);

  const release = useCallback(() => setPressed(false), []);

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      press();
    },
    onPointerUp: release,
    onPointerLeave: release,
    onPointerCancel: release,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if ((event.key === "Enter" || event.key === " ") && !event.repeat) press();
    },
    onKeyUp: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === "Enter" || event.key === " ") release();
    },
    onBlur: release,
  };

  return { pressed, handlers };
}

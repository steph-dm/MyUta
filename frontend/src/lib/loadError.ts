import { useEffect } from "react";

let cards = 0;

/** For the card that replaces content which could not be loaded. */
export function useLoadErrorCard() {
  useEffect(() => {
    cards++;
    return () => {
      cards--;
    };
  }, []);
}

/** True while such a card is on screen: the page already says what happened. */
export const loadErrorShown = () => cards > 0;

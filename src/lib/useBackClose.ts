'use client';

import { useEffect, useRef } from 'react';

// Open layers, newest last. The phone's back button closes the newest one instead of leaving the app.
const layers: Array<() => void> = [];
let listening = false;

export function useBackClose(open: boolean, close: () => void) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    if (!listening) {
      window.addEventListener('popstate', () => layers.pop()?.());
      listening = true;
    }
    const layer = () => latest.current();
    layers.push(layer);
    window.history.pushState({ ...window.history.state, shotlinLayer: layers.length }, '');
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
    };
  }, [open]);
}

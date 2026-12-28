import { useCallback, useEffect, useState } from 'react';

export type Sheet = { kind: 'list' } | { kind: 'keypad' } | { kind: 'price'; id: string } | { kind: 'clear' };

/** 휴대폰의 '뒤로' 단추를 누르면 앱이 꺼지지 않고 열린 창만 닫히게 한다. */
export function useSheets() {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  useEffect(() => {
    history.replaceState({ depth: 0 }, '');
    const onPop = (e: PopStateEvent) => {
      const depth = Number((e.state as { depth?: number } | null)?.depth ?? 0);
      setSheets((s) => s.slice(0, depth));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const open = useCallback((sheet: Sheet) => {
    setSheets((s) => (s.at(-1)?.kind === sheet.kind ? s : [...s, sheet]));
    const depth = Number((history.state as { depth?: number } | null)?.depth ?? 0);
    history.pushState({ depth: depth + 1 }, '');
  }, []);
  const close = useCallback(() => history.back(), []);
  return { sheets, open, close };
}

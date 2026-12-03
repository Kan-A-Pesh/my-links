import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'system';

function apply(theme: Theme) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  // Avoid a ragged cascade of transitions while switching.
  const root = document.documentElement;
  root.classList.add('no-transition');
  root.classList.toggle('dark', dark);
  requestAnimationFrame(() => root.classList.remove('no-transition'));
}

function readTheme(): Theme {
  const v = localStorage.getItem('ml-theme');
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => {
    localStorage.setItem('ml-theme', theme);
    apply(theme);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);
  return [theme, setTheme] as const;
}

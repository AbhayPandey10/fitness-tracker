const paths = {
  today: <><path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4" /><path d="M8 13.500h3v3H8z" fill="currentColor" /></>,
  plan: <path d="M4 6h4M4 12h4M4 18h4M11 6h9M11 12h6M11 18h9" />,
  diet: <path d="M3 11h18a9 9 0 0 1-6 8.500V21H9v-1.500A9 9 0 0 1 3 11zM9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4" />,
  progress: <path d="M4 20v-7M10 20V9M16 20v-5M21 20V4" />,
  coach: <path d="M4 4h16v12h-9l-5 4v-4H4z" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  back: <path d="m14 5-7 7 7 7" />,
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  check: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.500M12 7.500v.1" /></>,
  swap: <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4 4-4-4 4-4" />,
  search: <><circle cx="11" cy="11" r="6.500" /><path d="m16 16 4.500 4.500" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1" />,
  star: <path d="m12 4 2.450 5 5.550.800-4 3.900.950 5.500L12 16.600 7.050 19.200 8 13.700 4 9.800 9.550 9z" />,
  starred: <path d="m12 4 2.450 5 5.550.800-4 3.900.950 5.500L12 16.600 7.050 19.200 8 13.700 4 9.800 9.550 9z" fill="currentColor" />,
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "size-6" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

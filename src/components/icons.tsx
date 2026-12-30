const paths = {
  today: <><path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4" /><path d="M8 13.500h3v3H8z" fill="currentColor" /></>,
  plan: <path d="M4 6h4M4 12h4M4 18h4M11 6h9M11 12h6M11 18h9" />,
  diet: <path d="M3 11h18a9 9 0 0 1-6 8.500V21H9v-1.500A9 9 0 0 1 3 11zM9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4" />,
  progress: <path d="M4 20v-7M10 20V9M16 20v-5M21 20V4" />,
  coach: <path d="M4 4h16v12h-9l-5 4v-4H4z" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  back: <path d="m14 5-7 7 7 7" />,
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "size-6" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

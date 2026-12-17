export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="8" fill="#1E3A8A" />
      <rect x="6" y="6" width="24" height="24" rx="4" stroke="#93C5FD" strokeWidth="1.5" />
      <line x1="6" y1="12" x2="30" y2="12" stroke="#93C5FD" strokeWidth="1.5" />
      <circle cx="10.5" cy="9" r="1" fill="#DBEAFE" />
      <circle cx="14" cy="9" r="1" fill="#DBEAFE" />
      <circle cx="18" cy="21" r="6.25" stroke="#FFFFFF" strokeWidth="1.75" />
      <path
        d="M14.2 21.3C15.4 19.9 16.9 19.9 18 21.2C19.1 22.5 20.6 22.5 21.8 21.1"
        stroke="#60A5FA"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

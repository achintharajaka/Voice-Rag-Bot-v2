export function BrandIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle cx="32" cy="32" r="30" fill="var(--md-primary, #2c5277)" />
      <rect x="13" y="28" width="3.6" height="8" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
      <rect x="19" y="22" width="3.6" height="20" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
      <rect x="25" y="16" width="3.6" height="32" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
      <rect x="31" y="25" width="3.6" height="14" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
      <rect x="37" y="19" width="3.6" height="26" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
      <rect x="43" y="24" width="3.6" height="16" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
      <rect x="49" y="29" width="3.6" height="6" rx="1.8" fill="var(--md-on-primary, #ffffff)" />
    </svg>
  );
}

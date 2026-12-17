export default function ClipStack({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 60 60" fill="none" aria-hidden="true" focusable="false">
    <g stroke="currentColor" strokeWidth="4" strokeLinejoin="round">
      <path d="M11 19H9Q3 19 3 25V51Q3 57 9 57H35Q41 57 41 51V49" />
      <path d="M19 11H17Q11 11 11 17V43Q11 49 17 49H43Q49 49 49 43V41" />
      <rect x="19" y="3" width="38" height="38" rx="6" />
    </g>
  </svg>;
}

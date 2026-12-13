import { useId } from 'react'

type StreamixMarkProps = {
  className?: string
}

export default function StreamixMark({
  className = 'h-20 w-[72px]',
}: StreamixMarkProps) {
  const gradientId = useId()

  return (
    <svg
      className={className}
      viewBox="0 0 80 88"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="0"
          y1="0"
          x2="80"
          y2="88"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#00e5ff" />
          <stop offset="1" stopColor="#0756ff" />
        </linearGradient>
      </defs>

      <path
        d="M15 55V17c0-7 5-10 11-7l43 25c7 4 7 10 0 14L26 75c-6 4-11 0-11-7"
        stroke={`url(#${gradientId})`}
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

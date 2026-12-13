//import { useId } from 'react'
import StreamixMark from './StreamixMark'

type BrandProps = {
  tagline: string
}

export default function Brand({ tagline }: BrandProps) {

  return (
    <header className="mb-7 text-center sm:mb-8">
      <StreamixMark className='mx-auto h-20 w-[72px]' />

      <p className="mt-2 mb-3 text-3xl leading-none font-extrabold tracking-wide text-streamix-text sm:text-4xl">
        STREAM<span className="text-streamix-accent">IX</span>
      </p>

      <p className="m-0 text-[10px] leading-relaxed tracking-[3px] text-streamix-muted sm:text-xs sm:tracking-[5px]">
        {tagline}
      </p>
    </header>
  )
}

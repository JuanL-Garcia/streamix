import type { ComponentPropsWithRef } from 'react'
import './HtmlVideoPlayer.css'

export type HtmlVideoPlayerProps = ComponentPropsWithRef<'video'>

/** Basic reusable HTML player. Authentication and media delivery belong to the host app. */
export default function HtmlVideoPlayer(
    {
        controls = true,
        playsInline = true,
        preload = 'metadata',
        className = '',
        ...props
    }: HtmlVideoPlayerProps
) {
    return <video
        {...props}
        controls = {controls}
        playsInline = {playsInline}
        preload = {preload}
        className = {
            [
                'streamix-html-player',
                className
            ].filter(Boolean).join(' ')
        }
    />
}

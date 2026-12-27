import { ImageZoom } from 'fumadocs-ui/components/image-zoom'

type PictureProps = { light: string; dark: string; width: number; height: number; alt: string }

/** A picture in both themes, which opens larger. `themePictures` makes these from the images in a page. */
export function Picture({ light, dark, ...image }: PictureProps) {
  return <div className="picture not-prose">
    <div className="dark:hidden"><ImageZoom {...image} src={light} loading="lazy" /></div>
    <div className="hidden dark:block"><ImageZoom {...image} src={dark} loading="lazy" /></div>
  </div>
}

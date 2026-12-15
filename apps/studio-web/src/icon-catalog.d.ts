declare module "virtual:haku-icon-catalog" {
  import type { IconData } from "@haku/renderer-react"
  const catalog: { icons: Record<string, IconData>; categories: Record<string, string[]> }
  export default catalog
}

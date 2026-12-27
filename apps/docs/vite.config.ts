import { reactRouter } from '@react-router/dev/vite'
import tailwindcss from '@tailwindcss/vite'
import { fumadocsMdx } from 'fumadocs-mdx/vite'
import { defineConfig } from 'vite'
import { examplePictures } from './examples.ts'
import { fileLinks } from './file-links.ts'
import { themePictures } from './pictures.ts'

export default defineConfig({
  plugins: [
    fumadocsMdx({ globalOptions: { mdxOptions: { remarkPlugins: plugins => [themePictures, ...plugins, fileLinks, examplePictures], rehypeCodeOptions: { fallbackLanguage: 'text' } } } }),
    tailwindcss(),
    reactRouter(),
  ],
})

import { reactRouter } from '@react-router/dev/vite'
import tailwindcss from '@tailwindcss/vite'
import { fumadocsMdx } from 'fumadocs-mdx/vite'
import { defineConfig } from 'vite'
import { fileLinks } from './file-links.ts'

export default defineConfig({
  plugins: [
    fumadocsMdx({ globalOptions: { mdxOptions: { remarkPlugins: [fileLinks], rehypeCodeOptions: { fallbackLanguage: 'text' } } } }),
    tailwindcss(),
    reactRouter(),
  ],
})

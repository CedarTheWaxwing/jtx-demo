import { readFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { createServer, defineConfig, type Plugin } from 'vite'

const savedJson = (name: string): Promise<unknown> =>
  readFile(new URL(`public/data/${name}`, import.meta.url), 'utf8').then(JSON.parse, () => undefined)

/**
 * Makes the built index.html complete on its own: styles inlined and the page the site opens on, the
 * Fills page with the first saved trade, already rendered, so it paints before any script has loaded.
 */
function prerender(): Plugin {
  return {
    name: 'prerender',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      async handler(html, { bundle }) {
        for (const [file, asset] of Object.entries(bundle ?? {})) {
          if (asset.type !== 'asset' || !file.endsWith('.css')) continue
          const link = new RegExp(`\\s*<link rel="stylesheet"[^>]*${file}"[^>]*>`)
          if (!link.test(html)) throw new Error(`${file} isn't linked from index.html`)
          // Font addresses were relative to the stylesheet in assets/.
          const css = String(asset.source).replace(/url\((["']?)(?:\.\/)?(?=[^"')/]+\.woff2)/g, 'url($1./assets/')
          html = html.replace(link, () => `\n    <style>${css}</style>`)
          delete bundle![file]
        }
        const server = await createServer({
          configFile: false,
          plugins: [react()],
          appType: 'custom',
          logLevel: 'error',
          optimizeDeps: { noDiscovery: true },
          server: { middlewareMode: true, hmr: false, watch: null },
        })
        try {
          const { render } = (await server.ssrLoadModule('/src/prerender.tsx')) as { render: (latest: unknown, closes: unknown, examples: unknown) => Promise<string> }
          const body = await render((await savedJson('latest.json')) ?? {}, await savedJson('closes.json'), await savedJson('fills.json'))
          return html.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
        } finally {
          await server.close()
        }
      },
    },
  }
}

// Relative base, so the built site works from any static path, such as a GitHub Pages project page.
export default defineConfig({
  base: './',
  plugins: [react(), prerender()],
  server: { port: 5174, strictPort: true },
})

import react from '@vitejs/plugin-react';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';

/**
 * The renderer arrives in chunks that each ask for the next only once they have
 * run: the page's own script, then the view, then the renderer's set-up. On a
 * slow line that is three trips one after another. Naming them all in the page
 * lets the browser fetch them side by side from the start.
 */
function fetchTogether(): Plugin {
  return {
    name: 'fetch-together',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const tags: HtmlTagDescriptor[] = [];
        for (const file of Object.values(ctx.bundle ?? {})) {
          // Everything that is fetched later on, and is more than a stub.
          if (file.type !== 'chunk' || file.isEntry || file.code.length < 1024) continue;
          tags.push({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `./${file.fileName}` }, injectTo: 'head' });
        }
        return tags;
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), fetchTogether()],
  // Relative asset paths, so the build works from any sub-path (e.g. GitHub Pages).
  base: './',
  server: { port: 5173, strictPort: true },
});

import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // SPA: the Worker serves index.html for any non-asset route (not_found_handling).
  plugins: [tailwindcss(), sveltekit({ adapter: adapter({ fallback: 'index.html' }) })],
  server: { proxy: { '/api': 'http://localhost:8787' } } // wrangler dev
});

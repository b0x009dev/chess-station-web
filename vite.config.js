import process from 'node:process';
import react from '@vitejs/plugin-react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { defineConfig, loadEnv } from 'vite';
import { Layout } from './src/layout.jsx';

const base = '/chess-station/';
const initialLayout = renderToString(createElement(Layout));

const staticHeader = {
  name: 'chess-station-layout',
  transformIndexHtml(html) {
    return html.replace('<div id="root"></div>', `<div id="root">${initialLayout}</div>`);
  },
};

export default defineConfig(({ mode }) => {
  const { API_PROXY_TARGET } = loadEnv(mode, process.cwd(), 'API_PROXY_');

  return {
    base,
    plugins: [react(), staticHeader],
    server: {
      host: '127.0.0.1',
      proxy: {
        [`${base}api/v1`]: {
          target: API_PROXY_TARGET || 'http://127.0.0.1:3001',
          rewrite: (path) => path.replace(base, '/'),
        },
      },
    },
  };
});

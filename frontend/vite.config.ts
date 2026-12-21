import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));
const appVersion: string = pkg.version || '0.1.0';
const appCommit: string = process.env.VITE_GIT_COMMIT || 'local';
const appBuildTime: string = new Date().toISOString();

function emitVersionJson() {
  return {
    name: 'emit-version-json',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (fs.existsSync(distDir)) {
        fs.writeFileSync(
          path.join(distDir, 'version.json'),
          JSON.stringify(
            {
              name: pkg.name || 'run-qa-web',
              version: appVersion,
              commit: appCommit,
              buildTime: appBuildTime,
            },
            null,
            2
          ),
          'utf-8'
        );
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), emitVersionJson()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(appCommit),
    __APP_BUILD_TIME__: JSON.stringify(appBuildTime),
  },
  server: {
    port: 5191,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8091',
        changeOrigin: true,
      },
    },
  },
});

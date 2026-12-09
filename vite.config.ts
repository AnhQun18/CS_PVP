import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function copyStaticDirectoriesPlugin(dirs: string[]): Plugin {
  return {
    name: 'cs-pvp-copy-static-dirs',
    apply: 'build',
    closeBundle() {
      const rootDir = __dirname;
      const outDir = path.resolve(rootDir, 'dist');
      for (const dir of dirs) {
        const src = path.resolve(rootDir, dir);
        const dest = path.resolve(outDir, dir);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
      fs.writeFileSync(path.resolve(outDir, '.nojekyll'), '');
    },
  };
}

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@cs-pvp/sim': path.resolve(__dirname, 'packages/sim/src/index.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  plugins: [copyStaticDirectoriesPlugin(['assets', 'data', 'runtime', 'licenses'])],
});

import { resolve } from 'node:path';
import configureDesktop from './vendor/kurocat/vite.config';

export default (env: Parameters<typeof configureDesktop>[0]) => {
  const { plugins, build } = configureDesktop({ ...env, mode: 'hachiware' });
  return {
    base: './',
    plugins,
    build: {
      target: build?.target,
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          outfits: resolve(__dirname, 'outfits.html'),
        },
      },
    },
  };
};

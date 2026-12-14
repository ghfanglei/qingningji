import { defineConfig } from 'vite';

const gatewayUrl =
  process.env.VITE_API_GATEWAY_URL ||
  'https://cloud1-d9gk91ogm6d9095ed-1254362335.ap-shanghai.app.tcloudbase.com/api-v2';

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: gatewayUrl,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});

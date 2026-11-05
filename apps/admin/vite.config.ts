import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Admin panel: http://localhost:3002
export default defineConfig({
  plugins: [react()],
  server: { port: 3002, strictPort: true },
  preview: { port: 3002, strictPort: true },
});

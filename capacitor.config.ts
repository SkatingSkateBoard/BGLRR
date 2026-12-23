import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ph.bglrr.responder',
  appName: 'BGLRR Responder',
  webDir: 'public',
  server: { url: 'https://YOUR-DOMAIN/pwa/responder/login' } //noted
};

export default config;

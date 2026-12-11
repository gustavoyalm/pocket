import type { CapacitorConfig } from '@capacitor/cli';

// App nativo (Android; iOS depois): empacota o build do Vite (dist/) num WebView.
// A config do Supabase vai embutida no build pelo .env.local (VITE_*), já que no APK não há /config.js do nginx.
const config: CapacitorConfig = {
  appId: 'app.pocket.finance',
  appName: 'pocket',
  webDir: 'dist',
  android: {
    // Cor de fundo do WebView antes do primeiro paint (grafite do tema escuro)
    backgroundColor: '#16181d',
  },
};

export default config;

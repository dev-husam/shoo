import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.devhusam.shoo',
  appName: 'Shoo!',
  webDir: 'dist',
  backgroundColor: '#FFF6E9',
  android: { backgroundColor: '#FFF6E9' },
  ios: { backgroundColor: '#FFF6E9', contentInset: 'never' },
};

export default config;

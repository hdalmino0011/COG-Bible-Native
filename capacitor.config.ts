import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.cog.tjrbible',
  appName: 'COG (T.J.R) Bible',
  webDir: 'dist',
  backgroundColor: '#000000',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_cog_bible',
      iconColor: '#C9A227'
    },
    SystemBars: {
      insetsHandling: 'disable',
      style: 'DARK',
      hidden: false
    }
  }
};

export default config;

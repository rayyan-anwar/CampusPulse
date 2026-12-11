import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.campuspulse.college",
  appName: "CampusPulse College",
  webDir: "public",
  server: {
    url: "https://campuspulse-rayyan-c818.vercel.app",
    cleartext: false,
    allowNavigation: ["campuspulse-rayyan-c818.vercel.app"]
  }
};

export default config;

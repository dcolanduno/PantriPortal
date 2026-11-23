import type { ExpoConfig } from "expo/config";
const config: ExpoConfig = {
  platforms: ["ios", "android"],
  name: "PantriPortal",
  slug: "pantriportal",
  version: "1.0.0",
  orientation: "default",
  userInterfaceStyle: "light",
  scheme: "pantriportal",
  icon: "./assets/icon.png",
  backgroundColor: "#F6F4EC",
  ios: {
    bundleIdentifier: "com.batpigstudios.pantriportal",
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
    },
  },
  android: {
    package: "com.batpigstudios.pantriportal",
    allowBackup: false,
    adaptiveIcon: {
      foregroundImage: "./assets/icon.png",
      backgroundColor: "#F6F4EC",
    },
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.READ_MEDIA_AUDIO",
      "android.permission.READ_MEDIA_VIDEO",
    ],
  },
  plugins: [
    [
      "expo-camera",
      {
        cameraPermission:
          "Allow PantriPortal to scan product and medicine package barcodes.",
        recordAudioAndroid: false,
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission: "Choose a photo for your inventory or recipe.",
        cameraPermission: "Take a photo for your inventory or recipe.",
        microphonePermission: false,
      },
    ],
    "expo-secure-store",
  ],
  extra: {
    publisher: "Batpig Studios",
    apiUrl: "https://www.pantriportal.com",
  },
};
export default config;

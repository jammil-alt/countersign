// The app's Expo config. Values that differ per build come from the environment (eas.json sets
// them per profile): EXPO_PUBLIC_API_ORIGIN, the Mezonas API the app talks to, and
// EAS_PROJECT_ID, the EAS project (push tokens need it; set once `eas init` has made it).
import type { ConfigContext, ExpoConfig } from "expo/config";

const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN?.trim() || "https://staging.mezonas.com";
const PROJECT_ID = process.env.EAS_PROJECT_ID?.trim() || "";
const OWNER = process.env.EAS_OWNER?.trim() || "";
// Android push: Firebase's config for the Mezonas Android app. On EAS it is a file environment
// variable (`GOOGLE_SERVICES_JSON`, made with `eas env:create --type file`), never committed.
// DECISION: without it the build still works and the app simply gets no Android push token.
const GOOGLE_SERVICES = process.env.GOOGLE_SERVICES_JSON?.trim() || "";

const FACE_ID = "Mezonas uses Face ID so only you can open your Desk and sign from this phone.";

// A build for production's API is "Mezonas"; any other (staging, a local API) is its own app,
// "Mezonas Staging", so a tester's phone holds both (Jammil, 2026-12-06). Its scheme is the one
// the staging API hands sign-in back to (core's appSchemeForOrigin; this file can't import core).
const PRODUCTION =
  API_ORIGIN === "https://app.mezonas.com" || API_ORIGIN === "https://app.mezonas.com/";
const APP = PRODUCTION
  ? { name: "Mezonas", id: "com.mezonas.app", scheme: "mezonas" }
  : { name: "Mezonas Staging", id: "com.mezonas.app.staging", scheme: "mezonas-staging" };

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: APP.name,
  slug: "mezonas",
  scheme: APP.scheme,
  version: "0.1.0",
  orientation: "portrait",
  icon: "../../packages/design-system/assets/Logos/mezonas-app-icon-512.png",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: APP.id,
    supportsTablet: false,
    infoPlist: {
      NSFaceIDUsageDescription: FACE_ID,
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: APP.id,
    ...(GOOGLE_SERVICES ? { googleServicesFile: GOOGLE_SERVICES } : {}),
    adaptiveIcon: {
      foregroundImage: "../../packages/design-system/assets/Logos/mezonas-app-icon-512.png",
      backgroundColor: "#23415E",
    },
  },
  web: { bundler: "metro", output: "single" },
  plugins: [
    "expo-router",
    ["expo-secure-store", { faceIDPermission: FACE_ID }],
    ["expo-local-authentication", { faceIDPermission: FACE_ID }],
    ["expo-notifications", { color: "#23415E" }],
    "expo-web-browser",
    "expo-font",
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiOrigin: API_ORIGIN,
    ...(PROJECT_ID ? { eas: { projectId: PROJECT_ID } } : {}),
  },
  ...(PROJECT_ID ? { updates: { url: `https://u.expo.dev/${PROJECT_ID}` } } : {}),
  ...(PROJECT_ID ? { runtimeVersion: { policy: "appVersion" as const } } : {}),
  ...(OWNER ? { owner: OWNER } : {}),
});

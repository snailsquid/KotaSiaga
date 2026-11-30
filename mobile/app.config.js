// Adds settings that must come from env, so no key is ever committed (AGENTS.md rule 7).
// GOOGLE_MAPS_ANDROID_API_KEY is only needed for Android builds outside Expo Go.
if (process.env.EAS_BUILD && !process.env.GOOGLE_MAPS_ANDROID_API_KEY) {
  console.warn('GOOGLE_MAPS_ANDROID_API_KEY is not set: the APK will show an empty (grey) map. Set it with `eas env:create`.');
}

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    [
      'react-native-maps',
      {
        androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY,
        iosGoogleMapsApiKey: process.env.GOOGLE_MAPS_IOS_API_KEY,
      },
    ],
  ],
});

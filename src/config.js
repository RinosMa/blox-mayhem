// ===== Blox Mayhem: store & ads config =====
// Τα IDs παρακάτω είναι τα ΕΠΙΣΗΜΑ TEST IDs της Google. Δουλεύουν με ασφάλεια όσο δοκιμάζεις.
// Πριν το ανεβάσεις στα stores: βάλε τα δικά σου IDs από το AdMob και κάνε testing: false.
export const ADS = {
  testing: true,
  android: {
    appId: 'ca-app-pub-3940256099942544~3347511713',
    banner: 'ca-app-pub-3940256099942544/9214589741',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  },
  ios: {
    appId: 'ca-app-pub-3940256099942544~1458002511',
    banner: 'ca-app-pub-3940256099942544/2435281174',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  },
};

// Το ίδιο product ID φτιάχνεις στο Google Play Console ΚΑΙ στο App Store Connect
// (τύπος: Non-consumable / One-time product).
export const IAP = {
  removeAds: 'remove_ads',
};

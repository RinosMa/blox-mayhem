// Native layer: AdMob (banner / interstitial / rewarded), "Remove Ads" purchase, haptics.
// Runs only inside the iOS/Android app. In a normal browser the game uses demo ads instead.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar } from '@capacitor/status-bar';
import { AdMob, BannerAdPosition, BannerAdSize, AdmobConsentStatus, RewardAdPluginEvents, InterstitialAdPluginEvents } from '@capacitor-community/admob';
import 'cordova-plugin-purchase';
import { SplashScreen } from '@capacitor/splash-screen';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { FirebaseFirestore } from '@capacitor-firebase/firestore';
import { ADS, IAP } from './config.js';

if (Capacitor.isNativePlatform()) {
  const platform = Capacitor.getPlatform(); // 'ios' | 'android'
  const ids = ADS[platform];
  let owned = false;
  let price = '';
  const ownedListeners = [];
  let interReady = false;
  let rewardReady = false;
  let bannerShown = false;

  const markOwned = () => {
    if (owned) return;
    owned = true;
    ownedListeners.forEach((cb) => cb());
    hideBanner();
  };

  async function preloadInterstitial() {
    if (owned) return;
    try { await AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: ADS.testing }); interReady = true; } catch (e) { interReady = false; }
  }
  async function preloadRewarded() {
    try { await AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting: ADS.testing }); rewardReady = true; } catch (e) { rewardReady = false; }
  }

  async function showBanner() {
    if (owned) return;
    try {
      if (bannerShown) { await AdMob.resumeBanner(); return; }
      await AdMob.showBanner({ adId: ids.banner, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: 0, isTesting: ADS.testing });
      bannerShown = true;
    } catch (e) { console.warn('banner', e); }
  }
  async function hideBanner() { try { if (bannerShown) await AdMob.removeBanner(); bannerShown = false; } catch (e) {} }

  async function showInterstitial() {
    if (owned) return;
    try {
      if (!interReady) await preloadInterstitial();
      if (!interReady) return;
      interReady = false;
      await new Promise(async (resolve) => {
        const hs = [];
        const done = () => { hs.forEach((h) => h.remove()); resolve(); };
        hs.push(await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, done));
        hs.push(await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, done));
        try { await AdMob.showInterstitial(); } catch (e) { done(); }
      });
    } finally { preloadInterstitial(); }
  }

  async function showRewarded() {
    try {
      if (!rewardReady) await preloadRewarded();
      if (!rewardReady) return false;
      rewardReady = false;
      return await new Promise(async (resolve) => {
        let rewarded = false; const hs = [];
        const done = () => { hs.forEach((h) => h.remove()); resolve(rewarded); };
        hs.push(await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { rewarded = true; }));
        hs.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, done));
        hs.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, done));
        try { const item = await AdMob.showRewardVideoAd(); if (item && item.amount !== undefined) rewarded = true; } catch (e) { done(); }
      });
    } finally { preloadRewarded(); }
  }

  // ---------- In-app purchase (cordova-plugin-purchase v13) ----------
  let buyResolve = null;
  function iap() { return window.CdvPurchase; }
  async function initIap() {
    if (!iap()) await new Promise((r) => { document.addEventListener('deviceready', r, { once: true }); setTimeout(r, 4000); });
    const C = iap(); if (!C) return;
    const { store, ProductType, Platform } = C;
    const plat = platform === 'ios' ? Platform.APPLE_APPSTORE : Platform.GOOGLE_PLAY;
    store.register([{ id: IAP.removeAds, type: ProductType.NON_CONSUMABLE, platform: plat }]);
    store.when()
      .productUpdated((p) => { if (p.id === IAP.removeAds) { price = (p.pricing && p.pricing.price) || price; if (p.owned) markOwned(); } })
      .approved((tx) => tx.verify())
      .verified((receipt) => receipt.finish())
      .finished((tx) => { if (tx.products.some((p) => p.id === IAP.removeAds)) { markOwned(); if (buyResolve) { buyResolve(true); buyResolve = null; } } })
      .receiptUpdated(() => { if (store.owned(IAP.removeAds)) markOwned(); });
    store.error((err) => { console.warn('IAP', err); if (buyResolve) { buyResolve(false); buyResolve = null; } });
    await store.initialize([plat]);
    if (store.owned(IAP.removeAds)) markOwned();
  }
  async function buyRemoveAds() {
    const C = iap(); if (!C) return false;
    const { store } = C;
    const p = store.get(IAP.removeAds); const offer = p && p.getOffer();
    if (!offer) return false;
    return new Promise(async (resolve) => {
      buyResolve = resolve;
      const err = await offer.order();
      if (err) { buyResolve = null; resolve(false); return; }
      setTimeout(() => { if (buyResolve === resolve) { buyResolve = null; resolve(owned); } }, 90000);
    });
  }
  async function restore() {
    const C = iap(); if (!C) return false;
    try { await C.store.restorePurchases(); } catch (e) {}
    if (C.store.owned(IAP.removeAds)) markOwned();
    return owned;
  }

  // ---------- haptics ----------
  function haptic(kind) {
    try {
      if (kind === 'error') Haptics.notification({ type: NotificationType.Error });
      else if (kind === 'success') Haptics.notification({ type: NotificationType.Success });
      else Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
    } catch (e) {}
  }

  // ---------- account + cloud save (Firebase Auth: Google / Apple, Firestore: users/{uid}) ----------
  const account = {
    user: null,
    async current() {
      try { const r = await FirebaseAuthentication.getCurrentUser(); account.user = r.user || null; } catch (e) { account.user = null; }
      return account.user;
    },
    async signIn(provider) {
      const r = provider === 'apple' ? await FirebaseAuthentication.signInWithApple() : await FirebaseAuthentication.signInWithGoogle();
      account.user = r.user || null;
      if (!account.user) throw new Error('no user');
      return account.user;
    },
    async signOut() { await FirebaseAuthentication.signOut(); account.user = null; },
    async deleteAccount() {
      const u = account.user; if (!u) return;
      try { await FirebaseFirestore.deleteDocument({ reference: `users/${u.uid}` }); } catch (e) {}
      await FirebaseAuthentication.deleteUser();
      account.user = null;
    },
    async load() {
      const u = account.user; if (!u) return null;
      const r = await FirebaseFirestore.getDocument({ reference: `users/${u.uid}` });
      return (r && r.snapshot && r.snapshot.data) || null;
    },
    async save(data) {
      const u = account.user; if (!u) return;
      await FirebaseFirestore.setDocument({ reference: `users/${u.uid}`, data });
    },
  };

  async function init() {
    setTimeout(() => SplashScreen.hide().catch(() => {}), 150);
    try { await StatusBar.hide(); } catch (e) {}
    initIap().catch((e) => console.warn('IAP init', e));
    try {
      // iOS: App Tracking Transparency prompt, then Google consent form (needed in the EU / Greece).
      if (platform === 'ios') {
        const s = await AdMob.trackingAuthorizationStatus();
        if (s.status === 'notDetermined') await AdMob.requestTrackingAuthorization();
      }
      await AdMob.initialize({ initializeForTesting: ADS.testing });
      const info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
    } catch (e) { console.warn('AdMob init', e); }
    preloadInterstitial(); preloadRewarded();
  }

  window.NativeBridge = {
    isNative: true,
    platform,
    ready: init(),
    showBanner, hideBanner, showInterstitial, showRewarded,
    buyRemoveAds, restore,
    getPrice: () => price,
    isOwned: () => owned,
    onOwned: (cb) => { ownedListeners.push(cb); if (owned) cb(); },
    haptic,
    account,
  };
}

// Ads (Android app only): a banner on the home menu and an opt-in rewarded video. Never shown during battle.
// The reward itself is granted by the server (/ads/ticket -> /ads/claim); the client only shows the ad.
// Safe on web/desktop: without the native AdMob plugin every call is a no-op and `Ads.available` is false.
import { api } from './net.js';
// Google's official TEST units. Real units are only used when LIVE is true (set after Play release testing).
const TEST = { banner: 'ca-app-pub-3940256099942544/6300978111', rewarded: 'ca-app-pub-3940256099942544/5224354917' };
const LIVE_UNITS = { banner: '', rewarded: '' }; // fill with your real AdMob unit ids, then set LIVE = true
const LIVE = false;
const unit = (k) => (LIVE && LIVE_UNITS[k] ? LIVE_UNITS[k] : TEST[k]); const testing = () => !(LIVE && LIVE_UNITS.banner && LIVE_UNITS.rewarded);
const plug = () => { try { return window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.AdMob : null; } catch { return null; } };
let ready = null, bannerOn = false;
export const Ads = {
  get available() { return !!plug(); },
  // UMP consent (GDPR/EEA/UK etc.) then SDK start. Resolves true when ads may be requested.
  init() {
    if (ready) return ready; const A = plug(); if (!A) return (ready = Promise.resolve(false));
    return (ready = (async () => {
      try {
        let info = await A.requestConsentInfo({}); if (info?.isConsentFormAvailable && info.status === 'REQUIRED') info = await A.showConsentForm();
        if (info && info.canRequestAds === false) return false;
        await A.initialize({ initializeForTesting: testing(), maxAdContentRating: 'MatureAudience', tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false }); return true;
      } catch (e) { console.warn('ads init', e); return false; }
    })());
  },
  async banner(on) {
    const A = plug(); if (!A) return; if (on === bannerOn) return;
    try {
      if (on) { if (!(await this.init())) return; bannerOn = true; document.body.classList.add('adbanner'); await A.showBanner({ adId: unit('banner'), adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 0, isTesting: testing() }); }
      else { bannerOn = false; document.body.classList.remove('adbanner'); await A.removeBanner(); }
    } catch (e) { bannerOn = false; document.body.classList.remove('adbanner'); console.warn('banner', e); }
  },
  // Returns {gold,...} from the server after a completed ad, or null. Throws Error(message) for server refusals (cooldown, daily cap).
  async watchForReward() {
    const A = plug(); if (!A) return null; if (!(await this.init())) throw new Error('Ads are not available right now');
    await this.banner(false);
    const t = await api('/ads/ticket', {}); let rewarded = false; const h = await A.addListener('onRewardedVideoAdReward', () => { rewarded = true; });
    try { await A.prepareRewardVideoAd({ adId: unit('rewarded'), isTesting: testing() }); await A.showRewardVideoAd(); } catch (e) { throw new Error('No ad available right now, try again later'); } finally { try { h.remove(); } catch {} }
    if (!rewarded) return null; return api('/ads/claim', { nonce: t.nonce });
  },
};

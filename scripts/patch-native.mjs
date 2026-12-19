// Run after `npx cap add android` / `npx cap add ios` (npm run native:add does it for you).
// Safe to run many times. Adds: AdMob app IDs, portrait lock, 120Hz on Android & iPhone ProMotion,
// tracking permission text on iOS, and Google's SKAdNetwork ID.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADS } from '../src/config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cap = JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8'));

function findFile(dir, name) {
  if (!existsSync(dir)) return null;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { const r = findFile(p, name); if (r) return r; }
    else if (f === name) return p;
  }
  return null;
}

/* ---------- Android ---------- */
const manifest = join(root, 'android/app/src/main/AndroidManifest.xml');
if (existsSync(manifest)) {
  let m = readFileSync(manifest, 'utf8');
  if (!m.includes('com.google.android.gms.ads.APPLICATION_ID')) {
    m = m.replace(/<application([^>]*)>/, (all) => `${all}\n        <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${ADS.android.appId}"/>`);
  } else {
    m = m.replace(/(com\.google\.android\.gms\.ads\.APPLICATION_ID"\s+android:value=")[^"]*/, `$1${ADS.android.appId}`);
  }
  if (!m.includes('android:screenOrientation')) m = m.replace(/<activity\b/, '<activity\n            android:screenOrientation="portrait"');
  writeFileSync(manifest, m);
  console.log('✓ AndroidManifest.xml');

  const main = findFile(join(root, 'android/app/src/main/java'), 'MainActivity.java');
  if (main) {
    const pkg = cap.appId;
    writeFileSync(main, `package ${pkg};

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestHighestRefreshRate();
    }

    @Override
    public void onResume() {
        super.onResume();
        requestHighestRefreshRate();
    }

    // Ask Android for the fastest screen mode (90/120/144Hz) so the game runs as smooth as the phone allows.
    private void requestHighestRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        Display display = getWindowManager().getDefaultDisplay();
        if (display == null) return;
        Display.Mode current = display.getMode();
        Display.Mode best = current;
        for (Display.Mode mode : display.getSupportedModes()) {
            if (mode.getPhysicalWidth() == current.getPhysicalWidth()
                && mode.getPhysicalHeight() == current.getPhysicalHeight()
                && mode.getRefreshRate() > best.getRefreshRate()) {
                best = mode;
            }
        }
        WindowManager.LayoutParams params = getWindow().getAttributes();
        params.preferredDisplayModeId = best.getModeId();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) params.preferredRefreshRate = best.getRefreshRate();
        getWindow().setAttributes(params);
    }
}
`);
    console.log('✓ MainActivity.java (high refresh rate)');
  }
  // Google sign-in provider for @capacitor-firebase/authentication
  const vars = join(root, 'android/variables.gradle');
  if (existsSync(vars)) {
    let v = readFileSync(vars, 'utf8');
    if (!v.includes('rgcfaIncludeGoogle')) { v = v.replace(/ext\s*\{/, (m0) => `${m0}\n    rgcfaIncludeGoogle = true`); writeFileSync(vars, v); }
    console.log('✓ variables.gradle (Google sign-in)');
  }
  if (!existsSync(join(root, 'android/app/google-services.json'))) console.log('! Put google-services.json (from Firebase) in android/app/');
} else console.log('• android/ not found (run: npx cap add android)');

/* ---------- iOS ---------- */
const plist = join(root, 'ios/App/App/Info.plist');
if (existsSync(plist)) {
  let p = readFileSync(plist, 'utf8');
  const add = (key, xml) => { if (!p.includes(`<key>${key}</key>`)) p = p.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t${xml}\n</dict>\n</plist>\n`); };
  add('GADApplicationIdentifier', `<string>${ADS.ios.appId}</string>`);
  add('NSUserTrackingUsageDescription', '<string>This lets us show you more relevant ads and keep Blox Mayhem free.</string>');
  add('CADisableMinimumFrameDurationOnPhone', '<true/>');
  add('UIRequiresFullScreen', '<true/>');
  add('UIStatusBarHidden', '<true/>');
  add('ITSAppUsesNonExemptEncryption', '<false/>');
  add('SKAdNetworkItems', '<array>\n\t\t<dict>\n\t\t\t<key>SKAdNetworkIdentifier</key>\n\t\t\t<string>cstr6suwn9.skadnetwork</string>\n\t\t</dict>\n\t</array>');
  p = p.replace(/(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]*/, `$1${ADS.ios.appId}`);
  // portrait only on iPhone
  p = p.replace(/(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[\s\S]*?(<\/array>)/, '$1\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t$2');
  // Google sign-in needs the REVERSED_CLIENT_ID URL scheme from GoogleService-Info.plist
  const gsi = join(root, 'ios/App/App/GoogleService-Info.plist');
  if (existsSync(gsi)) {
    const rev = (readFileSync(gsi, 'utf8').match(/<key>REVERSED_CLIENT_ID<\/key>\s*<string>([^<]+)<\/string>/) || [])[1];
    if (rev && !p.includes(rev)) add('CFBundleURLTypes', `<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array><string>${rev}</string></array>\n\t\t</dict>\n\t</array>`);
  } else console.log('! Put GoogleService-Info.plist (from Firebase) in ios/App/App/ (add it in Xcode), then run npm run native:patch again');
  const podfile = join(root, 'ios/App/Podfile');
  const hasFirebaseAuth = existsSync(join(root, 'node_modules/@capacitor-firebase/authentication'));
  if (existsSync(podfile) && hasFirebaseAuth) {
    let pf = readFileSync(podfile, 'utf8');
    if (!pf.includes("CapacitorFirebaseAuthentication/Google")) {
      pf = pf.replace(/(target 'App' do[\s\S]*?capacitor_pods\n)/, `$1  pod 'CapacitorFirebaseAuthentication/Google', :path => '../../node_modules/@capacitor-firebase/authentication'\n`);
      writeFileSync(podfile, pf);
    }
    console.log('✓ Podfile (Google sign-in)');
  }
  writeFileSync(plist, p);
  console.log('✓ Info.plist (AdMob, ATT text, 120Hz ProMotion, portrait)');
} else console.log('• ios/ not found (run: npx cap add ios — needs a Mac to build)');

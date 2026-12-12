# Blox Mayhem 🧱💥

Παιχνίδι με blocks τύπου Block Blast για **Google Play** και **App Store**. Βγάζει λεφτά από **AdMob** (banner, interstitial, rewarded) και έχει αγορά **Remove Ads**.

## Τι έχει
- Ταμπλό 8×8, σέρνεις 3 κομμάτια. Γεμίζεις σειρές ή στήλες και καθαρίζουν.
- Combos (μένουν ενεργά για 3 κινήσεις), multiplier, PERFECT clear, κείμενα *GREAT! AMAZING! MAYHEM!!!*, particles, κούνημα οθόνης, ήχοι (synth, χωρίς αρχεία), δόνηση.
- **Power-ups**: Bomb (καθαρίζει 3×3), Rocket (σειρά + στήλη), Undo, Shuffle. Κάθε 5 combo κερδίζεις ένα δώρο.
- **Modes**: Classic (σώζει την παρτίδα αν κλείσεις την εφαρμογή), **Adventure** (άπειρα levels με διαμάντια ή στόχο πόντων, 1–3 αστέρια), **Daily Challenge** (ίδιο παζλ για όλους κάθε μέρα + streak).
- **7 skins**: Jelly, Candy Pop, Neon Night, Frost, Lava Core, Royal Gold, Galaxy. Τα ξεκλειδώνεις με coins.
- **Λεφτά**: banner κάτω, interstitial κάθε 2 παιχνίδια (το πολύ 1 το λεπτό), rewarded για *Continue*, *x2 coins*, *+100 coins*, *+1 power-up*. Το **Remove Ads** κόβει banner + interstitials. Τα rewarded μένουν, γιατί τα διαλέγει ο παίκτης.
- **Smooth 120Hz**: το loop τρέχει με τον ρυθμό της οθόνης και η κίνηση βασίζεται στον χρόνο. Τα blocks προ-ζωγραφίζονται μία φορά. Στο Android ζητάει την πιο γρήγορη λειτουργία οθόνης (MainActivity). Στο iPhone ενεργοποιείται το ProMotion (Info.plist). Από Settings → Show FPS βλέπεις τα FPS.

## Στήσιμο (μία φορά)
```bash
npm install
npm run build
npm run native:add      # φτιάχνει android/ + ios/ και βάζει AdMob IDs, 120Hz, portrait
```
- **Android**: `npm run android` → ανοίγει το Android Studio → Run στο κινητό.
- **iOS**: θέλει **Mac με Xcode**: `npm run ios`. Αν δεν έχεις Mac, χτίσ' το στο cloud (π.χ. Codemagic ή Ionic Appflow).
- Εικονίδιο: `resources/icon.png` (1024×1024) → `npx @capacitor/assets generate`

Μετά από κάθε αλλαγή στον κώδικα: `npm run sync`.

## Πριν ανέβει στα stores
1. **AdMob**: φτιάξε 2 apps (Android + iOS) και 3 ad units στο καθένα (Banner, Interstitial, Rewarded). Βάλε τα IDs στο `src/config.js`, κάνε `testing: false` και τρέξε `npm run native:patch`.
2. **Remove Ads**: φτιάξε product με ID **`remove_ads`**, τύπος *Non-consumable* (στο App Store Connect) ή *One-time product* (στο Play Console).
3. **Λογαριασμοί developer**: Google Play $25 εφάπαξ, Apple $99 τον χρόνο.
4. **Privacy policy URL**: χρειάζεται λόγω διαφημίσεων. Μπορεί να είναι μια σελίδα σε ένα από τα sites σου.
5. **app-ads.txt** στο site σου, για να πληρώνει πλήρως το AdMob.
6. Στο EU η φόρμα συγκατάθεσης της Google (UMP) ανοίγει μόνη της. Στήσ' την στο AdMob → Privacy & messaging.

## Αρχεία
- `src/game.js`: όλο το παιχνίδι (canvas, χωρίς βιβλιοθήκες)
- `src/native.js`: AdMob, αγορές, δόνηση (τρέχει μόνο μέσα στην εφαρμογή)
- `src/config.js`: ad IDs + product ID
- `scripts/patch-native.mjs`: ρυθμίσεις Android/iOS
- `npm run demo`: φτιάχνει `demo/blox-mayhem-demo.html` για δοκιμή στον browser (με ψεύτικες διαφημίσεις)

# The Last Elevator — Mobil (Android APK) Derleme Rehberi

Bu proje **Vite + TypeScript + PWA + Capacitor** altyapısıyla mobil dikey (`9:16` portrait) oynanış ve Android APK üretimi için hazırlanmıştır.

## Ön Gereksinimler

- **Node.js** 20+ (önerilen 22)
- **Android Studio** (JDK 17/21 ve Android SDK 34–36 dahil)

## 1. Web Build ve Capacitor Senkronizasyonu

Terminale sırayla aşağıdaki komutları yazın:

```bash
# 1) Bağımlılıkları kur
npm install

# 2) Tip kontrolü ve üretim paketini oluştur (dist/)
npm run build

# 3) Web dosyalarını Android projesine aktar ve eklentileri eşitle
npx cap sync android
```

> Kısayol: `npm run cap:sync` komutu `npm run build && npx cap sync android` adımlarını tek seferde çalıştırır.

## 2. Android Studio ile Debug APK Alma

```bash
# Android projesini Android Studio'da aç
npx cap open android
```

Android Studio açılıp Gradle senkronizasyonu tamamlandıktan sonra:

1. Üst menüden **Build > Build Bundle(s) / APK(s) > Build APK(s)** yolunu izleyin.
2. İşlem bittiğinde sağ altta çıkan **locate** bağlantısına tıklayarak APK'ya ulaşın.
3. Çıktı yolu: `android/app/build/outputs/apk/debug/app-debug.apk`

## 3. Sabit İmza (Persistent Keystore) ile Release APK Alma

Bu projede tüm sürümlerin aynı imzayla çıkması (veri kaybı olmadan üzerine güncelleme yapılabilmesi) için `android/app/build.gradle` dosyası **sabit imza** okuyacak şekilde yapılandırılmıştır.

### Yerel İmzalama (`android/keystore.properties`)

1. `android/keystore.properties.example` dosyasını `android/keystore.properties` olarak kopyalayın.
2. Keystore dosyanızı `android/app/the-last-elevator-release.jks` konumuna koyun ve şifreleri `android/keystore.properties` içine yazın.
3. Terminalden imzalı release APK derleyin:

```bash
cd android
./gradlew assembleRelease
```

(Windows PowerShell için `.\gradlew.bat assembleRelease`)

Çıktı yolu: `android/app/build/outputs/apk/release/app-release.apk`

> ⚠️ Keystore dosyanızı (`.jks`) ve `keystore.properties` dosyasını güvenli bir yerde yedekleyin; ikisi de `.gitignore` içindedir ve asla git deposuna eklenmemelidir.

### GitHub Actions ile Otomatik İmzalı Release

`.github/workflows/build-apk.yml` iş akışı `v*` etiketi (ör. `v1.0.1`) pushlandığında APK'yı otomatik derler, sabit anahtarla imzalar ve **Releases** sayfasına yükler.

GitHub deponuzda **Settings > Secrets and variables > Actions** altında şu 4 secret tanımlanmalıdır:

- `KEYSTORE_BASE64`: `base64 -w 0 android/app/the-last-elevator-release.jks` çıktısı
- `KEYSTORE_PASSWORD`: keystore şifresi
- `KEY_ALIAS`: `the-last-elevator`
- `KEY_PASSWORD`: anahtar şifresi

## 4. Alternatif: Komut Satırından Debug APK

Android Studio arayüzünü açmadan doğrudan terminalden derlemek için:

```bash
cd android
./gradlew assembleDebug
```

(Windows PowerShell için `.\gradlew.bat assembleDebug`)

APK dosyası `android/app/build/outputs/apk/debug/app-debug.apk` konumunda oluşur.

## Mobil Yapılandırma Özeti

- **Yön Kilidi:** `android:screenOrientation="portrait"` (`AndroidManifest.xml`)
- **Tam Ekran (Immersive Mode):** `WindowInsetsControllerCompat` ile durum ve navigasyon çubukları gizlenir; çentikli ekranlar için `shortEdges` etkindir (`MainActivity.java`, `values-v28/styles.xml`).
- **Geri Tuşu Davranışı:** `@capacitor/app` ile fiziksel/sanal Geri tuşu önce açık panelleri kapatır, oyun içindeyse Duraklat menüsünü açar, ana menüdeyse çıkış onayı ister.
- **Titreşim İzni:** `android.permission.VIBRATE` eklendi (`AndroidManifest.xml`).
- **Sabit İmza SHA-256:** `59:C7:FA:F4:E7:3B:C4:BB:02:90:62:48:5C:76:B8:FA:00:A4:1B:E4:D6:DC:AC:95:DE:D4:73:23:3A:79:41:51`
- **PWA / Çevrimdışı:** `manifest.json` (`standalone`, `portrait`) ve `sw.js` (`tle-cache-v1`) ile web üzerinden de telefona kurulup çevrimdışı oynanabilir.

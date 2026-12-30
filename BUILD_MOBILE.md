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

## 3. Android Studio ile İmzalı Release APK Alma

1. Üst menüden **Build > Generate Signed Bundle / APK...** seçin.
2. **APK** seçeneğini işaretleyip **Next** deyin.
3. Yeni bir keystore oluşturun (**Create new...**) veya mevcut `.jks` / `.keystore` dosyanızı seçin; şifre ve alias bilgilerini girin.
4. Build Variant olarak **release** seçip **Finish** / **Create** deyin.
5. Çıktı yolu: `android/app/build/outputs/apk/release/app-release.apk`

> ⚠️ Keystore dosyanızı (`.jks`) ve şifrelerinizi güvenli bir yerde saklayın; git deposuna eklemeyin (`.gitignore` içinde hariç tutulmuştur).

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
- **PWA / Çevrimdışı:** `manifest.json` (`standalone`, `portrait`) ve `sw.js` (`tle-cache-v1`) ile web üzerinden de telefona kurulup çevrimdışı oynanabilir.

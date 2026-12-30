# The Last Elevator — Son Asansör (Mobil / 9:16)

50. kattan 1. kata inen son asansörde 15 insanı kurtarmaya ve anomalileri/taklitçileri dışarıda tutmaya çalıştığınız, **mobil öncelikli (9:16 dikey)** korku ve gözlem oyunu. Viral indie korku oyunu *The Last Elevator* mekaniklerinden esinlenilerek UV fener, kimlik kartı inceleme, yolcu listesi doğrulama, kamera (CCTV), ses nabzı monitörü, tam PWA desteği ve Capacitor Android APK yapısıyla geliştirilmiştir.

## 📲 Android APK İndir

En güncel **imzalı (release)** Android APK sürümünü doğrudan GitHub Releases üzerinden indirebilirsiniz:

- **[⬇️ Son Sürümü İndir (the-last-elevator-v1.0.0.apk)](https://github.com/clight0/the-last-elevator/releases/latest/download/the-last-elevator-v1.0.0.apk)**
- **[📦 Tüm Sürümler (Releases)](https://github.com/clight0/the-last-elevator/releases)**

### Sabit İmza Bilgisi (Güncellemeler İçin)

Tüm resmi sürümler aynı sabit anahtarla (keystore) imzalanır. Böylece yeni sürümleri eskisini silmeden ve kayıtlarınızı kaybetmeden doğrudan üzerine kurabilirsiniz.

| Alan | Değer |
| --- | --- |
| Paket Adı (`applicationId`) | `com.clight0.thelastelevator` |
| Alias | `the-last-elevator` |
| Geçerlilik | `30 Aralık 2026 — 17 Mayıs 2054` |
| SHA-1 | `36:9D:3B:C2:F0:F1:73:B5:26:61:58:D5:50:B3:58:F9:D6:E5:64:8A` |
| SHA-256 | `59:C7:FA:F4:E7:3B:C4:BB:02:90:62:48:5C:76:B8:FA:00:A4:1B:E4:D6:DC:AC:95:DE:D4:73:23:3A:79:41:51` |

## Özellikler

- **Mobil Öncelikli 9:16 Dikey Düzen:** `100dvh` ve `env(safe-area-inset-*)` ile çentik ve alt navigasyon çubuğuna uyumlu tam ekran yapı. Masaüstünde ortalanmış `max-width: 450px` mobil çerçeve içinde çalışır.
- **Tek El / Başparmak (Thumb-Zone) Kontrolü:** Asansör koridoru üst-orta alanda; inceleme araçları (`UV Fener`, `Kimlik`, `Yolcu Listesi`, `Kamera`) ve karar butonları (`İçeri Al`, `Reddet`, `Kapıyı Kapat`) alt bölgede yer alır. Tüm butonlar en az `44x44px` dokunma alanına sahiptir.
- **Pointer Events & Dokunmatik Ergonomi:**
  - `UV Fener` sürüklemesinde parmağın görüntüyü kapatmaması için Y ekseninde **-45px offset**.
  - **Kimlik Kartı** ve **Yolcu Listesi** için yukarı kaydırarak açma / aşağı kaydırarak kapatma panel yapısı ve **dokunarak büyütme (tap-to-zoom)**.
  - Hover yerine **tap / long-press (450ms)** ipuçları.
  - İki parmakla yanlışlıkla çift karara basmayı önleyen `DecisionGuard` debounce/kilit sistemi.
- **12 Anomali ve Klasik / Sonsuz Mod:**
  - Uzantılı Taklitçi, Uzun Kadın (Hasshaku), Gözlü Palto, Ters Sürünen, Takipçi (Kovalanan Yolcu), Sahte Kat, Kızıl Kesinti, Süzülen, Kopya Yolcu, Hayalet Adımlar, Aynadaki Gülüş ve Pusu (Kazancı / Üç Yüz).
  - Vardiya bazlı ilerleme (`50F → 01F`) ve tek hatalı `Sonsuz Mod (B1F → ∞)`.
- **Ses, Titreşim ve Performans:**
  - İlk dokunuşta otomatik açılan (unlock) prosedürel **Web Audio API** ses motoru (iOS Safari uyumlu).
  - `navigator.vibrate` ile kapı kapanışı, anomali tespiti çift nabız ve jumpscare güçlü titreşimleri.
  - `devicePixelRatio <= 2` sınırı, önbelleğe alınmış (offscreen canvas) koridor/kapı katmanları, ağır blur/shadow filtreleri olmadan sabit 60 FPS hedefi.
  - `localStorage` üzerinden otomatik vardiya/skor/keşif kaydı ve sayfayı yenileyince kaldığı yerden devam etme.
- **PWA & Capacitor Android:**
  - `manifest.json` (`standalone`, `portrait`), SVG/PNG ikonlar (maskable dahil) ve çevrimdışı `sw.js`.
  - Destekleyen cihazlarda yalnızca henüz kurulmamışsa ana menüde görünen **Telefona Kur** butonu.
  - Android immersive mode, portrait kilit ve Geri tuşunda Duraklat / Çıkış Onayı yönetimi.

## Geliştirme

```bash
npm install
npm run dev
```

Android APK derleme adımları için [BUILD_MOBILE.md](./BUILD_MOBILE.md) dosyasına bakın.

# Elevator (Mobil / 9:16)

**50. kattan 1. kata** inen asansörde **tek bir kontrolle (`Kapıyı Kapat`)** sadece insanları içeri alıp 15 kişinin tamamını kurtarmaya çalıştığınız, **mobil öncelikli (9:16 dikey)** korku ve gözlem oyunu. Orijinal *The Last Elevator* (`WVdhWxpL7vo`) oyun mantığına sadık kalınarak kimlik kartı, UV fener, ses nabzı ve kamera gibi yapay araçlar tamamen kaldırılmıştır.

## 📲 Android APK İndir

En güncel **imzalı (release)** Android APK sürümünü doğrudan GitHub Releases üzerinden indirebilirsiniz:

- **[⬇️ Son Sürümü İndir (the-last-elevator-v1.4.0.apk)](https://github.com/clight0/the-last-elevator/releases/latest/download/the-last-elevator-v1.4.0.apk)**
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

## Nasıl Oynanır?

- **İnsan gelirse:** Sol alttaki sayaç (`🧍 X / 15`) artana kadar bekle, ardından **`Kapıyı Kapat`** (veya sağdaki 3D asansör panelindeki **`>|<`** tuşu / `Space`). Bazı katlarda **2 veya 3 kişi** (yavaş yaşlı yolcu dahil) aynı anda gelebilir; hepsi içeri girmeden kapatma!
- **Sessiz taklitçiler & ani tuzaklar:** Taklitçiler kapıya yaklaşınca **hiç ses çıkarmadan** dönüşür; odaklanıp yüzlerini takip etmelisin. Koridor boş sanılırken **sol/sağ yan kapılardan fırlayan** veya **doğrudan ön florasan ışığının altına tavandan düşen** canavarlara dikkat et.
- **Şeffaf telli cam kapı:** Kapılar kapalıyken bile telli güvenlik camından akan karanlık asansör boşluğunu ve dışarıda cama vuran yaratıkları görebilirsin.

## Özellikler

- **Karanlık Gölgeli 3D WebGL & Post-Processing (`Three.js`):** Dar konili gölge düşüren tavan `SpotLight`, köşe AO karartması, duvar/zemin/kumaş `bumpMap` dokuları, ayak altı temas gölgeleri, film greni, ağır vignette, chromatic aberration ve ACES filmik tonlama shader'ı.
- **Transparan Telli Cam Kapılar & Gerçekçi Fizik:** İniş sırasında camdan görünen akan beton şaft, mesafeye kilitli kaymayan yürüyüş, dirsek eklemli/3B yüz hacimli modeller, kabin fren yaylanması, ağır kapı kapanış eğrisi ve içeri adım atan yolcular.
- **Daha Zor & Gerilimli Oynanış (`50F → 01F`):** Tam **15 gerçek insan**, **16 eklemli canavar/taklitçi**, **tamamen sessiz taklitçi dönüşümleri**, sık yan kapı / tavan düşmesi pusuları ve kaybedildiğinde tam ekran **3D lunge jumpscare**.
- **Sürekli Korku Müziği & Sesler:** Prosedürel beating sub-bass drone + disonant yaylı/metalik harmonikler (derinlik ve tehdide göre gerilimi artar), çok katmanlı jumpscare çığlığı, `navigator.vibrate`, `localStorage` otomatik kayıt, çevrimdışı `sw.js` ve Capacitor Android (`portrait`, immersive fullscreen, donanım geri tuşu yönetimi).

## Geliştirme

```bash
npm install
npm run dev
```

Android APK derleme adımları için [BUILD_MOBILE.md](./BUILD_MOBILE.md) dosyasına bakın.

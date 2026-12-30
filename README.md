# Elevator (Mobil / 9:16)

**50. kattan 1. kata** inen asansörde **tek bir kontrolle (`Kapıyı Kapat`)** sadece insanları içeri alıp 15 kişinin tamamını kurtarmaya çalıştığınız, **mobil öncelikli (9:16 dikey)** korku ve gözlem oyunu. Orijinal *The Last Elevator* (`WVdhWxpL7vo`) oyun mantığına sadık kalınarak kimlik kartı, UV fener, ses nabzı ve kamera gibi yapay araçlar tamamen kaldırılmıştır.

## 📲 Android APK İndir

En güncel **imzalı (release)** Android APK sürümünü doğrudan GitHub Releases üzerinden indirebilirsiniz:

- **[⬇️ Son Sürümü İndir (the-last-elevator-v1.3.0.apk)](https://github.com/clight0/the-last-elevator/releases/latest/download/the-last-elevator-v1.3.0.apk)**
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

- **İnsan gelirse:** Sol alttaki sayaç (`🧍 X / 15`) artana kadar bekle, ardından **`Kapıyı Kapat`** (veya sağdaki 3D asansör panelindeki **`>|<`** tuşu / `Space`). Bazı katlarda **2 veya 3 kişi** (yavaş yürüyen yaşlı yolcu dahil) aynı anda gelebilir; hepsi binmeden kapatma!
- **Canavar veya taklitçi gelirse:** Bazı taklitçiler kapıya yaklaşınca dönüşür (sarmal yüz, kırık boyun, beyin taklitçisi, yarık yüz, çuval kafa). Tavan düşmesi, yan kapıdan fırlama, ıslak zeminden doğrulma veya florasan kesintisinde aniden yaklaşma tuzaklarına dikkat et.
- **Kovalama & boş katlar:** Arkadan canavar koşuyorsa yolcular biner binmez hemen kapıyı kapat. Boş katlarda da ilerlemek için kapıyı kapatmalısın.

## Özellikler

- **Gerçek Zamanlı 3D WebGL (Three.js) Korku Atmosferi:** Soyulmuş beton duvarlar, paslı fırçalanmış çelik kapı kasası, sağda amber LED göstergeli 3D kontrol paneli, ıslak yansımalı zemin, 3 farklı koridor teması ve titreyen florasan aydınlatma.
- **Çoklu İnsan & Ani Saldırı Mekanikleri (`50F → 01F`):** 48F sabit insan ve 45F sabit taklitçi; her turda tam **15 gerçek insan**, çoklu insan katları, kovalama sahneleri, florasan kararma sıçramaları, tavandan düşen `Boilerman`, yan kapıdan fırlayan `Three-Faces` ve toplam **16 eklemli 3D canavar/taklitçi**.
- **3 Zorluk Modu:** **Kolay**, **Orta** ve **Zor** (hız, taklitçi dönüşüm mesafesi ve kovalama aralığı değişir).
- **3 Son:** **Herkes Kurtuldu (`15/15`)**, **Kaçtın (`0–14/15`)** ve **İçeri Aldın** (canavar kabine girer).
- **Mobil Öncelikli 9:16 Düzen:** `100dvh`, `env(safe-area-inset-*)`, tüm butonlar `≥ 44×44px`; masaüstünde ortalanmış `max-width: 450px` mobil çerçeve.
- **Ses, Titreşim, PWA & Android APK:** İlk dokunuşta açılan Web Audio API (florasan vızıltısı, mekansal ayak sesleri, kalp atışı), `navigator.vibrate`, `localStorage` otomatik kayıt, çevrimdışı `sw.js` ve Capacitor Android (`portrait`, immersive fullscreen, donanım geri tuşu yönetimi).

## Geliştirme

```bash
npm install
npm run dev
```

Android APK derleme adımları için [BUILD_MOBILE.md](./BUILD_MOBILE.md) dosyasına bakın.

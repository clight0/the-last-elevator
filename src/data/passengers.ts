import type { AnomalyId } from './anomalies';

export interface PassengerProfile {
  name: string;
  badgeId: string;
  room: string;
  coatColor: string;
  accentColor: string;
  hasUmbrella: boolean;
  hasBriefcase: boolean;
  avatarEmoji: string;
  whisper: string;
  idFloor: number;
  uvWatermarkValid: boolean;
  uvWatermarkText: string;
}

export interface FloorEncounter {
  floor: number;
  wallSignText: string; // Mismatches floor for false_floor anomaly
  kind: 'human' | 'anomaly' | 'empty' | 'hidden_survivor';
  anomalyId: AnomalyId | null;
  passenger: PassengerProfile | null;
  isPursuit: boolean;
  isAmbush: boolean;
  approachDurationMs: number;
  ambushDelayMs: number;
  uvHintText: string | null;
}

const FIRST_NAMES = [
  'Deniz', 'Mert', 'Elif', 'Kerem', 'Zeynep', 'Bora', 'Selin', 'Emre',
  'Defne', 'Arda', 'Ceren', 'Kaan', 'İrem', 'Can', 'Nehir', 'Yusuf',
  'Ece', 'Baran', 'Melis', 'Tuna', 'Aslı', 'Umut', 'Derya', 'Oğuz'
];

const LAST_NAMES = [
  'Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Aydın', 'Öztürk', 'Arslan', 'Koç',
  'Kurt', 'Şahin', 'Aksoy', 'Erdoğan', 'Güneş', 'Polat', 'Korkmaz', 'Yıldız'
];

const COAT_COLORS = [
  '#425263', '#5c4b42', '#3a4d42', '#4d4654', '#585b63', '#6b5344', '#394654', '#4d3a3a'
];

const ACCENT_COLORS = [
  '#a68a5c', '#7c9399', '#9b6a5a', '#7c8a6c', '#a89f8d', '#8c7272'
];

const HUMAN_WHISPERS = [
  'Lütfen kapıyı açık tut, merdivenlerden sesler geliyor...',
  'Elektrikler gitti, son çalışan asansör bu mu?',
  'Zemin kata iniyorum, kartımı okutabilirim.',
  'Az önce koridorda birini gördüğümü sandım... acele edelim.',
  'Aşağıdaki herkes gitti sanıyordum, teşekkürler.',
  'Bu kattaki lambalar garip titriyor, içeri al beni!'
];

const ANOMALY_WHISPERS = [
  'Beni içeri al... zaten binada yaşıyorum.',
  'Kapıyı kapatma. Üşüyorum. Çok yakındayım.',
  'Adım listede var. Tekrar bak. Tekrar bak.',
  'Yansımama bakma, sadece düğmeye bas.',
  'Burası 1. kat değil mi? İçeri girip kontrol edeyim.',
  'Arkamda kimse yok. Sadece tek başımayım.'
];

const PURSUIT_WHISPERS = [
  'ARKAMDA! HEMEN İÇERİ AL VE KAPIYI KAPAT!',
  'KOŞUYOR, ÇABUK! GİRMEME İZİN VER, SONRA KİLİTLE!'
];

const AVATAR_EMOJIS = ['🧑', '👩', '👨', '🧥', '🧑‍💼', '👩‍💼', '👨‍💼'];

function pick<T>(arr: T[], seed?: number): T {
  const idx = seed !== undefined ? Math.abs(seed) % arr.length : Math.floor(Math.random() * arr.length);
  return arr[idx];
}

export function createPassenger(
  floor: number,
  options: {
    anomalyId?: AnomalyId | null;
    duplicateOf?: PassengerProfile | null;
    isPursuit?: boolean;
    seed?: number;
  } = {}
): PassengerProfile {
  if (options.duplicateOf) {
    return {
      ...options.duplicateOf,
      whisper: 'Az önce inmedim mi? Yanlış hatırlıyorsun, içeri al beni!',
      uvWatermarkValid: false,
      uvWatermarkText: 'MÜHÜR ÇİFTE KAYIT // UYUMSUZ'
    };
  }

  const s = options.seed ?? Math.floor(Math.random() * 100000);
  const first = pick(FIRST_NAMES, s);
  const last = pick(LAST_NAMES, s * 7 + 13);
  const roomNum = `${String(Math.abs(floor)).padStart(2, '0')}${String(1 + (s % 4)).padStart(2, '0')}`;
  const badgeCode = `KRT-${String(1000 + ((s * 31) % 8999))}`;
  const anomaly = options.anomalyId ?? null;

  const isForged =
    anomaly === 'tendril_mimic' ||
    anomaly === 'coat_of_eyes' ||
    anomaly === 'rigid_glider' ||
    anomaly === 'double_passenger' ||
    anomaly === 'false_floor';

  let idFloor = floor;
  if (anomaly === 'false_floor') {
    idFloor = Math.max(1, floor + (s % 2 === 0 ? 7 : -6));
  }

  return {
    name: `${first} ${last}`,
    badgeId: badgeCode,
    room: `Daire ${roomNum}`,
    coatColor: pick(COAT_COLORS, s + 3),
    accentColor: pick(ACCENT_COLORS, s + 11),
    hasUmbrella: s % 3 === 0,
    hasBriefcase: s % 2 === 0,
    avatarEmoji: pick(AVATAR_EMOJIS, s + 5),
    whisper: options.isPursuit
      ? pick(PURSUIT_WHISPERS, s)
      : anomaly
        ? pick(ANOMALY_WHISPERS, s)
        : pick(HUMAN_WHISPERS, s),
    idFloor,
    uvWatermarkValid: !isForged,
    uvWatermarkText: isForged
      ? 'BİYOMETRİK SAPMA // SAHTE MÜHÜR'
      : `VİNH-KULE ONAYLI • KAT ${Math.abs(floor)}F`
  };
}

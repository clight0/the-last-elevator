export type AnomalyId =
  | 'tendril_mimic'
  | 'hasshaku'
  | 'coat_of_eyes'
  | 'inverted_crawler'
  | 'pursuer'
  | 'false_floor'
  | 'crimson_blackout'
  | 'rigid_glider'
  | 'double_passenger'
  | 'ghost_footsteps'
  | 'mirror_face'
  | 'ambush_breach';

export interface AnomalyDefinition {
  id: AnomalyId;
  name: string;
  tag: string;
  minFloorUnlock: number; // In classic 50F -> 1F (appears when floor <= minFloorUnlock)
  minShift: number;
  shortTell: string;
  fullGuide: string;
  actionHint: string;
  detectionTool: 'UV Fener' | 'Kamera' | 'Ses Nabzı' | 'Yolcu Listesi' | 'Gözlem';
  doorBreachThreshold: number; // 0..1 open fraction above which threat breaches
  isPursuit?: boolean;
  isAmbush?: boolean;
  isSilent?: boolean;
}

export const ANOMALIES: Record<AnomalyId, AnomalyDefinition> = {
  tendril_mimic: {
    id: 'tendril_mimic',
    name: 'Uzantılı Taklitçi',
    tag: '50F+',
    minFloorUnlock: 50,
    minShift: 1,
    shortTell: 'Omuz çizgisinden siyah uzantılar kıvrılır; UV ışığında mor-mavi parlar.',
    fullGuide:
      'Normal bir yolcu gibi çantasıyla bekler. Ancak omuzlarına ve palto yakasına dikkat edin: ince siyah uzantılar dışarı doğru kıvrılır. UV fener tutulduğunda parazit damarları belirginleşir.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'UV Fener',
    doorBreachThreshold: 0.32
  },
  hasshaku: {
    id: 'hasshaku',
    name: 'Uzun Kadın (Hasshaku)',
    tag: '50F+',
    minFloorUnlock: 50,
    minShift: 1,
    shortTell: 'Tavandan neredeyse taşan boy (~2.35m) ve tamamen sessiz adımlar.',
    fullGuide:
      'Koridor tavanına yaklaşan olağanüstü uzun bir silüetle yaklaşır. En kritik işareti Ses Nabzı ekranıdır: hareket etmesine rağmen tek bir adım sinyali bile üretmez.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'Ses Nabzı',
    doorBreachThreshold: 0.32,
    isSilent: true
  },
  coat_of_eyes: {
    id: 'coat_of_eyes',
    name: 'Gözlü Palto',
    tag: '50F+',
    minFloorUnlock: 50,
    minShift: 1,
    shortTell: 'Palto altında hareket eden soğuk ışık noktaları; UV onları anında açığa çıkarır.',
    fullGuide:
      'Yaka altında kumaşın içine gizlenmiş onlarca göz bulunur. Normal ışıkta belirsizdir; UV Fener ile gövde tarandığında parlak göz kümesi ortaya çıkar.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'UV Fener',
    doorBreachThreshold: 0.32
  },
  inverted_crawler: {
    id: 'inverted_crawler',
    name: 'Ters Sürünen',
    tag: '50F+',
    minFloorUnlock: 50,
    minShift: 1,
    shortTell: 'Boş görünen koridorun zemininden ters eklemli bir silüet fırlar.',
    fullGuide:
      'Kapı ilk açıldığında koridor boş sanılabilir. Yaklaşık bir saniye sonra zemine yapışık ters eklemli bir gölge hızlanarak asansöre atılır.',
    actionHint: 'HEMEN KAPIYI KAPAT',
    detectionTool: 'Gözlem',
    doorBreachThreshold: 0.32,
    isAmbush: true
  },
  pursuer: {
    id: 'pursuer',
    name: 'Takipçi (Kovalanan Yolcu)',
    tag: '50F+',
    minFloorUnlock: 50,
    minShift: 1,
    shortTell: 'Gerçek bir yolcunun hemen arkasında ikinci bir karanlık silüet koşar.',
    fullGuide:
      'Öndeki kişi gerçektir ve yardıma ihtiyacı vardır. Önce "İçeri Al" diyerek yolcuyu kabine alın; hemen ardından beliren kırmızı sayaç dolmadan "Kapıyı Kapat" tuşuna basın.',
    actionHint: 'İÇERİ AL -> HEMEN KAPIYI KAPAT',
    detectionTool: 'Gözlem',
    doorBreachThreshold: 0.32,
    isPursuit: true
  },
  false_floor: {
    id: 'false_floor',
    name: 'Sahte Kat',
    tag: '37F+',
    minFloorUnlock: 37,
    minShift: 1,
    shortTell: 'Koridor duvarındaki boyalı kat numarası asansör göstergesiyle uyuşmaz.',
    fullGuide:
      'Kabin göstergesi örneğin 34F gösterirken koridor duvarındaki boyalı tabela 00F ya da farklı bir kat yazar. Yolcu tamamen normal görünse bile bu bir tuzaktır.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'Gözlem',
    doorBreachThreshold: 0.32
  },
  crimson_blackout: {
    id: 'crimson_blackout',
    name: 'Kızıl Kesinti',
    tag: '37F+',
    minFloorUnlock: 37,
    minShift: 1,
    shortTell: 'Tüm koridor koyu kızıl bir karanlığa bürünür ve gözler belirir.',
    fullGuide:
      'Normal floresan titrer ama kırmızıya dönmez. Koridor bütünüyle kızıl gölgeye büründüğünde beklemeden kapıyı kilitleyin.',
    actionHint: 'HEMEN KAPIYI KAPAT',
    detectionTool: 'Gözlem',
    doorBreachThreshold: 0.32,
    isAmbush: true
  },
  rigid_glider: {
    id: 'rigid_glider',
    name: 'Süzülen',
    tag: '37F+',
    minFloorUnlock: 37,
    minShift: 1,
    shortTell: 'Yürürken başı hiç inip kalkmaz; UV ışığında ayakları zeminden kopuktur.',
    fullGuide:
      'Gerçek bir yolcu her adımda hafifçe yükselip alçalır. Süzülen tek bir düz çizgi halinde kayar ve ayak tabanları ıslak zemine temas etmez.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'UV Fener',
    doorBreachThreshold: 0.32
  },
  double_passenger: {
    id: 'double_passenger',
    name: 'Kopya Yolcu',
    tag: '22F+',
    minFloorUnlock: 22,
    minShift: 1,
    shortTell: 'Kimlik numarası ve adı zaten kabinin içindeki bir yolcuyla aynıdır.',
    fullGuide:
      'Yansıması ve yürüyüşü ikna edici olabilir. "Kimlik" kartını açın ve "Yolcu Listesi"ndeki içeridekiler sekmesiyle kart numarasını karşılaştırın.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'Yolcu Listesi',
    doorBreachThreshold: 0.32
  },
  ghost_footsteps: {
    id: 'ghost_footsteps',
    name: 'Hayalet Adımlar',
    tag: '22F+',
    minFloorUnlock: 22,
    minShift: 1,
    shortTell: 'Ses Nabzı ekranında normal yeşil vuruşlar arasında çift kırmızı pik oluşur.',
    fullGuide:
      'Ses kapalı olsa bile üstteki Ses Nabzı grafiğini izleyin. Görünür adımlar arasında ekstra çift kırmızı tepe belirirse bu bir anomalidir.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'Ses Nabzı',
    doorBreachThreshold: 0.32
  },
  mirror_face: {
    id: 'mirror_face',
    name: 'Aynadaki Gülüş',
    tag: '22F+',
    minFloorUnlock: 22,
    minShift: 1,
    shortTell: 'Islak zemin yansıması eksik ya da çarpık gülümser; Kamera yüzünü bozar.',
    fullGuide:
      'Yolcunun altındaki ıslak zemin yansımasına bakın. Yansıma yoksa veya gülüyorsa "Kamera"yı açarak gerçek yüzünü doğrulayın.',
    actionHint: 'REDDET veya KAPIYI KAPAT',
    detectionTool: 'Kamera',
    doorBreachThreshold: 0.32,
    isSilent: true
  },
  ambush_breach: {
    id: 'ambush_breach',
    name: 'Pusu: Kazancı / Üç Yüz',
    tag: '40F+',
    minFloorUnlock: 40,
    minShift: 1,
    shortTell: 'Sağ kapıdan veya tavandan aniden fırlayan devasa bir pusu tehdidi.',
    fullGuide:
      'Alarm sesiyle birlikte tavandan (Kazancı, ~2.18m) ya da sağ daire kapısından (Üç Yüz) saldırır. Dev yapısı nedeniyle kapı yarıdan fazla kapanınca içeri giremez (%52 eşiği)!',
    actionHint: 'HEMEN KAPIYI KAPAT',
    detectionTool: 'Gözlem',
    doorBreachThreshold: 0.52,
    isAmbush: true
  }
};

export const ANOMALY_LIST: AnomalyDefinition[] = Object.values(ANOMALIES);

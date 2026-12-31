// The section icons («المدار الكلاسيكي»): final geometry on the 32 grid.
// Fields: body (closed, tinted), parts (closed, second tone), lines (open; {d, out} marks a line outside the body),
// solids (filled in the group colour), accent (filled saffron, used instead of the node), node: [x, y, rot?] for the
// group's saffron mark, nodeKind overrides the group's mark. syid's eagle and governorates' outline are traced by
// trace-eagle.mjs and trace-map.mjs into eagle.json and map.json.
import { readFileSync } from 'node:fs';
const EAGLE = JSON.parse(readFileSync(new URL('./eagle.json', import.meta.url), 'utf8'));
const MAP = JSON.parse(readFileSync(new URL('./map.json', import.meta.url), 'utf8'));

export const GROUPS = {
  daily: {
    title: "اليوم والخدمات",
    token: "utility",
    node: "circle"
  },
  state: {
    title: "الدولة والمرصد",
    token: "politics",
    node: "square"
  },
  maps: {
    title: "سوريا والخرائط",
    token: "maps",
    node: "diamond"
  },
  interactive: {
    title: "تفاعل وترفيه",
    token: "play (new)",
    node: "spark"
  },
  community: {
    title: "الهوية والمجتمع",
    token: "community",
    node: "stars"
  },
  external: {
    title: "شركاء ومصادر",
    token: "external",
    node: "arrow"
  }
};

export const ICONS = [
  {id: "roznama",group: "daily",label: "الروزنامة",object: "wall calendar",body: "M9 7H23A4 4 0 0 1 27 11V23.5A4 4 0 0 1 23 27.5H9A4 4 0 0 1 5 23.5V11A4 4 0 0 1 9 7Z",lines: ["M5 13.5h22",{d: "M11 4.5v5",out: true},{d: "M21 4.5v5",out: true},"M10 18.5h2.5", "M15 18.5h2.5", "M10 23h2.5"],node: [21.2,22]},
  {id: "currency",group: "daily",label: "محوّل الليرة",object: "banknote between two exchange arrows",body: "M6.5 10H25.5A3 3 0 0 1 28.5 13V19A3 3 0 0 1 25.5 22H6.5A3 3 0 0 1 3.5 19V13A3 3 0 0 1 6.5 10Z",lines: ["M8 14v4", "M24 14v4",{d: "M10 5.5h12",out: true},{d: "M19.5 3.5l2.5 2-2.5 2",out: true},{d: "M22 26.5H10",out: true},{d: "M12.5 24.5l-2.5 2 2.5 2",out: true}],node: [16,16]},
  {id: "muslim",group: "daily",label: "الركن الإسلامي",object: "crescent",body: "M13.77 6.02A11 11 0 1 0 25.16 19.7A9 9 0 0 1 13.77 6.02Z",lines: [],node: [21.5,12.5]},
  {id: "sham",group: "daily",label: "أحاديث الشام",object: "dome and minaret of the Umayyad Mosque",body: "M13 27V19.5A7.25 7.25 0 0 1 27.5 19.5V27Z",parts: ["M4.5 27V11.5L7.25 5L10 11.5V27Z"],lines: ["M4.5 16h5.5",{d: "M20.25 12.25V8.5",out: true},{d: "M3 27h26",out: true}],node: [20.25,20.5]},
  {id: "quran",group: "daily",label: "قارئ القرآن",object: "open mushaf under a crescent-node medallion",body: "M16 12.5C13 10.5 8.5 9.8 4.5 10.6V25.5C8.5 24.7 13 25.4 16 27.4Z",parts: ["M16 12.5C19 10.5 23.5 9.8 27.5 10.6V25.5C23.5 24.7 19 25.4 16 27.4Z"],lines: ["M8.2 15.5C10 15.2 11.4 15.4 12.6 15.9", "M8.2 20C10 19.7 11.4 19.9 12.6 20.4", "M19.4 15.9C20.6 15.4 22 15.2 23.8 15.5", "M19.4 20.4C20.6 19.9 22 19.7 23.8 20"],node: [16,6.4]},
  {id: "quran_radio",group: "daily",label: "إذاعة القرآن",object: "tabletop radio with antenna and tuning dial",body: "M8 10.5H24A3.5 3.5 0 0 1 27.5 14V23.5A3.5 3.5 0 0 1 24 27H8A3.5 3.5 0 0 1 4.5 23.5V14A3.5 3.5 0 0 1 8 10.5Z",parts: ["M9 14.5H13.5A1.5 1.5 0 0 1 15 16V21.5A1.5 1.5 0 0 1 13.5 23H9A1.5 1.5 0 0 1 7.5 21.5V16A1.5 1.5 0 0 1 9 14.5Z"],lines: [{d: "M9.5 10.5L21.5 4.5",out: true}, "M10 18.75h2.5"],node: [21,18.75]},
  {id: "board",group: "daily",label: "لوح",object: "tiled board",body: "M8 5H24A4 4 0 0 1 28 9V23A4 4 0 0 1 24 27H8A4 4 0 0 1 4 23V9A4 4 0 0 1 8 5Z",lines: ["M14 5v22", "M14 15h14"],node: [21,21]},
  {id: "crossings",group: "daily",label: "المنافذ الحدودية",object: "border barrier",body: "M7 11H9A2 2 0 0 1 11 13V25.5A2 2 0 0 1 9 27.5H7A2 2 0 0 1 5 25.5V13A2 2 0 0 1 7 11Z",lines: ["M11 14.5L27.5 11",{d: "M3.5 27.5h25",out: true}],node: [21,21]},
  {id: "abroad",group: "daily",label: "السوريون في الخارج",object: "globe with a suitcase",body: "M3.5,12.5c0,-4.97 4.03,-9 9,-9c4.1,0 7.57,2.75 8.65,6.5l-0.65,0c-0.91,0.11 -2.44,0.7 -3.18,1.32c-0.62,0.74 -1.2,2.13 -1.31,3.04l0,0.45c-0.8,0.26 -1.55,0.67 -2.04,1.16c-0.79,0.79 -1.38,2.3 -1.46,3.54v2c-4.97,0 -9,-4.03 -9,-9zM21.28,14.5c-0.04,0.17 -0.08,0.34 -0.13,0.51c-0.05,-0.17 -0.07,-0.35 -0.09,-0.51z",parts: ["M17.5 16.5H25.5A3 3 0 0 1 28.5 19.5V25.5A3 3 0 0 1 25.5 28.5H17.5A3 3 0 0 1 14.5 25.5V19.5A3 3 0 0 1 17.5 16.5Z"],lines: ["M12.5,3.5c-2.82,2.43 -4.14,5.4 -4.14,9c0,3.6 1.32,6.57 4.14,9", "M12.5,3.5c2.79,2.41 4.12,5.35 4.14,8.9", "M3.5,12.5h13.09", "M19 16.5V14.5A1.5 1.5 0 0 1 20.5 13h2A1.5 1.5 0 0 1 24 14.5v2"],node: [21.5,22.5]},
  {id: "jobs",group: "daily",label: "فرص العمل",object: "briefcase",body: "M7 10.5H25A3 3 0 0 1 28 13.5V24A3 3 0 0 1 25 27H7A3 3 0 0 1 4 24V13.5A3 3 0 0 1 7 10.5Z",lines: [{d: "M11.5 10.5V8A2.5 2.5 0 0 1 14 5.5h4A2.5 2.5 0 0 1 20.5 8v2.5", out: true}, "M4 16.5c3 1.5 5.5 2.2 7.4 2.5", "M28 16.5c-3 1.5-5.5 2.2-7.4 2.5"],node: [16,19.5]},
  {id: "phonebook",group: "daily",label: "دليل الهاتف",object: "handset with a call wave",body: "M8 5h3.5l2 5.5-2.7 2.2a14 14 0 0 0 7.5 7.5l2.2-2.7 5.5 2V23a3 3 0 0 1-3 3C13.6 25.4 6.6 18.4 6 9.5V8a3 3 0 0 1 2-3Z",lines: [{d: "M19.5 4.5a8 8 0 0 1 8 8",out: true}],node: [21,11]},
  {id: "govapps",group: "daily",label: "التطبيقات الحكومية",object: "app grid, the fourth app is the badge",body: "M7.5 4.5H11.5A3 3 0 0 1 14.5 7.5V11.5A3 3 0 0 1 11.5 14.5H7.5A3 3 0 0 1 4.5 11.5V7.5A3 3 0 0 1 7.5 4.5Z",parts: ["M20.5 4.5H24.5A3 3 0 0 1 27.5 7.5V11.5A3 3 0 0 1 24.5 14.5H20.5A3 3 0 0 1 17.5 11.5V7.5A3 3 0 0 1 20.5 4.5Z", "M7.5 17.5H11.5A3 3 0 0 1 14.5 20.5V24.5A3 3 0 0 1 11.5 27.5H7.5A3 3 0 0 1 4.5 24.5V20.5A3 3 0 0 1 7.5 17.5Z", "M17.5 22.5A5 5 0 1 1 27.5 22.5A5 5 0 1 1 17.5 22.5Z"],lines: [],node: [22.5,22.5]},
  {id: "on_this_day",group: "daily",label: "في مثل هذا اليوم",object: "clock turned back",body: "M6.5 16A10.5 10.5 0 1 1 27.5 16A10.5 10.5 0 1 1 6.5 16Z",lines: ["M17 9v2.4", "M21.6 16h2",{d: "M3.5 12.6L6.5 16.4L10.6 13.8",out: true}],node: [17,16]},
  {id: "ministries",group: "state",label: "وزارات سوريا",object: "pediment building",nodeKind: "stars",body: "M5 12.5L16 5.5L27 12.5V27H5Z",lines: ["M5 12.5h22", "M8 16v7.5", "M24 16v7.5",{d: "M3.5 27.5h25",out: true}],node: [16,19.75]},
  {id: "promises",group: "state",label: "عداد الوعود",object: "hourglass: sand left on top, the node is the pile below",body: "M9.5 4.5C9.5 9.5 12.5 12.3 14.5 14.3c.9.9.9 2.5 0 3.4-2 2-5 4.8-5 9.8h13c0-5-3-7.8-5-9.8-.9-.9-.9-2.5 0-3.4 2-2 5-4.8 5-9.8Z",lines: [{d: "M6.5 4.5h19",out: true},{d: "M6.5 27.5h19",out: true}],solids: ["M12.9 9.6h6.2c-.7 1.3-1.7 2.4-3.1 3.6-1.4-1.2-2.4-2.3-3.1-3.6Z"],node: [16,23.1]},
  {id: "govtcvs",group: "state",label: "السير الذاتية للمسؤولين",object: "CV document with a portrait",body: "M9.5 3.5H22.5A3.5 3.5 0 0 1 26 7V25A3.5 3.5 0 0 1 22.5 28.5H9.5A3.5 3.5 0 0 1 6 25V7A3.5 3.5 0 0 1 9.5 3.5Z",lines: ["M11 20c0-2.6 2.2-4.2 5-4.2s5 1.6 5 4.2", "M10.5 24h11"],node: [16,10.5]},
  {id: "martyrs",group: "state",label: "شهداء الثورة",object: "standing memorial panel",body: "M8.5 4.5H20.5V27.5H8.5Z",parts: ["M20.5 4.5L25 8V27.5H20.5Z"],lines: ["M11.5 16.5h6", "M11.5 21h6",{d: "M3.5 27.5h25",out: true}],node: [14.5,10.5]},
  {id: "liberation",group: "state",label: "هكذا تحررت",object: "crossed swords",body: "M3.98 3.58L4.9 7.19L18.9 21.19L21.59 18.5L7.59 4.5Z",parts: ["M28.02 3.58L27.1 7.19L20.6 13.69L17.91 11L24.41 4.5Z"],lines: ["M17.27 22.81L23.21 16.87", "M20.24 19.84L26.89 26.49", "M14.73 22.81L8.79 16.87", "M11.76 19.84L5.11 26.49"],node: [16,6.2]},
  {id: "syofficial",group: "state",label: "الحسابات الرسمية",object: "shield with a check",nodeKind: "stars",body: "M16 3.5L6 7.5v7c0 6.6 4.3 11.6 10 13.5 5.7-1.9 10-6.9 10-13.5v-7Z",lines: ["M11.5 18.5l3 3 6-6.5"],node: [16,10.5]},
  {id: "house",group: "state",label: "مجلس الشعب 2026",object: "domed parliament",nodeKind: "stars",body: "M5 17h22v10H5Z",parts: ["M10 17a6 6 0 0 1 12 0Z"],lines: ["M10.5 20.5v3.5", "M16 20.5v3.5", "M21.5 20.5v3.5",{d: "M3.5 27.5h25",out: true}],node: [16,6.3]},
  {id: "justice",group: "state",label: "العدالة الانتقالية",object: "scales",nodeKind: "stars",body: "M3.5 18a4.5 4.5 0 0 0 9 0Z",parts: ["M19.5 18a4.5 4.5 0 0 0 9 0Z"],lines: ["M16 9.5V27", "M10.5 27h11", "M7 9.5h18", "M8 9.5L4.5 17", "M8 9.5l3.5 7.5", "M24 9.5L20.5 17", "M24 9.5l3.5 7.5"],node: [16,5.3]},
  {id: "transit",group: "maps",label: "ترانزيت",object: "bus",body: "M11.5 4.5H20.5A4.5 4.5 0 0 1 25 9V20.5A4.5 4.5 0 0 1 20.5 25H11.5A4.5 4.5 0 0 1 7 20.5V9A4.5 4.5 0 0 1 11.5 4.5Z",lines: ["M7 14.5h18", "M12.5 8.5h7",{d: "M11 25v3",out: true},{d: "M21 25v3",out: true}],node: [16,19.8]},
  {id: "mishwar",group: "maps",label: "مشوار",object: "Aleppo citadel: walls on the glacis, the gate tower and its rising bridge",body: "M11.5 28L14.5 18h12l2 10Z",parts: ["M14.5 18V10h2v2.5h3V10h2v2.5h3V10h2v8Z", "M4.7 19.5H7.3A1.2 1.2 0 0 1 8.5 20.7V26.8A1.2 1.2 0 0 1 7.3 28H4.7A1.2 1.2 0 0 1 3.5 26.8V20.7A1.2 1.2 0 0 1 4.7 19.5Z"],lines: ["M8.5 22.5L13.8 19.2", "M8.5 25.6L12.6 23"],node: [20.5,23]},
  {id: "atlas",group: "maps",label: "أطلس",object: "globe under a magnifier",body: "M3.5,13c0,-5.25 4.25,-9.5 9.5,-9.5c5.25,0 9.5,4.25 9.5,9.5c0,0.22 -0.01,0.43 -0.02,0.65c-0.48,-0.1 -0.97,-0.15 -1.48,-0.15c-4.14,0 -7.5,3.36 -7.5,7.5c0,0.51 0.05,1 0.15,1.48c-0.21,0.01 -0.43,0.02 -0.65,0.02c-5.25,0 -9.5,-4.25 -9.5,-9.5z",parts: ["M15.5 21A5.5 5.5 0 1 1 26.5 21A5.5 5.5 0 1 1 15.5 21Z"],lines: ["M13,3.5c-2.97,2.57 -4.37,5.7 -4.37,9.5c0,3.8 1.4,6.94 4.37,9.5", "M13,3.5c2.97,2.57 4.37,5.7 4.37,9.5c0,0.5 -0.02,1 -0.07,1.48M13.56,21.99c-0.18,0.17 -0.37,0.34 -0.56,0.51", "M3.5,13h19",{d: "M25 25l3 3",out: true}],node: [21,21]},
  {id: "governorates",group: "maps",label: "محافظات سوريا",object: "Syria's outline",body: MAP.map,lines: [],node: [17.5,15.5]},
  {id: "wild",group: "maps",label: "الحياة البرية",object: "gazelle head with lyre horns",body: "M5.2 18.2C7.5 15.5 10 13.5 13 12.6 15.5 11.8 18 12 19.8 13.6 21.2 15 21.6 17.5 21.8 20.5L23 28H14.5L14 23.5C12.5 22.3 10.5 21.8 7.5 21.6 5.6 21.4 4.4 19.8 5.2 18.2Z",parts: ["M19.3 13.3C20.8 11.2 23.3 10 26.5 10 25.5 12.3 23.3 13.8 20.6 14.4Z"],lines: [{d: "M14.2 12.3C13 9 13.6 6 15.8 3.8",out: true},{d: "M17 12.1C16.3 9 17.2 6.3 19.6 4.4",out: true}],node: [15,16.8]},
  {id: "compass",group: "interactive",label: "بوصلة سوريا",object: "two-axis political chart",body: "M8.5 4.5H23.5A4 4 0 0 1 27.5 8.5V23.5A4 4 0 0 1 23.5 27.5H8.5A4 4 0 0 1 4.5 23.5V8.5A4 4 0 0 1 8.5 4.5Z",lines: ["M16 7v18", "M7 16h18"],node: [21.5,10.5]},
  {id: "games",group: "interactive",label: "الألعاب",object: "die, the centre pip is the spark",body: "M10 5H22A5 5 0 0 1 27 10V22A5 5 0 0 1 22 27H10A5 5 0 0 1 5 22V10A5 5 0 0 1 10 5Z",parts: ["M9.5 10.5A1 1 0 1 1 11.5 10.5A1 1 0 1 1 9.5 10.5Z", "M20.5 10.5A1 1 0 1 1 22.5 10.5A1 1 0 1 1 20.5 10.5Z", "M9.5 21.5A1 1 0 1 1 11.5 21.5A1 1 0 1 1 9.5 21.5Z", "M20.5 21.5A1 1 0 1 1 22.5 21.5A1 1 0 1 1 20.5 21.5Z"],lines: [],node: [16,16]},
  {id: "game_2048",group: "interactive",label: "2048",object: "sliding tile grid with a glowing merged corner",body: "M7 4.5H12A2.5 2.5 0 0 1 14.5 7V12A2.5 2.5 0 0 1 12 14.5H7A2.5 2.5 0 0 1 4.5 12V7A2.5 2.5 0 0 1 7 4.5Z",parts: ["M20 4.5H25A2.5 2.5 0 0 1 27.5 7V12A2.5 2.5 0 0 1 25 14.5H20A2.5 2.5 0 0 1 17.5 12V7A2.5 2.5 0 0 1 20 4.5Z", "M7 17.5H12A2.5 2.5 0 0 1 14.5 20V25A2.5 2.5 0 0 1 12 27.5H7A2.5 2.5 0 0 1 4.5 25V20A2.5 2.5 0 0 1 7 17.5Z"],lines: [],node: [22.5,22.5]},
  {id: "solitaire",group: "interactive",label: "سوليتير",object: "cascading playing cards",body: "M15 4.5H24.5A3 3 0 0 1 27.5 7.5V21A3 3 0 0 1 24.5 24H15A3 3 0 0 1 12 21V7.5A3 3 0 0 1 15 4.5Z",parts: ["M12 9.5H7.5A3 3 0 0 0 4.5 12.5V24.5A3 3 0 0 0 7.5 27.5H17A3 3 0 0 0 20 24.5V24H15A3 3 0 0 1 12 21Z"],lines: [],node: [19.75,14.25]},
  {id: "tarneeb",group: "interactive",label: "طرنيب",object: "trump spade emblem",body: "M16 4.5C13 9 5.5 12.8 5.5 18.2A5.3 5.3 0 0 0 14.8 21.6L16 20.3L17.2 21.6A5.3 5.3 0 0 0 26.5 18.2C26.5 12.8 19 9 16 4.5Z",parts: ["M16 20.5L12 27.5H20Z"],lines: [],node: [16,15]},
  {id: "trix",group: "interactive",label: "تركس",object: "kingdom crown with jewel",body: "M4.5 9L10 14.2L16 6.5L22 14.2L27.5 9L25 22H7Z",parts: ["M8.5 22H23.5A2 2 0 0 1 25.5 24V24.5A2 2 0 0 1 23.5 26.5H8.5A2 2 0 0 1 6.5 24.5V24A2 2 0 0 1 8.5 22Z"],lines: [],node: [16,16.8]},
  {id: "microbus",group: "interactive",label: "ورا الشوفير",object: "microbus from the side",body: "M27.5 24.5V9.5A4 4 0 0 0 23.5 5.5H12.7C10.9 5.5 9.4 6.4 8.5 8L5.3 13.6C4.8 14.5 4.5 15.5 4.5 16.5V22.5A2 2 0 0 0 6.5 24.5Z",lines: ["M5.4 13.5H27.5", "M13.5 5.5v8", "M20.5 5.5v8"],solids: ["M7.6 25A2.6 2.6 0 1 1 12.8 25A2.6 2.6 0 1 1 7.6 25Z", "M19.2 25A2.6 2.6 0 1 1 24.4 25A2.6 2.6 0 1 1 19.2 25Z"],node: [16,19]},
  {id: "tawla",group: "interactive",label: "طاولة الزهر",object: "open backgammon board",body: "M7.5 5H24.5A3 3 0 0 1 27.5 8V24A3 3 0 0 1 24.5 27H7.5A3 3 0 0 1 4.5 24V8A3 3 0 0 1 7.5 5Z",lines: ["M16 5v22", "M7.8 5l2.5 8.5L12.8 5", "M19.2 27l2.5-8.5L24.2 27"],node: [21.75,11.4]},
  {id: "siniyeh",group: "interactive",label: "صينية الحلو",object: "tray of sweets with one piece lifted",body: "M7.5 4.5H24.5A3 3 0 0 1 27.5 7.5V24.5A3 3 0 0 1 24.5 27.5H7.5A3 3 0 0 1 4.5 24.5V7.5A3 3 0 0 1 7.5 4.5Z",lines: ["M4.5 16H27.5", "M16 4.5v23"],node: [21.75,10.25]},
  {id: "kahraba",group: "interactive",label: "إجت الكهربا",object: "light bulb",body: "M16 3.5A9 9 0 0 0 10 19.2C11.3 20.4 12 21.6 12 23H20C20 21.6 20.7 20.4 22 19.2A9 9 0 0 0 16 3.5Z",lines: ["M12.5 26h7", "M14.3 29h3.4"],node: [16,12.5]},
  {id: "guesswho",group: "interactive",label: "من هو؟",object: "mystery silhouette with a question mark",body: "M7.5 11.5A6 6 0 1 1 19.5 11.5A6 6 0 1 1 7.5 11.5Z",parts: ["M5 27.5C5 22.8 8.8 20 13.5 20S22 22.8 22 27.5Z"],lines: [{d: "M22.5 7.5A2.8 2.8 0 0 1 27.5 9.3C27.5 11.1 25.2 11.7 25.2 13.2",out: true}],node: [25.2,18.6]},
  {id: "fakenews",group: "interactive",label: "هل تميّزها؟",object: "magnifier that spots something",body: "M4.5 13.5A9 9 0 1 1 22.5 13.5A9 9 0 1 1 4.5 13.5Z",lines: [{d: "M20.5 20.5L27 27",out: true}],node: [13.5,13.5]},
  {id: "tierlist",group: "interactive",label: "تقييم الحكومة",object: "podium",body: "M13 12H19A1.5 1.5 0 0 1 20.5 13.5V26A1.5 1.5 0 0 1 19 27.5H13A1.5 1.5 0 0 1 11.5 26V13.5A1.5 1.5 0 0 1 13 12Z",parts: ["M5 17H10A1.5 1.5 0 0 1 11.5 18.5V26A1.5 1.5 0 0 1 10 27.5H5A1.5 1.5 0 0 1 3.5 26V18.5A1.5 1.5 0 0 1 5 17Z", "M22 20H27A1.5 1.5 0 0 1 28.5 21.5V26A1.5 1.5 0 0 1 27 27.5H22A1.5 1.5 0 0 1 20.5 26V21.5A1.5 1.5 0 0 1 22 20Z"],lines: [],node: [16,7]},
  {id: "priorities",group: "interactive",label: "أولويات سوريا",object: "target hit by an arrow",body: "M4 17.5A10.5 10.5 0 1 1 25 17.5A10.5 10.5 0 1 1 4 17.5Z",parts: ["M9 17.5A5.5 5.5 0 1 1 20 17.5A5.5 5.5 0 1 1 9 17.5Z"],lines: [{d: "M19 13L26.5 5.5",out: true},{d: "M23.5 3.5v4.5H28",out: true}],node: [14.5,17.5]},
  {id: "aman",group: "interactive",label: "أمان",object: "shield with inner crest",body: "M16 3.5L6 7.5v7c0 6.6 4.3 11.6 10 13.5 5.7-1.9 10-6.9 10-13.5v-7Z",parts: ["M16 7.5L9.5 10.1v4.4c0 4.3 2.8 7.6 6.5 9 3.7-1.4 6.5-4.7 6.5-9v-4.4Z"],lines: [],node: [16,15.5]},
  {id: "contributors",group: "community",label: "المساهمون",object: "GitHub-style cat (head, neck, tail) under three stars",body: "M8.5 14L9 9.5 13 11.3C14 11.1 15 11 16 11S18 11.1 19 11.3L23 9.5 23.5 14C24.8 15.4 25.5 17 25.5 18.5 25.5 22 22.5 24 19 24.5 19.6 25.2 20 26.3 20 27.5V28H12V27.5C12 26.3 12.4 25.2 13 24.5 9.5 24 6.5 22 6.5 18.5 6.5 17 7.2 15.4 8.5 14Z",lines: ["M12 26.5C9.5 26.8 8.4 26.1 7.4 24.7S5.5 23 4.5 23"],solids: ["M11.95 18.3A1.75 1.75 0 1 1 15.45 18.3A1.75 1.75 0 1 1 11.95 18.3Z", "M16.55 18.3A1.75 1.75 0 1 1 20.05 18.3A1.75 1.75 0 1 1 16.55 18.3Z"],accent: ["M9.5 2.6L10.09 4.18L11.78 4.26L10.46 5.31L10.91 6.94L9.5 6.01L8.09 6.94L8.54 5.31L7.22 4.26L8.91 4.18Z", "M16 2.6L16.59 4.18L18.28 4.26L16.96 5.31L17.41 6.94L16 6.01L14.59 6.94L15.04 5.31L13.72 4.26L15.41 4.18Z", "M22.5 2.6L23.09 4.18L24.78 4.26L23.46 5.31L23.91 6.94L22.5 6.01L21.09 6.94L21.54 5.31L20.22 4.26L21.91 4.18Z"],node: null},
  {id: "recipes",group: "community",label: "وصفاتنا",object: "domed cooking pot with side handles under three stars",nodeKind: "stars",body: "M6.5 15.5H25.5V22A5 5 0 0 1 20.5 27H11.5A5 5 0 0 1 6.5 22Z",parts: ["M8.5 15.5A7.5 4.2 0 0 1 23.5 15.5Z"],lines: [{d: "M3.8 17.5H6.5",out: true}, {d: "M25.5 17.5H28.2",out: true}],node: [16,6.2]},
  {id: "answers",group: "community",label: "إجابات سوريا",object: "question and answer bubbles",nodeKind: "stars",body: "M7 4h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-6l-3.5 3v-3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z",parts: ["M15 17.5h10a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3h-.5v2L21.5 26.5H15a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3Z"],lines: ["M8 9.5h8"],node: [20,22]},
  {id: "sites",group: "community",label: "دليل المواقع",object: "chain link",nodeKind: "stars",body: null,lines: ["M14 10.5l2.6-2.6a4.8 4.8 0 0 1 6.8 6.8L20.8 17.3", "M18 21.5l-2.6 2.6a4.8 4.8 0 0 1-6.8-6.8l2.6-2.6", "M12.5 19.5l7-7"],node: [22,25.5]},
  {id: "syid",group: "community",label: "الهوية البصرية",object: "the identity eagle, solid; its three stars are the saffron accent",body: null,lines: [],solids: [EAGLE.eagle],accent: EAGLE.stars,node: null},
  {id: "codex",group: "community",label: "مجتمع كوديكس",object: "Discord-style face under three stars",body: "M8.8 10.5C11 9.5 13 9 14.3 9l.8 1.6h1.8l.8-1.6c1.3 0 3.3.5 5.5 1.5 3 4.5 4.6 9.4 4.3 14.5-2.1 1.6-4.3 2.6-6.3 3.1l-1.4-2.5c-1.1.3-2.4.4-3.7.4s-2.6-.1-3.7-.4l-1.4 2.5c-2-.5-4.2-1.5-6.3-3.1-.3-5.1 1.3-10 4.3-14.5Z",lines: [],solids: ["M11.95 18.5A1.75 1.75 0 1 1 15.45 18.5A1.75 1.75 0 1 1 11.95 18.5Z", "M16.55 18.5A1.75 1.75 0 1 1 20.05 18.5A1.75 1.75 0 1 1 16.55 18.5Z"],accent: ["M9.5 2.6L10.09 4.18L11.78 4.26L10.46 5.31L10.91 6.94L9.5 6.01L8.09 6.94L8.54 5.31L7.22 4.26L8.91 4.18Z", "M16 2.6L16.59 4.18L18.28 4.26L16.96 5.31L17.41 6.94L16 6.01L14.59 6.94L15.04 5.31L13.72 4.26L15.41 4.18Z", "M22.5 2.6L23.09 4.18L24.78 4.26L23.46 5.31L23.91 6.94L22.5 6.01L21.09 6.94L21.54 5.31L20.22 4.26L21.91 4.18Z"],node: null},
  {id: "museum",group: "community",label: "كنوز سوريا",object: "columns of Palmyra, one of them broken",nodeKind: "stars",body: "M3.5 4.5H21.3L20 8.2L21.8 12H3.5Z",parts: ["M4.1 12H9.5L8.4 15V27.5H5.2V15Z", "M14.5 12H19.9L18.8 15V27.5H15.6V15Z", "M23.8 20.4L27.2 17.4V27.5H23.8Z"],lines: [{d: "M3.5 27.5h25",out: true}],node: [11.4,8.2]},
];

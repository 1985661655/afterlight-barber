/**
 * Calibrated human hair and beard color palettes adapted from the MIT-licensed
 * creategamecharacters/threejs-hair-shader project (Sander Mørch-Jensen),
 * tuned for linear HDR Kajiya-Kay / Marschner strand shading under golden-hour GI.
 */
export const HAIR_PALETTES = {
  'Espresso Noir': {
    labelZh: '午夜黑咖',
    tipColor: '#1b1410',
    rootColor: '#0b0806',
    specTint: '#c8b6a2',
    roughness: 0.44,
    seedVar: 0.28,
  },
  'Parisian Chestnut': {
    labelZh: '巴黎栗棕',
    tipColor: '#4b3120',
    rootColor: '#22130a',
    specTint: '#d8a67c',
    roughness: 0.48,
    seedVar: 0.34,
  },
  'Honey Blonde': {
    labelZh: '蜂蜜金发',
    tipColor: '#b58d5c',
    rootColor: '#664928',
    specTint: '#ffe3b3',
    roughness: 0.42,
    seedVar: 0.36,
  },
  'Platinum Ash': {
    labelZh: '铂金雾银',
    tipColor: '#d9cbb4',
    rootColor: '#8d7d63',
    specTint: '#fff7e8',
    roughness: 0.38,
    seedVar: 0.30,
  },
  'Auburn Copper': {
    labelZh: '赤铜红棕',
    tipColor: '#8c3b1b',
    rootColor: '#421609',
    specTint: '#f29f66',
    roughness: 0.45,
    seedVar: 0.38,
  },
  'Salt & Pepper': {
    labelZh: '绅士花白',
    tipColor: '#c4c2bd',
    rootColor: '#2e2d2b',
    specTint: '#f2efe9',
    roughness: 0.46,
    seedVar: 0.52,
  },
  'Midnight Indigo': {
    labelZh: '靛蓝挑染',
    tipColor: '#1c3e4d',
    rootColor: '#0b1016',
    specTint: '#7ecad8',
    roughness: 0.36,
    seedVar: 0.32,
  },
  'Rose Quartz': {
    labelZh: '玫瑰雾粉',
    tipColor: '#b2676f',
    rootColor: '#5e3b3a',
    specTint: '#ffc7cc',
    roughness: 0.42,
    seedVar: 0.34,
  },
};

export const SKIN_TONES = {
  fair:          { name: '巴黎瓷白', tint: [1.04, 0.99, 0.95], sss: [0.95, 0.32, 0.18] },
  mediterranean: { name: '南法暖麦', tint: [0.95, 0.85, 0.74], sss: [0.85, 0.28, 0.14] },
  warmOlive:     { name: '琥珀暖棕', tint: [0.82, 0.69, 0.56], sss: [0.74, 0.24, 0.12] },
  richBronze:    { name: '古铜深棕', tint: [0.58, 0.44, 0.33], sss: [0.58, 0.20, 0.10] },
};

/**
 * Clipper guard comb definitions: enforces real barber fade millimeter precision!
 */
export const CLIPPER_GUARDS = [
  { id: 0, code: '#0', mm: '0mm 贴皮',  maxLen: 0.00, color: '#d8dce0', accent: '#c9382b' },
  { id: 1, code: '#1', mm: '3mm 寸短',  maxLen: 0.14, color: '#d4952e', accent: '#e8b048' },
  { id: 2, code: '#2', mm: '6mm 渐变',  maxLen: 0.30, color: '#2b7a4b', accent: '#3da868' },
  { id: 3, code: '#3', mm: '10mm 中短', maxLen: 0.48, color: '#2a5f9e', accent: '#4885cf' },
  { id: 4, code: '#4', mm: '16mm 留长', maxLen: 0.68, color: '#7a4526', accent: '#ad683e' },
  { id: 5, code: '#5', mm: '24mm 顶区', maxLen: 0.86, color: '#82283d', accent: '#b8405c' },
];

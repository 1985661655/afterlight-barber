/**
 * Calibrated base hair color palettes (adapted from MIT threejs-hair-shader)
 * plus 12 luxury Parisian salon hair-dye pigments for live per-strand 3D dyeing!
 */
export const HAIR_PALETTES = {
  'Espresso Noir': {
    labelZh: '午夜黑茶',
    tipColor: '#1d1511',
    rootColor: '#0c0806',
    specTint: '#cbb8a3',
    roughness: 0.42,
    seedVar: 0.28,
  },
  'Parisian Chestnut': {
    labelZh: '巴黎栗棕',
    tipColor: '#563824',
    rootColor: '#25150b',
    specTint: '#dfb086',
    roughness: 0.46,
    seedVar: 0.34,
  },
  'Honey Blonde': {
    labelZh: '蜂蜜金发',
    tipColor: '#bfa06e',
    rootColor: '#6d502d',
    specTint: '#ffe8bf',
    roughness: 0.40,
    seedVar: 0.36,
  },
  'Platinum Ash': {
    labelZh: '香槟铂金',
    tipColor: '#dfd3be',
    rootColor: '#918168',
    specTint: '#fff8ec',
    roughness: 0.36,
    seedVar: 0.30,
  },
  'Auburn Copper': {
    labelZh: '落日橘铜',
    tipColor: '#9c431f',
    rootColor: '#48180a',
    specTint: '#f7aa70',
    roughness: 0.44,
    seedVar: 0.38,
  },
  'Salt & Pepper': {
    labelZh: '绅士花白',
    tipColor: '#c6c4bf',
    rootColor: '#302f2d',
    specTint: '#f2efe9',
    roughness: 0.45,
    seedVar: 0.50,
  },
};

/**
 * 12 Vivid Salon Hair Dye Pigments painted strand-by-strand in 3D!
 */
export const DYE_SWATCHES = [
  { id: 'rose_gold',   name: '玫瑰雾粉', hex: '#d87a8c', spec: '#ffd4dc' },
  { id: 'champagne',   name: '香槟铂金', hex: '#e6d3ad', spec: '#fff8e8' },
  { id: 'burgundy',    name: '树莓酒红', hex: '#7a192e', spec: '#e36b84' },
  { id: 'caramel',     name: '焦糖暖茶', hex: '#a86939', spec: '#f0bc8d' },
  { id: 'sunset',      name: '落日橘铜', hex: '#c85524', spec: '#ffb07d' },
  { id: 'glacier',     name: '雾霾冰蓝', hex: '#5486a8', spec: '#b3dcf5' },
  { id: 'aurora',      name: '极光魅紫', hex: '#764ba2', spec: '#d0b3f2' },
  { id: 'matcha',      name: '森系青木', hex: '#3d7a5c', spec: '#9cd6b8' },
  { id: 'silver',      name: '冷调挂耳银', hex: '#cfd4dc', spec: '#ffffff' },
  { id: 'espresso',    name: '黑茶冷棕', hex: '#281d17', spec: '#a69385' },
  { id: 'cherry_pink', name: '樱花蜜桃', hex: '#e6939c', spec: '#ffe0e3' },
  { id: 'natural',     name: '漂洗还原', hex: null,      spec: null },
];

export const SKIN_TONES = {
  natural:       { name: '模型原肤', tint: [1.0, 1.0, 1.0],    sss: [0.92, 0.30, 0.16] },
  porcelain:     { name: '冷白瓷肌', tint: [1.05, 1.02, 0.99], sss: [0.96, 0.34, 0.20] },
  warmPeach:     { name: '亚洲暖玉', tint: [1.00, 0.95, 0.88], sss: [0.90, 0.30, 0.16] },
  mediterranean: { name: '南法蜜麦', tint: [0.94, 0.86, 0.77], sss: [0.84, 0.28, 0.14] },
  richBronze:    { name: '深邃古铜', tint: [0.78, 0.65, 0.54], sss: [0.68, 0.22, 0.12] },
};

export const CLIPPER_GUARDS = [
  { id: 0, code: '#0', mm: '0mm 贴皮',  maxLen: 0.00, color: '#d8dce0', accent: '#c9382b' },
  { id: 1, code: '#1', mm: '3mm 寸短',  maxLen: 0.08, color: '#d4952e', accent: '#e8b048' },
  { id: 2, code: '#2', mm: '6mm 渐变',  maxLen: 0.18, color: '#2b7a4b', accent: '#3da868' },
  { id: 3, code: '#3', mm: '10mm 中短', maxLen: 0.32, color: '#2a5f9e', accent: '#4885cf' },
  { id: 4, code: '#4', mm: '16mm 留长', maxLen: 0.50, color: '#7a4526', accent: '#ad683e' },
  { id: 5, code: '#5', mm: '24mm 顶区', maxLen: 0.68, color: '#82283d', accent: '#b8405c' },
];

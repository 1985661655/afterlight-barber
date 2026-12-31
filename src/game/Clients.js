import { ZONES } from '../hair/HairSimulation.js';

/**
 * 6 Diverse Open-Eyed Female & Male Parisian Salon Clients + Free Studio!
 * Opens with female Parisian fashion editor Chloé Moreau (female_paris.glb) so players immediately
 * experience full-service Wash · Cut · Dye · Perm salon craftsmanship across diverse human models!
 */
export const CAREER_CLIENTS = [
  {
    id: 'chloe-wave',
    name: 'Chloé Moreau',
    title: '女 · 巴黎时尚编辑',
    modelId: 'female_paris',
    sculpt: [1.0, 1.0, 1.0],
    styleName: '洗护 + 玫瑰雾粉手刷染 + 法式大波浪',
    quote: '“先帮我做一次彻底的深层洗护冲净，再用【玫瑰雾粉】手刷挑染，最后用 32mm 卷发棒烫出慵懒浪漫的法式大波浪！”',
    tips: '流程：①洗护(洗发水→花洒冲净→吹干) → ③染发(选玫瑰雾粉手刷或渐层) → ④热烫(32mm大波浪)',
    hairPalette: 'Parisian Chestnut',
    skinTone: 'natural',
    baseFee: 148,
    defaultCombX: 0.0,
    defaultCombZ: 0.02,
    startCurlAmp: 0.10,
    startCurlFreq: 2.0,
    defaultStage: 'wash',
    defaultTool: 'shampoo',
    defaultDyeId: 'rose_gold',
    goals: {
      wash: true,
      cut: false,
      dye: { id: 'rose_gold', name: '玫瑰雾粉', hex: '#d87a8c', minCoverage: 0.42 },
      perm: { label: '法式大波浪', targetAmp: 0.78, targetFreq: 2.35 },
    },
    startLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.72 : 0.94),
    targetLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.72 : 0.94),
    contourFn: () => false,
  },
  {
    id: 'amara-wool',
    name: 'Amara Diallo',
    title: '女 · 左岸秀场超模',
    modelId: 'female_amara',
    sculpt: [1.0, 1.0, 1.0],
    styleName: '洗护 + 焦糖暖茶全染 + 复古羊毛卷',
    quote: '“下周要拍封面大片！请帮我洗净发丝、染成温暖高级的【焦糖暖茶】，再用 16mm 热棒全头烫出蓬松弹力的复古羊毛卷！”',
    tips: '流程：①洗护(起泡→花洒冲净) → ③染发(焦糖暖茶) → ④热烫(16mm复古羊毛卷)',
    hairPalette: 'Espresso Noir',
    skinTone: 'natural',
    baseFee: 168,
    defaultCombX: 0.0,
    defaultCombZ: 0.06,
    startCurlAmp: 0.18,
    startCurlFreq: 2.4,
    defaultStage: 'wash',
    defaultTool: 'shampoo',
    defaultDyeId: 'caramel',
    goals: {
      wash: true,
      cut: false,
      dye: { id: 'caramel', name: '焦糖暖茶', hex: '#a86939', minCoverage: 0.55 },
      perm: { label: '复古羊毛卷', targetAmp: 0.98, targetFreq: 5.4 },
    },
    startLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.68 : 0.88),
    targetLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.68 : 0.88),
    contourFn: () => false,
  },
  {
    id: 'linmei-bob',
    name: 'Lin Mei · 林梅',
    title: '女 · 旅法新锐建筑师',
    modelId: 'female_paris',
    sculpt: [0.97, 0.99, 0.98],
    styleName: '法式锁骨波波头 + 香槟铂金染 + 离子拉直',
    quote: '“帮我把毛躁的卷发洗净，用日式剪刀修剪到齐下巴的干练法式波波头，染上【香槟铂金】，再用直发夹拉出丝滑镜面光泽！”',
    tips: '流程：①洗护 → ②精剪(日式剪刀剪短两侧与后发) → ③染发(香槟铂金) → ④热烫(离子直发夹拉直)',
    hairPalette: 'Espresso Noir',
    skinTone: 'warmPeach',
    baseFee: 156,
    defaultCombX: 0.0,
    defaultCombZ: 0.0,
    startCurlAmp: 0.72,
    startCurlFreq: 3.6,
    defaultStage: 'cut',
    defaultTool: 'shears',
    defaultDyeId: 'champagne',
    goals: {
      wash: true,
      cut: true,
      dye: { id: 'champagne', name: '香槟铂金', hex: '#e6d3ad', minCoverage: 0.45 },
      perm: { label: '镜面离子直发', targetAmp: 0.04, targetFreq: 1.6 },
    },
    startLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.75 : 0.96),
    targetLengthFn: (s) => {
      if (s.zone === ZONES.FRINGE) return 0.48;
      return 0.50; // Crisp Parisian jawline bob!
    },
    contourFn: (s) => {
      if (s.zone === ZONES.LEFT_SIDE || s.zone === ZONES.RIGHT_SIDE || s.zone === ZONES.BACK_NAPE) {
        return Math.abs(s.pos.y - 0.36) < 0.03;
      }
      return false;
    },
  },
  {
    id: 'leo-fade',
    name: 'Léo Laurent',
    title: '男 · 巴黎工业设计师',
    modelId: 'male_classic',
    sculpt: [1.0, 1.0, 1.0],
    styleName: '经典法式低渐变 + 雾霾冰蓝顶区挑染',
    quote: '“两侧与后颈帮我推一个丝滑的 #0→#2 低渐变，头顶保留纹理并用【雾霾冰蓝】做潮流挑染，胡须修短干净！”',
    tips: '流程：①洗护 → ②精剪(#2→#1→#0 两侧渐变 + 修胡) → ③染发(选雾霾冰蓝刷顶区)',
    hairPalette: 'Parisian Chestnut',
    skinTone: 'natural',
    baseFee: 118,
    defaultCombX: 0.25,
    defaultCombZ: 0.12,
    startCurlAmp: 0.06,
    startCurlFreq: 2.2,
    defaultStage: 'cut',
    defaultTool: 'clipper',
    defaultDyeId: 'glacier',
    goals: {
      wash: true,
      cut: true,
      dye: { id: 'glacier', name: '雾霾冰蓝', hex: '#5486a8', minCoverage: 0.28 },
      perm: null,
    },
    startLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.58;
      if (s.zone === ZONES.SIDEBURNS) return 0.65;
      if (s.zone === ZONES.CROWN || s.zone === ZONES.FRINGE) return 0.90;
      return 0.76;
    },
    targetLengthFn: (s) => {
      if (s.zone === ZONES.CROWN) return 0.70;
      if (s.zone === ZONES.FRINGE) return 0.74;
      if (s.zone === ZONES.BEARD) return 0.12;
      if (s.zone === ZONES.SIDEBURNS) return 0.06;
      // Smooth authentic vertical Skin Fade on normalized CC0 male head (y from 0.24 to 0.64)
      const t = Math.max(0, Math.min(1, (s.pos.y - 0.24) / 0.38));
      return t * 0.42;
    },
    contourFn: (s) => {
      if (s.zone === ZONES.LEFT_SIDE || s.zone === ZONES.RIGHT_SIDE || s.zone === ZONES.BACK_NAPE) {
        return Math.abs(s.pos.y - 0.38) < 0.025 || Math.abs(s.pos.y - 0.56) < 0.025;
      }
      return false;
    },
  },
  {
    id: 'elena-wine',
    name: 'Elena Rossi',
    title: '女 · 巴黎歌剧院大提琴手',
    modelId: 'female_paris',
    sculpt: [1.02, 1.01, 1.00],
    styleName: '树莓酒红奢华全染 + 歌剧波浪长卷',
    quote: '“今晚要在加尼叶歌剧院登台独奏！请为我全头染上深邃迷人的【树莓酒红】，再烫出柔亮优雅的大波浪！”',
    tips: '流程：①洗护 → ③染发(选树莓酒红可一键全头染或手刷) → ④热烫(32mm法式大波浪)',
    hairPalette: 'Honey Blonde',
    skinTone: 'mediterranean',
    baseFee: 185,
    defaultCombX: -0.10,
    defaultCombZ: 0.04,
    startCurlAmp: 0.08,
    startCurlFreq: 2.0,
    defaultStage: 'dye',
    defaultTool: 'dye_brush',
    defaultDyeId: 'burgundy',
    goals: {
      wash: true,
      cut: false,
      dye: { id: 'burgundy', name: '树莓酒红', hex: '#7a192e', minCoverage: 0.65 },
      perm: { label: '法式大波浪', targetAmp: 0.80, targetFreq: 2.35 },
    },
    startLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.65 : 0.98),
    targetLengthFn: (s) => (s.zone === ZONES.FRINGE ? 0.65 : 0.98),
    contourFn: () => false,
  },
  {
    id: 'marcus-shave',
    name: 'Marcus Vance',
    title: '男 · 爵士萨克斯乐手',
    modelId: 'male_classic',
    sculpt: [1.03, 1.00, 1.02],
    styleName: '极简硬汉 #1 寸头 + 热泡镀铬剃刀净面',
    quote: '“全头推成干净利落的 #1 号 3mm 寸头，脸上的大胡子请涂满热剃须泡，用镀铬安全剃刀刮得干干净净！”',
    tips: '流程：②精剪(#1 卡尺推遍全头 → 热剃须泡涂满胡须 → 安全剃刀顺滑净面)',
    hairPalette: 'Espresso Noir',
    skinTone: 'richBronze',
    baseFee: 98,
    defaultCombX: 0.0,
    defaultCombZ: 0.0,
    startCurlAmp: 0.05,
    startCurlFreq: 2.0,
    defaultStage: 'cut',
    defaultTool: 'clipper',
    defaultDyeId: 'espresso',
    goals: {
      wash: false,
      cut: true,
      dye: null,
      perm: null,
    },
    startLengthFn: (s) => (s.zone === ZONES.BEARD ? 0.88 : 0.88),
    targetLengthFn: (s) => {
      if (s.zone === ZONES.BEARD || s.zone === ZONES.SIDEBURNS) return 0.0;
      if (s.zone === ZONES.BACK_NAPE && s.pos.y < -0.10) return 0.0;
      return 0.12;
    },
    contourFn: (s) => {
      if (s.zone === ZONES.BEARD) return Math.abs(s.pos.y + 0.12) < 0.025;
      return false;
    },
  },
];

export const FREE_STUDIO_CLIENT = {
  id: 'free-studio',
  name: '自由美发创作台 · Studio Libre',
  title: '女模 / 超模 / 男模随心切换',
  modelId: 'female_paris',
  sculpt: [1.0, 1.0, 1.0],
  styleName: '洗 · 剪 · 染 · 烫全套自由创作',
  quote: '“无评分约束！可随时切换不同男女真人模特、12 款沙龙染膏与洗剪染烫全套器具，按 [R] 一键焕发浓密长发。”',
  tips: '空白处拖拽 360°+上下俯仰视角 · 右侧滑杆调视角高低 · 双指缩放/升降(手机)',
  hairPalette: 'Parisian Chestnut',
  skinTone: 'natural',
  baseFee: 0,
  defaultCombX: 0.0,
  defaultCombZ: 0.02,
  startCurlAmp: 0.12,
  startCurlFreq: 2.2,
  defaultStage: 'wash',
  defaultTool: 'shampoo',
  defaultDyeId: 'rose_gold',
  goals: { wash: false, cut: false, dye: null, perm: null },
  startLengthFn: (s) => (s.zone === ZONES.BEARD ? 0.65 : 0.94),
  targetLengthFn: (s) => (s.zone === ZONES.BEARD ? 0.65 : 0.94),
  contourFn: () => false,
};

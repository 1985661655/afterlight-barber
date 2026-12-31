import { ZONES } from '../hair/HairSimulation.js';

/**
 * 5 Signature Salon Career Clients + Free Studio Sandbox.
 * Every client defines anatomical starting hair, mathematical target cut blueprint
 * (for authentic Fade/Symmetry/Accuracy grading), and diegetic chalk contour guides!
 */
export const CAREER_CLIENTS = [
  {
    id: 'leo-fade',
    name: 'Léo Laurent',
    title: '巴黎左岸建筑师',
    styleName: '经典法式低渐变 · Low Skin Fade',
    quote: '“两侧与后颈帮我做一个丝滑的 #0→#2 低渐变，头顶保留自然纹理，胡茬修短利落就行。”',
    tips: '推荐流程：#2 推两侧上沿 → #1 过渡中段 → #0 推清耳周 → 剪刀微调顶区',
    hairPalette: 'Parisian Chestnut',
    skinTone: 'fair',
    baseFee: 68,
    defaultCombX: 0.25,
    defaultCombZ: 0.12,
    startLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.56;
      if (s.zone === ZONES.SIDEBURNS) return 0.65;
      if (s.zone === ZONES.CROWN || s.zone === ZONES.FRINGE) return 0.88;
      return 0.72;
    },
    targetLengthFn: (s) => {
      if (s.zone === ZONES.CROWN) return 0.66;
      if (s.zone === ZONES.FRINGE) return 0.72;
      if (s.zone === ZONES.BEARD) return 0.14;
      if (s.zone === ZONES.SIDEBURNS) return 0.08;
      // Smooth authentic vertical Skin Fade from y = 1.65 (0mm skin) to y = 2.85 (10mm #3 blend)!
      const t = Math.max(0, Math.min(1, (s.pos.y - 1.65) / 1.18));
      return t * 0.42;
    },
    contourFn: (s) => {
      // Draw subtle chalk fade guide lines at y ≈ 2.05 (mid fade) and y ≈ 2.65 (weight line)
      if (s.zone === ZONES.LEFT_SIDE || s.zone === ZONES.RIGHT_SIDE || s.zone === ZONES.BACK_NAPE) {
        return Math.abs(s.pos.y - 2.05) < 0.08 || Math.abs(s.pos.y - 2.65) < 0.08;
      }
      return false;
    },
  },
  {
    id: 'marcus-buzz',
    name: 'Marcus Vance',
    title: '爵士萨克斯乐手',
    styleName: '极简硬汉寸头 · Buzz & Wet Shave',
    quote: '“全头推成干净利落的 #1 号 3mm 寸头，脸上的大胡子请涂满热剃须泡，用直刃剃刀刮得干干净净！”',
    tips: '推荐流程：#1 卡尺推遍全头 → 獾毛刷涂满胡须区泡沫 → 直刃剃刀顺滑净面',
    hairPalette: 'Espresso Noir',
    skinTone: 'richBronze',
    baseFee: 75,
    defaultCombX: 0.0,
    defaultCombZ: 0.0,
    startLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.85;
      return 0.86;
    },
    targetLengthFn: (s) => {
      if (s.zone === ZONES.BEARD || s.zone === ZONES.SIDEBURNS) return 0.0;
      if (s.zone === ZONES.BACK_NAPE && s.pos.y < 1.25) return 0.0;
      return 0.14; // Uniform crisp #1 guard (3mm)
    },
    contourFn: (s) => {
      if (s.zone === ZONES.BACK_NAPE) return Math.abs(s.pos.y - 1.25) < 0.08;
      if (s.zone === ZONES.BEARD) return Math.abs(s.pos.y - 0.15) < 0.07;
      return false;
    },
  },
  {
    id: 'sora-pomp',
    name: 'Sora Takahashi',
    title: '先锋摄影师',
    styleName: '复古庞巴度背梳 · Classic Pompadour',
    quote: '“顶区和刘海千万别剪太短，喷湿后帮我向后梳出蓬松线条；两侧收紧 #1 渐变，后颈修净！”',
    tips: '推荐流程：水雾喷壶打湿顶区 → 梳子向后定型 → #1/#2 修剪两侧与后颈',
    hairPalette: 'Espresso Noir',
    skinTone: 'mediterranean',
    baseFee: 88,
    defaultCombX: 0.0,
    defaultCombZ: -0.1,
    startLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.0;
      if (s.zone === ZONES.CROWN || s.zone === ZONES.FRINGE) return 0.96;
      return 0.78;
    },
    targetLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.0;
      if (s.zone === ZONES.FRINGE) return 0.88;
      if (s.zone === ZONES.CROWN) return 0.82;
      if (s.zone === ZONES.SIDEBURNS) return 0.10;
      const t = Math.max(0, Math.min(1, (s.pos.y - 1.45) / 1.35));
      return t * 0.30;
    },
    contourFn: (s) => {
      if (s.zone === ZONES.LEFT_SIDE || s.zone === ZONES.RIGHT_SIDE) {
        return Math.abs(s.pos.y - 2.68) < 0.08;
      }
      return false;
    },
  },
  {
    id: 'viktor-mohawk',
    name: 'Viktor Krov',
    title: '地下电音制作人',
    styleName: '先锋雕琢莫西干 · Artisan Mohawk',
    quote: '“来点疯狂的！左右两侧贴皮剃光，中间留一条笔直凌厉的莫西干脊线，下巴留一撮精致山羊胡！”',
    tips: '推荐流程：开 [H] 粉笔标线 → #0 与剃刀剃净两侧和脸颊 → 保留中央脊线与下巴山羊胡',
    hairPalette: 'Auburn Copper',
    skinTone: 'fair',
    baseFee: 96,
    defaultCombX: 0.0,
    defaultCombZ: 0.45,
    startLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.78;
      return 0.92;
    },
    targetLengthFn: (s) => {
      const ax = Math.abs(s.pos.x + 0.08);
      if (s.zone === ZONES.BEARD) {
        // Keep central sculpted chin goatee, shave cheeks completely clean!
        return ax < 0.56 ? 0.42 : 0.0;
      }
      if (s.zone === ZONES.SIDEBURNS) return 0.0;
      // Bold central mohawk ridge from fringe over crown down to back!
      return ax < 0.58 ? 0.85 : 0.0;
    },
    contourFn: (s) => {
      const ax = Math.abs(s.pos.x + 0.08);
      return Math.abs(ax - 0.58) < 0.08;
    },
  },
  {
    id: 'henri-gentleman',
    name: 'Henri Moreau',
    title: '塞纳河畔画廊主',
    styleName: '左岸绅士奢华修面 · Executive & Shave',
    quote: '“我的一头银发只需剪刀轻柔修剪出绅士弧度，重点是给我一次老巴黎式的热泡直刃全套修面。”',
    tips: '推荐流程：#3 轻推耳后 → 剪刀修整顶区 → 涂满剃须泡并用直刃剃刀享受丝滑刮胡',
    hairPalette: 'Salt & Pepper',
    skinTone: 'warmOlive',
    baseFee: 110,
    defaultCombX: 0.45,
    defaultCombZ: 0.05,
    startLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.90;
      return 0.84;
    },
    targetLengthFn: (s) => {
      if (s.zone === ZONES.BEARD) return 0.0;
      if (s.zone === ZONES.SIDEBURNS) return 0.16;
      if (s.zone === ZONES.CROWN || s.zone === ZONES.FRINGE) return 0.56;
      return 0.36;
    },
    contourFn: (s) => {
      if (s.zone === ZONES.BEARD) return Math.abs(s.pos.y - 0.25) < 0.08;
      return false;
    },
  },
];

export const FREE_STUDIO_CLIENT = {
  id: 'free-studio',
  name: '自由创作模特 · Modèle Libre',
  title: '大师实验沙龙',
  styleName: '随心造型 · Unlimited Studio',
  quote: '“这里没有评分约束，你可以自由切换发色、肤色与 6 件经典理发器具，随时按 [R] 一键焕发浓密长发。”',
  tips: '左键操作工具 · 右键旋转理发椅 · 滚轮缩放 · [G] 开关全局光照反弹 · [M] 对镜检视',
  hairPalette: 'Honey Blonde',
  skinTone: 'fair',
  baseFee: 0,
  defaultCombX: 0.18,
  defaultCombZ: 0.1,
  startLengthFn: (s) => (s.zone === ZONES.BEARD ? 0.82 : 0.94),
  targetLengthFn: (s) => (s.zone === ZONES.BEARD ? 0.25 : 0.55),
  contourFn: () => false,
};

# 华城美发屋 · Atelier Lumière (Afterlight 3D Hair Salon)

A photorealistic 3D Parisian full-service hair salon game (**洗 · 剪 · 染 · 烫**) powered by **Three.js (WebGL 2)**, a custom **multi-threaded C++ Monte Carlo 4-Bounce Global Illumination Baker**, **real-time planar Baroque mirror reflections**, **3 distinct open-eyed Female & Male CC0 human models**, **18,000+ GPU-instanced 7-segment dynamic hair strands**, **13 realistic salon tools**, and **full mobile touchscreen gesture optimization**.

---

## Core Visual & Technical Architecture

1. **C++ 4-Bounce Monte Carlo Path-Traced Global Illumination (`tools/bake_gi.cpp`)**
   - Multi-threaded OpenMP C++ path tracer (`g++ -O3 -fopenmp`) traces golden-hour sunlight streaming through Parisian arched windows and bouncing up to 4 times across herringbone oak floorboards, deep emerald/ivory glazed tiles, and veined Carrara marble.
   - Bakes separate HDR RGBM Direct & Multi-Bounce Indirect Lightmaps (`public/lightmaps/gi_bundle.bin`) plus a 320-probe 3D 6-direction Ambient-Cube Irradiance Grid.
   - **Press `G` live at any time** to toggle multi-bounce indirect GI on/off.

2. **Full Parisian Salon Architecture & True 3D Exterior Street (`src/scene/BarbershopScene.js`)**
   - Features real **French glass-paneled entrance doors** (`OUVERT · 华城美发屋`), sculpted vintage leather salon chair on hydraulic chrome pedestal, rolling stainless tool trolley, waiting lounge tufted sofa, glass retail display vitrine, marble washbasin with chrome faucet, coat rack, and real-time planar mirror (`THREE.Reflector`).
   - Outside the arched storefront windows sits a **true 3D Parisian Haussmann boulevard** (cobblestone roadway, granite curbs, 3 multi-story Haussmann apartment buildings with balconies, wrought-iron street lamp, sidewalk café bistro table & chairs, swaying trees, and golden-hour sky dome) with true 3D parallax and perspective.

3. **3 Open-Eyed Female & Male 3D Models + 18,000-Strand 4-Stage GPU Hair Physics (`src/hair/`)**
   - Distinct realistic **open-eyed female & male CC0 3D models** (`female_paris.glb`, `female_amara.glb`, `male_classic.glb`) with organic eye-blink animation, glossy eye reflections, golden-hour subsurface scattering, and `three-mesh-bvh` accelerated raycasting.
   - **18,000 GPU-instanced 7-segment ribbon strands** (13,000 adaptive on mobile) with GPU head-ellipsoid collision drape pushout (so long female hair cascades cleanly around cheeks & shoulders), Kajiya-Kay dual-shifted anisotropic highlights, live per-strand 3D hair dye (`aDye`), live per-strand 3D helical curl/wave geometry (`aCurl`), strictly localized combing, spatially attenuated hairdryer airstream, and 100% Apple Silicon Metal NaN-safe GLSL shaders + `SanitizeHDRShader` bloom firewall.

---

## Full-Service 4-Stage Salon Gameplay (洗 · 剪 · 染 · 烫)

- **① 洗护 (Wash & Care)**: Aesop-style Salon Shampoo (billowing lather + rising iridescent 3D soap bubbles) · Chrome Handheld Shower Sprayer (sparkling water streams rinsing away foam & grease) · Matte-Black Pro Ionic Hairdryer (localized airstream).
- **② 精剪 (Precision Cut & Shave)**: BabylissPRO GoldFX Cordless Clipper (`#0`–`#5` color-coded snap guards with 19 oscillating teeth) · Japanese Steel Shears · Knurled Chrome Safety Razor · Walnut Badger Shaving Lather · Apothecary Amber Water Mister. Falling 3D hair clippings inherit each cut strand's live dyed color.
- **③ 染发 (Artisan Hair Dye)**: Live per-strand 3D pigment brush with **12 luxury salon colors** (`玫瑰雾粉`, `香槟铂金`, `树莓酒红`, `焦糖暖茶`, `落日橘铜`, `雾霾冰蓝`, `极光魅紫`, `森系青木`, `冷调挂耳银`, `黑茶冷棕`, `樱花蜜桃`, `漂洗还原`) + 1-tap **巴黎渐层挑染 (Ombré)** & **一键全头染**.
- **④ 热烫造型 (Thermal Perm & Styling)**: 32mm Rose-Gold Big-Wave Curling Iron (`185°C` OLED) · 16mm Champagne-Gold Tight Wool-Curl Perm Wand (`200°C` OLED) · Ionic Titanium Clamping Flat Iron (all emitting rising thermal steam wisps) · Strictly localized Walnut Paddle Hairbrush.
- **6 Diverse Female & Male Career Clients** (Chloé Moreau, Amara Diallo, Lin Mei, Léo Laurent, Elena Rossi, Marcus Vance) + **Free Studio Sandbox** with live 3-model switching & Polaroid reveal (`Space`).

---

## Desktop & Mobile Controls

| Input | Action |
|---|---|
| **Left Click / 1-Finger Drag on Hair** | Apply active Wash / Cut / Dye / Perm tool |
| **Left Drag on Background / Right Drag** | Full 360° horizontal + vertical pitch (`-0.65` to `+1.35`) 3D orbit |
| **Right Slider / `W` `S` / 2-Finger Vertical Drag** | Move camera height vertically up & down |
| **Scroll Wheel / 2-Finger Pinch** | Smooth macro zoom |
| `Q` / `E` | Spin the hydraulic barber chair |
| `1` – `5` / `[` `]` | Select tools in active stage / step Clipper guards (`#0`–`#5`) |
| `G` / `H` / `L` / `M` | Toggle Multi-Bounce GI / Chalk Guide / Inspection Lamp / Mirror View |
| `Z` / `R` / `Space` | Undo / Regrow (Free Studio) / Ring Bell & Polaroid Reveal |

---

## Quick Start

```bash
bun install
npm run build
npm start
```

---

## Open-Source Reuse & Credits

- **High-Detail CC0 3D Human Heads, Salon Tools, Furniture & Parisian Exterior GLBs**: Sourced from [`mintdotgg/free-3d-models`](https://github.com/mintdotgg/free-3d-models) under **CC0 1.0 Universal (Public Domain)**.
- **Calibrated Hair Color Palettes**: Adapted from [`creategamecharacters/threejs-hair-shader`](https://github.com/creategamecharacters/threejs-hair-shader) (**MIT License**).
- **Anisotropic Hair Specular Shading Reference**: Inspired by [`AEspinosaDev/Three-Hair`](https://github.com/AEspinosaDev/Three-Hair) (**MIT License**).
- **Core Libraries**: [Three.js](https://threejs.org/), [`three-mesh-bvh`](https://github.com/gkjohnson/three-mesh-bvh), [Vite](https://vite.dev/), [Express](https://expressjs.com/) (**MIT**).

# Atelier Lumière · 光影理发沙龙 (Afterlight Barber)

A photorealistic 3D browser barbershop and hair-sculpting game inspired by **Afterlight · Piscine des Ormes**, built with **Three.js (WebGL 2)**, a custom **multi-threaded C++ Monte Carlo 4-Bounce Global Illumination Baker**, **real-time planar mirror reflections**, **16,500+ GPU-instanced dynamic hair & beard strands**, and a **procedural spatial Web Audio ASMR engine**.

---

## Core Visual & Technical Architecture (Afterlight-Grade Rendering)

1. **C++ 4-Bounce Monte Carlo Path-Traced Global Illumination (`tools/bake_gi.cpp`)**
   - Multi-threaded OpenMP C++ path tracer (`g++ -O3 -fopenmp`) traces golden-hour sunlight streaming through tall Parisian arched storefront windows and bouncing up to 4 times across herringbone oak floorboards, deep emerald/ivory glazed ceramic tiles, and veined Carrara marble.
   - Bakes **separate HDR RGBM Direct & Multi-Bounce Indirect Lightmaps** for all 7 architectural surfaces (`public/lightmaps/gi_bundle.bin`) plus a **320-probe 3D 6-direction Ambient-Cube Irradiance Grid** for dynamic objects (the client's head, 16.5K hair strands, barber tools, and chair).
   - **Press `G` live at any time** to toggle multi-bounce indirect GI on/off and observe true oak & emerald color bleeding into shaded recesses.

2. **Flat-Diffuse PBR Textures + Custom GLSL Glazed Ceramic & Oak Shaders (`src/engine/AfterlightShaders.js`)**
   - Uses flat uniform-lit diffuse albedo textures with zero baked highlights; custom GLSL shaders compute beveled running-bond subway tiles, recessed lime mortar grout, per-tile kiln-fired micro-tilt normals, grazing-angle Fresnel window reflections, and wet-sink roughness variations.
   - **Real-Time Planar Baroque Wall Mirror** (`THREE.Reflector`) lets you inspect the client's face, hairline, and your moving clippers live from behind the chair.
   - **HDR Post-Processing (`src/engine/AfterlightComposer.js`)**: Half-float MSAA HDR render target, selective golden-hour `UnrealBloomPass`, Narkowicz ACES Filmic tone mapping, and toggleable Afterlight optical bodycam distortion, micro-chromatic aberration, film grain, and native resolution scaling.

3. **Laser-Scanned 3D Head & 16,500+ Dynamic Curved Hair Strands (`src/hair/`)**
   - Built on the laser-scanned `LeePerrySmith.glb` head mesh with `three-mesh-bvh` accelerated raycasting (`< 0.02ms`), custom golden-hour Subsurface Scattering (SSS) wrap lighting, and a live 256×256 RGBA skin overlay canvas for frothy shaving foam, buzz-cut stubble shadow, dry-razor redness, and toggleable barber chalk guide lines (`H`).
   - **16,500+ GPU-Instanced Curved Strands** with Kajiya-Kay / Scheuermann dual-shifted anisotropic specular highlights, calibrated root-to-tip melanin palettes, wetness darkening & clumping, interactive comb/wind spring-damper physics, and **2,400 physical 3D cut hair clippings** that burst off the blades, slide down the barber cape, and accumulate on the oak floor.

---

## World-Class Barber Gameplay & Game Feel

- **6 Animated Tactile Tools**:
  - `1` **Vintage Electric Clipper** with **6 color-coded Snap-On Guard Combs** (`#0` 0mm Skin through `#5` 24mm, switchable via `[` / `]`) that physically enforce fade millimeter limits!
  - `2` **Japanese Damascus Shears** with snapping animated blades for layered thinning and crown texturizing.
  - `3` **Folding Straight Razor** for crisp `0.0mm` skin shaves and hairline edge-ups — glides effortlessly through warm shaving foam with glistening clear trails, and warns with tactile tremor if scraped aggressively on dry skin.
  - `4` **Badger Shaving Brush** to paint thick warm creamy lather onto beard, sideburns, and nape.
  - `5` **Amber Glass Water Mister** spraying golden-lit sparkling droplets that dampen and weigh down stray cowlicks.
  - `6` **Tortoiseshell Comb & Vintage Blow-Dryer** to sculpt comb flow direction (pompadours, side parts, mohawks) and dry/clean loose foam.
- **Career Mode (5 Signature Parisian Clients)** & **Free Studio Sandbox**: Live multi-axis craft evaluation (Accuracy, Fade Smoothness, Bilateral Symmetry, Cleanliness/Skin Safety) + **Mirror Reveal & Downloadable Polaroid Snapshot** (`Space`).
- **Procedural Spatial Web Audio ASMR (`src/audio/BarberAudio.js`)**: Zero external audio files — synthesized ceramic-tiled salon convolution reverb + load-reactive clipper motor pitch drop & fibrous hair-shearing crackle proportional to hairs cut per frame!

---

## Quick Start

```bash
# Install dependencies (bun or npm)
bun install

# Optional: Re-bake C++ 4-Bounce Path-Traced GI Lightmaps & 3D Probes
npm run bake-gi

# Run local development server
npm run dev

# Build & run production server on http://localhost:8080
npm run build
npm start
```

---

## Controls

| Input | Action |
|---|---|
| **Left Click + Drag** | Apply active barber tool on scalp / beard |
| **Right Click + Drag** (or `A` / `D`) | Orbit camera smoothly around the chair |
| `Q` / `E` | Spin the hydraulic Belmont barber chair |
| **Scroll Wheel** (or `W` / `S`) | Smooth macro zoom |
| `1` – `6` | Switch between Clipper, Shears, Straight Razor, Shaving Brush, Water Mister, Comb & Dryer |
| `[` / `]` | Step Clipper Guard Comb (`#0` 0mm – `#5` 24mm) |
| `G` | Toggle C++ Path-Traced Multi-Bounce Global Illumination (ON / OFF) |
| `H` | Toggle Diegetic Barber Chalk Guide & Excess Tip Highlight |
| `L` | Toggle Real-Time Dynamic Inspection Lamp & 1-Bounce Fill |
| `M` | Switch to Live Baroque Wall Mirror Check View |
| `Z` | Undo last haircut stroke |
| `R` | Instant Hair Regrowth Tonic (Free Studio Mode) |
| `Space` | Ring Brass Service Bell · Finish & Polaroid Reveal |
| `Esc` | Open Afterlight Graphics & Optics Inspector |

---

## Open-Source Reuse & Credits

- **3D Laser-Scanned Human Head (`LeePerrySmith.glb` & skin maps)**: *Infinite, 3D Head Scan* by **Lee Perry-Smith** (www.triplegangers.com / www.ir-ltd.net), distributed via `mrdoob/three.js` under **Creative Commons Attribution 3.0 Unported (CC-BY 3.0)**.
- **Calibrated Hair & Beard Color Palettes**: Adapted from [`creategamecharacters/threejs-hair-shader`](https://github.com/creategamecharacters/threejs-hair-shader) by Sander Mørch-Jensen (**MIT License**).
- **Anisotropic Dual-Shifted Hair Specular Shading Reference**: Inspired by Scheuermann / Kajiya-Kay strand shading in [`AEspinosaDev/Three-Hair`](https://github.com/AEspinosaDev/Three-Hair) (**MIT License**).
- **Core Libraries**: [Three.js](https://threejs.org/) (**MIT**), [`three-mesh-bvh`](https://github.com/gkjohnson/three-mesh-bvh) (**MIT**), [Vite](https://vite.dev/) (**MIT**), [Express](https://expressjs.com/) (**MIT**).

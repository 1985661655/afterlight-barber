// Atelier Afterlight — Multi-Bounce CPU Monte Carlo Path Tracer & Irradiance Probe Baker
// Inspired by Afterlight · Piscine des Ormes: pre-computes direct sun/sky and 4-bounce
// indirect global illumination separately so bounced GI can be toggled live (G key),
// plus a 3D L1 Spherical Harmonics light probe grid for dynamic objects (head, hair, tools).

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
#include <omp.h>

static constexpr float PI = 3.14159265358979323846f;
static constexpr float INV_PI = 1.0f / PI;

struct Vec3 {
    float x, y, z;
    Vec3() : x(0), y(0), z(0) {}
    Vec3(float v) : x(v), y(v), z(v) {}
    Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}
    Vec3 operator+(const Vec3& b) const { return {x + b.x, y + b.y, z + b.z}; }
    Vec3 operator-(const Vec3& b) const { return {x - b.x, y - b.y, z - b.z}; }
    Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    Vec3 operator*(const Vec3& b) const { return {x * b.x, y * b.y, z * b.z}; }
    Vec3 operator/(float s) const { return {x / s, y / s, z / s}; }
    Vec3& operator+=(const Vec3& b) { x += b.x; y += b.y; z += b.z; return *this; }
};

inline float dot(const Vec3& a, const Vec3& b) { return a.x*b.x + a.y*b.y + a.z*b.z; }
inline Vec3 cross(const Vec3& a, const Vec3& b) {
    return {a.y*b.z - a.z*b.y, a.z*b.x - a.x*b.z, a.x*b.y - a.y*b.x};
}
inline float length(const Vec3& v) { return std::sqrt(dot(v, v)); }
inline Vec3 normalize(const Vec3& v) {
    float l = length(v);
    return l > 1e-7f ? v / l : Vec3(0, 1, 0);
}
inline float clampf(float v, float lo, float hi) { return std::max(lo, std::min(hi, v)); }

// Fast PCG-like hash RNG per thread
struct RNG {
    uint32_t state;
    explicit RNG(uint32_t seed) : state(seed ? seed : 1u) {}
    inline uint32_t nextU32() {
        uint32_t x = state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        state = x;
        return x;
    }
    inline float next() {
        return (nextU32() & 0x00FFFFFFu) * (1.0f / 16777216.0f);
    }
};

struct Ray {
    Vec3 o, d;
};

struct Box {
    Vec3 bmin, bmax;
    Vec3 albedo;
    Vec3 emission;
};

struct Quad {
    Vec3 origin; // corner (u=0, v=0)
    Vec3 uAxis;  // full width vector
    Vec3 vAxis;  // full height vector
    Vec3 normal;
    Vec3 albedo;
    int materialType; // 0=oak, 1=tilewall, 2=plaster, 3=marble, 4=leather/misc
};

// Room constants — MUST match src/scene/BarbershopScene.js exactly!
static constexpr float ROOM_MIN_X = -3.0f, ROOM_MAX_X = 3.0f;
static constexpr float ROOM_MIN_Y =  0.0f, ROOM_MAX_Y = 3.6f;
static constexpr float ROOM_MIN_Z = -2.6f, ROOM_MAX_Z = 3.2f;

// Two tall arched Parisian windows on Left Wall (X = -3.0)
static bool isInsideWindowOpening(float y, float z) {
    auto inArchWin = [&](float zCenter, float halfW, float yBot, float yArchSpring, float archR) {
        if (y < yBot) return false;
        float dz = std::abs(z - zCenter);
        if (dz > halfW) return false;
        // Central vertical mullion & transom bars cast authentic French window shadows!
        if (dz < 0.032f) return false; // center vertical mullion
        if (std::abs(y - 0.92f) < 0.025f || std::abs(y - 1.72f) < 0.025f || std::abs(y - 2.48f) < 0.032f) return false;
        if (y <= yArchSpring) return true;
        float dy = y - yArchSpring;
        return (dz*dz + dy*dy) <= (archR * archR);
    };
    return inArchWin(-0.85f, 0.72f, 0.25f, 2.52f, 0.72f) ||
           inArchWin( 1.25f, 0.72f, 0.25f, 2.52f, 0.72f);
}

// Albedo evaluation matching our Parisian Barbershop's emerald & ivory subway tiles + plaster
static Vec3 evalWallAlbedo(float x, float y, float z, int matType) {
    if (matType == 0) {
        // Warm golden herringbone oak floor (strong warm color-bleed bounce!)
        return Vec3(0.46f, 0.29f, 0.16f);
    }
    if (matType == 2) {
        // Warm Parisian lime plaster ceiling
        return Vec3(0.76f, 0.72f, 0.64f);
    }
    if (matType == 3) {
        // Carrara white marble counter
        return Vec3(0.84f, 0.82f, 0.78f);
    }
    // Wall with two-tone emerald & ivory subway tiles + upper plaster
    if (y < 1.15f) {
        // Deep emerald ceramic glaze dado — rich emerald bounce!
        return Vec3(0.06f, 0.24f, 0.15f);
    } else if (y < 2.20f) {
        // Warm ivory glazed ceramic subway tiles
        return Vec3(0.78f, 0.75f, 0.66f);
    } else if (y < 2.56f) {
        // Upper emerald frieze band
        return Vec3(0.06f, 0.24f, 0.15f);
    } else {
        // Upper aged Parisian cream plaster
        return Vec3(0.74f, 0.69f, 0.60f);
    }
}

struct HitInfo {
    float t;
    Vec3 pos;
    Vec3 normal;
    Vec3 albedo;
    Vec3 emission;
    bool hitSky;
};

struct Scene {
    std::vector<Box> boxes;
    // Golden hour late afternoon sun coming through the tall left arched windows (-X -> +X)
    Vec3 sunDir = normalize(Vec3(-0.76f, 0.43f, 0.48f));
    Vec3 sunRadiance = Vec3(8.5f, 5.4f, 2.7f);
    // Warm Parisian late-afternoon sky dome + Haussmann limestone bounce from across the street
    Vec3 skyZenith = Vec3(0.65f, 0.82f, 1.15f);
    Vec3 skyHorizon = Vec3(1.65f, 1.25f, 0.82f);

    // Twin vintage warm pendant bulbs above counter
    struct PointLamp { Vec3 pos; Vec3 power; float radius; };
    std::vector<PointLamp> lamps;

    Scene() {
        // Carrara Marble Counter along Z = -2.6 (depth 0.68m, height 0.86m)
        boxes.push_back({{-2.45f, 0.76f, -2.60f}, {2.45f, 0.88f, -1.92f}, {0.84f, 0.82f, 0.78f}, {0,0,0}});
        // Under-counter apron / support corbels & dark walnut cabinet wings
        boxes.push_back({{-2.38f, 0.00f, -2.60f}, {-1.42f, 0.76f, -2.02f}, {0.16f, 0.09f, 0.05f}, {0,0,0}});
        boxes.push_back({{ 1.42f, 0.00f, -2.60f}, { 2.38f, 0.76f, -2.02f}, {0.16f, 0.09f, 0.05f}, {0,0,0}});
        // Ornate gold mirror frame protrusion on front wall
        boxes.push_back({{-0.86f, 1.06f, -2.60f}, {0.86f, 2.66f, -2.52f}, {0.62f, 0.48f, 0.24f}, {0,0,0}});
        // Barber chair pedestal & oxblood leather body (casts natural floor AO under chair!)
        boxes.push_back({{-0.32f, 0.00f, -0.87f}, {0.32f, 0.48f, -0.23f}, {0.35f, 0.34f, 0.32f}, {0,0,0}});
        boxes.push_back({{-0.36f, 0.48f, -0.92f}, {0.36f, 0.96f, -0.18f}, {0.32f, 0.06f, 0.05f}, {0,0,0}});
        // Right-wall vintage walnut apothecary shelf & waiting bench
        boxes.push_back({{ 2.55f, 0.00f,  0.30f}, { 3.00f, 0.48f,  2.15f}, {0.28f, 0.14f, 0.08f}, {0,0,0}});
        boxes.push_back({{ 2.68f, 1.18f, -1.65f}, { 3.00f, 2.45f, -0.15f}, {0.22f, 0.13f, 0.07f}, {0,0,0}});
        // Window sills & deep Haussmann wall reveals (X from -3.38 to -3.00)
        boxes.push_back({{-3.42f, 0.00f, -2.60f}, {-3.00f, 0.25f,  3.20f}, {0.72f, 0.68f, 0.58f}, {0,0,0}});
        boxes.push_back({{-3.42f, 0.25f, -2.60f}, {-3.00f, 3.60f, -1.57f}, {0.72f, 0.68f, 0.58f}, {0,0,0}});
        boxes.push_back({{-3.42f, 0.25f, -0.13f}, {-3.00f, 3.60f,  0.53f}, {0.72f, 0.68f, 0.58f}, {0,0,0}});
        boxes.push_back({{-3.42f, 0.25f,  1.97f}, {-3.00f, 3.60f,  3.20f}, {0.72f, 0.68f, 0.58f}, {0,0,0}});

        // Twin vintage warm Edison pendant lamps
        lamps.push_back({{-1.05f, 2.68f, -1.55f}, {1.65f, 1.15f, 0.55f}, 0.14f});
        lamps.push_back({{ 1.05f, 2.68f, -1.55f}, {1.65f, 1.15f, 0.55f}, 0.14f});
        // Warm overhead salon chandelier center-back
        lamps.push_back({{ 0.00f, 3.05f,  0.55f}, {1.35f, 0.98f, 0.52f}, 0.18f});
    }

    Vec3 evalSky(const Vec3& d) const {
        float t = clampf(d.y * 0.5f + 0.5f, 0.0f, 1.0f);
        // Below horizon: sunlit Parisian Haussmann limestone facade across the street!
        if (d.y < 0.05f) {
            float streetFac = clampf((0.05f - d.y) * 5.0f, 0.0f, 1.0f);
            Vec3 haussmann(1.35f, 1.12f, 0.80f);
            Vec3 horiz = skyHorizon;
            return horiz * (1.0f - streetFac) + haussmann * streetFac;
        }
        Vec3 sky = skyHorizon * (1.0f - t) + skyZenith * t;
        // Soft warm sun halo around golden hour sun
        float sDot = std::max(0.0f, dot(d, sunDir));
        sky += Vec3(1.8f, 1.1f, 0.5f) * std::pow(sDot, 12.0f);
        return sky;
    }

    bool intersectBox(const Ray& r, const Box& b, float tMax, float& tOut, Vec3& nOut) const {
        float t0 = 1e-4f, t1 = tMax;
        int hitAxis = -1;
        float hitSign = 1.0f;

        for (int a = 0; a < 3; ++a) {
            float ro = (a == 0) ? r.o.x : (a == 1 ? r.o.y : r.o.z);
            float rd = (a == 0) ? r.d.x : (a == 1 ? r.d.y : r.d.z);
            float mn = (a == 0) ? b.bmin.x : (a == 1 ? b.bmin.y : b.bmin.z);
            float mx = (a == 0) ? b.bmax.x : (a == 1 ? b.bmax.y : b.bmax.z);
            if (std::abs(rd) < 1e-8f) {
                if (ro < mn || ro > mx) return false;
            } else {
                float inv = 1.0f / rd;
                float ta = (mn - ro) * inv;
                float tb = (mx - ro) * inv;
                float s = -1.0f;
                if (ta > tb) { std::swap(ta, tb); s = 1.0f; }
                if (ta > t0) { t0 = ta; hitAxis = a; hitSign = s; }
                if (tb < t1) t1 = tb;
                if (t0 > t1) return false;
            }
        }
        if (hitAxis < 0) return false;
        tOut = t0;
        nOut = Vec3(0, 0, 0);
        if (hitAxis == 0) nOut.x = hitSign;
        else if (hitAxis == 1) nOut.y = hitSign;
        else nOut.z = hitSign;
        return true;
    }

    bool intersect(const Ray& r, HitInfo& hi) const {
        float bestT = 1e9f;
        bool hit = false;
        hi.hitSky = false;
        hi.emission = Vec3(0, 0, 0);

        auto tryPlane = [&](float t, const Vec3& n, int matType, bool checkWin) {
            if (t <= 1e-4f || t >= bestT) return;
            Vec3 p = r.o + r.d * t;
            if (p.x < ROOM_MIN_X - 0.01f || p.x > ROOM_MAX_X + 0.01f) return;
            if (p.y < ROOM_MIN_Y - 0.01f || p.y > ROOM_MAX_Y + 0.01f) return;
            if (p.z < ROOM_MIN_Z - 0.01f || p.z > ROOM_MAX_Z + 0.01f) return;
            if (checkWin && isInsideWindowOpening(p.y, p.z)) return;
            bestT = t;
            hi.t = t;
            hi.pos = p;
            hi.normal = n;
            hi.albedo = evalWallAlbedo(p.x, p.y, p.z, matType);
            hit = true;
        };

        // Room interior planes
        if (r.d.y < -1e-6f) tryPlane((ROOM_MIN_Y - r.o.y) / r.d.y, {0, 1, 0}, 0, false); // floor
        if (r.d.y >  1e-6f) tryPlane((ROOM_MAX_Y - r.o.y) / r.d.y, {0,-1, 0}, 2, false); // ceiling
        if (r.d.z < -1e-6f) tryPlane((ROOM_MIN_Z - r.o.z) / r.d.z, {0, 0, 1}, 1, false); // front mirror wall
        if (r.d.z >  1e-6f) tryPlane((ROOM_MAX_Z - r.o.z) / r.d.z, {0, 0,-1}, 1, false); // back wall
        if (r.d.x >  1e-6f) tryPlane((ROOM_MAX_X - r.o.x) / r.d.x, {-1,0, 0}, 1, false); // right wall
        if (r.d.x < -1e-6f) tryPlane((ROOM_MIN_X - r.o.x) / r.d.x, {1, 0, 0}, 1, true);  // left window wall

        // Furniture & architectural boxes
        for (const auto& b : boxes) {
            float bt;
            Vec3 bn;
            if (intersectBox(r, b, bestT, bt, bn)) {
                bestT = bt;
                hi.t = bt;
                hi.pos = r.o + r.d * bt;
                hi.normal = bn;
                hi.albedo = b.albedo;
                hi.emission = b.emission;
                hit = true;
            }
        }

        // If ray escaped through left window opening into the outside street/sky
        if (!hit && r.d.x < -1e-5f) {
            float tOut = (ROOM_MIN_X - 0.5f - r.o.x) / r.d.x;
            if (tOut > 0) {
                hi.hitSky = true;
                return false;
            }
        }
        if (!hit) hi.hitSky = true;
        return hit;
    }

    // Shadow ray check: returns true if point p can see light at infinity in dir d
    bool visibleToSky(const Vec3& p, const Vec3& d) const {
        HitInfo tmp;
        Ray r{p, d};
        return !intersect(r, tmp);
    }

    // Shadow ray check to a point light
    bool visibleToPoint(const Vec3& p, const Vec3& target) const {
        Vec3 diff = target - p;
        float dist = length(diff);
        if (dist < 1e-4f) return true;
        Ray r{p, diff / dist};
        HitInfo tmp;
        if (!intersect(r, tmp)) return true;
        return tmp.t >= dist - 0.03f;
    }

    Vec3 sampleCosineHemisphere(const Vec3& n, RNG& rng) const {
        float u1 = rng.next();
        float u2 = rng.next();
        float r = std::sqrt(u1);
        float theta = 2.0f * PI * u2;
        float lx = r * std::cos(theta);
        float ly = r * std::sin(theta);
        float lz = std::sqrt(std::max(0.0f, 1.0f - u1));
        Vec3 up = (std::abs(n.y) < 0.99f) ? Vec3(0, 1, 0) : Vec3(1, 0, 0);
        Vec3 t = normalize(cross(up, n));
        Vec3 b = cross(n, t);
        return normalize(t * lx + b * ly + n * lz);
    }

    // Evaluate direct lighting (Sun with soft angular penumbra + warm interior lamps) at point p with normal n
    Vec3 evalDirectLights(const Vec3& p, const Vec3& n, RNG& rng) const {
        Vec3 res(0, 0, 0);
        // Jittered sun cone (~2.5 degrees angular radius for natural soft sunlit edges!)
        Vec3 sUp = Vec3(0, 1, 0);
        Vec3 sT = normalize(cross(sUp, sunDir));
        Vec3 sB = cross(sunDir, sT);
        float a = rng.next() * 2.0f * PI;
        float rad = std::sqrt(rng.next()) * 0.038f;
        Vec3 jitterSun = normalize(sunDir + sT * (std::cos(a) * rad) + sB * (std::sin(a) * rad));
        float ndl = dot(n, jitterSun);
        if (ndl > 0.0f && visibleToSky(p + n * 0.008f, jitterSun)) {
            res += sunRadiance * ndl;
        }
        // Twin vintage pendant lamps + ceiling chandelier
        for (const auto& lamp : lamps) {
            Vec3 toL = lamp.pos - p;
            float d2 = dot(toL, toL);
            float d = std::sqrt(d2);
            Vec3 ld = toL / d;
            float nl = dot(n, ld);
            if (nl > 0.0f && visibleToPoint(p + n * 0.008f, lamp.pos)) {
                float atten = 1.0f / (d2 + 0.35f);
                res += lamp.power * (nl * atten);
            }
        }
        return res;
    }

    // Trace one path starting at surface point (p, n), separating:
    //   outDirect   = direct sun + direct sky through windows + direct Edison pendant lamps
    //   outIndirect = bounces 1..4 of light bouncing off floor, walls, ceiling, counter!
    void traceSurfaceSample(const Vec3& p, const Vec3& n, RNG& rng, Vec3& outDirect, Vec3& outIndirect) const {
        // 1. Direct sun + lamps
        outDirect = evalDirectLights(p, n, rng);
        outIndirect = Vec3(0, 0, 0);

        // 2. First hemisphere ray: if it escapes to sky -> direct skylight;
        //    if it hits room geometry -> start multi-bounce indirect GI!
        Vec3 dir = sampleCosineHemisphere(n, rng);
        Ray ray{p + n * 0.008f, dir};
        HitInfo hi;
        if (!intersect(ray, hi)) {
            // Direct sky light entering through the arched windows!
            outDirect += evalSky(dir);
            return;
        }

        // Hit an interior surface -> accumulate multi-bounce indirect GI (4 bounces!)
        Vec3 throughput = hi.albedo; // cosine-weighted PDF cancels PI & cos(theta)!
        for (int bounce = 0; bounce < 4; ++bounce) {
            // Direct sun & lamp energy landing on this bounce point
            Vec3 bounceDirect = evalDirectLights(hi.pos, hi.normal, rng);
            outIndirect += throughput * bounceDirect;

            // Next bounce ray
            Vec3 nextDir = sampleCosineHemisphere(hi.normal, rng);
            Ray nextRay{hi.pos + hi.normal * 0.008f, nextDir};
            HitInfo nextHi;
            if (!intersect(nextRay, nextHi)) {
                // Sky light bouncing off this interior wall onto our original surface!
                outIndirect += throughput * evalSky(nextDir);
                break;
            }
            throughput = throughput * nextHi.albedo;
            hi = nextHi;
        }
    }
};

struct LightmapSpec {
    std::string name;
    int width, height;
    Vec3 origin, uAxis, vAxis, normal;
    bool skipWindows;
};

// Edge-preserving bilateral smooth pass to eliminate Monte Carlo fireflies cleanly
static void bilateralDenoise(std::vector<Vec3>& img, int w, int h, int passes = 2) {
    std::vector<Vec3> tmp(img.size());
    for (int pass = 0; pass < passes; ++pass) {
        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w; ++x) {
                Vec3 center = img[y * w + x];
                float cLum = center.x * 0.3f + center.y * 0.59f + center.z * 0.11f;
                Vec3 sum(0, 0, 0);
                float wSum = 0.0f;
                for (int dy = -2; dy <= 2; ++dy) {
                    int ny = std::max(0, std::min(h - 1, y + dy));
                    for (int dx = -2; dx <= 2; ++dx) {
                        int nx = std::max(0, std::min(w - 1, x + dx));
                        Vec3 v = img[ny * w + nx];
                        float vLum = v.x * 0.3f + v.y * 0.59f + v.z * 0.11f;
                        float d2 = float(dx*dx + dy*dy);
                        float lDiff = std::abs(vLum - cLum) / (cLum + 0.18f);
                        float wt = std::exp(-d2 * 0.35f) * std::exp(-lDiff * lDiff * 3.5f);
                        sum += v * wt;
                        wSum += wt;
                    }
                }
                tmp[y * w + x] = wSum > 1e-6f ? (sum / wSum) : center;
            }
        }
        img.swap(tmp);
    }
}

// Encode HDR linear RGB into RGBM (RGBA8) with max range = 8.0 for zero-banding WebGL DataTextures
static void encodeRGBM(const std::vector<Vec3>& hdr, std::vector<uint8_t>& outRGBA) {
    outRGBA.resize(hdr.size() * 4);
    constexpr float MAX_RANGE = 8.0f;
    for (size_t i = 0; i < hdr.size(); ++i) {
        Vec3 c = hdr[i];
        // Mild firefly clamp
        c.x = clampf(c.x, 0.0f, MAX_RANGE);
        c.y = clampf(c.y, 0.0f, MAX_RANGE);
        c.z = clampf(c.z, 0.0f, MAX_RANGE);
        Vec3 scaled = c / MAX_RANGE;
        float m = std::max({scaled.x, scaled.y, scaled.z, 1e-6f});
        m = std::ceil(m * 255.0f) / 255.0f;
        m = clampf(m, 1.0f / 255.0f, 1.0f);
        outRGBA[i * 4 + 0] = uint8_t(clampf(scaled.x / m * 255.0f + 0.5f, 0.0f, 255.0f));
        outRGBA[i * 4 + 1] = uint8_t(clampf(scaled.y / m * 255.0f + 0.5f, 0.0f, 255.0f));
        outRGBA[i * 4 + 2] = uint8_t(clampf(scaled.z / m * 255.0f + 0.5f, 0.0f, 255.0f));
        outRGBA[i * 4 + 3] = uint8_t(clampf(m * 255.0f + 0.5f, 1.0f, 255.0f));
    }
}

int main() {
    Scene scene;
    const int SPP_SURFACE = 192; // 192 samples/texel × 4 bounces + bilateral denoise = silky Afterlight GI!
    const int SPP_PROBE = 256;

    // 7 main architectural surfaces (UV: u in [0,1], v in [0,1] matching Three.js PlaneGeometry UVs!)
    // Note: In Three.js PlaneGeometry, UV (0,0) is bottom-left, UV (1,1) is top-right when facing +normal!
    std::vector<LightmapSpec> specs = {
        // Floor: PlaneGeometry(6.0, 5.8) rotated -PI/2 around X -> u: -X..+X, v: +Z..-Z (wait: check Three.js!)
        // In Three.js PlaneGeometry(W,H) rotated X by -PI/2: local (x, y, 0) -> world (x, 0, -y).
        // Local u=0..1 => x=-W/2..+W/2; local v=0..1 => y=-H/2..+H/2 => world z=+H/2..-H/2!
        {"floor", 128, 128,
            {ROOM_MIN_X, ROOM_MIN_Y, ROOM_MAX_Z},
            {ROOM_MAX_X - ROOM_MIN_X, 0, 0},
            {0, 0, -(ROOM_MAX_Z - ROOM_MIN_Z)},
            {0, 1, 0}, false},
        // Ceiling: PlaneGeometry(6.0, 5.8) rotated +PI/2 around X -> local (x,y,0) -> world (x, 3.6, +y)
        {"ceiling", 128, 128,
            {ROOM_MIN_X, ROOM_MAX_Y, ROOM_MIN_Z},
            {ROOM_MAX_X - ROOM_MIN_X, 0, 0},
            {0, 0, ROOM_MAX_Z - ROOM_MIN_Z},
            {0, -1, 0}, false},
        // Front wall (Z = -2.6, normal +Z): u: -X..+X, v: 0..3.6
        {"wall_front", 128, 96,
            {ROOM_MIN_X, ROOM_MIN_Y, ROOM_MIN_Z},
            {ROOM_MAX_X - ROOM_MIN_X, 0, 0},
            {0, ROOM_MAX_Y - ROOM_MIN_Y, 0},
            {0, 0, 1}, false},
        // Back wall (Z = +3.2, normal -Z, rotated Y by PI): u: +X..-X, v: 0..3.6
        {"wall_back", 128, 96,
            {ROOM_MAX_X, ROOM_MIN_Y, ROOM_MAX_Z},
            {-(ROOM_MAX_X - ROOM_MIN_X), 0, 0},
            {0, ROOM_MAX_Y - ROOM_MIN_Y, 0},
            {0, 0, -1}, false},
        // Right wall (X = +3.0, normal -X, rotated Y by -PI/2): local (x,y,0)->world(3.0, y, x) -> u: -Z..+Z
        {"wall_right", 128, 96,
            {ROOM_MAX_X, ROOM_MIN_Y, ROOM_MIN_Z},
            {0, 0, ROOM_MAX_Z - ROOM_MIN_Z},
            {0, ROOM_MAX_Y - ROOM_MIN_Y, 0},
            {-1, 0, 0}, false},
        // Left window wall (X = -3.0, normal +X, rotated Y by +PI/2): local (x,y,0)->world(-3.0, y, -x) -> u: +Z..-Z
        {"wall_left", 128, 96,
            {ROOM_MIN_X, ROOM_MIN_Y, ROOM_MAX_Z},
            {0, 0, -(ROOM_MAX_Z - ROOM_MIN_Z)},
            {0, ROOM_MAX_Y - ROOM_MIN_Y, 0},
            {1, 0, 0}, true},
        // Carrara Marble Counter Top (Y = 0.881, X in [-2.45, 2.45], Z in [-2.6, -1.92])
        {"counter_top", 128, 48,
            {-2.45f, 0.881f, -1.92f},
            {4.90f, 0, 0},
            {0, 0, -0.68f},
            {0, 1, 0}, false},
    };

    std::vector<uint8_t> binData;
    std::string manifest = "{\n  \"rgbmMaxRange\": 8.0,\n  \"lightmaps\": {\n";

    std::cout << "Atelier Afterlight GI Baker starting on " << omp_get_max_threads() << " CPU threads...\n";

    for (size_t sIdx = 0; sIdx < specs.size(); ++sIdx) {
        const auto& sp = specs[sIdx];
        int W = sp.width, H = sp.height;
        std::vector<Vec3> directImg(W * H), indirectImg(W * H);

        #pragma omp parallel for schedule(dynamic, 4)
        for (int y = 0; y < H; ++y) {
            for (int x = 0; x < W; ++x) {
                RNG rng(uint32_t((sIdx + 1) * 1000003u + y * 9173u + x * 3571u));
                Vec3 accDir(0, 0, 0), accInd(0, 0, 0);
                for (int s = 0; s < SPP_SURFACE; ++s) {
                    float u = (x + rng.next()) / float(W);
                    float v = (y + rng.next()) / float(H);
                    Vec3 p = sp.origin + sp.uAxis * u + sp.vAxis * v;
                    if (sp.skipWindows && isInsideWindowOpening(p.y, p.z)) {
                        accDir += Vec3(2.2f, 1.8f, 1.3f);
                        continue;
                    }
                    Vec3 d, ind;
                    scene.traceSurfaceSample(p, sp.normal, rng, d, ind);
                    accDir += d;
                    accInd += ind;
                }
                directImg[y * W + x] = accDir / float(SPP_SURFACE);
                indirectImg[y * W + x] = accInd / float(SPP_SURFACE);
            }
        }

        bilateralDenoise(directImg, W, H, 1);
        bilateralDenoise(indirectImg, W, H, 2);

        std::vector<uint8_t> dirEnc, indEnc;
        encodeRGBM(directImg, dirEnc);
        encodeRGBM(indirectImg, indEnc);

        size_t dirOffset = binData.size();
        binData.insert(binData.end(), dirEnc.begin(), dirEnc.end());
        size_t indOffset = binData.size();
        binData.insert(binData.end(), indEnc.begin(), indEnc.end());

        manifest += "    \"" + sp.name + "\": { \"width\": " + std::to_string(W) +
                    ", \"height\": " + std::to_string(H) +
                    ", \"directOffset\": " + std::to_string(dirOffset) +
                    ", \"indirectOffset\": " + std::to_string(indOffset) + " }";
        if (sIdx + 1 < specs.size()) manifest += ",";
        manifest += "\n";

        // Compute average indirect energy for verification
        Vec3 avgI(0,0,0), avgD(0,0,0);
        for (int i = 0; i < W*H; ++i) { avgD += directImg[i]; avgI += indirectImg[i]; }
        avgD = avgD / float(W*H); avgI = avgI / float(W*H);
        std::printf("  Baked %-12s (%dx%d) | avgDirect=(%.2f,%.2f,%.2f) avgIndirect=(%.2f,%.2f,%.2f)\n",
                    sp.name.c_str(), W, H, avgD.x, avgD.y, avgD.z, avgI.x, avgI.y, avgI.z);
    }
    manifest += "  },\n";

    // Bake 3D Volumetric Irradiance Probe Grid (8 x 5 x 8 = 320 probes, 6-direction Ambient Cube!)
    // Storing 6 axis-aligned directions (+X, -X, +Y, -Y, +Z, -Z) separately for Direct & Indirect
    // lets dynamic meshes (head skin, hair strands, clipper, chair) sample directional bounce GI!
    const int PX = 8, PY = 5, PZ = 8;
    const Vec3 pMin(-2.75f, 0.25f, -2.35f);
    const Vec3 pMax( 2.75f, 3.35f,  2.95f);
    const Vec3 dirs[6] = {
        {1,0,0}, {-1,0,0}, {0,1,0}, {0,-1,0}, {0,0,1}, {0,0,-1}
    };
    const int totalProbes = PX * PY * PZ;
    // Per probe: 6 direct RGB + 6 indirect RGB = 36 floats
    std::vector<float> probeFloats(totalProbes * 36, 0.0f);

    #pragma omp parallel for schedule(dynamic, 2)
    for (int idx = 0; idx < totalProbes; ++idx) {
        int ix = idx % PX;
        int iy = (idx / PX) % PY;
        int iz = idx / (PX * PY);
        float fx = ix / float(PX - 1);
        float fy = iy / float(PY - 1);
        float fz = iz / float(PZ - 1);
        Vec3 pos(
            pMin.x + (pMax.x - pMin.x) * fx,
            pMin.y + (pMax.y - pMin.y) * fy,
            pMin.z + (pMax.z - pMin.z) * fz
        );
        RNG rng(uint32_t(987654321u + idx * 13337u));
        Vec3 accDir[6], accInd[6];
        for (int s = 0; s < SPP_PROBE; ++s) {
            // Uniform sphere sample
            float z = 1.0f - 2.0f * rng.next();
            float r = std::sqrt(std::max(0.0f, 1.0f - z * z));
            float phi = 2.0f * PI * rng.next();
            Vec3 d(r * std::cos(phi), z, r * std::sin(phi));

            Vec3 rayDirRad(0, 0, 0), rayIndRad(0, 0, 0);
            HitInfo hi;
            if (!scene.intersect({pos, d}, hi)) {
                rayDirRad = scene.evalSky(d);
            } else {
                // Incoming light from room surface = its albedo * (direct + 1..3 bounces)
                Vec3 surfD, surfI;
                scene.traceSurfaceSample(hi.pos, hi.normal, rng, surfD, surfI);
                rayIndRad = hi.albedo * (surfD + surfI);
            }
            for (int k = 0; k < 6; ++k) {
                float w = std::max(0.0f, dot(d, dirs[k]));
                accDir[k] += rayDirRad * w;
                accInd[k] += rayIndRad * w;
            }
        }
        // Normalize cosine-weighted hemisphere integral: (4*PI / N) * (1/PI) = 4 / N
        float scale = 4.0f / float(SPP_PROBE);
        for (int k = 0; k < 6; ++k) {
            Vec3 cd = accDir[k] * scale;
            Vec3 ci = accInd[k] * scale;
            int base = idx * 36;
            probeFloats[base + k * 3 + 0] = cd.x;
            probeFloats[base + k * 3 + 1] = cd.y;
            probeFloats[base + k * 3 + 2] = cd.z;
            probeFloats[base + 18 + k * 3 + 0] = ci.x;
            probeFloats[base + 18 + k * 3 + 1] = ci.y;
            probeFloats[base + 18 + k * 3 + 2] = ci.z;
        }
    }

    size_t probeOffset = binData.size();
    const uint8_t* pBytes = reinterpret_cast<const uint8_t*>(probeFloats.data());
    binData.insert(binData.end(), pBytes, pBytes + probeFloats.size() * sizeof(float));

    manifest += "  \"probes\": {\n"
                "    \"dims\": [8, 5, 8],\n"
                "    \"min\": [-2.75, 0.25, -2.35],\n"
                "    \"max\": [2.75, 3.35, 2.95],\n"
                "    \"floatOffset\": " + std::to_string(probeOffset) + ",\n"
                "    \"floatCount\": " + std::to_string(probeFloats.size()) + "\n"
                "  }\n}\n";

    std::ofstream binOut("public/lightmaps/gi_bundle.bin", std::ios::binary);
    binOut.write(reinterpret_cast<const char*>(binData.data()), binData.size());
    binOut.close();

    std::ofstream manOut("public/lightmaps/gi_manifest.json");
    manOut << manifest;
    manOut.close();

    std::cout << "Baked GI bundle saved: public/lightmaps/gi_bundle.bin ("
              << (binData.size() / 1024) << " KB) + gi_manifest.json\n";
    return 0;
}

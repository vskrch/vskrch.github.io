/* PART 8 of 9: renderer. Draws the 3D figure and the cloth (WebGL 2). */
/* The booth: a small progressive renderer.
   One pass finds what each pixel sees (the form, the cloth, the booth). A second pass, repeated, gathers light:
   one soft lamp overhead and one bounce. The bounce is kept apart by what it bounced off (skin, upper cloth,
   lower cloth), so a colour can change afterwards without gathering the light again.
   The camera never moves. It stands far back with a long lens; a view is a crop of what that lens sees. */
(function () {
  'use strict';

  const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uCamPos;
uniform vec4 uLens;            /* tan(fov/2)*aspect, tan(fov/2), shift x, shift y */
uniform vec4 uB[30];           /* the body */
uniform vec4 uG[33];           /* the garments; rows 26 to 29 are what is worn on the head, rows 30 to 32 a scarf */
#define LIFT (uG[20].x + uG[20].y)   /* a sole and a heel raise the whole figure by this much */
uniform vec4 uFlags;           /* body visible, base plate, pixel size at the figure, spare */
/* a zero that is only known when the picture is drawn. A loop from ZERO stays a loop: its body is compiled one time, not one time for each turn.
   The compiler writes every call out in full, so four calls of the figure in a row cost four times the figure. */
#define ZERO int(min(uFlags.x, 0.0))
uniform vec4 uKey[3];          /* the lamp: centre+Le, U, V */
uniform vec4 uBooth;           /* back wall z, cove radius, wall albedo, room level */

#define HGT uB[5].w
#define UPK uG[0].x
#define LOK uG[3].x
#define OUK uG[10].x
#define SHK uG[17].x
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h*h*k*0.25; }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
float sdEll(vec3 p, vec3 r){ float k0 = length(p/r), k1 = length(p/(r*r)); return k1 < 1e-6 ? -min(r.x, min(r.y, r.z)) : k0*(k0 - 1.0)/k1; }
float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2){
  vec3 ba = b - a; float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr*rr, il2 = 1.0/l2;
  vec3 pa = p - a; float y = dot(pa, ba), z = y - l2; vec3 xv = pa*l2 - ba*y; float x2 = dot(xv, xv), y2 = y*y*l2, z2 = z*z*l2;
  float k = sign(rr)*rr*rr*x2;
  if (sign(z)*a2*z2 > k) return sqrt(x2 + z2)*il2 - r2;
  if (sign(y)*a2*y2 < k) return sqrt(x2 + y2)*il2 - r1;
  return (sqrt(x2*a2*il2) + y*rr)*il2 - r1;
}
/* the trunk: an ellipse at every height, drawn through the measures */
vec3 torABZ(float y){
  if (y <= uB[0].x) return uB[0].yzw;
  if (y >= uB[4].x) return uB[4].yzw;
  int i = y < uB[1].x ? 0 : y < uB[2].x ? 1 : y < uB[3].x ? 2 : 3;
  vec3 p1 = uB[i].yzw, p2 = uB[i+1].yzw;
  vec3 m1 = i > 0 ? 0.5*(p2 - uB[i-1].yzw) : vec3(0.0), m2 = i < 3 ? 0.5*(uB[i+2].yzw - p1) : vec3(0.0);
  float t = (y - uB[i].x) / (uB[i+1].x - uB[i].x), t2 = t*t, t3 = t2*t;
  return (2.0*t3 - 3.0*t2 + 1.0)*p1 + (t3 - 2.0*t2 + t)*m1 + (3.0*t2 - 2.0*t3)*p2 + (t3 - t2)*m2;
}
float ellD(vec2 q, vec2 ab){ q /= ab; float k = length(q), g = length(q / ab); return g < 1e-6 ? -min(ab.x, ab.y) : k*(k - 1.0)/g; }
float sdTorso(vec3 p, float e, float relax, vec2 abMax){
  vec3 abz = torABZ(p.y); vec2 ab = abz.xy + e + relax*max(abMax - abz.xy, vec2(0.0));
  float d = ellD(vec2(p.x, p.z - abz.z), ab);
  float by = p.y - uB[25].y, rz = uB[25].w;
  if (by > -(rz*0.95 + e + 0.105) && by < rz*1.45 + e + 0.105 && p.z > abz.z - 0.10) {
    /* the chest: the ribs, and two low, wide forms that lie mostly inside them. Each slopes down long from above and turns under short below.
       Cloth lies over both and bridges the space between them */
    float f = sdEll(vec3(sqrt(p.x*p.x + 0.0005) - uB[25].x, by > 0.0 ? by*0.66 : by, p.z - uB[25].z), vec3(rz*0.82, rz*0.95, rz) + e);
    d = mix(d, smin(d, f, min(0.045 + 3.5*e + 0.05*relax, 0.10)), smoothstep(abz.z - 0.10, abz.z - 0.03, p.z));
  }
  return d;
}
/* trunk and shoulders: the top falls from the neck to the shoulder point */
float sdTrunk(vec3 p, vec3 q, float e, float relax, vec2 abMax){
  float d = sdTorso(p, e, relax, abMax);
  q.x = sqrt(q.x*q.x + 0.0003);
  d = smax(d, (p.y - (uB[5].x + e - uB[26].x*q.x)) * uB[26].z, 0.085);
  d = smin(d, sdRoundCone(q, uB[12].xyz, uB[13].xyz, uB[12].w + e, uB[13].w + e), 0.05);
  d = smin(d, sdRoundCone(q, vec3(0.0, uB[29].y, uB[29].z), vec3(uB[29].x, uB[13].y + 0.004, uB[29].z + 0.004), uB[29].w + e, uB[29].w*0.8 + e), 0.035);
  return d;
}
float sdArm(vec3 q, float e){
  float ar = sdRoundCone(q, uB[14].xyz, uB[15].xyz, uB[15].w + e, uB[16].w + e);
  ar = smin(ar, length(q - uB[14].xyz) - uB[14].w - e, 0.018);
  vec3 fa = uB[16].xyz - uB[15].xyz; float ft = clamp(dot(q - uB[15].xyz, fa) / dot(fa, fa), 0.0, 1.0);
  vec3 w = q; float axx = uB[15].x + fa.x*ft; w.x = axx + (q.x - axx) * mix(1.0, uB[24].y, ft*ft);
  ar = smin(ar, sdRoundCone(w, uB[15].xyz, uB[16].xyz, uB[16].w + e, uB[17].w + e), 0.010);
  return ar;
}
/* a sleeve: two straight tapered tubes that do not follow the swell of the arm. cuffR: radius at the wrist */
float sdSleeve(vec3 q, float e){
  /* a sleeve hangs from the seam at the shoulder: on top of the shoulder the cloth lies on the arm; it stands clear only lower down */
  float eC = mix(e, max(e*0.38, e - 0.0075), smoothstep(uB[14].y - 0.080, uB[14].y + 0.004, q.y));
  float rS = uB[15].w + eC + 0.002, rE = uB[16].w + e + 0.002, rW = uB[17].w + e + 0.006;
  float ar = sdRoundCone(q, uB[14].xyz, uB[15].xyz, rS, rE);
  ar = smin(ar, length(q - uB[14].xyz) - uB[14].w - eC, 0.02);
  ar = smin(ar, sdRoundCone(q, uB[15].xyz, uB[16].xyz, rE, rW), 0.008);
  return ar;
}
float sdLeg(vec3 q, float e){
  /* a thigh is deeper from front to back than it is wide; by the knee it is round */
  q.z = uB[19].z + (q.z - uB[19].z) / mix(1.0, uB[24].x, smoothstep(uB[20].y - 0.02*HGT, uB[19].y, q.y));
  float lax = q.y > uB[20].y ? mix(uB[20].x, uB[19].x, (q.y - uB[20].y) / (uB[19].y - uB[20].y)) : mix(uB[21].x, uB[20].x, clamp((q.y - uB[21].y) / (uB[20].y - uB[21].y), 0.0, 1.0));
  q.x = lax + (q.x - lax) * mix(uB[24].z, 1.0, smoothstep(uB[20].y - 0.02*HGT, uB[19].y - 0.01*HGT, q.y));
  float lg = sdRoundCone(q, uB[19].xyz, uB[20].xyz, uB[19].w + e, uB[20].w + e);
  lg = smin(lg, sdRoundCone(q, uB[20].xyz, uB[21].xyz, uB[20].w + e, uB[21].w + e), 0.024);
  lg = smin(lg, sdEll(q - uB[22].xyz, uB[23].xyz + e), 0.020);
  return lg;
}
/* the foot is turned like a shoemaker's last: a round heel, a rise over the instep, a broad low ball, a tapered toe */
/* the foot's own frame. The feet stand a little turned out, as feet at rest do; on a heel the foot comes down from the heel to the ball */
vec3 footFrame(vec3 q){
  vec3 a = uB[21].xyz; vec2 w = q.xz - a.xz; w = vec2(0.985*w.x - 0.174*w.y, 0.174*w.x + 0.985*w.y);
  w.y /= uB[18].y; w.x /= mix(1.0, uB[18].z, smoothstep(-0.005*HGT, 0.050*HGT, w.y));
  q.xz = a.xz + w;
  q.y += uG[20].y * smoothstep(-0.012*HGT, 0.056*HGT, q.z);
  return q;
}
float footLast(vec3 q){
  float H = HGT; vec3 a = uB[21].xyz;
  float d = sdEll(q - vec3(a.x + 0.003*H, 0.0100*H, 0.030*H), vec3(0.0190*H, 0.0100*H, 0.066*H));          /* the sole */
  d = smin(d, length(q - vec3(a.x - 0.001*H, 0.0190*H, -0.0160*H)) - 0.0188*H, 0.020*H);                        /* heel */
  d = smin(d, sdRoundCone(q, a, vec3(a.x + 0.004*H, 0.0165*H, 0.044*H), uB[21].w, 0.0120*H), 0.022*H);          /* instep */
  d = smin(d, sdEll(q - vec3(a.x + 0.0055*H, 0.0112*H, 0.060*H), vec3(0.0220*H, 0.0112*H, 0.030*H)), 0.014*H);  /* ball */
  return d;
}
vec3 toeWarp(vec3 f, out float k);
/* r125: inside a pointed shoe the toes lie as the shoe is cut, so the foot never shows through its upper */
float sdFoot(vec3 q){ float k; vec3 g = toeWarp(footFrame(q), k); return footLast(g)/k; }
/* the hand is a mitten at rest: a palm, fingers curled a little toward the thigh, a thumb lying forward of them */
float sdHand(vec3 q){
  float H = HGT;
  vec3 ey = normalize(uB[16].xyz - uB[17].xyz), ez = normalize(vec3(0.0, 0.0, 1.0) - ey*ey.z), ex = cross(ey, ez);
  H = uB[18].x;
  vec3 h = q - uB[16].xyz; h = vec3(dot(h, ex), dot(h, ey), dot(h, ez)) / H;
  float far = length(h); if (far > 0.15) return (far - 0.122)*H;
  float d = sdEll(h - vec3(0.0, -0.030, 0.0), vec3(0.0092, 0.031, 0.0222));
  vec3 f = h - vec3(-0.0010, -0.050, 0.0); f = vec3(0.921*f.x - 0.391*f.y, 0.391*f.x + 0.921*f.y, f.z);
  d = smin(d, sdEll(f - vec3(0.0, -0.026, -0.0010), vec3(0.0080, 0.031, 0.0202)), 0.010);
  d = smin(d, sdRoundCone(h, vec3(-0.0020, -0.016, 0.0150), vec3(-0.0085, -0.060, 0.0265), 0.0085, 0.0060), 0.009);
  return d*H;
}
float sdBody(vec3 p){
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float d = sdTrunk(p, q, 0.0, 0.0, vec2(0.0));
  d = smax(d, uB[5].y - p.y, 0.03);
  if (p.y > uB[3].x) {
    d = smin(d, sdRoundCone(vec3(sqrt(q.x*q.x + 0.0003), q.yz), uB[27].xyz, uB[28].xyz, uB[27].w, uB[28].w), 0.034);
    d = smin(d, sdRoundCone(p, uB[6].xyz, uB[7].xyz, uB[5].z*1.16, uB[5].z), 0.04);
    float hd = smin(sdEll(p - uB[8].xyz, uB[9].xyz), sdEll(p - uB[10].xyz, uB[11].xyz), uB[26].y);
    hd = smin(hd, length(p - vec3(0.0, HGT - 0.1115*HGT*uB[18].w, 0.0300*HGT*uB[18].w)) - 0.0100*HGT*uB[18].w, 0.05*HGT);
    d = smin(d, hd, 0.018);
  }
  if (p.y > uB[20].y) {
    float ar = smin(sdArm(q, 0.0), sdHand(q), 0.014);
    /* the arm is its own piece: it meets the trunk softly at the shoulder and stands clear of it below */
    d = smin(d, ar, mix(0.006, 0.03, smoothstep(uB[14].y - 0.09, uB[14].y - 0.02, p.y)));
  }
  if (p.y < uB[1].x + 0.05) {
    float lg = sdLeg(q, 0.0);
    if (p.y < 0.10*HGT) lg = smin(lg, sdFoot(q), 0.010);
    d = smin(d, lg, 0.028);
  }
  return d;
}
/* ---- cloth ---- */
float neckCut(vec3 p, float kind, float grow){
  float rN = uB[5].z; vec3 a = uB[6].xyz;
  float yTop = uB[5].x + 0.008;
  if (kind < 0.5) { vec3 c = vec3(0.0, yTop, a.z + 0.012); return sdEll(p - c, vec3(rN + 0.022, 0.030*HGT, (rN + 0.03)*(p.z > c.z ? 2.6 : 1.0)) + grow); }
  if (kind < 1.5) { vec3 c = vec3(0.0, yTop, a.z + 0.022); return sdEll(p - c, vec3(rN + 0.05, 0.073*HGT, (rN + 0.075)*(p.z > c.z ? 2.2 : 1.0)) + grow); }
  if (kind > 3.5 && kind < 4.5) return 1.0;                                    /* a high neck is not cut: it goes up the throat */
  if (kind > 2.5 && kind < 3.5) { vec3 c = vec3(0.0, yTop + 0.006, a.z + 0.010); return sdEll(p - c, vec3(rN + 0.085, 0.021*HGT, (rN + 0.036)*(p.z > c.z ? 1.8 : 1.0)) + grow); }   /* a boat neck: wide and shallow */
  if (kind > 6.5) {
    /* r167, a hood that is worn down. The cloth of the body ends at the root of the neck (the hood itself lies there, see sdUpper);
       in front the two edges of the hood fall from beside the neck to the place where they cross */
    float xA = rN + 0.026, yA = uB[5].x + 0.004, yV = uB[5].x - 0.032*HGT, sl = (yA - yV)/xA;
    float v = max(-(p.y - (yV - grow*1.6 + abs(p.x)*sl))/sqrt(1.0 + sl*sl), a.z - p.z);
    return min(v, yA + grow - p.y);
  }
  if (kind > 5.5) {
    /* straps: the cloth ends in a line above the bust, and two narrow straps go over the shoulders */
    float xs = rN + 0.047, fr = smoothstep(a.z - 0.01, a.z + 0.06, p.z), ax = abs(p.x);
    /* r126: in front the edge dips between the two straps, and falls a little from each strap to the arm */
    float line = uB[3].x + mix(0.020, 0.040, fr)*HGT - grow - fr*HGT*(0.013*pow(max(1.0 - ax/xs, 0.0), 1.4) + 0.012*smoothstep(xs, xs + 0.075, ax));
    return max(line - p.y, 0.0075 - abs(abs(p.x) - xs));
  }
  float back = sdEll(p - vec3(0.0, yTop, a.z + 0.006), vec3(rN + 0.024, 0.024*HGT, rN + 0.022) + grow);
  if (kind > 4.5) { float yB = uB[5].x - 0.066*HGT - grow, sq = max(abs(p.x) - (rN + 0.036 + grow), yB - p.y); return min(back, max(sq, a.z - p.z)); }   /* a square neck */
  float yV = uB[5].x - mix(0.074, 0.046, uB[24].w)*HGT, sl = (uB[5].x + 0.012 - yV) / (rN + 0.024);
  float v = -(p.y - (yV - grow*1.6 + abs(p.x)*sl)) / sqrt(1.0 + sl*sl);
  v = max(v, a.z - p.z);
  return min(back, v);
}
/* below the hips cloth hangs round both thighs together: it cannot be narrower or less deep than they are */
/* r126: hang, 0 to 1: how far the cloth keeps the width of the fullest part of the thigh on its way down (0: it follows the leg in).
   k: how softly the cloth over the legs joins the cloth above (a column of cloth that already is as wide as the thighs needs almost none) */
float overThighsH(float d, vec3 p, float e, float hang, float k){
  if (p.y > uB[1].x + 0.06) return d;
  float w = smoothstep(uB[1].x + 0.06, uB[1].x - 0.04, p.y);
  /* cloth that falls straight (hang 1) also comes to the thighs in a straight line from above: it does not show the round top of each leg */
  float yl = p.y < uB[19].y ? mix(p.y, uB[19].y, hang) : mix(p.y, uB[19].y, step(0.99, hang));
  /* the cloth lies across both legs, from the middle of one to the middle of the other. It does not sink between them */
  float lax = yl > uB[20].y ? mix(uB[20].x, uB[19].x, clamp((yl - uB[20].y)/(uB[19].y - uB[20].y), 0.0, 1.0)) : mix(uB[21].x, uB[20].x, clamp((yl - uB[21].y)/(uB[20].y - uB[21].y), 0.0, 1.0));
  return mix(d, smin(d, sdLeg(vec3(max(abs(p.x), lax), yl, p.z), e), k), w);
}
float overThighs(float d, vec3 p, float e){ return overThighsH(d, p, e, 0.72, 0.05); }
vec3 bagLocal(vec3 p);
float skirtSolid(vec3 p, float e, float flare, float yFrom, float pleat){
  /* r126: the cloth leaves the body at the hips in a curve, not at an edge */
  float ty = p.y - uB[1].x, yy = uB[1].x + 0.5*(ty + sqrt(ty*ty + 0.0016));
  vec3 abz = torABZ(yy); float fl = flare * max(uB[1].x - p.y, 0.0);
  vec2 ab = abz.xy + e + vec2(fl, fl*0.8);
  float d = ellD(vec2(p.x, p.z - abz.z), ab);
  if (pleat > 0.5) { float th = atan(p.x, p.z - abz.z), k = fract(th*3.8197); d -= (0.0026 + fl*0.100) * smoothstep(uB[1].x + 0.03, uB[1].x - 0.05, p.y) * (min(k*1.25, (1.0 - k)*5.0) - 0.4); }   /* knife pleats, pressed: two dozen round the body */
  else if (pleat > 0.2) { float th = atan(p.x, p.z - abz.z), dn = max(uB[1].x - 0.04 - p.y, 0.0); d -= dn * 0.022 * (cos(th*6.0 + 1.3*sin(th*2.0 + 0.5) + 0.8) - 0.1); }   /* cut on the bias: it falls close, in a few long soft folds */
  else if (flare > 0.12) { float th = atan(p.x, p.z - abz.z); d -= fl * 0.11 * (cos(th*13.0 + 0.7*sin(th*3.0)) - 0.2); }
  else if (flare > 0.065) { float th = atan(p.x, p.z - abz.z); d -= fl * 0.17 * (cos(th*8.0 + 1.1*sin(th*2.0 + 0.6)) - 0.15); }   /* r151: a soft skirt: a few long folds that grow towards the hem */
  { bool bias = pleat > 0.2 && pleat < 0.5; d = overThighsH(d, p, e, bias ? 1.0 : flare < -0.05 ? 0.30 : 0.72, bias ? 0.012 : 0.05); }   /* a narrow skirt follows the legs in; cloth cut on the bias falls straight from the fullest part */
  /* a bag carried in the hand lies against a wide skirt: the cloth gives way round the bag, but it never goes inside the leg */
  if (uG[25].w > 0.5 && uG[21].x < 1.5) {
    /* under the bag the cloth does not spring back at once: it hangs from the lower edge of the bag and comes out to its own line slowly */
    vec3 bl = bagLocal(p); float dn = max(-uG[21].z - bl.y, 0.0);
    vec3 bq = abs(vec3(bl.x, max(bl.y, -uG[21].z), bl.z - 0.50*dn)) - uG[21].yzw; float press = (0.010 - (length(max(bq, 0.0)) + min(max(bq.x, max(bq.y, bq.z)), 0.0))) * 0.89;
    if (press > d - 0.07) d = min(smax(d, press, 0.07), sdLeg(vec3(abs(p.x), p.y, p.z), e) - 0.004); }
  return max(d, p.y - yFrom);
}
float sdTri(vec2 p, vec2 p0, vec2 p1, vec2 p2){
  vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2, v0 = p - p0, v1 = p - p1, v2 = p - p2;
  vec2 q0 = v0 - e0*clamp(dot(v0, e0)/dot(e0, e0), 0.0, 1.0), q1 = v1 - e1*clamp(dot(v1, e1)/dot(e1, e1), 0.0, 1.0), q2 = v2 - e2*clamp(dot(v2, e2)/dot(e2, e2), 0.0, 1.0);
  float sg = sign(e0.x*e2.y - e0.y*e2.x);
  vec2 d = min(min(vec2(dot(q0, q0), sg*(v0.x*e0.y - v0.y*e0.x)), vec2(dot(q1, q1), sg*(v1.x*e1.y - v1.y*e1.x))), vec2(dot(q2, q2), sg*(v2.x*e2.y - v2.y*e2.x)));
  return -sqrt(d.x)*sign(d.y);
}
/* a shirt collar: it stands round the back of the neck, falls open at the front, and its two leaves lie on the chest */
float sdCollar(vec3 p){
  float rN = uB[5].z, yTop = uB[5].x;
  float cz = uB[6].z + 0.18*(p.y - uB[6].y);
  vec2 h = vec2(p.x, p.z - cz); float r = length(h), fr = h.y / max(r, 1e-4);
  float fwd = smoothstep(-0.50, 0.30, fr);      /* behind the neck a collar is a close band; toward the front it opens into its leaves */
  float top = yTop + 0.031 - 0.043*smoothstep(-0.25, 0.80, fr);
  float t = clamp((top - p.y)/0.040, 0.0, 1.2);
  float rc = rN*1.16 + 0.009 + mix(0.006, 0.034, fwd)*t;
  float d = length(vec2(r - rc, max(p.y - top, 0.0))) - 0.0022;
  d = max(d, yTop - 0.034 - p.y);
  d = max(d, (fr - 0.74)*r*1.3);
  return d*0.72;
}
/* a ribbed band that stands round the neck: a bomber. High on the nape, lower toward the front, where the two fronts cut it open */
float sdStand(vec3 p){
  float rN = uB[5].z, yTop = uB[5].x;
  float cz = uB[6].z + 0.18*(p.y - uB[6].y);
  vec2 h = vec2(p.x, p.z - cz); float r = length(h), fr = h.y / max(r, 1e-4);
  float pf = step(0.5, uG[18].w);   /* r169: the collar of a padded jacket is thick and a little higher */
  float top = yTop + 0.017 + 0.010*pf - (0.046 - 0.014*pf)*smoothstep(-0.25, 0.80, fr);
  float t = clamp((top - p.y)/0.040, 0.0, 1.4);
  float rc = rN*1.16 + 0.0115 + 0.0045*pf + 0.013*t;
  float d = length(vec2(r - rc, max(p.y - top, 0.0))) - (0.0034 + 0.0046*pf);
  d = max(d, top - 0.048 - p.y);
  return d*0.72;
}
float sdCollarG(vec3 p, float g){
  float rN = uB[5].z, yTop = uB[5].x;
  float cz = uB[6].z + 0.18*(p.y - uB[6].y);
  vec2 h = vec2(p.x, p.z - cz); float r = length(h), fr = h.y / max(r, 1e-4);
  float fwd = smoothstep(-0.50, 0.30, fr);
  float top = yTop + mix(-0.004, 0.032, fwd) - 0.052*smoothstep(-0.25, 0.80, fr) - 0.034*smoothstep(0.20, 0.66, fr);   /* r123: no standing end at the front or at the back */
  float t = clamp((top - p.y)/0.048, 0.0, 1.2);
  float rc = rN*1.16 + 0.009 + mix(g*0.8, g, fwd) + mix(0.007, 0.042, fwd)*t;
  float d = length(vec2(r - rc, max(p.y - top, 0.0))) - 0.0028;
  d = max(d, yTop - mix(0.020, 0.042, fwd) - p.y);
  d = max(d, (-0.42 - fr)*r*1.3);
  d = max(d, (fr - 0.66)*r*1.3);
  return d*0.72;
}
float leafTri(vec3 p){
  float H = HGT; vec2 a = vec2(uB[5].z + 0.024, uB[5].x + 0.012), v = vec2(0.0, uB[5].x - 0.074*H);
  vec2 c2 = mix(a, v, 0.60), b = vec2(0.052*H, uB[5].x - 0.047*H);
  return sdTri(vec2(abs(p.x), p.y), a, b, c2);
}
float gUS = 1e9;   /* the volume the upper garment encloses, kept from its last reading */
float gUT = 1e9, gLS = 1e9, gOT = 1e9;   /* and the trunk of the top, the lower garment, and the trunk of the outer layer */
float upperSolid(vec3 p, vec3 q, out float bd, out float sv){
  float e = uG[1].x + uG[9].x * smoothstep(uG[0].y + 0.10, uG[0].y + 0.01, p.y);   /* a top worn over trousers stands clear of them at its hem */
  float rl = uG[1].y * smoothstep(uB[3].x + 0.02, uB[3].x - 0.10, p.y);
  /* under a coat that its belt draws in at the waist, the top is held in with it (the same curve as in outerSolid) */
  float cin = uG[23].y > 0.0 ? 1.0 - 0.80*exp(-pow((p.y - uB[2].x - 0.004)/0.085, 2.0)) : 1.0;
  rl *= cin;
  /* tucked in: the cloth comes in to the waistband and goes under it */
  float tk = uG[9].z, tin = tk > 0.5 ? smoothstep(uG[0].y + 0.006, uG[0].y + 0.078, p.y) : 1.0;
  rl *= tin; e = mix(min(e, 0.0040), e, tin);
  /* r155: a sweater that is not tucked in ends in a ribbed band. The band holds the body; the knit above it is a little fuller */
  float ribK = uG[2].x > 0.5 && uG[2].x < 1.5 && tk < 0.5 && uG[5].x < 0.5 ? smoothstep(uG[0].y + 0.064, uG[0].y + 0.042, p.y) : 0.0;
  float ribL = mix(0.30, 1.0, smoothstep(uB[2].x + 0.02, uB[2].x - 0.06, uG[0].y));   /* a sweater that ends at the waist keeps most of its straight hem */
  rl *= 1.0 - 0.58*ribK*ribL; e -= 0.0030*ribK*ribL;
  /* cloth hangs from the shoulders: round its neckline it rests on the body */
  if (p.y > uB[3].x) e = max(min(e, 0.0036), e * min(mix(0.32, 1.0, smoothstep(0.0, 0.04, neckCut(p, uG[0].z, 0.0))), mix(1.0, 0.42, smoothstep(uB[13].y - 0.050, uB[13].y + 0.012, p.y))));
  bool slipD = uG[5].x > 0.5 && uG[15].x > 0.05 && uG[15].x < 0.5;   /* r132: also a sweater dress and a narrow jersey dress (flag 0.1) */
  float d = sdTrunk(p, q, e, rl, uG[1].zw); if (!slipD) d = overThighs(d, p, e); sv = 1e9;
  /* and follows the root of the neck and the collarbone, as the body under it does */
  if (p.y > uB[3].x) {
    d = smin(d, sdRoundCone(vec3(sqrt(q.x*q.x + 0.0003), q.yz), uB[27].xyz, uB[28].xyz, uB[27].w + e, uB[28].w + e), 0.034);
    float hn = step(3.5, uG[0].z) * step(uG[0].z, 4.5);   /* a high neck stands up the throat, and is turned over at its top */
    float ne = e + hn*(0.0040 + 0.0028*smoothstep(0.014*HGT, 0.026*HGT, p.y - uB[5].x));
    d = smin(d, max(sdRoundCone(p, uB[6].xyz, uB[7].xyz, uB[5].z*1.16 + ne, uB[5].z + ne), p.y - uB[5].x - mix(0.024, 0.034*HGT, hn)), 0.04);
  }
  /* r167: a hood that is worn down lies on the upper back in a soft heap. Under a coat it lies flat */
  if (uG[0].z > 6.5 && p.z < uB[6].z) {
    float hy = (p.y - (uB[5].x - 0.046*HGT))/(0.056*HGT), hx = p.x/(0.064*HGT*(1.0 - 0.25*clamp(-hy, 0.0, 1.0)));
    d -= (OUK > 0.5 ? 0.0 : 0.0125*HGT)*smoothstep(1.0, 0.15, hx*hx + hy*hy)*smoothstep(uB[6].z, uB[6].z - 0.035, p.z);
  }
  /* an untucked hem does not cling: it stands a little off and breaks into a few soft folds */
  if (tk > 0.5) { vec3 abz = torABZ(p.y); float th = atan(p.x, p.z - abz.z), yy = p.y - uG[0].y;
    /* above the band there is more cloth than waist: it pouches over a little, in a few soft gathers */
    d -= uG[9].w * cin * exp(-pow((yy - 0.052)/0.030, 2.0)) * (0.70 + 0.30*cos(th*11.0 + 1.6*sin(th*3.0 + 0.8))); }
  else if (uG[5].x < 0.5 && rl > 0.0) { vec3 abz = torABZ(p.y); float th = atan(p.x, p.z - abz.z), low = smoothstep(uG[0].y + 0.16, uG[0].y, p.y);
    d -= uG[1].y * low * (1.0 - 0.7*uG[9].y) * (0.004 + 0.0032*cos(th*9.0 + 1.3*sin(th*2.0 + 1.0))) * (1.0 - ribK);
    if (uG[2].x > 0.5 && uG[2].x < 1.5) d -= 0.0040 * smoothstep(uB[2].x + 0.02, uB[2].x - 0.06, uG[0].y) * exp(-pow((p.y - uG[0].y - 0.098)/0.034, 2.0)) * (0.80 + 0.20*cos(th*7.0 + 1.1*sin(th*2.0 + 0.4))); }   /* only a sweater that ends below the waist has room for it */
  /* r126: a slip dress is one piece of cloth: it follows the body to the hips and falls from there, with no step at the waist or at the hips */
  if (slipD) d = mix(d, min(d, skirtSolid(p, e, uG[5].z, 10.0, uG[15].x)), smoothstep(uB[1].x + 0.05, uB[1].x - 0.02, p.y));
  else if (uG[5].x > 0.5) d = smin(d, skirtSolid(p, e, uG[5].z, uB[2].x + 0.03, uG[15].x), 0.03);
  bd = d;
  if (uG[0].w > 0.001) {
    float s1 = dot(q - uG[6].xyz, uG[7].xyz), cut = uG[2].x;
    /* the cuff holds the wrist; above it a woven sleeve is fuller */
    float full = smoothstep(-0.050, -0.066, s1) * (cut > 1.5 ? 0.0042 : cut > 0.5 ? 0.003 : 0.0) * (1.0 - uG[9].y);
    float sl = sdSleeve(q, uG[2].y + full - (cut > 1.5 ? 0.0036 : cut > 0.5 ? 0.0026 : 0.0) * smoothstep(-0.066, -0.054, s1) * (1.0 - uG[9].y));
    /* folds gather inside the elbow and above a cuff */
    vec3 ax = normalize(uB[16].xyz - uB[15].xyz); vec3 w = q - uB[15].xyz; float al = dot(w, ax);
    float ang = atan(w.z - ax.z*al, w.x - ax.x*al);
    float nearEl = exp(-al*al/0.0022), aboveCuff = (cut > 1.5 ? 1.0 : 0.3) * smoothstep(-0.15, -0.08, s1) * smoothstep(-0.052, -0.068, s1);
    float fold = sin(al*118.0 + ang*2.6 + 1.2*sin(al*41.0 - ang*1.3));
    sl -= (0.0014*nearEl + 0.0015*aboveCuff) * (cut > 0.5 && cut < 1.5 ? 0.3 : 1.0) * (1.0 - 0.85*uG[9].y) * (fold*abs(fold));
    sv = sl;
    /* sleeve and body are sewn together at the armhole and hang apart below it. The sleeve stops at its end */
    d = smin(d, max(sl, s1), mix(0.009, 0.024, smoothstep(uB[14].y - 0.12, uB[14].y - 0.035, p.y)));
  }
  return d;
}
float sdUpper(vec3 p){
  vec3 q = vec3(abs(p.x), p.y, p.z); gUS = 1e9;
  if (UPK < 1.5) {
    /* the drape: a length of cloth laid round the shoulders, as a colourist lays it. It tents from the shoulder
       points and falls clear of the arms; at the front it hangs in a cowl under the chin */
    float e = 0.008, H = HGT;
    float yS = uB[13].y + 0.012, drop = max(yS - p.y, 0.0);
    vec2 abC = vec2(uG[1].z + 0.19*drop, uG[1].w + 0.075*drop);
    float cape = ellD(vec2(p.x, p.z - 0.004), abC);
    cape = smax(cape, p.y - yS, 0.05);
    float d = smin(sdTrunk(p, q, e, 0.0, vec2(0.0)), cape, 0.075);
    /* the folds: each hangs as a shallow curve, lower than the last, and ends where it meets the shoulder. Under the
       chin they read as a cowl; at the sides the same curves run steep, as pipes falling from the shoulder */
    float xsR = uB[5].z + 0.042*H, ys = uB[5].x - 0.004*H, s0 = 0.026*H, cc = s0/(xsR*xsR);
    float dy = ys - p.y, flat_ = 1.0/(1.0 + 2.6*max(dy, 0.0)/H);
    /* two cloths set side by side are laid alike, each the mirror of the other, so that only the colour differs */
    float ax = uG[0].y > 0.5 ? -q.x : p.x;
    float sg = dy + cc*q.x*q.x*flat_ + 0.055*ax;            /* which hanging curve passes through here; laid by hand, so not quite level */
    float gr = sqrt(1.0 + 4.0*cc*cc*q.x*q.x*flat_*flat_);
    float su = max(sg - s0, 0.0)/H;
    float ph = pow(su, 0.72) * (96.0 + 13.0*tanh(ax*9.0));    /* and the folds are not spaced alike on the two sides */
    ph += 0.95*sin(ph*0.37 + ax*9.0/H + 0.6) + 0.5*sin(ax*23.0/H + ph*0.21);
    float prof = pow(0.5 + 0.5*cos(ph), 0.72) * (0.62 + 0.38*sin(ph*0.31 + 2.1 + ax*5.0/H));
    prof += 0.16*cos(ph*2.3 + 1.0 + ax*31.0/H);
    float front = smoothstep(-0.05, 0.02, p.z);
    float yTop = uB[5].x - uB[26].x*q.x;
    float amp = smoothstep(0.004*H, 0.03*H, sg - s0) * smoothstep(0.50*H, 0.16*H, sg - s0) * smoothstep(-0.012, 0.05, yTop - p.y) / (0.75 + 0.25*gr);
    d -= 0.0058*H * front * amp * (0.5 + 3.2*min(su, 0.2)) * (prof - 0.22);
    /* the top edge: the first hanging curve at the front, a ring round the neck behind */
    float cutF = min(min((s0 - sg)/gr, p.z + 0.02), xsR + 0.004 - q.x);
    vec3 nc = uB[6].xyz; vec2 rc = (p.xz - vec2(0.0, nc.z + 0.004*H)) / vec2(xsR, xsR*0.92);
    float cutN = (length(rc) - 1.0) * xsR;                  /* outside the ring: positive */
    float sh = max(d, -(d + 0.004));
    sh = max(sh, cutF);
    sh = smax(sh, min(-cutN, p.y - (ys - 0.06*H)), 0.004);
    /* the edge is turned over: a soft roll */
    float ed = max(length(vec2((sg - s0)/gr, d + 0.0015)) - 0.0032*H, max(-(p.z + 0.02), q.x - xsR - 0.004));
    sh = smin(sh, ed, 0.005);
    sh = smin(sh, max(length(vec2(cutN, d + 0.0015)) - 0.0032*H, (p.z > 0.02 && q.x < xsR ? 1.0 : -(q.x - xsR*0.9))), 0.005);
    return max(sh, 0.47*H - p.y);
  }
  float bd, sv; float d = upperSolid(p, q, bd, sv); gUS = d; gUT = bd;
  bool shirt = uG[2].x > 1.5;
  if (shirt && p.y > uB[5].x - 0.09*HGT) d -= 0.0024 * smoothstep(0.003, -0.003, leafTri(p)) * smoothstep(0.0, 0.02, p.z);
  /* a full skirt has deep folds near its hem. There the cloth is given more thickness inside, so that no ray passes between two folds and out again */
  float sh = max(d, -(d + 0.003 + (uG[5].x > 0.5 ? 0.07 * uG[5].z * max(uB[1].x - p.y, 0.0) : 0.0)));
  float hem = uG[5].x > 0.5 ? uG[5].y : uG[0].y;
  /* a shirt is cut with a tail: the hem rises to the side seams */
  float sd_ = clamp(q.x / max(uG[1].z, 0.01), 0.0, 1.0), hemT = hem + (uG[2].x > 1.5 && uG[5].x < 0.5 && uG[9].z < 0.5 ? 0.026*sd_*sd_*sd_ : 0.0);
  if (uG[0].w > 0.001) {
    /* the body of the garment ends at its hem, a sleeve at its own end: each cut keeps to its own part */
    float s1 = dot(q - uG[6].xyz, uG[7].xyz);
    sh = max(sh, min(hemT - p.y, max(sv, s1) - bd + 0.002));
    /* and is open there: what would close it is taken out */
    sh = max(sh, min(min(s1 + 0.0036, 0.0006 - s1), min(-(sv + 0.003), bd - 0.022)));
  } else { sh = max(sh, hemT - p.y); sh = max(sh, -sdArm(q, 0.011)); }
  sh = smax(sh, -neckCut(p, uG[0].z, 0.0), 0.004);
  if (shirt && p.y > uB[5].x - 0.05) sh = smin(sh, sdCollar(p), 0.005);
  if (uG[0].z > 6.5 && p.y > uB[5].x - 0.09*HGT) {
    /* r167: the hood. It lies behind the neck and at its two sides in a thick fold that is open to the front, highest at the nape */
    float rN = uB[5].z, H = HGT, sc = OUK > 0.5 || uG[30].x > 0.5 ? 0.80 : 1.0;
    vec3 w = p - vec3(0.0, uB[5].x + 0.004*H, uB[6].z - 0.30*rN - 0.012);
    float m = sdEll(vec3(w.x, w.y + 0.30*w.z, w.z), vec3(rN + 0.048, 0.024*H, 0.9*rN + 0.032)*sc);
    float cz = uB[6].z + 0.18*(p.y - uB[6].y);
    m = smax(m, rN + 0.011 - length(vec2(p.x, min(p.z - cz, 0.0))), 0.010);
    /* its two edges come down from the sides of the neck and cross at the base of the throat: the left one lies over the right one */
    float xA = rN + 0.026, yA = uB[5].x + 0.004, yV = uB[5].x - 0.032*H; vec2 e = vec2(-xA - 0.008*H, yV - yA - 0.008*H*(yA - yV)/xA);
    vec2 u1 = vec2(p.x - xA, p.y - yA); float t1 = clamp(dot(u1, e)/dot(e, e), 0.0, 1.0), f1 = length(u1 - e*t1);
    vec2 e2 = vec2(xA, yV - yA), u2 = vec2(p.x + xA, p.y - yA); float t2 = clamp(dot(u2, e2)/dot(e2, e2), 0.0, 1.0), f2 = length(u2 - e2*t2);
    float fz = smoothstep(cz - 0.010, cz + 0.012, p.z);
    float tube = min(length(vec2(f1, d + 0.0010)) - H*mix(0.0078, 0.0052, t1), length(vec2(f2, d + 0.0020)) - H*mix(0.0078, 0.0044, t2));
    sh = smin(sh, smin(m, mix(1.0, tube, fz), 0.012), 0.014);
  }
  if (OUK > 0.5 && uG[0].z < 6.5) sh += 0.014*(1.0 - smoothstep(uB[6].z - 0.030, uB[6].z, p.z))*(1.0 - smoothstep(uB[5].x - 0.010, uB[5].x + 0.010, p.y));
  return sh;
}
/* r168: how far the shaft of a tall boot stands from the leg at a height. uG[17].z: its least distance, 0 for a boot that is worn under trousers */
float bootEase(float y, float top){ float H = HGT, ty = clamp((y - 0.075*H)/(top - 0.075*H), 0.0, 1.0); return uG[17].z + 0.0035*smoothstep(0.020*H, 0.070*H, y)*(1.0 - smoothstep(0.075*H, 0.150*H, y)) + 0.0045*smoothstep(0.50, 1.0, ty); }
float sdLower(vec3 p){
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float e = uG[4].x + 0.0016*smoothstep(uG[3].z - 0.039, uG[3].z - 0.035, p.y), d;
  if (LOK < 1.5) {
    d = sdTorso(p, e, 0.0, vec2(0.0));
    d = smax(d, uB[5].y - 0.03 - p.y, 0.04);
    vec3 hemP = vec3(uG[4].z, uG[3].y - 0.01, uG[4].w);
    float lg = uG[23].z > 0.001 ? smin(sdRoundCone(q, uB[19].xyz, uB[20].xyz, uB[19].w + e, uG[23].z), sdRoundCone(q, uB[20].xyz, hemP, uG[23].z, uG[3].w), uG[3].w > uG[23].z ? 0.03 : uG[4].y > 1.5 ? 0.022 : 0.018)   /* narrow to the knee, wider below it */
                                : sdRoundCone(q, uB[19].xyz, hemP, uB[19].w + e, uG[3].w);
    lg = smin(lg, sdLeg(q, e*0.7), 0.03);
    float slotC = 0.0, slotR = 0.004, slotOn = 0.0;
    { float ovl = smoothstep(-0.006, 0.006, uG[3].w - uG[4].z);   /* r148: legs that overlap hang as two legs */
      if (ovl > 0.0) { float dn = clamp((uB[19].y - p.y)/max(uB[19].y - uG[3].y, 0.05), 0.0, 1.0), wS = 0.0075*HGT/1.7 * ovl * smoothstep(uB[19].y - 0.02, uB[19].y - 0.16, p.y) * (0.65 + 0.85*dn);
        if (wS > 0.0002) { float dz = abs(p.z - mix(uB[19].z, uG[4].w, dn)) - 0.012;   /* a fold, not a cut: narrow at its bottom, open at the surface */
          lg = smax(lg, min(wS*(0.45 + 2.4*clamp(dz/0.05, 0.0, 1.0)) - q.x, dz), clamp(wS*1.6, 0.0015, 0.012));
          /* r156: the same fold, cut again after the legs are joined to the seat: it runs up as a narrow V to just under the crotch */
          float wC = wS * smoothstep(uB[19].y - 0.030*HGT/1.7, uB[19].y - 0.125*HGT/1.7, p.y);
          if (wC > 0.0002) { slotC = min(wC*(0.45 + 2.4*clamp(dz/0.05, 0.0, 1.0)) - q.x, dz); slotR = clamp(wC*1.4, 0.0012, 0.010); slotOn = 1.0; } } } }
    if (uG[3].y > uB[20].y - 0.035*HGT) {   /* r152: short legs are two legs: an open slot between them from the hem up. It never cuts into the thigh */
      float up = clamp((p.y - uG[3].y)/max(uB[19].y - 0.035*HGT - uG[3].y, 0.03), 0.0, 1.0);
      lg = smax(lg, min(0.013*HGT/1.7*(1.0 - up*up) - q.x, sdLeg(q, 0.0035)), 0.004);
    }
    /* a full-length leg breaks once on the foot */
    float brk = uG[3].y < 0.09*HGT ? smoothstep(0.0062, 0.0078, uG[4].x) : 0.0, yb = p.y - uG[3].y;   /* r155: a narrow leg (ease 0.006) does not break */
    lg -= brk * 0.0035 * exp(-pow((yb - 0.055)/0.022, 2.0)) * smoothstep(-0.02, 0.03, p.z) * (0.6 + 0.4*cos((q.x - uG[4].z)*40.0));
    d = smin(d, lg, 0.035 + 0.022*smoothstep(uB[19].y - 0.010, uB[19].y + 0.050, p.y));   /* r130 */
    if (slotOn > 0.5) d = smax(d, slotC, slotR);
    if (uG[17].x > 1.5 && uG[17].z > 0.008 && p.y < uG[17].y + 0.02) d = smax(d, min(sdLeg(q, bootEase(p.y, uG[17].y) - 0.0040), uG[17].y - 0.004 - p.y), 0.005);
  } else d = skirtSolid(p, e, uG[3].w, 10.0, uG[4].z);
  gLS = d;
  float sh = max(d, -(d + 0.003 + (LOK > 1.5 ? 0.07 * uG[3].w * max(uB[1].x - p.y, 0.0) : 0.0)));
  sh = max(sh, p.y - uG[3].z);
  sh = max(sh, uG[3].y - p.y);
  return sh;
}
/* what is worn under a top stays under it: above the top's hem it exists only inside the top. Call after sdUpper. */
float lowerUnder(vec3 p){
  float c = sdLower(p);
  if (UPK > 1.5 && uG[9].z < 0.5) { float hem = uG[5].x > 0.5 ? uG[5].y : uG[0].y; c = max(c, min(gUS + 0.0036, p.y - hem - 0.0015)); }
  return c;
}
/* ---- the outer layer: a jacket or a coat, worn over the rest ---- */
float gOS = 1e9;
#define QUILT (0.0355*HGT)
float outerSolid(vec3 p, vec3 q, out float bd, out float sv){
  float e = uG[10].z + uG[14].x * max(uB[1].x - p.y, 0.0)         /* below the hip a coat may widen */
          + uG[14].y * smoothstep(uB[1].x + 0.13, uB[1].x + 0.03, p.y);   /* and from the hip down it clears the trousers under it */
  float rl = uG[10].w * smoothstep(uB[3].x + 0.02, uB[3].x - 0.10, p.y);
  /* a belted coat is drawn in at the waist */
  if (uG[23].y > 0.0) { float c = exp(-pow((p.y - uB[2].x - 0.004)/0.085, 2.0)); rl *= 1.0 - 0.80*c; e -= 0.62 * uG[23].y * c; }
  /* on the shoulders a jacket lies on what is under it: its own cloth, a little padding, no air */
  if (p.y > uB[3].x) e = mix(e, min(e, (UPK > 1.5 ? uG[1].x*0.42 : 0.0) + 0.0068), smoothstep(uB[13].y - 0.050, uB[13].y + 0.012, p.y));
  float d = overThighs(sdTrunk(p, q, e, rl, uG[11].xy), p, e); sv = 1e9;
  if (p.y > uB[3].x) {
    d = smin(d, sdRoundCone(vec3(sqrt(q.x*q.x + 0.0003), q.yz), uB[27].xyz, uB[28].xyz, uB[27].w + e, uB[28].w + e), 0.034);
    /* under a collar the back of a jacket stands up round the root of the neck: no slot between the collar and the back */
    if (uG[11].w > 0.1) d = smin(d, max(sdRoundCone(p, uB[6].xyz, uB[7].xyz, uB[5].z*1.16 + e + 0.003, uB[5].z + e + 0.003), (p.y - uB[5].x - mix(0.028, -0.014, smoothstep(uB[6].z - 0.050, uB[6].z + 0.004, p.z)))*0.62), 0.04);   /* r123 */
  }
  /* a tailored shoulder is built out past the body's own, and squarer */
  if (uG[23].x > 0.0 && p.y > uB[3].x) d = smin(d, sdRoundCone(q, vec3(uB[12].x + 0.040, uB[12].y - 0.008, uB[12].z), vec3(uB[13].x + uG[23].x, uB[13].y + 0.50*uG[23].x, uB[13].z), uB[12].w + e - 0.003, uB[13].w + e), 0.036);
  /* a hem that hangs free breaks into a few broad folds */
  { vec3 abz = torABZ(p.y); float lng = step(uG[10].y, uB[1].x - 0.10);   /* r154: a long coat folds from the hip down, deeper */
    float th = atan(p.x, p.z - abz.z), low = smoothstep(mix(uG[10].y + 0.24, uB[1].x - 0.03, lng), uG[10].y, p.y);
    d -= (1.0 - step(0.5, uG[18].w)) * uG[10].w * low * mix(1.0, 1.9, lng) * (0.0026 + 0.0024*cos(th*7.0 + 1.1*sin(th*2.0 + 0.6))); }
  /* r169: a padded jacket is sewn across into tubes. At each seam the cloth goes in; over the shoulders it is one smooth piece */
  if (uG[18].w > 0.5) { float u = (p.y - uG[10].y)/QUILT, f = u - floor(u + 0.5);
    d += 0.0072*pow(1.0 - abs(2.0*f), 2.2) * (1.0 - smoothstep(uB[13].y - 0.050, uB[13].y - 0.022, p.y)); }
  bd = d;
  if (uG[13].w > 0.5) {
    float s1 = dot(q - uG[12].xyz, uG[13].xyz);
    float sl = sdSleeve(q, uG[12].w);
    vec3 ax = normalize(uB[16].xyz - uB[15].xyz); vec3 w = q - uB[15].xyz; float al = dot(w, ax);
    float ang = atan(w.z - ax.z*al, w.x - ax.x*al);
    float fold = sin(al*96.0 + ang*2.2 + 1.2*sin(al*37.0 - ang*1.3));
    sl -= 0.0016*exp(-al*al/0.0030) * (fold*abs(fold));
    if (uG[18].w > 0.5) { float u = (length(q - uB[14].xyz) - 0.030)/QUILT, f = u - floor(u + 0.5); sl += 0.0058*pow(1.0 - abs(2.0*f), 2.2) * smoothstep(0.045, 0.075, length(q - uB[14].xyz)); }
    sv = sl;
    d = smin(d, max(sl, s1), mix(0.012, 0.034, smoothstep(uB[14].y - 0.12, uB[14].y - 0.035, p.y)));
  }
  return d;
}
/* the neck of an outer layer: an opening round the root of the neck. With no collar its back edge sits high, on the nape */
float outerNeck(vec3 p){
  float rN = uB[5].z, k = uG[11].w > 0.5 ? 0.0 : smoothstep(uB[6].z + 0.016, uB[6].z - 0.030, p.z);
  vec3 high = uG[11].w > 0.1 ? vec3(rN + 0.012, 0.010*HGT, rN + 0.008) : vec3(rN + 0.022, 0.014*HGT, rN + 0.017);   /* under a band that stands, the jacket comes right up to the neck */
  return sdEll(p - vec3(0.0, uB[5].x + 0.008, uB[6].z + 0.006), mix(vec3(rN + 0.032, 0.026*HGT, rN + 0.030), high, k));
}
/* half the gap between the two fronts at a height: they meet (or hang apart) below the break, and open in a V above it */
float frontW(float y){
  float yB = uG[14].z, wN = uB[5].z + 0.034, op = uG[11].z;
  float t = clamp((y - yB)/max(uB[5].x + 0.012 - yB, 0.01), 0.0, 1.0);
  float cut = 0.0;
  if (uG[14].w > 1.5 && uG[14].w < 2.5 && uG[10].y > 0.44*HGT) { float k = smoothstep(uG[10].y + 0.090, uG[10].y, y); cut = 0.048*k*k; }   /* r123: a blazer's fronts curve away to the hem */
  return mix(op, wN, t) + op*0.45*(1.0 - smoothstep(uG[10].y, yB, y)) + cut;
}
/* how wide the lapel lies at a height: nothing at the break, widest on the chest, narrower at the collar */
float lapelW(float y){
  bool tr = uG[14].w > 3.5;   /* r117: a trench coat has lapels too, wider */
  if ((uG[11].w < 0.5 || uG[11].w > 1.5) && !tr) return 0.0;
  float yB = uG[14].z, yN = uB[5].x;
  float w = (tr ? 0.072 : uG[14].w > 2.5 ? 0.068 : 0.062) * smoothstep(yB, yB + 0.085, y) * (1.0 - 0.42*smoothstep(yN - 0.085, yN + 0.01, y));
  /* r123: the notch. Where the lapel ends, the collar begins further in, and widens again above */
  if (!tr) { float u = y - (yN - 0.070*HGT); w *= 1.0 - 0.36*step(0.0, u)*(1.0 - clamp(u/0.026, 0.0, 1.0)); }
  return w;
}
float sdOuter(vec3 p){
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float bd, sv; float d = outerSolid(p, q, bd, sv); gOS = d; gOT = bd;
  if (uG[18].z > 0.5) d -= 0.0024*smoothstep(0.0215, 0.0185, abs(p.y - (uB[2].x + 0.004)))*smoothstep(-0.004, 0.006, sv - bd);   /* the belt of a coat lies on it: on the body, not on the sleeves (r117) */
  vec3 a = uB[6].xyz; float frontM = smoothstep(a.z - 0.005, a.z + 0.03, p.z);
  /* a lapel is the front turned back on itself: one more thickness of cloth along the opening */
  float fw = frontW(p.y), lw = lapelW(p.y), le = q.x - fw;
  if (lw > 0.0) d -= 0.0028 * frontM * smoothstep(0.003, -0.003, le - lw) * step(-0.004, le);
  if (uG[11].w > 0.5 && p.y > uB[5].x - 0.05) {
    /* behind the neck the collar is one more thickness of cloth lying on the jacket. It ends in an edge below the nape and on the shoulders */
    float cz = uB[6].z + 0.18*(p.y - uB[6].y); vec2 hh = vec2(p.x, p.z - cz); float rr = length(hh), fr = hh.y/max(rr, 1e-4);
    float reg = length(vec2(rr/(uB[5].z*1.16 + 0.045), (p.y - uB[5].x - 0.004)/0.031)) - 1.0;
    d -= 0.0030 * smoothstep(0.035, -0.035, reg) * smoothstep(0.10, -0.38, fr);
  }
  float sh = max(d, -(d + 0.0042));
  if (uG[13].w > 0.5) {
    float s1 = dot(q - uG[12].xyz, uG[13].xyz);
    sh = max(sh, min(uG[10].y - p.y, max(sv, s1) - bd + 0.002));
    sh = max(sh, min(min(s1 + 0.0036, 0.0006 - s1), min(-(sv + 0.003), bd - 0.022)));   /* the cuff is open at its end, but only clear of the body: against a hip it stays whole */
  } else { sh = max(sh, uG[10].y - p.y); sh = max(sh, min(-sdArm(q, 0.016), p.y - (uB[3].x - 0.16))); }   /* no sleeves: an armhole at the shoulder, and nothing cut lower down */
  float back = outerNeck(p);
  float cutF = max(le, a.z - 0.004 - p.z);
  sh = smax(sh, -min(back, cutF), 0.003);
  if (uG[11].w > 0.5 && p.y > uB[5].x - 0.07) sh = smin(sh, sdCollarG(p, 0.011), 0.006);
  else if (uG[11].w > 0.1 && p.y > uB[5].x - 0.07) sh = smin(sh, max(sdStand(p), -cutF), 0.006);
  return sh;
}
/* ---- shoes: the foot's own last, a little larger; a boot goes on up the leg ---- */
/* a pointed toe: the last is drawn out past the toes and narrowed to its tip. Returns the last's own point, and how much it was squeezed */
vec3 toeWarp(vec3 f, out float k){
  float H = HGT, pt = max(uG[17].w, 0.0) /* r170: under 0 marks a sandal */, zb = 0.058*H, tz = max(f.z - zb, 0.0), t = clamp(tz/(0.060*H), 0.0, 1.0);
  float cx = uB[21].x + (0.0045 - 0.0085*smoothstep(0.25, 0.90, pt))*H;   /* r125: the tip of a pointed shoe lies toward the big toe, not at the outer edge */
  k = 1.0 + pt*1.7*t*t;
  /* r125: the toe begins smoothly (the height and the length changed at one line, which showed as a crease across the shoe) */
  return vec3(cx + (f.x - cx)*k, f.y*(1.0 + 0.45*pt*t*t*(3.0 - 2.0*t)), zb + (f.z < zb ? f.z - zb : tz/(1.0 + 0.55*pt*smoothstep(0.0, 0.5, t))));
}
float gShoe = 0.0;   /* which part of the shoe was read last: 0 the upper, 1 the sole, 2 the heel */
float sdShoes(vec3 p){
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float top = uG[17].y;
  if (p.y > top + 0.02) return p.y - top;
  float H = HGT, sole = uG[20].x, rise = uG[20].y, k; vec3 a = uB[21].xyz, f = footFrame(q), g = toeWarp(f, k);
  bool thin = uG[17].x < 1.5 && uG[17].z > 0.045 && uG[20].w < 0.5;   /* r140: a flat shoe or a court shoe: thin leather, and a thin sole that lies under the shoe, not round it */
  float upT = thin ? 0.0026 : 0.0036;
  float d = (footLast(g) - upT) / k; gShoe = 0.0;
  bool sandal = uG[17].w < -0.5;
  if (sandal) {
    /* r170, a sandal: the foot is bare. A band over the toes, a band over the instep, a strap round the ankle, and a narrow strap up the back of the heel */
    float body = smin(footLast(g), sdLeg(q, 0.0), 0.010), sh = abs(body - 0.0021) - 0.0010;
    float bands = min(abs(f.z - 0.0660*H) - 0.0086*H, abs(f.z - 0.0315*H) - 0.0058*H);
    float ank = abs(p.y - (a.y + 0.0050*H)) - 0.0034*H;
    float back = max(max(f.z + 0.0150*H, abs(f.x - a.x + 0.001*H) - 0.0085*H), p.y - (a.y + 0.0050*H));
    d = max(sh, min(min(bands, ank), back));
    d = max(d, 0.0010*H - f.y);
  } else
  if (uG[17].x > 1.5) {
    if (uG[17].z > 0.001) {
      float ez = bootEase(p.y, top), tl = top + 0.10*clamp(f.z, -0.045, 0.045);
      d = smin(d, sdLeg(q, ez), 0.012); d = max(d, p.y - tl);
      d = max(d, -max(sdLeg(q, ez - 0.0032), tl - 0.030 - p.y));                                             /* the open top: the leg stands in it */
    } else { d = smin(d, sdLeg(q, 0.0040), 0.012); d = max(d, p.y - top); }
  }
  else if (uG[17].z > 0.001) {
    /* a low shoe is open over the instep: its edge runs low along the sides, comes round in front of the ankle, and rises behind to hold the heel */
    float lx = f.x - a.x - 0.003*H, zv = uG[17].z*H - (uG[17].z < 0.035 ? 36.0 : 62.0)*lx*lx/H;   /* r126: the front of a loafer's opening is a wide curve */                                  /* seen from above, the opening is round at its front */
    float yl = mix(top, mix((uG[17].z < 0.035 ? 0.0270 : 0.0225)*H, 0.012*H, smoothstep(0.004*H, uG[17].z*H - 0.004*H, f.z)), smoothstep(-0.032*H, 0.002*H, f.z));
    d = smax(d, min(f.y - yl, zv - f.z), 0.0025);
  } else d = max(d, p.y - top);
  /* the sole: the outline of the shoe seen from above, as thick as it is made */
  float tpt = max(uG[17].w, 0.0)*smoothstep(0.30, 1.0, clamp((f.z - 0.058*H)/(0.060*H), 0.0, 1.0));   /* r125: toward a pointed tip the sole is thin and ends under the upper */
  float fp = (footLast(vec3(g.x, (thin ? 0.0070 : 0.0105)*H, g.z)) - upT) / k - (uG[20].w > 1.5 ? 0.0035 : uG[20].w > 0.5 ? 0.0006 : thin ? 0.0002 : 0.0012) + 0.0032*tpt;
  float sl = max(fp, max(f.y - (uG[20].w > 0.5 && uG[20].w < 1.5 ? 0.0086 : sandal ? 0.0014 : thin ? 0.0036 : 0.0052)*H*(1.0 - 0.60*tpt), -sole - f.y)) - 0.0008;   /* r123: the sole of a sports shoe comes up its side */
  if (sl < d) gShoe = 1.0; d = min(d, sl);
  if (rise > 0.011) {
    /* the heel: a block under the heel bone, narrower where it meets the floor */
    float low = sole + rise, t = clamp(-p.y/low, 0.0, 1.0), hw = uG[20].z;
    vec2 c = vec2(a.x - 0.001*H, mix(-0.0185*H, hw < 0.010 ? -0.0285*H : -0.0200*H, t)), hs = mix(vec2(0.0150*H, 0.0175*H), vec2(hw, hw*1.12), pow(t, hw < 0.010 ? 0.55 : 1.0));
    vec2 dd = abs(f.xz - c) - hs + 0.0035;
    float hb = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - 0.0035;
    hb = max(hb, max(p.y - 0.0075*H, -low - p.y));
    if (hb < d) gShoe = 2.0; d = min(d, hb);
  }
  return d;
}
/* ---- a belt: a band of leather lying on the waist, with a frame buckle at the front ---- */
float beltFrame(vec3 p){ vec2 b = abs(vec2(p.x + 0.004, p.y - uG[22].z)) - vec2(0.0118, uG[22].y*0.5 + 0.0022); return abs(length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.0020) - 0.0017; }
float sdBelt(vec3 p){
  float hh = uG[22].y*0.5, base = uG[22].w > 0.5 ? gUT : gLS, dy = abs(p.y - uG[22].z) - hh;
  if (dy > 0.03) return dy;
  float band = max(abs(base - 0.0028) - 0.0015, dy) - 0.0005;
  float buck = max(max(beltFrame(p), abs(base - 0.0058) - 0.0020), -p.z);
  return min(band, buck);
}
/* ---- a bag. 1: carried in the hand, by a handle. 2: worn across the body on a long strap. 3: a pack on the back ---- */
vec3 bagLocal(vec3 p){ vec3 l = p - uG[24].xyz; float cs = cos(uG[24].w), sn = sin(uG[24].w); return vec3(cs*l.x - sn*l.z, l.y, sn*l.x + cs*l.z); }
float sdPack(vec3 p);
float sdBag(vec3 p){
  if (uG[21].x > 2.5) return sdPack(p);
  vec3 hs = uG[21].yzw, l = bagLocal(p); float d = 1e9;
  if (uG[21].x > 1.5) {
    /* the strap lies on whatever is worn outermost, from one shoulder down across to the other hip */
    float base = OUK > 0.5 ? gOT : gUT;
    float st = max(abs(dot(p.xy, uG[25].xy) - uG[25].z) - 0.0085, abs(base - 0.0034) - 0.0016);
    d = max(st, uG[25].w - p.y);
  }
  float far = length(l) - (length(hs) + 0.14); if (far > 0.05) return min(d, far);
  /* the body of the bag: a box with soft edges, a little narrower toward its top */
  float up = smoothstep(-hs.y, hs.y, l.y);
  vec3 bq = abs(vec3(l.x/(1.0 - 0.08*up), l.y, l.z/(1.0 - 0.30*up))) - hs + 0.011;
  d = min(d, (length(max(bq, 0.0)) + min(max(bq.x, max(bq.y, bq.z)), 0.0) - 0.011)*0.85);
  if (uG[21].x < 1.5) {
    /* a rolled handle: an arch from end to end of the top, high enough for a hand */
    vec2 e2 = vec2(l.x/uG[25].x, (l.y - hs.y + 0.006)/uG[25].y); float ring = (length(e2) - 1.0)*min(uG[25].x, uG[25].y);
    d = min(d, max(length(vec2(ring, l.z)) - uG[25].z, hs.y - 0.008 - l.y));
  }
  return d;
}
/* ---- a pack on the back (bag 3): its body behind the shoulders, a padded strap over each shoulder, and a narrow strap from each
   padded one round under the arm to the bottom of the pack. From the front only the straps show; the pack shows when the figure turns ---- */
float gPk = 0.0;                 /* which part of the pack was read last: 0 its body, 1 a padded strap, 2 a narrow strap */
vec3 packLocal(vec3 p){ return vec3(p.x, p.y - uG[24].y, uG[24].z - p.z + uG[24].w*(p.y - (uG[24].y - uG[21].z))); }   /* z: how far behind the face that lies on the back */
float sdPack(vec3 p){
  vec3 hs = uG[21].yzw, q = vec3(abs(p.x), p.y, p.z); float xs = uG[24].x, yE = uG[25].x, d = 1e9; gPk = 0.0;
  /* the straps lie on whatever is worn outermost */
  bool bare = OUK < 0.5 && UPK < 1.5; float g = OUK > 0.5 ? gOT : gUT;
  if (bare || g > 1e8) g = sdTrunk(p, q, 0.0, 0.0, vec2(0.0));
  float yTopP = uG[24].y + hs.y;
  if (p.y > yE - 0.04) {
    /* a padded strap: it goes over the middle of the shoulder and comes down the front beside the chest, a little outward. Behind, it ends at the top of the pack */
    float xc = xs + 0.085*max(uB[13].y - p.y, 0.0), lowEnd = p.z > uB[13].z ? yE : yTopP - 0.10;
    float pad = p.z > uB[13].z ? smoothstep(yE, yE + 0.055, p.y) : 1.0, tS = mix(0.0022, 0.0048, pad);      /* toward its end in front it narrows and thins to the narrow strap */
    float st = max(abs(g - 0.0010 - tS) - tS, abs(q.x - xc) - mix(0.0120, 0.0235, pad));
    st = smax(st, lowEnd - p.y, 0.004);
    d = st*0.85; gPk = 1.0;
  }
  /* a narrow strap: from the end of the padded one, round the side under the arm, down to the bottom corner of the pack.
     Pulled tight, it winds round the chest and falls evenly as it goes */
  { float thA = uG[25].z, thB = uG[25].w, yA = yE + 0.006, yB2 = uG[24].y - hs.y*0.72;
    float th = atan(q.x, p.z - uB[3].w), t = (th - thA)/(thB - thA);
    if (t > -0.06 && t < 1.06) {
      float ws = max(abs(g - 0.0030) - 0.0022, (abs(p.y - mix(yA, yB2, t)) - 0.0125)*0.80);
      ws = max(ws, max(-t, t - 1.0)*0.12);
      if (ws*0.85 < d) { d = ws*0.85; gPk = 2.0; } } }
  vec3 l = packLocal(p);
  float far = length(vec3(l.x, l.y, l.z - hs.z)) - (length(hs) + 0.07); if (far > 0.05) return min(d, far);
  /* the body: narrower and less deep toward its top, round at every edge. A pocket lies on the outside of its lower half */
  float up = smoothstep(-hs.y, hs.y, l.y), dep = hs.z*(1.0 - 0.40*up*up), wid = hs.x*(1.0 - 0.15*up*up), rr = min(0.042, hs.z*0.62);
  vec3 bq = abs(vec3(l.x, l.y, l.z - dep)) - vec3(wid, hs.y, dep) + rr;
  float bd = length(max(bq, 0.0)) + min(max(bq.x, max(bq.y, bq.z)), 0.0) - rr;
  vec3 pq = abs(vec3(l.x, l.y + hs.y*0.36, l.z - 2.0*dep)) - vec3(hs.x*0.72, hs.y*0.44, 0.024) + 0.022;
  bd = smin(bd, length(max(pq, 0.0)) + min(max(pq.x, max(pq.y, pq.z)), 0.0) - 0.022, 0.014);
  /* a loop at the top, to lift it by */
  bd = min(bd, max(length(vec2(length(vec2(l.x, l.y - hs.y + 0.006)) - 0.030, l.z - 0.024)) - 0.0042, hs.y - 0.004 - l.y));
  if (bd*0.8 < d) { d = bd*0.8; gPk = 0.0; }
  return d;
}
/* ---- a scarf. 1: wound once round the neck, its two ends hanging down the front, over whatever is worn. 2: wound round the neck, its ends
   crossed on the chest and put inside the coat ---- */
#define SC 30
#define SCK uG[SC].x
float gSc = 0.0;                 /* which part of the scarf was read last: 0 the loop round the neck, 1 and 2 the two ends, 3 the part inside the coat */
vec3 gScUV = vec3(0.0);          /* and the place on its cloth: across it, along it (both in metres), and a third number: the angle round the neck, or the height above the end */
/* the loop round the neck: high on the nape, lower and fuller under the chin, gathered into two or three soft folds along its length */
float scarfLoop(vec3 p){
  float bulk = uG[SC+2].x, tk = step(1.5, SCK);
  float cz = uB[6].z + 0.18*(p.y - uB[6].y);
  vec2 h = vec2(p.x, p.z - cz); float r = length(h), fr = h.y/max(r, 1e-4), th = atan(h.x, h.y);
  float f = smoothstep(-0.7, 0.9, fr);
  float yc = uB[5].x + mix(0.043, 0.002 + 0.012*tk, f) + 0.004*sin(2.0*th + 1.0) + 0.006*sin(th - 0.4);      /* it is wound, not a ring: one side is a little higher */
  vec2 rad = vec2(mix(0.0170, 0.0290, f)*(1.0 + 0.10*sin(3.0*th + 1.3)), mix(0.036, 0.046, f)) * mix(1.0, bulk, 0.75) * (1.0 - 0.27*tk);
  rad.y = min(rad.y, HGT - 0.124*HGT*uB[18].w - 0.002 - uB[5].x + 0.010*(1.0 - f));      /* under the chin it has only the room the neck gives it */
  float rc = uB[5].z*1.10 + 0.004 + rad.x + 0.006*f;
  vec2 cs = vec2(r - rc, p.y - yc);
  float ph = atan(cs.y/rad.y, cs.x/rad.x);
  float d = (length(cs/rad) - 1.0)*rad.x;
  d -= bulk*(0.0040*cos(3.0*ph + th + 0.8*sin(2.0*th + 0.6) + 0.5) + 0.0014*cos(5.0*ph - 2.0*th + 1.1));
  gScUV = vec3(ph*rad.y, th*rc, th);
  return d*0.8;
}
/* one hanging end. It lies on the surface "base". e: x at its top, how far it runs outward for each metre down, the height where it ends, how wide it is (1 = usual).
   off: how far it stands off the surface (one end lies over the other) */
float gScX = 0.0;                /* the middle line of the end that was read last */
float scarfEnd(vec3 p, float base, vec4 e, float seed, float off){
  float bulk = uG[SC+2].x, yT = uB[5].x + 0.012;
  float t = clamp((yT - p.y)/(yT - e.z), 0.0, 1.0);
  float xc = e.x + e.y*(yT - p.y) + 0.004*sin(5.0*t + seed), w = mix(0.030, 0.050, pow(t, 0.55))*e.w;      /* gathered at the neck, spread out at the end */
  float u = (p.x - xc)/w; gScX = xc;
  float fold = 0.5 + 0.5*cos(u*4.4 + seed + 1.6*t);                            /* two soft folds along it */
  float yE = e.z + 0.011*u*sin(seed*3.0 + 1.0);                                 /* the end is not cut quite level */
  float fr = smoothstep(0.036, 0.030, p.y - yE);                                /* the fringe: single threads, thinner than the cloth */
  float th = (mix(0.0068, 0.0040, t) + 0.0044*fold*(1.0 - 0.6*t)) * bulk * (1.0 - 0.45*fr) * mix(0.50, 1.0, smoothstep(0.04, 0.30, t));
  float d = abs(base - off - th) - th;
  d = smax(d, abs(p.x - xc) - w, 0.006);
  d = smax(d, yE - p.y, 0.003);
  return max(smax(d, p.y - yT, 0.010), -p.z);
}
float sdScarf(vec3 p){
  float yHi = uB[5].x + 0.100, yLo = min(uG[SC].z, uG[SC].w) - 0.012;
  vec3 bb = abs(p - vec3(0.0, 0.5*(yLo + yHi), 0.04)) - vec3(0.17, 0.5*(yHi - yLo), 0.28);
  float far = length(max(bb, 0.0)); if (far > 0.04) return far;
  float d = scarfLoop(p); gSc = 0.0;
  vec3 q = vec3(abs(p.x), p.y, p.z); float yT = uB[5].x + 0.012;
  if (SCK < 1.5) {
    /* the ends lie on whatever is worn outermost, down to the fullest part of the chest. Below it they hang straight, clear of the waist */
    float eb = max(q.x - 0.122, -p.z); if (eb > 0.02) return min(d, eb);      /* far to the side of the ends, or behind them: they are no nearer than this */
    bool bare = OUK < 0.5 && UPK < 1.5;
    float g = OUK > 0.5 ? gOT : gUT, eS = OUK > 0.5 ? uG[10].z : bare ? 0.0 : uG[1].x, yB = uB[25].y;
    if (bare) g = sdTrunk(p, q, 0.0, 0.0, vec2(0.0));
    float w = smoothstep(yB + 0.012, yB - 0.050, p.y);
    if (w > 0.0) { vec3 pc = vec3(p.x, max(p.y, yB), p.z); g = mix(g, min(g, sdTrunk(pc, vec3(q.x, pc.y, q.z), eS, 0.0, vec2(0.0))), w); }
    vec4 eA = vec4(-0.031, -0.052, uG[SC].z, 1.06), eB = vec4(0.028, 0.044, uG[SC].w, 0.90);
    float e1 = scarfEnd(p, g, eA, 0.3, 0.0022), x1 = gScX, e2 = scarfEnd(p, g, eB, 2.1, 0.0010), x2 = gScX;
    if (e1 < d && e1 <= e2) { gSc = 1.0; gScUV = vec3(p.x - x1, p.y, p.y - eA.z - 0.011*(p.x - x1)/0.053*sin(1.9)); }
    else if (e2 < d) { gSc = 2.0; gScUV = vec3(p.x - x2, p.y, p.y - eB.z - 0.011*(p.x - x2)/0.045*sin(7.3)); }
    d = smin(d, min(e1, e2), mix(0.005, 0.017, smoothstep(yT - 0.105, yT - 0.045, p.y)));      /* near the loop the ends run into it softly */
  } else {
    /* inside the coat: the two ends cross on the chest and fill the opening between the fronts. In the opening they stand a little proud of the coat;
       at its edges they pass under it */
    float yN = uB[5].x, yBk = uG[14].z, le = q.x - frontW(p.y), bulk = uG[SC+2].x;
    vec2 dir = normalize(vec2(-0.075, yBk - yN)); float s = (p.x - 0.040)*dir.y - (p.y - yN)*dir.x;      /* one end lies over the other along this line */
    float lim = mix((0.0036 + 0.0046*smoothstep(-0.0035, 0.0035, s))*bulk, -0.0056, smoothstep(-0.016, 0.000, le));
    float fill = max(gOT - lim, 0.0010 - gUT);
    fill = max(fill, le - 0.030);
    fill = smax(fill, uG[SC].z - p.y, 0.004);
    fill = max(max(fill, p.y - (yN + 0.014)), -p.z);
    if (fill < d) { gSc = 3.0; bool over = s > 0.0; float sx = over ? p.x - 0.040 : -p.x - 0.040; gScUV = vec3(sx*dir.y - (p.y - yN)*dir.x, sx*dir.x + (p.y - yN)*dir.y, p.y - uG[SC].z); }
    d = smin(d, fill, 0.006);
  }
  return d;
}
/* ---- things worn on the head. 1: a baseball cap. 2: a knitted hat. 3: a sun hat with a wide brim ----
   A hat is fitted to the skull itself, the same forms the head is drawn from, so it sits on a small head as it sits on a large one.
   uG[HD]:   which hat, how much of its second colour shows, where the front of a cap is (z, at the height of its edge), how far it stands above the box round the figure
   uG[HD+1]: its cloth, its thickness, the height of its edge beside the middle of the skull, how fast the edge falls toward the back
   uG[HD+2]: the brim: its length, half its width, its tilt, how far its sides hang
   uG[HD+3]: how far the crown stands above the skull, the height of a band, the radius of a pom-pom, where the edge begins to fall (in front of the middle of the skull) */
#define HD 26
#define HDK uG[HD].x
float gHat = 0.0, gHatB = 0.0;   /* which part of the hat was read last: 0 the crown, 1 the brim, 2 a button, a band or a pom-pom. And how far inside the outline of the brim, seen from above */
float sdSkull(vec3 p){
  float hd = smin(sdEll(p - uB[8].xyz, uB[9].xyz), sdEll(p - uB[10].xyz, uB[11].xyz), uB[26].y);
  return smin(hd, length(p - vec3(0.0, HGT - 0.1115*HGT*uB[18].w, 0.0300*HGT*uB[18].w)) - 0.0100*HGT*uB[18].w, 0.05*HGT);
}
/* a form between an ellipsoid and a box: with n = 2 it is the ellipsoid, with more it is fuller at its shoulders */
float sdSup(vec3 p, vec3 r, float n){
  vec3 q = abs(p)/r + 1e-5, qn = pow(q, vec3(n - 1.0)); float f = pow(dot(qn, q), 1.0/n);
  return (f - 1.0) / max(length(qn/r)*pow(f, 1.0 - n), 1e-4);
}
/* the line where a hat ends on the head: level in front, and from a certain place it falls toward the nape */
float hatEdge(float z){ float u = uB[8].z + uG[HD+3].w - z; return uG[HD+1].z - uG[HD+1].w*0.5*(u + sqrt(u*u + 0.0003)); }
float sdHat(vec3 p){
  vec3 C = uB[8].xyz, R = uB[9].xyz; float t = uG[HD+1].y, S = HGT*uB[18].w;
  float far = length(p - C) - (R.z + uG[HD+2].x + uG[HD+3].x + 2.0*uG[HD+3].z + 0.03); if (far > 0.05) return far;
  float hd = sdSkull(p), yE = hatEdge(p.z), d; gHat = 0.0; gHatB = 0.0;
  if (HDK < 1.5) {
    /* a cap: six panels over the skull. The two in front are stiffened, so the crown stands a little higher than the head and forward of it */
    float lift = uG[HD+3].x;
    float crown = smin(hd - t, sdSup(p - C - vec3(0.0, 0.0, 0.0025*S), R + vec3(t + 0.0034*S, t + lift, t + 0.0016*S), 2.7), 0.010);
    d = smax(crown, yE - p.y, 0.0028);
    /* the button where the six panels meet */
    float bt = sdEll(p - vec3(0.0, C.y + R.y + t + lift - 0.0006, C.z + 0.0025*S), vec3(0.0038, 0.0019, 0.0038)*S);
    if (bt < d) gHat = 2.0; d = min(d, bt);
    /* the brim: a stiff plate sewn to the front of the crown. It tilts down, and its sides hang lower than its middle */
    float L = uG[HD+2].x, W = uG[HD+2].y, Lz = L + 0.0115*S, zF = uG[HD].z, yF = hatEdge(zF);
    float plan = ellD(vec2(p.x, p.z - (zF + L - Lz)), vec2(W, Lz));
    float yb = yF + 0.0020 - uG[HD+2].z*(p.z - zF) - uG[HD+2].w*p.x*p.x;
    vec2 sl = vec2(plan + 0.0012, (abs(p.y - yb) - 0.0019)*0.80 + 0.0012);
    float brim = length(max(sl, 0.0)) + min(max(sl.x, sl.y), 0.0) - 0.0012;
    if (brim < d) { gHat = 1.0; gHatB = -plan; } d = smin(d, brim, 0.0035);   /* sewn on: no slot between the brim and the crown */
  } else if (HDK < 2.5) {
    /* a knitted hat: it lies close on the skull and stands a little above it. Its edge is turned up: a band of two thicknesses */
    float lift = uG[HD+3].x, band = uG[HD+3].y, pom = uG[HD+3].z;
    float crown = smin(hd - t, sdSup(p - C - vec3(0.0, 0.0, -0.0015*S), R + vec3(t, t + lift, t), 2.3), 0.014);
    d = smax(crown, yE + 0.002 - p.y, 0.005);
    if (band > 0.001) {
      float bd = smax(crown - 0.0024*S, max(yE - p.y, p.y - yE - band), 0.0045);   /* measured from the crown, not from the skull: the band shows all the way round */
      if (bd < d) gHat = 2.0; d = min(d, bd);
    }
    if (pom > 0.001) {
      float pd = length(p - vec3(0.0, C.y + R.y + t + lift + pom*0.72, C.z - 0.0015*S)) - pom;
      if (pd < d) gHat = 3.0; d = min(d, pd);
    }
  } else {
    /* a sun hat: an oval crown with a flat top and a round shoulder, and a wide brim that hangs a little all round */
    float lift = uG[HD+3].x, L = uG[HD+2].x, yTop = HGT + lift, rs = 0.012*S;
    vec2 q = vec2(p.x, p.z - C.z), ab = R.xz + vec2(t + 0.0016*S, t + 0.0026*S);
    float up = clamp((p.y - yE)/max(yTop - yE, 0.01), 0.0, 1.0);
    float col = ellD(q, ab*(1.0 - 0.09*up));
    vec2 w = vec2(col + rs, p.y - yTop + rs);
    float crown = min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - rs;
    crown = smin(crown, hd - t, 0.008);
    d = smax(crown, yE - p.y, 0.003);
    float bd = ellD(q, ab), ph = atan(q.x, q.y), out_ = max(bd, 0.0);
    float yb = yE + 0.0030 - uG[HD+2].z*out_ - uG[HD+2].w*out_*out_ - 0.0050*smoothstep(0.015, L, out_)*sin(ph*3.0 + 0.9);
    vec2 sl = vec2(bd - L + 0.0014, (abs(p.y - yb) - 0.0017)*0.78 + 0.0014);
    float brim = length(max(sl, 0.0)) + min(max(sl.x, sl.y), 0.0) - 0.0014;
    if (brim < d) { gHat = 1.0; } d = min(d, brim); gHatB = bd;
    /* a ribbon round the foot of the crown */
    float band = uG[HD+3].y;
    if (band > 0.001 && gHat < 0.5 && p.y - yE < band && p.y - yE > 0.0045 && bd > -0.02) gHat = 2.0;
  }
  return d;
}
/* the turntable: a disc a thumb thick. When it is out, the floor lies that much lower, so the feet stay at nought */
#define FLOOR (-0.0245*step(0.5, uFlags.y))
float sdPlate(vec3 p){ vec2 d = vec2(length(p.xz - vec2(0.0, 0.015)) - 0.2385, abs(p.y + 0.010) - 0.0125); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.0018; }
float sdBooth(vec3 p){ return smin(p.y - FLOOR, p.z + uBooth.x, uBooth.y); }
/* the figure stands on a turntable: it turns about its own axis, and the booth and the lamp stay where they are */
vec3 turnBy(vec3 d, float a){ float c = cos(a), s = sin(a); return vec3(c*d.x - s*d.z, d.y, s*d.x + c*d.z); }
vec3 toFig(vec3 p){ p.y -= LIFT; if (uFlags.w == 0.0) return p; return turnBy(p - vec3(0.0, 0.0, 0.015), uFlags.w) + vec3(0.0, 0.0, 0.015); }
#define PKZ (uG[21].x > 2.5 ? 0.10 : 0.0)   /* a pack stands out behind the figure: the space that is searched is that much deeper */
float boxD(vec3 p){ float hu = 0.5*uG[HD].w; vec3 bb = abs(p - vec3(0.0, HGT*0.5 + hu, 0.02 - 0.5*PKZ)) - vec3(0.62, HGT*0.5 + 0.02 + LIFT + hu, 0.32 + 0.5*PKZ); return length(max(bb, 0.0)); }
float mapFig(vec3 p){
  p = toFig(p);
  float db = boxD(p); if (db > 0.12) return db;
  float d = 1e9;
  if (uFlags.x > 0.5) d = sdBody(p);
  /* a garment is read only where it can be the nearest thing: no shirt at the feet, no trousers at the head. Each garment has a lowest
     and a highest point; where this place is further from that span than from the body, the garment cannot be the nearest.
     A strap across the body lies on the garments also past their hems, so with one every garment is read everywhere */
  bool everywhere = (uG[21].x > 1.5 && uG[21].x < 2.5) || UPK < 1.5;
  if (UPK > 0.5) {
    float lo = min(uG[5].x > 0.5 ? uG[5].y : uG[0].y, uG[6].y - 0.08) - 0.05;
    if (everywhere || (p.y > lo - d && p.y < uB[5].x + 0.10 + d)) d = min(d, sdUpper(p)); else { gUS = 1e9; gUT = 1e9; }
  }
  if (LOK > 0.5) { if (everywhere || (p.y > uG[3].y - 0.05 - d && p.y < uG[3].z + 0.05 + d)) d = min(d, lowerUnder(p)); else gLS = 1e9; }
  if (OUK > 0.5) {
    float lo = min(uG[10].y, uG[13].w > 0.5 ? uG[12].y - 0.08 : 1e9) - 0.05;
    if (everywhere || (p.y > lo - d && p.y < uB[5].x + 0.10 + d)) d = min(d, sdOuter(p)); else gOT = 1e9;
  }
  if (SHK > 0.5) d = min(d, sdShoes(p));
  if (uG[22].x > 0.5) d = min(d, sdBelt(p));
  if (uG[21].x > 0.5) d = min(d, sdBag(p));
  if (HDK > 0.5) d = min(d, sdHat(p));
  if (SCK > 0.5) d = min(d, sdScarf(p));
  if (uFlags.y > 0.5) d = min(d, sdPlate(p + vec3(0.0, LIFT, 0.0)));
  return d;
}
vec2 mapFigId(vec3 p){
  p = toFig(p);
  vec2 r = vec2(1e9, 0.0);
  if (uFlags.x > 0.5) r = vec2(sdBody(p), 1.0);
  bool everywhere = (uG[21].x > 1.5 && uG[21].x < 2.5) || UPK < 1.5; float d0 = r.x, cu = 1e9;
  if (UPK > 0.5) {
    float lo = min(uG[5].x > 0.5 ? uG[5].y : uG[0].y, uG[6].y - 0.08) - 0.05;
    if (everywhere || (p.y > lo - d0 && p.y < uB[5].x + 0.10 + d0)) cu = sdUpper(p); else { gUS = 1e9; gUT = 1e9; }
  }
  if (LOK > 0.5) { if (everywhere || (p.y > uG[3].y - 0.05 - d0 && p.y < uG[3].z + 0.05 + d0)) { float c = lowerUnder(p); if (c < r.x) r = vec2(c, 3.0); } else gLS = 1e9; }
  if (cu < r.x) r = vec2(cu, 2.0);
  if (SHK > 0.5) { float c = sdShoes(p); if (c < r.x) r = vec2(c, 7.0); }
  if (OUK > 0.5) {
    float lo = min(uG[10].y, uG[13].w > 0.5 ? uG[12].y - 0.08 : 1e9) - 0.05;
    if (everywhere || (p.y > lo - d0 && p.y < uB[5].x + 0.10 + d0)) { float c = sdOuter(p); if (c < r.x) r = vec2(c, 6.0); } else gOT = 1e9;
  }
  if (uG[22].x > 0.5) { float c = sdBelt(p); if (c < r.x) r = vec2(c, 9.0); }
  if (uG[21].x > 0.5) { float c = sdBag(p); if (c < r.x) r = vec2(c, 8.0); }
  if (HDK > 0.5) { float c = sdHat(p); if (c < r.x) r = vec2(c, 10.0); }
  if (SCK > 0.5) { float c = sdScarf(p); if (c < r.x) r = vec2(c, 11.0); }
  if (uFlags.y > 0.5) { float c = sdPlate(p + vec3(0.0, LIFT, 0.0)); if (c < r.x) r = vec2(c, 4.0); }
  return r;
}
/* the kind of thing at a point of the figure's surface, and the direction of the surface there: five readings of the figure from one call.
   The first is at the point itself, for the kind. Four are at the corners of a tetrahedron around it: (1,-1,-1), (-1,-1,1), (-1,1,-1), (1,1,1) */
vec3 nrmIdFig(vec3 p, float e, out float id){
  vec3 n = vec3(0.0); id = 0.0;
  for (int i = ZERO; i < 5; i++) {
    vec3 k = i == 0 ? vec3(0.0) : vec3(i == 1 || i == 4 ? 1.0 : -1.0, i > 2 ? 1.0 : -1.0, i == 2 || i == 4 ? 1.0 : -1.0);
    vec2 r = mapFigId(p + k*e);
    if (i == 0) id = r.y; else n += k*r.x;
  }
  return normalize(n);
}
vec3 camRay(vec2 uv){ return normalize(vec3((uv.x + uLens.z)*uLens.x, (uv.y + uLens.w)*uLens.y, -1.0)); }
vec2 boxT(vec3 ro, vec3 rd){
  vec3 c = vec3(0.0, HGT*0.5 + LIFT*0.5 + 0.5*uG[HD].w, 0.02), hsz = vec3(0.68, HGT*0.5 + 0.06 + LIFT*0.5 + 0.5*uG[HD].w, uFlags.w == 0.0 ? 0.38 + PKZ : 0.70);
  vec3 inv = 1.0/rd, t0 = (c - hsz - ro)*inv, t1 = (c + hsz - ro)*inv;
  vec3 a = min(t0, t1), b = max(t0, t1);
  return vec2(max(max(a.x, a.y), a.z), min(min(b.x, b.y), b.z));
}
`;

  const FS_G = COMMON + `
in vec2 vUv;
layout(location = 0) out vec4 o0;   /* normal, distance */
layout(location = 1) out vec4 o1;   /* what it is, shade of the weave, second colour, cloth */
uniform sampler2D tZ; uniform float uZon;   /* the guide: where the rays of this block of pixels can start, or that there is nothing for them to find */
float hash3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float lineAt(float d, float w){ float px = uFlags.z; return (1.0 - smoothstep(w, w + px*1.3, abs(d))) * clamp(w*4.5/px, 0.0, 1.0); }
/* ---- the cloth engine ----
   Every point of a garment has a place on its cloth: u across it (round the body, an arm or a leg) and v along it, in metres.
   A weave is a rule for which thread lies on top where two threads cross. A pattern is a rule for the colour of each thread.
   A seam is a line in the cloth with rows of stitches beside it. Each is drawn at the size it really has, and each fades to
   its average when it becomes smaller than a pixel. */
float gPx = 0.001;   /* how much of the surface one pixel covers here, in metres: more where the surface turns away from the eye */
float see(float size){ return smoothstep(1.4, 2.8, size/gPx); }    /* how much of one detail of this size a pixel can show */
float seeP(float period){ return smoothstep(2.5, 5.0, period/gPx); }   /* the same for a thing that repeats: it must fade before its repeat is near the size of a pixel, or false rings appear */
float hash2(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vn2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y); }
/* creases: thin lines where a noise turns over. 1 on a crease */
float crease(vec2 x, float w){ return (1.0 - smoothstep(0.0, w, abs(vn2(x) - 0.5)*2.0)) * smoothstep(0.40, 0.74, vn2(x*0.31 + 5.3)); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba*clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0)); }
/* a knit: each column is a chain of stitches, and each stitch is a V of two legs */
void knit(vec2 g, float W, float amt, inout float shade, inout vec2 b){
  float s = seeP(W); if (s <= 0.0) return;
  vec2 k = vec2(g.x/W, g.y/(W*0.74)); float a = fract(k.x) - 0.5;
  float sv = seeP(W*0.52);                                    /* the V of a stitch is finer than its column: it fades sooner */
  float yy = k.y - abs(a)*1.25, mid = mix(0.5 + 0.5*cos(6.2832*a), 1.0 - 16.0*a*a*a*a, sv);   /* and until then the column is a plain wave, which a few pixels can draw without false lines */
  float mm = mix(0.5, 0.8, sv), gg = mix(0.22, 0.36, sv);   /* r132: the mean of "mid" over one column, and the depth of the gap, at this size */
  shade *= 1.0 + amt*s*(0.26*mix(0.5, 0.5 + 0.5*cos(6.2832*yy), sv)*mid - gg*(1.0 - mid) - (0.13*mm - gg*(1.0 - mm)));   /* r132: around one mean at every size: a zone where the stitches fade is not darker than the cloth beside it */
  b += amt*s*vec2(-(amt > 0.8 ? 0.35 : 0.55)*sin(6.2832*a), 0.42*sin(6.2832*yy)*mid*sv);   /* r132: a thick column tilts the surface less */
}
/* a twill: the threads pass over two or three at a time, each row one step along, so ribs run up the cloth at a slant */
void twill(vec2 uv, float P, float amt, inout float shade, inout vec2 b){
  float s = seeP(P); if (s <= 0.0) return;
  float t = fract((uv.x + uv.y)/P) - 0.5;
  shade *= 1.0 + amt*s*(0.5 - 2.0*abs(t));
  b += amt*s*vec2(0.9, 0.9)*(-0.8*sin(6.2832*t));
}
/* a plain weave: over one, under one. Each thread is a small round bar, and no two threads are quite alike */
void plain(vec2 uv, float P, float amt, inout float shade, inout vec2 b){
  float s = seeP(P*1.6); if (s <= 0.0) return;
  vec2 g = uv/P, ij = floor(g), f = fract(g) - 0.5; float upw = mod(ij.x + ij.y, 2.0);
  vec2 a = upw > 0.5 ? f : f.yx;
  float h = (1.0 - 4.0*a.x*a.x)*(1.0 - 2.4*a.y*a.y), tone = hash2(upw > 0.5 ? vec2(ij.x, 7.0) : vec2(13.0, ij.y));
  shade *= 1.0 + amt*s*(0.8*(h - 0.55) + 0.7*(tone - 0.5));
  vec2 t = vec2(-a.x*2.0, -a.y)*amt*s*1.3; b += upw > 0.5 ? t : t.yx;
}
/* the cloth itself. fab: 0 poplin, 1 a fine knit, 2 silk, 3 denim, 4 wool, 5 jersey, 6 leather, 7 velvet, 8 corduroy, 9 tweed,
   10 linen, 11 a thick knit, 12 suede, 13 nylon. uw counts the columns of a knit or the cords of corduroy */
void weave(float fab, vec2 uv, float uw, inout float shade, inout vec2 b){
  float cloud = vn2(uv*34.0) - 0.5;                    /* no cloth is even: it is a little lighter and darker over a few centimetres */
  if (fab < 0.5) shade *= 1.0 + 0.020*cloud;
  else if (fab < 1.5) { knit(vec2(uw, uv.y), 0.0017, 0.55, shade, b); shade *= 1.0 + 0.030*cloud + 0.05*(vn2(uv*420.0) - 0.5)*see(0.004); }
  else if (fab < 2.5) shade *= 1.0 + 0.012*cloud;
  else if (fab < 3.5) {
    /* denim: a twill of blue threads over white ones. The blue threads are uneven, so fine streaks run down the cloth */
    twill(uv, 0.0014, 0.16, shade, b);
    float st = vn2(vec2(uv.x*420.0, uv.y*13.0)) - 0.5, st2 = vn2(vec2(uv.x*90.0, uv.y*4.0)) - 0.5;
    shade *= 1.0 + 0.07*st*see(0.0036) + 0.020*st2 + 0.04*cloud;   /* r123: the streaks were strong enough to read as stripes */
    shade *= 1.0 + 0.30*step(0.90, hash2(floor(uv/vec2(0.0008, 0.0013))))*see(0.0012);
  }
  else if (fab < 4.5) { shade *= 1.0 + 0.09*(vn2(uv*850.0) - 0.5)*see(0.0024) + 0.040*cloud; b += 0.035*vec2(vn2(uv*300.0) - 0.5, vn2(uv*300.0 + 17.0) - 0.5)*see(0.006); }
  else if (fab < 5.5) { knit(vec2(uw, uv.y), 0.0011, 0.30, shade, b); shade *= 1.0 + 0.025*cloud; }
  else if (fab < 6.5) {
    /* leather: a fine grain, and creases where it bends */
    float gr = vn2(uv*1100.0) - 0.5; shade *= 1.0 + 0.05*gr*see(0.0018) + 0.03*cloud; b += 0.06*vec2(gr, vn2(uv*1100.0 + 31.0) - 0.5)*see(0.0018);
    float cr = crease(uv*vec2(26.0, 60.0), 0.10)*see(0.006); shade *= 1.0 - 0.07*cr; b.y += 0.10*cr*(vn2(uv*61.0) - 0.5);
  }
  else if (fab < 7.5) shade *= 1.0 + 0.10*(vn2(uv*vec2(38.0, 26.0)) - 0.5) + 0.05*(vn2(uv*700.0) - 0.5)*see(0.003);
  else if (fab < 8.5) {
    /* corduroy: cords of pile that run down the cloth, with a groove between each two */
    float W = 0.0036, s = seeP(W), a = fract(uw/W) - 0.5;
    shade *= 1.0 + s*(0.26*(1.0 - 4.0*a*a) - 0.20) + 0.05*(vn2(vec2(uw/W*0.5, uv.y*9.0)) - 0.5); b.x += -0.34*sin(6.2832*a)*s;
  }
  else if (fab < 9.5) {
    /* tweed: thick threads, and small knots of lighter and darker wool */
    plain(uv, 0.0017, 0.34, shade, b);
    vec2 nc = uv/0.0023; float fl = hash2(floor(nc)), nep = step(0.945, fl)*(1.0 - smoothstep(0.22, 0.46, length(fract(nc) - 0.5)))*see(0.0026);
    shade *= 1.0 + nep*(fract(fl*31.0) > 0.45 ? 0.36 : -0.30) + 0.12*(vn2(uv*330.0) - 0.5) + 0.07*(vn2(uv*95.0) - 0.5) + 0.05*cloud;
  }
  else if (fab < 10.5) {
    /* linen: threads that are thick in one place and thin in the next, and a cloth that creases when it is worn */
    plain(uv, 0.0009, 0.22, shade, b);
    float su = vn2(vec2(uv.x*900.0, uv.y*22.0)) - 0.5, sv = vn2(vec2(uv.x*22.0, uv.y*900.0)) - 0.5;
    shade *= 1.0 + 0.12*(su + sv)*see(0.0030) + 0.03*cloud;
    float cr = crease(uv*vec2(17.0, 41.0), 0.34)*see(0.010); shade *= 1.0 - 0.034*cr; b.y += 0.11*cr*(vn2(uv*vec2(17.0, 41.0) + 0.21) - vn2(uv*vec2(17.0, 41.0) - 0.21));
  }
  else if (fab < 11.5) { knit(vec2(uw, uv.y), 0.0046, 1.0, shade, b); shade *= 1.0 + 0.035*cloud; }
  else if (fab < 12.5) shade *= 1.0 + 0.11*(vn2(uv*vec2(46.0, 19.0)) - 0.5) + 0.06*(vn2(uv*600.0) - 0.5)*see(0.003);
  else { float cr = crease(uv*vec2(34.0, 52.0), 0.08)*see(0.006); shade *= 1.0 - 0.06*cr + 0.015*cloud; b += 0.10*cr*vec2(vn2(uv*70.0) - 0.5, vn2(uv*70.0 + 5.0) - 0.5); }
}
float bandOf(float f, float duty, float w){ return smoothstep(0.0, w, f)*(1.0 - smoothstep(duty, duty + w, f)); }
/* a second colour in the cloth: how much of it shows here.
   kind: 0 bands across, 1 lines down, 2 a check, 3 herringbone, 4 houndstooth, 5 a glen check, 6 a window-pane check, 7 dots. P: the size of one repeat */
float pattern(vec2 uv, float kind, float P, float duty, inout float shade){
  float px = uFlags.z, w = px/P;
  if (kind < 2.5 || (kind > 5.5 && kind < 6.5)) {
    float mh = bandOf(fract(uv.y/P + 0.25), duty, w), mv = bandOf(fract(uv.x/P + 0.5), duty, w);
    float m = kind < 0.5 ? mh : kind < 1.5 ? mv : kind < 2.5 ? clamp(0.55*(mh + mv), 0.0, 1.0) : max(mh, mv);
    float mean = kind < 1.5 ? duty : kind < 2.5 ? min(1.1*duty, 1.0) : 2.0*duty - duty*duty;
    return mix(mean, m, see(P*0.8));
  }
  if (kind < 3.5) {
    /* herringbone: a twill that turns round every few threads, so its slanted lines meet in rows of V */
    float Wb = P*3.2, k = floor(uv.x/Wb), x = uv.x - k*Wb, sg = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    float m = bandOf(fract((uv.y + sg*(x - 0.5*Wb))/P + (sg > 0.0 ? 0.0 : 0.5)), 0.5, w*1.4);
    shade *= 1.0 + 0.05*sg*see(Wb)*(1.0 - 0.6*see(P));          /* from far away the two slants still take the light differently */
    return mix(0.5, m, smoothstep(2.1, 4.2, P/gPx));
  }
  if (kind < 4.5) {
    /* houndstooth: four dark threads, then four light, both ways, in a twill. Where dark crosses dark there is a dark square;
       where dark crosses light the twill draws the slanted teeth */
    float c = P/8.0; vec2 ij = floor(uv/c);
    float wd = step(mod(ij.x, 8.0), 3.5), fd = step(mod(ij.y, 8.0), 3.5), upw = step(mod(ij.x - ij.y, 4.0), 1.5);
    return mix(0.5, mix(0.5*(wd + fd), mix(fd, wd, upw), see(c*1.5)), see(P*0.45));
  }
  if (kind < 5.5) {
    /* a glen check: squares of small houndstooth next to squares of fine two-and-two lines, and one thin dark line crossing each way */
    float c = P/48.0; vec2 ij = floor(uv/c), m = mod(ij, 48.0);
    float wd = m.x < 24.0 ? step(mod(m.x, 8.0), 3.5) : step(mod(m.x, 4.0), 1.5), fd = m.y < 24.0 ? step(mod(m.y, 8.0), 3.5) : step(mod(m.y, 4.0), 1.5);
    float upw = step(mod(ij.x - ij.y, 4.0), 1.5);
    float cw = mix(0.5, wd, see(m.x < 24.0 ? c*4.0 : c*2.0)), cf = mix(0.5, fd, see(m.y < 24.0 ? c*4.0 : c*2.0));
    vec2 oc = abs(fract(uv/P) - 0.75)*P; shade *= 1.0 - 0.20*max(lineAt(oc.x, 0.0007), lineAt(oc.y, 0.0007))*see(P*0.3);
    return mix(0.5*(cw + cf), mix(fd, wd, upw), see(c*1.5));
  }
  /* dots, in rows that are set half a step apart */
  vec2 g = vec2(uv.x/P, uv.y/(P*0.866)); g.x += 0.5*mod(floor(g.y), 2.0); vec2 f = fract(g) - 0.5; f.y *= 0.866;
  float r = duty*0.5, d = (length(f) - r)*P;
  return mix(3.6276*r*r, 1.0 - smoothstep(-0.6*px, 0.6*px, d), see(duty*P));
}
float gThr = 0.0;   /* sewing thread or metal in a second colour: how much of this pixel it covers */
/* a row of stitches. d: the distance from the row. s: the distance along it. From far away it is a fine line; near, each stitch shows */
float stitches(float d, float s){ return lineAt(d, 0.00045) * mix(0.8, step(fract(s/0.0032), 0.74), see(0.0030)); }
/* a seam. kind 0: pressed flat, a fine line. 1: one row of stitches beside it. 2: two rows, as on jeans. thr: the stitches are in a second colour. m: where it is */
void seam(float d, float s, float kind, float thr, float m, inout float shade){
  if (m <= 0.0) return;
  shade *= 1.0 - 0.22*m*lineAt(d, 0.0004);
  if (kind > 0.5) {
    float st = stitches(d - 0.0030, s); if (kind > 1.5) st = max(st, stitches(d - 0.0095, s));
    gThr = max(gThr, st*thr*m); shade *= 1.0 - 0.14*st*(1.0 - thr)*m;
    if (kind > 1.5) shade *= 1.0 + 0.05*m*smoothstep(0.0075, 0.0, abs(d - 0.0062));   /* the doubled cloth between the two rows stands a little proud */
  }
}
/* a small button, sewn on. dark: darker than the cloth (a jacket), or lighter (a shirt) */
void button(float bd, float size, float tone, float m, inout float shade){
  float px = uFlags.z;
  shade = mix(shade, tone, (1.0 - smoothstep(0.0, px*1.2, bd)) * m * clamp(size*2.0/px, 0.0, 1.0));
  shade *= 1.0 - 0.30*lineAt(bd - 0.0004, 0.0005)*m;
}
/* a hat: its seams and stitches, its knit, its straw. mix2: where its second colour shows */
void detailHat(vec3 p, inout vec3 n, inout float shade, inout float mix2, inout float fab){
  vec3 C = uB[8].xyz, R = uB[9].xyz; float px = uFlags.z, two = uG[HD].y, S = HGT*uB[18].w;
  fab = uG[HD+1].x; sdHat(p); float part = gHat, inB = gHatB;
  vec2 h = vec2(p.x, p.z - C.z); float r = length(h), phi = atan(h.x, h.y), yE = hatEdge(p.z), up = p.y - yE, rr = 0.5*(R.x + R.z);
  vec3 tu = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0)), tv = normalize(vec3(0.0, 1.0, 0.0) - n*n.y + vec3(0.0, 1e-5, 0.0));
  vec2 bmp = vec2(0.0); gThr = 0.0;
  if (HDK < 1.5) {
    if (part > 1.5) { mix2 = two; return; }
    /* the cloth of the brim lies flat, the cloth of the crown goes round the head */
    { bool brim = part > 0.5; weave(fab, brim ? p.xz : vec2(phi*rr, p.y), brim ? p.x : phi*rr, shade, bmp); }
    if (part > 0.5) {
      /* the brim: cloth stretched over a stiff plate and sewn through in rows that follow its outline */
      float row = (fract((inB - 0.0045)/0.0080 + 0.5) - 0.5)*0.0080;
      shade *= 1.0 - 0.17*stitches(row, phi*rr)*step(0.002, inB)*step(inB, 0.0045 + 0.0080*5.5)*step(0.35, abs(n.y));
      mix2 = two; n = normalize(n + tu*bmp.x + tv*bmp.y); return;
    }
    /* six panels, sewn from the button down. Each seam is pressed open and stitched on both sides */
    float sd = (fract(phi/1.0472 + 0.5) - 0.5)*1.0472*r;
    shade *= 1.0 - 0.17*lineAt(sd, 0.0005) - 0.13*stitches(abs(sd) - 0.0034, p.y)*step(0.012, r);
    /* an eyelet in each panel, so that air can pass */
    vec2 ey = vec2((fract(phi/1.0472) - 0.5)*1.0472*r, (p.y - (C.y + R.y*0.66))*1.25);
    float ed = length(ey) - 0.0020;
    shade *= 1.0 - 0.55*(1.0 - smoothstep(-px, px, ed))*clamp(0.004/px, 0.0, 1.0) - 0.16*lineAt(ed - 0.0016, 0.0005);
    /* the edge is turned in over a band and stitched, and the brim is sewn on in front */
    shade *= 1.0 - 0.15*stitches(up - 0.0050, phi*rr);
    n = normalize(n + tu*bmp.x + tv*bmp.y); return;
  }
  if (HDK < 2.5) {
    if (part > 2.5) {
      /* a pom-pom: cut ends of wool, standing every way */
      float f = vnoise(p*210.0), g = vnoise(p*520.0 + 7.0);
      shade *= 0.82 + 0.34*f + 0.16*(g - 0.5)*see(0.004); n = normalize(n + 0.55*(vec3(vnoise(p*230.0 + 3.0), f, vnoise(p*230.0 + 11.0)) - 0.5)); mix2 = two; return;
    }
    /* the knit: its columns run from the edge up to the top of the head, where they come together. v: how far down from the top, along the cloth */
    /* a whole number of ribs goes round the head, so the knit meets itself at the back without a break */
    float th = atan(r, max(p.y - C.y, -0.2)), v = th*rr, col = 0.0046, nr = floor(6.2832*rr/(col*4.0) + 0.5), uw = phi*nr*col*4.0/6.2832;
    float s0 = shade; vec2 b0 = bmp; weave(11.0, vec2(uw, v), uw, shade, bmp);
    float kn = smoothstep(0.014, 0.050, r); shade = mix(s0, shade, kn); bmp = mix(b0, bmp, kn);
    /* it is knitted in ribs: two columns stand forward, two lie back */
    float rw = col*4.0, a = fract(uw/rw + (part > 1.5 ? 0.5 : 0.0)) - 0.5, sr = seeP(r*rw/rr)*kn;
    float wale = smoothstep(0.30, 0.18, abs(a));
    shade *= 1.0 + sr*(0.10*wale - 0.20*(1.0 - wale)*(part > 1.5 ? 1.15 : 1.0));
    bmp.x += -0.75*sr*sin(6.2832*a)*(1.0 - wale*0.5);
    if (part > 1.5) { mix2 = two; shade *= 1.0 - 0.10*smoothstep(uG[HD+3].y - 0.006, uG[HD+3].y, up); }
    else if (uG[HD+3].y > 0.001) shade *= 1.0 - 0.22*smoothstep(uG[HD+3].y + 0.009, uG[HD+3].y, up);   /* under the lip of the band the crown is in its shade */
    n = normalize(n + tu*bmp.x + tv*bmp.y); return;
  }
  /* straw: one long braid sewn round and round, from the middle of the top out to the edge of the brim */
  fab = 10.0;
  if (part > 1.5) {
    /* the ribbon: ribbed across its width, and its upper edge shows as a line */
    mix2 = 1.0; fab = 2.0;
    shade *= 1.0 - 0.10*(0.5 + 0.5*sin(p.y*2400.0))*see(0.0026) - 0.25*lineAt(up - uG[HD+3].y, 0.0006);
    return;
  }
  float w = 0.0031*S, c = part > 0.5 ? inB : (n.y > 0.75 ? r : -p.y), k = c/w, sb = seeP(w);
  float ridge = cos(6.2832*k), along = (part > 0.5 || n.y > 0.75 ? phi*max(r, 0.01) : phi*rr);
  float lane = floor(k), plait = sin(6.2832*(along/(w*1.15) + 0.5*lane) + 3.1416*fract(k));
  shade *= 1.0 + sb*(0.10*ridge - 0.05) + 0.11*see(w*0.6)*plait*(0.5 + 0.5*ridge) + 0.16*(vn2(vec2(along*38.0, lane*7.31)) - 0.5) + 0.06*(vn2(vec2(along*9.0, lane*3.1 + 40.0)) - 0.5);
  bmp.y += 0.30*sb*sin(6.2832*k)*(part > 0.5 || n.y > 0.75 ? 0.0 : 1.0);
  n = normalize(n + tu*bmp.x + tv*bmp.y + (part > 0.5 || n.y > 0.75 ? vec3(h.x, 0.0, h.y)/max(r, 1e-3)*0.22*sb*sin(6.2832*k) : vec3(0.0)));
}
/* r120: one family of folds, drawn in the light. ph: the phase (one fold for each 6.28). g: the way the phase grows, for a metre. amp: the height of the folds (m).
   The folds lean a little, as cloth does. The slope of the cloth is added to sl, the depth of the valleys to oc. Folds too small for the pixels of this picture fade */
void folds(float ph, vec3 g, float amp, inout vec3 sl, inout float oc){
  float k = length(g); amp *= seeP(6.2832/max(k, 1.0));
  sl += g * (amp*(cos(ph) + 0.5*cos(2.0*ph)));
  oc += amp*k*(0.5 - 0.5*sin(ph));
}
#define FOLD 1.7
#define TRA 0.35
#define TRF 0.0034
/* r126: a part that lies on top of the cloth (a lapel, a belt, a flap) has an edge. d: the distance out from the part; g: the direction in which d grows.
   At the edge the surface turns toward g, so the edge that faces the light is bright and the one that faces away is in shade */
/* and a seam that stands up as a narrow ridge: one side of it faces the light, the other is in shade */
void ridge(float d, vec3 g, float a, float m, inout vec3 sl){
  float w = max(0.0020, 1.1*uFlags.z), t = d/w;
  sl -= g * (a*m*(0.0020/w)*t*exp(-t*t));
}
void rise(float d, vec3 g, float a, float m, inout vec3 sl){
  float w = max(0.0024, 1.1*uFlags.z), t = d/w;
  sl -= g * (a*m*(0.0024/w)*exp(-t*t));
}
void detailFig(vec3 p, float id, inout vec3 n, out float shade, out float mix2, out float fab);
void detail(vec3 p, float id, inout vec3 n, out float shade, out float mix2, out float fab){
  shade = 1.0; mix2 = 0.0; fab = 0.0;
  if ((id > 4.5 && id < 5.5) || id < 0.5) return;
  bool tw = uFlags.w != 0.0; vec3 nf = tw ? turnBy(n, uFlags.w) : n; detailFig(toFig(p), id, nf, shade, mix2, fab); n = tw ? turnBy(nf, -uFlags.w) : nf;
}
void detailFig(vec3 p, float id, inout vec3 n, out float shade, out float mix2, out float fab){
  shade = 1.0; mix2 = 0.0; fab = 0.0;
  if (id > 10.5) {
    /* a scarf: knitted in ribs that run along its length, or woven, with a pattern if it has one. A fringe at each hanging end */
    float dS = sdScarf(p), part = gSc; vec3 sc = gScUV; fab = uG[SC].y;
    vec2 uv = sc.xy; vec3 tv = part < 0.5 ? vec3(cos(sc.z), 0.0, -sin(sc.z)) : vec3(0.0, 1.0, 0.0);
    tv = normalize(tv - n*dot(tv, n) + vec3(0.0, 1e-5, 0.0)); vec3 tu = normalize(cross(tv, n) + vec3(1e-5, 0.0, 0.0));
    vec2 bmp = vec2(0.0); gThr = 0.0;
    bool knitS = (fab > 0.5 && fab < 1.5) || (fab > 4.5 && fab < 5.5) || (fab > 10.5 && fab < 11.5);
    if (knitS) { float RW = fab > 10.5 ? 0.0125 : 0.0070, rs = seeP(RW), a = fract(uv.x/RW) - 0.5;      /* ribs: two stitches forward, two back */
      shade *= 1.0 + rs*(0.20*(1.0 - 4.0*a*a) - 0.12); bmp.x += -0.55*sin(6.2832*a)*rs; }
    weave(fab, uv, uv.x, shade, bmp);
    n = normalize(n + tu*bmp.x + tv*bmp.y);
    vec3 pt = uG[SC+1].xyz; if (pt.x > 0.001) { mix2 = pattern(uv, pt.z, pt.x, pt.y, shade); mix2 = mix(pt.z > 1.5 && pt.z < 2.5 ? min(1.1*pt.y, 1.0) : pt.y, mix2, smoothstep(0.30, 0.52, uFlags.z/gPx)); }
    if (part > 2.5) shade *= 1.0 - 0.30*smoothstep(0.007, 0.0, abs(uv.x))*step(uv.x, 0.0012) - 0.10*smoothstep(0.03, 0.0, abs(uv.x))*step(uv.x, 0.0);      /* the end on top throws a little shade on the one under it */
    if (part > 0.5 && part < 2.5) {
      float fz = smoothstep(0.036, 0.030, sc.z), k = abs(fract(uv.x/0.0050) - 0.5);
      shade *= 1.0 - 0.34*fz*smoothstep(0.26, 0.44, k)*seeP(0.0050) - 0.20*lineAt(sc.z - 0.034, 0.0007);
    }
    return;
  }
  if (id > 9.5) { detailHat(p, n, shade, mix2, fab); return; }
  if (id > 7.5) {
    /* a belt or a bag: smooth leather, with its metal parts bright */
    fab = 6.0;
    if (id > 8.5) {
      mix2 = step(0.0, p.z) * (1.0 - smoothstep(0.0002, 0.0011, beltFrame(p)));
      shade *= 1.0 - 0.16*lineAt(abs(p.y - uG[22].z) - uG[22].y*0.5 + 0.0038, 0.0005)*(1.0 - mix2);
    } else {
      if (uG[21].x > 2.5) {
        /* a pack: its cloth, a zip round the top and the sides, a zip across the pocket, stitching along each strap, a buckle where the narrow strap begins */
        float dP = sdPack(p), part = gPk; vec3 hs = uG[21].yzw, l = packLocal(p); fab = uG[25].y;
        float up = smoothstep(-hs.y, hs.y, l.y), dep = hs.z*(1.0 - 0.40*up*up);
        vec2 bmp = vec2(0.0); gThr = 0.0; weave(fab, vec2(p.x, p.y), p.x, shade, bmp);
        if (part < 0.5) {
          float zipM = lineAt(l.z - dep*1.18, 0.0009)*step(-hs.y*0.20, l.y);
          float zipP = lineAt(l.y + hs.y*0.36 - hs.y*0.44 + 0.030, 0.0009)*step(2.0*dep + 0.004, l.z)*step(abs(l.x), hs.x*0.62);
          mix2 = 0.62*max(zipM, zipP) * mix(0.8, step(fract((abs(l.x) + l.y)/0.0030), 0.6), see(0.0030));
          shade *= 1.0 - 0.16*max(lineAt(l.z - dep*1.18 - 0.004, 0.0006), lineAt(l.z - dep*1.18 + 0.004, 0.0006))*step(-hs.y*0.20, l.y);
          shade *= 1.0 - 0.14*lineAt(l.z - 0.014, 0.0007);                                       /* the seam where the back panel is sewn in */
        } else if (part < 1.5) {
          float xc = uG[24].x + 0.085*max(uB[13].y - p.y, 0.0);
          float yb = p.y - uG[25].x, pad = p.z > uB[13].z ? smoothstep(0.0, 0.055, yb) : 1.0, ax = abs(abs(p.x) - xc);
          shade *= 1.0 - 0.16*lineAt(ax - mix(0.0120, 0.0235, pad) + 0.0050, 0.0006)*pad;
          /* where the padded strap ends: a small buckle that the narrow strap runs through */
          mix2 = 0.46*step(0.0, p.z)*(1.0 - smoothstep(0.0, 0.0012, max(ax - 0.0105, abs(yb - 0.010) - 0.0075)))*step(0.0045, max(ax - 0.0030, abs(yb - 0.010)));
        }
        return;
      }
      vec3 hs = uG[21].yzw, l = bagLocal(p); bool body = max(abs(l.x) - hs.x, max(abs(l.y) - hs.y, abs(l.z) - hs.z)) < 0.004;
      if (body && l.z > 0.0) {
        if (uG[21].x > 1.5) {
          /* a flap comes down over the front, closed by a small metal bar */
          float fy = l.y - (hs.y*0.02 - 0.55*hs.y*(1.0 - pow(abs(l.x)/hs.x, 2.4)));
          shade *= 1.0 - 0.34*lineAt(fy, 0.0008) + 0.035*step(0.0, fy);
          mix2 = 1.0 - smoothstep(0.0, 0.0010, max(abs(l.x) - 0.013, abs(l.y + hs.y*0.50) - 0.0048));
        } else {
          /* a stitched edge all round, and a small clasp under the handle */
          vec2 b = abs(l.xy) - hs.xy + 0.012; shade *= 1.0 - 0.20*lineAt(length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.004, 0.0006);
          mix2 = 1.0 - smoothstep(0.0, 0.0010, max(abs(l.x) - 0.011, abs(l.y - hs.y*0.46) - 0.0075));
        }
      } else if (!body && uG[21].x < 1.5) mix2 = (1.0 - smoothstep(0.004, 0.006, abs(l.y - hs.y - 0.002))) * step(uG[25].x*0.72, abs(l.x));   /* where the handle is fixed: two rings */
      else if (!body) shade *= 1.0 - 0.12*lineAt(abs(dot(p.xy, uG[25].xy) - uG[25].z) - 0.0062, 0.0005);
    }
    return;
  }
  if (id > 6.5) {
    /* a shoe: smooth leather; its sole and its heel are their own parts */
    float H = HGT; vec3 q = vec3(abs(p.x), p.y, p.z), f = footFrame(q); float st = uG[20].w;
    bool sole = f.y < (st > 0.5 && st < 1.5 ? 0.0091 : 0.0040)*H || (uG[20].y > 0.011 && p.y < 0.0030*H && f.z < 0.004*H);
    fab = 6.0;
    if (sole) { if (st > 0.5 && st < 1.5) { mix2 = 1.0; shade *= 1.0 - 0.14*lineAt(f.y + uG[20].x*0.45, 0.0006); } else shade *= st > 1.5 ? 0.50 : (f.y < 0.0012*H || p.y < -0.004 ? 0.50 : 0.66);
      if (st > 1.5) {
        /* r166, a thick sole: ridges round its lower half, and a lighter welt along its top */
        float cl = abs(fract(f.z/0.0130) - 0.5)*0.0130;
        shade *= 1.0 - 0.42*lineAt(cl, 0.0012)*step(f.y, -0.0050)*step(abs(n.y), 0.6);
        shade *= 1.0 - 0.30*lineAt(f.y + 0.0050, 0.0007)*step(abs(n.y), 0.6);
        if (f.y > 0.0014*H) shade *= 1.36;
      } }
    else {
      shade *= 1.0 - 0.26*lineAt(f.y - (st > 0.5 && st < 1.5 ? 0.0096 : 0.0052)*H, 0.0007);                                             /* where the upper meets the sole */
      if (uG[17].x > 1.5) {
        float btop = uG[17].y, zz = f.z/H, lx = abs(f.x - uB[21].x - 0.003*H);
        float btl = btop + (uG[17].z > 0.001 ? 0.10*clamp(f.z, -0.045, 0.045) : 0.0);
        shade *= 1.0 - 0.20*lineAt(p.y - btl + 0.006, 0.0006);                  /* a boot: one seam round its top */
        if (btop > 0.15*H) {
          /* r168, a tall boot: a seam down the back, a zip down the inner side with its pull at the top, the seam where the foot meets the shaft, and two soft folds over the ankle */
          float lt = clamp((p.y - uB[21].y)/(uB[20].y - uB[21].y), 0.0, 1.0); vec2 rr = vec2(q.x, p.z) - mix(uB[21].xz, uB[20].xz, lt);
          shade *= 1.0 - 0.20*lineAt(rr.x, 0.0006)*step(rr.y, 0.0)*step(0.030*H, p.y);
          float zl = rr.y - 0.004, zon = step(rr.x, 0.0)*step(0.045*H, p.y)*step(p.y, btl - 0.012);
          shade *= 1.0 - 0.34*lineAt(zl, 0.0009)*zon;
          shade *= 1.0 - 0.16*zon*step(abs(zl), 0.0022)*lineAt(abs(fract(p.y/0.0030) - 0.5)*0.0030, 0.0006);
          if (rr.x < 0.0 && max(abs(zl) - 0.0024, abs(p.y - btl + 0.021) - 0.0070) < 0.0) shade *= 1.7;
          shade *= 1.0 - 0.18*lineAt(f.y - (0.050*H - 0.62*(0.040*H - f.z)), 0.0006)*step(-0.020*H, f.z)*step(f.z, 0.040*H)*step(0.012*H, f.y);
          shade *= 1.0 - 0.07*smoothstep(-0.006*H, 0.012*H, f.z)*(lineAt(p.y - 0.064*H, 0.0035) + lineAt(p.y - 0.080*H, 0.0030));
          if (uG[17].z > 0.001 && p.y > btl - 0.032 && sdLeg(q, bootEase(p.y, btop) - 0.0016) < 0.0) shade *= 0.38;   /* the inside of the open top */
        } else
        /* r166: a loop at the back of the top, to pull the boot on */
        shade *= 1.0 - 0.22*step(f.z, -0.004*H)*(lineAt(lx - 0.0042*H, 0.0006)*step(btop - 0.024, p.y) + lineAt(p.y - btop + 0.024, 0.0006)*step(lx, 0.0042*H));
        if (st > 1.5) {
          /* r166, a boot with a thick sole: laced up the front over a tongue, and a cap over the toes */
          float lw = 0.0085*H, sp = 0.0115*H, s = f.y - 0.55*f.z, cell = fract(s/sp) - 0.5, lc = abs(cell)*sp;
          float inF = zz < 0.050 ? lx - lw : length(vec2(lx, f.z - 0.050*H)) - lw;                           /* under 0: between the two edges of the lacing */
          float frontK = step(0.004*H, f.z)*step(0.0150*H, f.y)*step(p.y, btop - 0.012);
          shade *= 1.0 - 0.26*lineAt(inF, 0.0007)*frontK;
          float lon = frontK*step(inF, 0.0040)*step(zz, 0.052);
          float lace = 1.0 - smoothstep(0.0015, 0.0015 + 1.3*uFlags.z, lc);                                  /* 1 on a lace */
          shade *= 1.0 - 0.46*frontK*step(inF, 0.0)*(1.0 - lace*step(zz, 0.052));                            /* the tongue between the laces lies deeper, in shadow */
          shade *= 1.0 + 0.10*lon*lace;
          vec3 gd = vec3(0.0, 1.0, -0.55), rsS = vec3(0.0); gd = normalize(gd - n*dot(gd, n) + vec3(0.0, 1e-5, 0.0));
          rise(lc - 0.0015, gd*(cell > 0.0 ? 1.0 : -1.0), 0.55, lon, rsS);
          float ey = length(vec2(lx - lw - 0.0040, lc)) - 0.0015;                                            /* the holes of the laces */
          shade *= 1.0 - 0.45*frontK*step(zz, 0.052)*(1.0 - smoothstep(0.0, 1.2*uFlags.z, ey))*clamp(0.0030/uFlags.z, 0.0, 1.0);
          shade *= 1.0 - 0.24*lineAt(f.z - 0.072*H + 16.0*lx*lx/H, 0.0007)*step(0.0135*H, f.y);              /* the cap over the toes: one seam across */
          rsS -= n*dot(rsS, n); n = normalize(n - rsS);
        } else if (uG[20].y < 0.030 && btop < 0.15*H) {
          /* r166, a low boot without a high heel: an elastic panel at each side of the ankle, narrower toward its lower end */
          float gy = clamp((p.y - 0.046*H)/(btop - 0.046*H), 0.0, 1.0), gp = max(abs(f.z - 0.002*H) - mix(0.0055, 0.0125, gy)*H, 0.046*H - p.y);
          shade *= 1.0 - 0.26*lineAt(gp, 0.0006) - 0.20*step(gp, 0.0);
          if (gp < 0.0) fab = 0.0;                                                                           /* the elastic is cloth: it does not shine as the leather does */
          shade *= 1.0 - 0.10*step(gp, 0.0)*lineAt(abs(fract(f.z/0.0032) - 0.5)*0.0032, 0.0005);
        }
      }
      else if (st > 0.5 && st < 1.5) {
        /* r123, a sports shoe of leather: the two edges of the lacing joined round its front end, five laces over a tongue, a seam down each side, a tab at the heel */
        float zz = f.z/H, lx = abs(f.x - uB[21].x - 0.003*H), upS = step(0.0135*H, f.y);
        float lw = mix(0.0132, 0.0098, smoothstep(0.010, 0.062, zz))*H;                                      /* the lacing is narrower toward the toes */
        float eu = zz < 0.062 ? abs(lx - lw) : abs(length(vec2(lx, f.z - 0.062*H)) - lw);
        shade *= 1.0 - 0.30*lineAt(eu, 0.0008)*step(0.008, zz)*upS;
        float lc = abs(fract(zz*112.0) - 0.5)/112.0*H, lon = step(0.012, zz)*step(zz, 0.0635)*step(lx, lw)*upS;
        shade *= 1.0 - lon*(0.42*lineAt(lc - 0.0012, 0.0007) + 0.09*step(0.0012, lc));                      /* each lace has an edge; the tongue between them lies deeper */
        float qs = sdSeg(vec2(f.z, f.y), vec2(0.022*H, 0.034*H), vec2(-0.004*H, 0.0094*H));
        shade *= 1.0 - 0.22*lineAt(qs, 0.0007)*step(0.0125*H, lx);
        if (f.z < -0.020*H && f.y > 0.024*H) mix2 = 1.0;                                                     /* the tab at the heel, in the colour of the sole */
        shade *= 1.0 - 0.22*lineAt(f.y - 0.024*H, 0.0007)*step(f.z, -0.020*H) - 0.22*lineAt(f.z + 0.020*H, 0.0007)*step(0.024*H, f.y)*step(f.z, 0.0);
      } else if (uG[17].z > 0.001 && uG[17].z < 0.035) {
        /* a loafer: a seam round the top of the toe, and a strap across the instep */
        float zz = f.z/H, lxs = f.x - uB[21].x - 0.003*H, lx = abs(lxs), sxp = p.x < 0.0 ? -1.0 : 1.0;
        /* r126: the directions of the foot, in the room: along it, and across it away from its middle line */
        vec3 fz = vec3(0.174*sxp, 0.0, 0.985), fxo = vec3(0.985*sxp, 0.0, -0.174)*(lxs < 0.0 ? -1.0 : 1.0), rsS = vec3(0.0);
        vec2 av = vec2(lx*1.15, f.z - 0.052*H); float ad = length(av) - 0.0185*H, upA = step(0.014*H, f.y), upB = step(0.016*H, f.y)*step(zz, 0.056);
        shade *= 1.0 - 0.24*lineAt(ad, 0.0006)*upA;
        ridge(ad - 0.0012, normalize(fxo*(av.x*1.15) + fz*av.y + vec3(0.0, 1e-5, 0.0)), 1.5, upA, rsS);
        /* the strap: a band over the instep, cut with a narrow slot */
        float sb = max(0.0390*H - f.z, f.z - 0.0500*H);
        shade *= 1.0 - 0.20*(lineAt(f.z - 0.0390*H, 0.0005) + lineAt(f.z - 0.0500*H, 0.0005))*upB + 0.05*step(sb, 0.0)*upB;
        rise(sb, fz*(f.z > 0.0445*H ? 1.0 : -1.0), 0.60, upB, rsS);
        float slot = max(lx - 0.0050*H, abs(f.z - 0.0445*H) - 0.0013*H);
        shade *= 1.0 - 0.50*upB*(1.0 - smoothstep(0.0, 1.2*uFlags.z, slot))*clamp(0.0016*H/uFlags.z, 0.0, 1.0);
        rsS -= n*dot(rsS, n); n = normalize(n - rsS);
      }
    }
    return;
  }
  bool outer = id > 5.5;
  if (id > 3.5 && !outer) {
    /* the turntable is marked round its edge: a short mark every ten degrees, a longer one every thirty, one at the front */
    vec2 c = p.xz - vec2(0.0, 0.015); float r = length(c), a = degrees(atan(c.x, c.y));
    if (r > 0.232 && abs(n.y) < 0.6) {
      float k = radians(1.0)*r, py = p.y + LIFT;
      float d10 = abs(fract(a/10.0 + 0.5) - 0.5)*10.0*k, d30 = abs(fract(a/30.0 + 0.5) - 0.5)*30.0*k, d0 = abs(a)*k;
      float tk = lineAt(d10, 0.0006)*step(-0.0075, py) + lineAt(d30, 0.0006)*step(-0.015, py) + lineAt(d0, 0.0016);
      shade *= 1.0 - 0.6*clamp(tk, 0.0, 1.0);
    }
    return;
  }
  float px = uFlags.z; vec3 q = vec3(abs(p.x), p.y, p.z);
  if (id < 1.5) {
    if (uG[23].w > 0.0 && p.y < uB[2].x && min(sdArm(q, 0.0), sdHand(q)) > min(sdLeg(q, 0.0) + 0.0015, 0.004)) mix2 = uG[23].w;   /* tights: the legs, not the hands that hang beside them (r124) */
    return;
  }
  bool up = id < 2.5; fab = outer ? uG[8].z : up ? uG[8].x : uG[8].y;
  float H = HGT;
  vec3 abz = torABZ(p.y); float th = atan(p.x, p.z - abz.z), ath = abs(th), rT = (abz.x + abz.y)*0.5, arc = th*rT;
  /* where this point is on its cloth */
  vec2 gab = abz.xy + (outer ? vec2(uG[10].z) + uG[10].w*max(uG[11].xy - abz.xy, vec2(0.0)) : up ? vec2(uG[1].x) + uG[1].y*max(uG[1].zw - abz.xy, vec2(0.0)) : vec2(uG[4].x));
  float te = atan(p.x*gab.y, (p.z - abz.z)*gab.x);                      /* the garment is an ellipse round the body here; te is the place on that ellipse */
  vec2 uv = vec2(0.5*(gab.x + gab.y)*te + 0.25*(gab.x - gab.y)*sin(2.0*te), p.y);   /* and this is the length of cloth from the middle of the front to that place */
  /* the back is a panel of its own, measured from the middle of the back. A pattern is whole there, and it breaks at the side seams, as on a sewn garment */
  if (abs(te) > 1.5708) uv.x -= sign(te)*1.5708*(gab.x + gab.y);
  /* below the waist a skirt, a dress or a coat can stand further out than the ellipse it hangs from. The cloth is as wide as the garment is there:
     a line in it falls straight, and runs out at the side seam, as it does in a skirt cut from straight cloth */
  uv.x *= mix(1.0, length(vec2(p.x, p.z - abz.z))*length(vec2(gab.y*sin(th), gab.x*cos(th)))/(gab.x*gab.y), up && !outer ? 1.0 : max(smoothstep(uB[2].x, uB[2].x - 0.08, p.y), smoothstep(0.765*H, 0.805*H, p.y)));   /* r143: a top or a dress: on the chest too */   /* r125: and on the shoulders, where the cloth lies outside that ellipse (a figure in the cloth grew large there) */
  float uwR = outer ? 0.5*(uG[11].x + uG[11].y) : up ? 0.5*(uG[1].z + uG[1].w) : 0.15;
  float uw = th*uwR - (ath > 1.5708 ? sign(th)*3.14159*uwR : 0.0);   /* columns of a knit keep their count from bust to hem */
  vec3 axis = vec3(0.0, 1.0, 0.0);
  bool hasSl = outer ? uG[13].w > 0.5 : (up && UPK > 1.5 && uG[0].w > 0.001);
  float slD = hasSl ? sdSleeve(q, outer ? uG[12].w : uG[2].y) : 1.0;
  bool onArm = hasSl && slD < sdTrunk(p, q, outer ? uG[10].z : uG[1].x, 0.0, vec2(0.0)) - 0.004 && slD < 0.012 && (outer ? dot(q - uG[12].xyz, uG[13].xyz) : dot(q - uG[6].xyz, uG[7].xyz)) < 0.006;   /* r143: and only near the sleeve, above its end */
  float along = 0.0, s1 = 0.0, aang = 0.0;
  if (onArm) {
    bool fore = dot(q - uB[15].xyz, uB[16].xyz - uB[15].xyz) > 0.0;
    vec3 a0 = fore ? uB[15].xyz : uB[14].xyz, ax = normalize((fore ? uB[16].xyz : uB[15].xyz) - a0), w = q - a0; w -= ax*dot(w, ax);
    along = dot(q - uB[14].xyz, normalize(uB[16].xyz - uB[14].xyz)); aang = atan(w.z, w.x);
    uv = vec2(aang*0.056, -along); uw = uv.x; axis = ax;
    s1 = outer ? dot(q - uG[12].xyz, uG[13].xyz) : dot(q - uG[6].xyz, uG[7].xyz);
  }
  /* a trouser leg is cut in two panels, front and back. Each is measured from its own middle line, where a crease would be pressed */
  float legK = 0.0, lang = 0.0, rL = 0.085; bool frontP = p.z > abz.z;
  if (!up && !outer && LOK < 1.5) {
    float t = clamp((uB[19].y - p.y)/(uB[19].y - uG[3].y), 0.0, 1.0);
    vec2 c = mix(uB[19].xz, vec2(uG[4].z, uG[4].w), t), w = vec2(q.x - c.x, p.z - c.y);
    lang = atan(w.x, w.y); rL = mix(uB[19].w + uG[4].x, uG[3].w, t);
    legK = smoothstep(uB[19].y + 0.035, uB[19].y - 0.035, p.y);
    float fl = abs(lang) < 1.5708 ? lang : (3.14159 - abs(lang))*sign(lang);
    float th0 = atan(uB[19].x, abz.y*sqrt(max(1.0 - pow(min(uB[19].x/abz.x, 1.0), 2.0), 0.0)) + 1e-4);
    float ft = ath < 1.5708 ? ath - th0 : 3.14159 - ath - th0;
    frontP = legK > 0.5 ? abs(lang) < 1.5708 : ath < 1.5708;
    uv.x = mix(ft*rT, fl*rL, legK); uw = mix(ft*0.15, fl*0.085, legK);
  }
  /* the two directions of the cloth here: tu across it, tv up it. An arm or a leg is measured on one side and mirrored for the other */
  float sx = p.x < 0.0 ? -1.0 : 1.0; vec3 nq = vec3(n.x*sx, n.y, n.z), tu, vAx = vec3(0.0, 1.0, 0.0);
  if (onArm) { tu = cross(axis, nq)*vec3(sx, 1.0, 1.0); vAx = -axis*vec3(sx, 1.0, 1.0); }
  else if (!up && !outer && LOK < 1.5) tu = cross(vec3(0.0, 1.0, 0.0), nq)*vec3(sx, 1.0, 1.0)*(frontP ? 1.0 : -1.0);
  else tu = cross(vec3(0.0, 1.0, 0.0), n);
  tu = normalize(tu + vec3(1e-5, 0.0, 0.0)); vec3 tv = normalize(vAx - n*dot(vAx, n) + vec3(0.0, 1e-5, 0.0));
  vec2 bmp = vec2(0.0); gThr = 0.0;
  weave(fab, uv, uw, shade, bmp);
  n = normalize(n + tu*bmp.x + tv*bmp.y);
  /* r120: folds. Cloth on a body is not a smooth shell: it gathers inside the elbow, stacks above a cuff and on a shoe, pulls from the armpit and from the top of the legs,
     and falls in long folds below a waist. The shape keeps its few low folds; these are drawn in the light, where a picture of the whole figure can show them */
  {
    bool thinF = fab < 0.5 || (fab > 1.5 && fab < 2.5) || (fab > 9.5 && fab < 10.5) || fab > 12.5;
    bool hardF = (fab > 2.5 && fab < 3.5) || (fab > 5.5 && fab < 6.5) || (fab > 7.5 && fab < 8.5) || (fab > 11.5 && fab < 12.5);
    float fA = FOLD * (thinF ? 1.0 : hardF ? 0.9 : 0.72), fL = thinF ? 0.85 : hardF ? 1.2 : 1.25, sxf = p.x < 0.0 ? -1.0 : 1.0, foc = 0.0;
    vec3 fsl = vec3(0.0), gY = vec3(0.0, 1.0, 0.0);
    if (onArm) {
      vec3 dA = normalize(uB[16].xyz - uB[14].xyz), gAl = vec3(dA.x*sxf, dA.y, dA.z), gAn = tu/0.052;
      float alE = dot(uB[15].xyz - uB[14].xyz, dA), al = along - alE;
      /* inside the elbow */
      float kE = 6.2832/(0.031*fL), in1 = 0.5 + 0.5*cos(aang - 2.0);
      float eE = exp(-al*al/0.0062) * (0.30 + 0.70*in1*in1) * (0.55 + 0.45*sin(2.0*aang + al*31.0 + 0.7));
      folds(kE*al + 1.1*sin(aang - 2.0) + 0.5*sin(2.0*aang + 0.8), kE*gAl + (1.1*cos(aang - 2.0) + cos(2.0*aang + 0.8))*gAn, 0.0019*fA*eE, fsl, foc);
      /* a long sleeve stacks above its cuff */
      float sc = -s1, longS = smoothstep(alE + 0.05, alE + 0.13, along - s1), kC = 6.2832/(0.025*fL);
      float eC = (outer ? 0.45 : 1.0) * longS * smoothstep(0.014, 0.034, sc) * exp(-sc*sc/0.0045) * (0.45 + 0.55*sin(3.0*aang - sc*40.0 + 2.1));
      folds(kC*sc + 2.0*sin(aang + 0.7) + 0.9*sin(2.0*aang - 1.0), -kC*gAl + (2.0*cos(aang + 0.7) + 1.8*cos(2.0*aang - 1.0))*gAn, 0.0013*fA*eC, fsl, foc);
    } else if (up || outer) {
      float rr = max(length(vec2(p.x, p.z - abz.z)), 0.07); vec3 gTh = vec3(cos(th), 0.0, -sin(th))/rr;
      /* from the armpit: a few short folds that run down and inward. They do not cross the chest */
      float yA = uB[3].x + 0.025*H; vec2 ap = vec2(q.x - torABZ(yA).x + 0.004, p.y - yA); float ar = max(length(ap), 0.02), ab = atan(-ap.x, -ap.y);
      float eA = smoothstep(0.025, 0.050, ar) * smoothstep(0.125, 0.06, ar) * smoothstep(0.05, 0.30, ab) * smoothstep(1.00, 0.65, ab) * (outer && uG[14].w > 1.5 && uG[14].w < 2.5 ? 0.5 : outer && uG[14].w > 3.5 ? TRA : 1.0)   /* a tailored jacket is built to lie flat there; r133: so is a trench coat */
        * ((fab > 0.5 && fab < 1.5) || (fab > 4.5 && fab < 5.5) || (fab > 10.5 && fab < 11.5) ? 0.3 : outer && fab > 5.5 && fab < 6.5 ? 0.45 : 1.0);   /* r132: a knit springs back: only a faint pull; r143: leather is stiff */
      folds(15.0*ab + 2.0*sin(ar*30.0), vec3(sxf*ap.y, -ap.x, 0.0)*(15.0/(ar*ar)), (up ? 0.0010 : 0.0013)*fA*eA, fsl, foc);
      if (up) {
        float yy = p.y - uG[0].y;
        /* tucked in: the gathers over the waistband. Not tucked: the soft folds of the free hem, higher up than the shape shows them */
        if (uG[9].z > 0.5) folds(th*11.0 + 1.6*sin(th*3.0 + 0.8) + 1.5708 + yy*14.0, (11.0 + 4.8*cos(th*3.0 + 0.8))*gTh + 14.0*gY, 0.42*uG[9].w*fA*smoothstep(0.004, 0.020, yy)*exp(-pow((yy - 0.045)/0.050, 2.0)), fsl, foc);
        else if (uG[5].x < 0.5) folds(th*9.0 + 1.3*sin(th*2.0 + 1.0) + 1.5708, (9.0 + 2.6*cos(th*2.0 + 1.0))*gTh, 0.0050*uG[1].y*fA*smoothstep(uG[0].y + 0.20, uG[0].y + 0.01, p.y), fsl, foc);
        else { float dropD = clamp((uB[1].x - 0.04 - p.y)/max(uB[1].x - 0.04 - uG[5].y, 0.05), 0.0, 1.0), slipK = step(0.2, uG[15].x)*step(uG[15].x, 0.5);
          /* r126: a dress falls from the hips in a few long folds; a slip dress, cut on the bias, in deeper ones (the folds of its shape, seen in the light) */
          folds(th*6.0 + 1.3*sin(th*2.0 + 0.5) + 0.8 + 1.5708, (6.0 + 2.6*cos(th*2.0 + 0.5))*gTh, (0.0014 + 0.0046*slipK)*fA*dropD, fsl, foc); }
      } else {
        float hemO = uG[10].y, dropO = clamp((uB[2].x - p.y)/max(uB[2].x - hemO, 0.05), 0.0, 1.0), lng = smoothstep(0.10, 0.28, uB[2].x - hemO);
        /* below the waist a coat falls in long folds: the folds of its hem, seen higher up. Between them, narrower ones */
        folds(th*7.0 + 1.1*sin(th*2.0 + 0.6) + 1.5708, (7.0 + 2.2*cos(th*2.0 + 0.6))*gTh, (0.0020 + 0.0050*uG[10].w + (uG[14].w > 3.5 ? TRF : 0.0))*fA*lng*dropO*(0.6 + 0.4*dropO), fsl, foc);
        folds(th*17.0 + 2.0*sin(th*3.0 + 2.1) + p.y*9.0, (17.0 + 6.0*cos(th*3.0 + 2.1))*gTh + 9.0*gY, 0.0011*fA*lng*dropO, fsl, foc);
        /* a belt gathers the cloth above it and below it */
        if (uG[23].y > 0.0) { float yb = p.y - uB[2].x - 0.004;
          folds(th*26.0 + 2.2*sin(th*5.0 + 0.4) + 1.3*sin(yb*45.0), (26.0 + 11.0*cos(th*5.0 + 0.4))*gTh + 58.0*cos(yb*45.0)*gY, 0.0016*fA*smoothstep(0.020, 0.034, abs(yb))*exp(-yb*yb/0.012), fsl, foc); }
      }
    } else if (LOK < 1.5) {
      vec3 gLa = vec3(sxf*cos(lang), 0.0, -sin(lang))/max(rL, 0.045);
      float frontL = 0.5 + 0.5*cos(lang), fitL = smoothstep(0.100, 0.078, uG[3].w*1.7/H), dropL = clamp((uB[19].y - p.y)/max(uB[19].y - uG[3].y, 0.05), 0.0, 1.0);
      /* behind the knee and at its sides */
      float dk = p.y - 0.285*H, kK = 6.2832/(0.036*fL);
      float dnm = fab > 2.5 && fab < 3.5 ? 1.0 : 0.0;   /* r130: denim keeps more of its folds than pressed cloth */
      float lth = fab > 5.5 && fab < 6.5 ? 0.38 : 1.0;   /* r155: leather is thick: it bends in a few low folds, and its shine shows every one of them */
      float eK = lth * (uG[4].y > 1.5 ? 0.40 : 1.0) * legK * fitL * exp(-dk*dk/0.0046) * (1.0 - mix(0.90, 0.88, dnm)*frontL) * (0.55 + 0.45*sin(2.0*lang + dk*23.0 + 1.1));
      folds(kK*dk + 1.9*cos(lang) + 0.7*sin(2.0*lang + 0.4), kK*gY + (-1.9*sin(lang) + 1.4*cos(2.0*lang + 0.4))*gLa, mix(0.0012, 0.0016, dnm)*fA*eK, fsl, foc);
      /* a long leg stacks on the shoe */
      float yb = p.y - uG[3].y, kH = 6.2832/(0.030*fL), longL = smoothstep(0.070*H, 0.050*H, uG[3].y);   /* r143: a hem above the ankle hangs free */
      float eH = lth * legK * fitL * longL * smoothstep(0.010, 0.030, yb) * exp(-yb*yb/0.0090) * (0.40 + 0.60*frontL) * (0.60 + 0.40*sin(3.0*lang + yb*35.0 + 0.3));
      folds(kH*yb + 1.2*cos(lang) + 0.6*sin(2.0*lang + 1.0), kH*gY + (-1.2*sin(lang) + 1.2*cos(2.0*lang + 1.0))*gLa, 0.0019*fA*eH, fsl, foc);
      /* a wide leg does none of that: it hangs from the hip in a few long folds */
      folds(lang*5.0 + 1.2*sin(2.0*lang + 0.5) + 3.0*p.y, (5.0 + 2.4*cos(2.0*lang + 0.5))*gLa + 3.0*gY, 0.0034*fA*legK*(1.0 - fitL)*dropL, fsl, foc);
      /* from the top of the legs: folds across the lap, toward each hip */
      vec2 cp = vec2(q.x - 0.004, p.y - (0.488*H - 0.012)); float cr = max(length(cp), 0.02), ca = atan(cp.y, cp.x);
      float eW = smoothstep(-0.03, 0.03, p.z - abz.z) * smoothstep(0.030, 0.065, cr) * smoothstep(0.20, 0.10, cr) * smoothstep(-0.75, -0.30, ca) * smoothstep(1.00, 0.55, ca);
      folds(10.0*ca + 1.2*sin(cr*20.0), vec3(-sxf*cp.y, cp.x, 0.0)*(10.0/(cr*cr)), mix(0.00045, 0.0010, dnm)*fA*eW, fsl, foc);
      /* denim is worn lighter on the front of the thigh and on the knee, and stays dark along its seams */
      if (fab > 2.5 && fab < 3.5) shade *= 1.0 + legK*(0.13*frontL*frontL*(exp(-pow((p.y - 0.405*H)/(0.075*H), 2.0)) + 0.7*exp(-dk*dk/0.0060)) - 0.075*smoothstep(0.75, 0.0, abs(abs(lang) - 1.5708)));   /* r136: more worn */
    }
    fsl -= n*dot(fsl, n);
    float fm = length(fsl); if (fm > 0.90) fsl *= 0.90/fm;
    n = normalize(n - fsl);
    shade *= 1.0 - min(0.80*foc, 0.30);
  }
  /* the pattern: a second colour, woven or printed in */
  vec3 pt = outer ? uG[19].xyz : up ? vec3(uG[2].z, uG[2].w, uG[15].y) : uG[16].xyz;
  if (pt.x > 0.001) { mix2 = pattern(uv, pt.z, pt.x, pt.y, shade); if (pt.z > 0.5 && pt.z < 1.5 && fab > 3.5 && fab < 4.5) mix2 *= 0.74;   /* a stripe in wool is soft, as if drawn in chalk */
    if (pt.z > 2.5 && pt.z < 3.5) mix2 = mix(0.5, mix2, 0.56); }   /* r125: herringbone is two close tones of one wool, not black on white */
  /* denim is sewn with thread of another colour; leather and nylon are closed with metal */
  bool denim = fab > 2.5 && fab < 3.5, leather = fab > 5.5 && fab < 6.5, nylon = fab > 12.5;
  float thr = denim && pt.x < 0.001 ? 1.0 : 0.0, met = (leather || nylon) && pt.x < 0.001 ? 1.0 : 0.0;
  float bk = 1.0 - smoothstep(abz.z - 0.03, abz.z, p.z);              /* 1 on the back */
  float ub = (3.14159 - ath)*rT;                                       /* the distance from the middle of the back, round the body */
  /* the armhole: where a sleeve is sewn to the body. The seam goes over the point of the shoulder and down toward the armpit */
  float scye = hasSl ? lineAt(q.x - (uB[13].x + 0.004 - 0.16*(uB[13].y - p.y)), 0.0006) * smoothstep(uB[14].y - 0.105, uB[14].y - 0.075, p.y) : 0.0;
  vec3 rs = vec3(0.0), gX = vec3(sx, 0.0, 0.0), gUp = vec3(0.0, 1.0, 0.0);
  if (outer) {
    float hem = uG[10].y, cutO = uG[14].w, front = smoothstep(uB[6].z, uB[6].z + 0.03, p.z);
    bool knitO = cutO > 0.5 && cutO < 1.5, tail = cutO > 1.5 && cutO < 2.5, jack = cutO > 2.5 && cutO < 3.5, trench = cutO > 3.5;
    float fw = frontW(p.y), le = q.x - fw, lw = lapelW(p.y);
    float sk = thr > 0.5 ? 2.0 : (jack || trench || leather) ? 1.0 : 0.0;
    bool puff = uG[18].w > 0.5;
    shade *= 1.0 - (knitO ? 0.09 : 0.16)*scye;
    if (hasSl) {
      /* r136: where the sleeve lies against the body there is a soft line of shadow, from the armpit down */
      float bdC, svC; outerSolid(p, q, bdC, svC);
      float gapC = (svC - bdC)/0.0090;
      shade *= 1.0 - 0.42*exp(-gapC*gapC)*smoothstep(uB[14].y - 0.040, uB[14].y - 0.095, p.y)*step(hem, p.y);
    }
    if (onArm) {
      /* a cuff: one line of stitching; a knit has a ribbed band */
      bool ribC = knitO || (nylon && !puff);
      if (puff) { float u = (length(q - uB[14].xyz) - 0.030)/QUILT, f = u - floor(u + 0.5); shade *= 1.0 - 0.24*lineAt(f*QUILT, 0.0007)*smoothstep(0.045, 0.075, length(q - uB[14].xyz))*step(s1, -0.020); }
      shade *= 1.0 - 0.20*lineAt(s1 + (ribC ? 0.05 : 0.028), 0.0006);
      if (ribC) shade *= 1.0 - 0.14*clamp(0.012/px, 0.0, 1.0)*smoothstep(-0.052, -0.048, s1)*(0.5 + 0.5*sin(atan(q.z - uB[16].z, q.x - uB[16].x)*26.0));
      if (!knitO && !puff) {
        /* the seam down the back of the sleeve. A tailored cuff has a short opening there, closed by three buttons */
        float ds = (aang + 1.15)*0.052;
        seam(ds, along, sk, thr, 1.0, shade);
        if (tail) { float bi = clamp(floor((-s1 - 0.016)/0.013 + 0.5), 0.0, 2.0); button(length(vec2(ds - 0.010, s1 + 0.016 + 0.013*bi)) - 0.0046, 0.0046, 0.52, 1.0, shade); }
        if (trench) { shade *= 1.0 - 0.22*lineAt(abs(s1 + 0.062) - 0.011, 0.0006);                                /* a strap round the cuff */
          rise(abs(s1 + 0.062) - 0.011, vec3(uG[13].x*sx, uG[13].y, uG[13].z)*sign(s1 + 0.062), 0.50, 1.0, rs); }
        if (leather && jack) gThr = max(gThr, met*lineAt(ds - 0.016, 0.0011)*step(-0.095, s1)*step(s1, -0.004));   /* a zip up the cuff */
      }
    } else {
      if (knitO) {
        /* a ribbed band round the neck of a cardigan */
        float nb = outerNeck(p), inB = step(nb, 0.016)*step(uB[3].x + 0.02, p.y)*smoothstep(0.004, 0.016, le);
        shade *= 1.0 - 0.20*lineAt(nb - 0.016, 0.0006)*step(uB[3].x + 0.02, p.y)*smoothstep(0.004, 0.016, le);
        shade *= 1.0 - 0.15*inB*clamp(0.010/px, 0.0, 1.0)*(0.5 + 0.5*sin(atan(p.x, p.z - uB[6].z)*72.0));
      } else if (!puff && uG[11].w > 0.1 && uG[11].w < 0.5 && p.y > uB[5].x - 0.045) {
        /* the ribs of a band that stands round the neck */
        float sd = sdStand(p), on = step(sd, 0.0016);
        shade *= 1.0 - 0.17*on*clamp(0.010/px, 0.0, 1.0)*(0.5 + 0.5*sin(atan(p.x, p.z - uB[6].z)*84.0));
      }
      /* r169: the seams across a padded jacket, and a pocket each side: a line that slopes */
      if (puff) { float u = (p.y - hem)/QUILT, f = u - floor(u + 0.5);
        shade *= 1.0 - 0.24*lineAt(f*QUILT, 0.0007)*step(hem + 0.5*QUILT, p.y)*(1.0 - smoothstep(uB[13].y - 0.050, uB[13].y - 0.022, p.y));
        float zd = sdSeg(vec2(q.x, p.y), vec2(abz.x*0.50, uB[2].x - 0.012), vec2(abz.x*0.80, uB[2].x - 0.092));
        shade *= 1.0 - front*(0.30*lineAt(zd, 0.0010) + 0.10*smoothstep(0.007, 0.0, zd))*step(hem + 0.02, p.y); }
      /* the seams of the body: down the middle of the back, down each side of the back, along each shoulder */
      if (!knitO && !puff) {
        float below = step(hem, p.y), ventLen = hem < uB[2].x - 0.05 ? (hem < uB[1].x - 0.10 ? 0.34 : 0.17) : 0.0;
        float vent = (tail || trench) && ventLen > 0.0 ? smoothstep(hem + ventLen + 0.006, hem + ventLen - 0.006, p.y) : 0.0;
        seam(p.x, p.y, sk, thr, bk*below*(1.0 - vent), shade);
        /* the vent: below it the two halves of the back are not sewn together. One lies over the other */
        shade *= 1.0 - bk*vent*(0.34*lineAt(p.x, 0.0010) + 0.08*smoothstep(0.024, 0.0, p.x)*step(0.0, p.x));
        float aS = tail ? 2.34 - 0.20*clamp((p.y - uB[2].x)/max(uB[3].x - uB[2].x, 0.01), -0.6, 1.3) : 1.72;
        seam((ath - aS)*rT, p.y, sk, thr, below*step(p.y, uB[14].y - (tail ? 0.06 : 0.10)), shade);
        float shS = smoothstep(uB[13].y - 0.006, uB[13].y + 0.010, p.y) * step(q.x, uB[13].x + 0.03) * step(uB[5].z*1.16 + 0.034, q.x);
        seam(p.z - (uB[13].z - 0.006), q.x, sk, thr, shS, shade);
      }
      if (uG[11].w > 0.5 && p.y > uB[5].x - 0.05) {
        /* the edge of the collar, where it lies on the back and the shoulders */
        float cz = uB[6].z + 0.18*(p.y - uB[6].y); vec2 hh = vec2(p.x, p.z - cz); float rr = length(hh), fr = hh.y/max(rr, 1e-4);
        float reg = length(vec2(rr/(uB[5].z*1.16 + 0.045), (p.y - uB[5].x - 0.004)/0.031)) - 1.0;
        shade *= 1.0 - (0.30*lineAt(reg*0.045, 0.0008) + 0.07*smoothstep(0.0, 0.09, reg)*smoothstep(0.22, 0.09, reg)) * smoothstep(0.10, -0.38, fr);
      }
      /* the front edges and the hem are turned and stitched */
      bool ribH = knitO || (nylon && !puff);
      shade *= 1.0 - 0.18*lineAt(p.y - hem - (ribH ? 0.05 : thr > 0.5 ? 0.036 : 0.014), 0.0006);
      if (thr > 0.5) gThr = max(gThr, max(stitches(p.y - hem - 0.033, arc), stitches(p.y - hem - 0.004, arc)));
      shade *= 1.0 - 0.16*front*lineAt(le - (knitO ? 0.028 : 0.007), 0.0006)*step(lw, 0.001);
      if (thr > 0.5) gThr = max(gThr, front*stitches(le - 0.006, p.y)*step(lw, 0.001)*step(hem, p.y));
      if (ribH) {
        /* a ribbed band round the hem; on a cardigan, down each front too */
        float rr = clamp(0.012/px, 0.0, 1.0), hb = smoothstep(0.052, 0.048, p.y - hem), band = max(hb, knitO ? front*smoothstep(0.030, 0.026, le) : 0.0);
        shade *= 1.0 - 0.15*rr*band*(0.5 + 0.5*sin((hb > 0.5 ? arc : p.y)*520.0));
      }
      if (met > 0.5 && jack) {
        /* a zip: a row of metal teeth along each front edge. On leather, two more zips close the pockets */
        float teeth = mix(0.85, step(fract(p.y/0.0028), 0.62), see(0.0028));
        gThr = max(gThr, front*lineAt(le - 0.0035, 0.0013)*teeth*step(hem + 0.008, p.y)*step(p.y, uG[14].z + 0.02));
        if (leather) { float zd = sdSeg(vec2(q.x, p.y), vec2(abz.x*0.42, uB[2].x - 0.020), vec2(abz.x*0.80, uB[2].x - 0.105));
          gThr = max(gThr, front*lineAt(zd, 0.0012)*step(hem + 0.02, p.y)); shade *= 1.0 - 0.20*front*lineAt(zd - 0.004, 0.0005)*step(hem + 0.02, p.y); }
      }
      if (lw > 0.0) {
        /* the lapel: its outer edge, the roll where it turns back, and the notch where it meets the collar */
        shade *= 1.0 - front*(0.30*lineAt(le - lw, 0.0008) + 0.10*smoothstep(0.012, 0.0, le)*step(0.0, le))*step(0.0, le + 0.002);
        shade *= 1.0 + front*(0.045*step(le, lw)*step(0.0, le) - 0.15*smoothstep(0.011, 0.0, le - lw)*step(lw, le));   /* r117: the lapel is a little lighter; its outer edge shades the front */
        rise(le - lw, gX, 0.44, front*step(0.0, le + 0.002), rs);
        float yN = uB[5].x - 0.070*H; vec2 nq = vec2(le - lw, p.y - yN);
        if (trench) shade *= 1.0 - 0.30*front*lineAt(nq.y - 0.55*nq.x, 0.0008)*step(-0.034, nq.x)*step(nq.x, 0.004);
        else { float lwB = lapelW(yN - 0.0006); shade *= 1.0 - 0.32*front*lineAt(nq.y, 0.0008)*step(0.64*lwB - 0.0015, le)*step(le, lwB + 0.001); }   /* r123: the upper edge of the lapel at the notch */
        /* two darts shape the front, and a narrow pocket is cut on the chest */
        if (leather) gThr = max(gThr, front*(1.0 - smoothstep(0.0, px, length(vec2(le - lw + 0.014, p.y - (yN - 0.018))) - 0.0040))*step(0.0, le));   /* r143: a metal stud holds each lapel point down */
        if (!trench && !leather) {
        float clr = step(fw + lw + 0.008, q.x);
        seam(q.x - abz.x*0.50, p.y, 0.0, 0.0, front*clr*step(p.y, uB[3].x - 0.040*H)*step(uB[1].x + 0.040*H, p.y), shade);
        vec2 wq = vec2(p.x - abz.x*0.80, p.y - (uB[3].x + 0.026*H)); wq = vec2(wq.x + 0.10*wq.y, wq.y - 0.10*wq.x);
        float wd = max(abs(wq.x) - 0.045, abs(wq.y) - 0.0095);
        shade *= 1.0 - front*clr*(0.24*lineAt(wd, 0.0006) - 0.035*step(wd, 0.0));
        }
      }
      if (uG[11].w > 1.5) {
        /* a shirt collar on a jacket: two leaves on the chest, a yoke seam, a pocket each side */
        float td = leafTri(vec3(p.x*0.86, p.y + 0.004, p.z));
        shade *= 1.0 + front*(0.07*step(td, 0.0) - 0.18*smoothstep(0.010, 0.0, td)*step(0.0, td) - 0.26*lineAt(td, 0.0008));   /* r117: more depth */
        if (cutO < 3.5) {
          float yk = uB[3].x + 0.040*H;
          seam(p.y - yk, arc, sk, thr, 1.0, shade);
          if (!leather && !nylon && uG[10].y > 0.45*HGT) {   /* r135: a coat of this cut (a raincoat) has no chest pockets */
            vec2 pk = vec2(q.x - abz.x*0.52, p.y - (yk - 0.060));
            float pd = max(abs(pk.x) - 0.040, abs(pk.y) - 0.036), pm = front*step(hem + 0.08, p.y);
            shade *= 1.0 - 0.20*pm*lineAt(pd, 0.0006);
            /* the flap of the pocket comes down to a point, and a button holds it */
            float fd = pk.y - 0.012 + 0.30*abs(pk.x); shade *= 1.0 - 0.18*pm*lineAt(fd, 0.0006)*step(abs(pk.x), 0.040);
            if (thr > 0.5) { gThr = max(gThr, pm*max(stitches(pd + 0.003, pk.x + pk.y)*step(pd, 0.0), stitches(fd + 0.003, pk.x)*step(abs(pk.x), 0.037))); gThr = max(gThr, pm*(1.0 - smoothstep(0.0, px, length(vec2(pk.x, pk.y - 0.004)) - 0.0050))); }
            else button(length(vec2(pk.x, pk.y - 0.004)) - 0.0048, 0.0048, 0.55, pm, shade);
            /* below each pocket two seams run down to the band, coming closer as they go */
            if (thr > 0.5) { float tdn = clamp((p.y - hem - 0.036)/max(yk - 0.096 - hem - 0.036, 0.01), 0.0, 1.0);
              seam(abs(q.x - abz.x*0.52) - mix(0.016, 0.040, tdn), p.y, 2.0, 1.0, front*step(p.y, yk - 0.096)*step(hem + 0.036, p.y), shade);
              seam((ath - 2.45)*rT, p.y, 2.0, 1.0, bk*step(p.y, yk)*step(hem + 0.036, p.y), shade); }
          }
        } else {
          /* a trench: a flap over one shoulder in front, a wider one across the back, and a strap on each shoulder */
          float fy = uB[3].x + 0.030*H - 0.10*max(q.x - 0.03, 0.0);
          shade *= 1.0 - 0.15*front*lineAt(p.y - fy, 0.0006)*step(0.0, p.x)*step(fw + 0.004, q.x);
          float byk = uB[3].x + 0.012*H + 0.030*H*pow(min(q.x/abz.x, 1.0), 2.0), fm = front*step(0.0, p.x)*step(fw + 0.004, q.x);
          shade *= 1.0 - 0.17*bk*lineAt(p.y - byk, 0.0007);
          rise(fy - p.y, -gUp, 0.46, fm, rs); rise(byk - p.y, -gUp, 0.46, bk, rs);
          shade *= 1.0 - 0.08*(fm*smoothstep(0.014, 0.0, fy - p.y)*step(p.y, fy) + bk*smoothstep(0.014, 0.0, byk - p.y)*step(p.y, byk));   /* each flap shades the cloth under its edge */
          float ep = max(abs(p.z - (uB[13].z - 0.004)) - 0.017, max(uB[5].z*1.16 + 0.040 - q.x, q.x - uB[13].x - 0.012));
          shade *= 1.0 - 0.22*lineAt(ep, 0.0006)*smoothstep(uB[13].y - 0.006, uB[13].y + 0.010, p.y);
        }
      }
      /* buttons: below the break, on one front. Each has its hole in the other front */
      if (uG[18].x > 0.5) {
        float pitch = uG[18].y, by = uG[14].z - 0.016 - p.y, bi = floor(by/pitch + 0.5), bf = by - bi*pitch;
        float bx = p.x - (uG[11].z > 0.001 ? fw + 0.020 : 0.0);
        if (trench) bx = min(abs(bx), abs(bx - 0.062));   /* r117 */
        float bOn = front * step(-0.5, bi) * step(bi, uG[18].x - 0.5) * step(hem + 0.03, p.y);
        if (thr > 0.5) { gThr = max(gThr, bOn*(1.0 - smoothstep(0.0, px*1.2, length(vec2(bx, bf)) - 0.0078))*clamp(0.016/px, 0.0, 1.0)); shade *= 1.0 - bOn*(0.34*lineAt(length(vec2(bx, bf)) - 0.0056, 0.0006) + 0.20*lineAt(length(vec2(bx, bf)) - 0.0076, 0.0005)); }
        else button(length(vec2(bx, bf)) - 0.0078, 0.0078, 0.52, bOn, shade);
        if (uG[11].z > 0.001) shade *= 1.0 - 0.26*bOn*lineAt(max(abs(p.x + fw + 0.020) - 0.010, abs(bf)), 0.0007);
      }
      /* pockets: a flap, or a line, each side at the hip */
      if (hem < uB[1].x - 0.02 && cutO > 1.5 && (cutO < 2.5 || cutO > 3.5)) {
        bool blzP = cutO < 2.5 && hem > 0.44*H;
        vec2 pk = vec2(q.x - (blzP ? abz.x*0.66 + 0.010 : abz.x*0.74 /* r154 */), p.y - (uB[1].x + (blzP ? 0.036 : 0.012)*H));
        float fl = max(abs(pk.x) - (blzP ? 0.054 : 0.048), abs(pk.y + 0.020) - 0.020);
        shade *= 1.0 - front*(0.22*lineAt(fl, 0.0007) - 0.045*step(fl, 0.0) + 0.14*smoothstep(0.010, 0.0, fl)*step(0.0, fl)*step(pk.y, -0.036));   /* r117: the flap shades the cloth under it */
        { float ex = abs(pk.x) - (blzP ? 0.054 : 0.048), ey = abs(pk.y + 0.020) - 0.020; bool sd = ex > ey;   /* the flap is sewn along its top: its sides and its lower edge stand off the coat */
          rise(fl, sd ? gX*sign(pk.x) : gUp*sign(pk.y + 0.020), 0.50, front*(sd ? 1.0 : step(pk.y, -0.020)), rs); }
      }
      /* a belt: a band at the waist, tied */
      if (uG[18].z > 0.5) {
        float bd2 = abs(p.y - (uB[2].x + 0.004)) - 0.019;
        shade *= 1.0 - 0.26*lineAt(bd2, 0.0008) + 0.05*step(bd2, 0.0) - 0.13*smoothstep(0.010, 0.0, bd2)*step(0.0, bd2)*step(p.y, uB[2].x + 0.004);   /* r117: the belt shades the coat under it */
        rise(bd2, gUp*sign(p.y - (uB[2].x + 0.004)), 0.64, 1.0, rs);
        { vec2 b = abs(vec2(p.x + 0.012, p.y - (uB[2].x + 0.004))) - vec2(0.017, 0.024); float fr = abs(length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.002) - 0.0022;
          shade *= 1.0 - 0.42*front*(1.0 - smoothstep(0.0, 0.0012, fr)); }
      }
    }
  } else if (up) {
    if (UPK > 1.5) {
      float hem = uG[5].x > 0.5 ? uG[5].y : uG[0].y, cut = uG[2].x, tucked = uG[9].z;
      bool knitU = cut > 0.5 && cut < 1.5, shirt = cut > 1.5, dress = uG[5].x > 0.5;
      float sk = thr > 0.5 ? 2.0 : shirt ? 1.0 : 0.0, front = step(0.0, p.z);
      shade *= 1.0 - (knitU ? 0.08 : 0.15)*scye;
      if (!onArm) {
        /* the seams of the body: one along each shoulder (on a shirt it lies a little to the front, at the edge of the yoke), one down each side */
        float shS = smoothstep(uB[13].y - 0.006, uB[13].y + 0.010, p.y) * step(q.x, uB[13].x + 0.03) * step(uB[5].z*1.16 + 0.030, q.x);
        seam(p.z - (uB[13].z + (shirt ? 0.020 : -0.006)), q.x, sk, thr, shS, shade);
        seam((ath - 1.62)*rT, p.y, sk, thr, step(hem, p.y)*step(p.y, uB[14].y - 0.105)*(dress ? step(uB[1].x - 0.02, p.y) : 1.0), shade);
      }
      if (knitU) {
        /* a knit: ribbed at hem, cuff and neck */
        float rib = 0.5 + 0.5*sin(arc*520.0), ribA = 0.5 + 0.5*sin(atan(q.z - uB[16].z, q.x - uB[16].x)*26.0);
        float band = smoothstep(0.052, 0.048, p.y - hem) * (onArm ? 0.0 : 1.0 - tucked);
        float cuff = onArm ? smoothstep(-0.052, -0.048, s1) : 0.0;
        bool hood = uG[0].z > 6.5;
        float nk = hood ? 0.0 : smoothstep(0.022, 0.019, neckCut(p, uG[0].z, 0.0));
        float rr = clamp(0.012/px, 0.0, 1.0);
        shade *= 1.0 - 0.16*rr*(band*rib + cuff*ribA + nk*rib);
        shade *= 1.0 - 0.22*(lineAt(p.y - hem - 0.05, 0.0007)*(onArm ? 0.0 : 1.0 - tucked) + (onArm ? lineAt(s1 + 0.05, 0.0007) : 0.0) + (hood ? 0.0 : lineAt(neckCut(p, uG[0].z, 0.0) - 0.02, 0.0007)));
        if (hood && !onArm) {
          /* r167, a hoodie. A seam runs down the middle of the hood */
          shade *= 1.0 - 0.20*(1.0 - front)*lineAt(p.x, 0.0007)*smoothstep(uB[5].x - 0.100*H, uB[5].x - 0.088*H, p.y);
          /* two cords hang from where the edges of the hood cross. Each comes out of a ring and ends in a metal tip */
          float yC = uB[5].x - 0.026*H, cl = 0.104*H, tc = clamp((yC - p.y)/cl, 0.0, 1.0), cx = q.x - (0.0125 + 0.0095*tc)*H, cw = 0.0024;
          float con = front*step(p.y, yC)*step(yC - cl, p.y);
          shade *= 1.0 - 0.26*con*lineAt(abs(cx) - cw, 0.0006);
          rise(abs(cx) - cw, gX*sign(cx), 0.32, con, rs);
          shade *= 1.0 + con*step(abs(cx), cw)*(0.10 + 0.45*step(p.y, yC - cl + 0.011*H));
          shade *= 1.0 - 0.45*front*lineAt(length(vec2(q.x - 0.0125*H, p.y - yC - 0.0045)) - 0.0034, 0.0009);
          /* one wide pocket on the front, above the band: sewn along its top, open at its two slanted sides */
          if (tucked < 0.5 && !dress && hem < uB[2].x - 0.05) {
            float yB = hem + 0.052, yT = min(yB + 0.098*H, uB[2].x + 0.012*H), yM = yB + 0.036*H, wT = 0.050*H, wB = 0.080*H, ax = abs(arc);
            vec2 nS = normalize(vec2(yT - yM, wB - wT)); float slant = dot(vec2(ax - wT, p.y - yT), nS);
            float pk = max(max(yB - p.y, p.y - yT), max(ax - wB, slant));
            float pOn = front*step(yB + 0.002, p.y);
            shade *= 1.0 - 0.24*pOn*lineAt(pk, 0.0007) - 0.10*pOn*lineAt(pk + 0.0060, 0.0005)*step(slant, pk + 0.0005);
            shade *= 1.0 - 0.16*pOn*smoothstep(0.012, 0.0, -slant)*step(slant, 0.0)*step(p.y, yT)*step(yM, p.y);   /* each opening stands a little open */
            rise(pk, pk == slant ? vec3(sign(arc)*nS.x, nS.y, 0.0) : p.y - yT > ax - wB ? gUp : gX*sign(arc), 0.50, pOn, rs);
          }
        }
      } else if (shirt) {
        /* a shirt: a placket, its buttons, a cuff */
        float yTopP = uB[5].x - 0.07*H, plkBot = uG[15].z;
        float inPl = front * step(p.y, yTopP + 0.03) * step(plkBot, p.y);
        float by = p.y - (yTopP - 0.03), bi = by/0.088, bf = (bi - floor(bi + 0.5))*0.088;
        float bOn = front * step(p.y, yTopP) * step(max(hem, plkBot) + 0.03, p.y);
        shade *= 1.0 - 0.22*lineAt(abs(p.x) - 0.015, 0.0006)*inPl;
        rise(abs(p.x) - 0.015, gX, 0.36, inPl*(onArm ? 0.0 : 1.0), rs);
        if (plkBot > 0.0) shade *= 1.0 - 0.22*front*lineAt(p.y - plkBot, 0.0006)*step(abs(p.x), 0.015);
        if (thr > 0.5) { gThr = max(gThr, inPl*stitches(abs(p.x) - 0.012, p.y)); gThr = max(gThr, bOn*(1.0 - smoothstep(0.0, px*1.2, length(vec2(p.x, bf)) - 0.0052))*clamp(0.011/px, 0.0, 1.0)); }
        else button(length(vec2(p.x, bf)) - 0.0052, 0.0052, 1.22, bOn, shade);
        if (onArm) {
          shade *= 1.0 - 0.24*(lineAt(s1 + 0.058, 0.0006) + 0.6*lineAt(s1 + 0.006, 0.0005));
          rise(-(s1 + 0.058), -vec3(uG[7].x*sx, uG[7].y, uG[7].z), 0.40, 1.0, rs);   /* the cuff is two layers: it stands a little off the sleeve */
          /* a long sleeve is slit above the cuff, and the cuff closes with one button */
          if (uG[0].w > 0.27*H) { float ds = (aang + 1.15)*0.040;
            seam(ds, along, 1.0, thr, step(-0.165, s1)*step(s1, -0.058), shade);
            button(length(vec2(ds - 0.012, s1 + 0.032)) - 0.0046, 0.0046, 1.20, 1.0, shade); }
        } else {
          /* across the back a yoke; below it the cloth is folded once in the middle */
          float yk = uB[13].y - 0.052;
          seam(p.y - yk, arc, sk, thr, bk*step(q.x, uB[13].x + 0.01), shade);
          if (!dress || p.y > uB[2].x) shade *= 1.0 - 0.15*bk*lineAt(abs(p.x) - 0.017, 0.0006)*smoothstep(yk - 0.16, yk - 0.03, p.y)*step(p.y, yk);
          /* a shirt of denim has a pocket with a flap on each side of the chest; one of flannel or linen has one plain pocket */
          bool two = thr > 0.5, one = (fab > 3.5 && fab < 4.5) || (fab > 9.5 && fab < 10.5);
          if (two || (one && p.x > 0.0)) {
            vec2 pk = vec2(q.x - abz.x*0.56, p.y - (uB[3].x + 0.012*H));
            float pd = max(abs(pk.x) - 0.048, max(pk.y - 0.052, -pk.y - 0.064 + 0.26*abs(pk.x)));
            shade *= 1.0 - 0.20*front*lineAt(pd, 0.0006);
            if (two) { float fd = pk.y - 0.030 + 0.26*abs(pk.x); shade *= 1.0 - 0.18*front*lineAt(fd, 0.0006)*step(abs(pk.x), 0.048);
              gThr = max(gThr, front*max(stitches(pd + 0.003, pk.x + pk.y)*step(pd, 0.0), stitches(fd + 0.003, pk.x)*step(abs(pk.x), 0.045)));
              gThr = max(gThr, front*(1.0 - smoothstep(0.0, px, length(vec2(pk.x, pk.y - 0.022)) - 0.0048))); }
            else shade *= 1.0 - 0.12*front*stitches(pd + 0.003, pk.x + pk.y)*step(pd, 0.0);
          }
        }
        /* the two leaves of the collar, lying on the chest beside the opening */
        { float td = leafTri(p);
          shade *= 1.0 + front*(0.05*step(td, 0.0) - 0.10*smoothstep(0.006, 0.0, td)*step(0.0, td) - 0.22*lineAt(td, 0.0007));
          if (abs(td) < 0.012 && !onArm) { vec3 gL = (tu*(leafTri(p + tu*0.0015) - td) + tv*(leafTri(p + tv*0.0015) - td))/0.0015; rise(td, gL, 0.50, front, rs); }
        }
      } else {
        /* jersey: a narrow band at the neck; each hem is turned up and held by two rows of stitches */
        float hl = onArm ? -(s1 + 0.020) : (p.y - hem - 0.020)*(1.0 - tucked) + tucked;
        shade *= 1.0 - 0.2*lineAt(neckCut(p, uG[0].z, 0.0) - 0.012, 0.0006) - 0.17*(lineAt(hl, 0.0005) + lineAt(hl - 0.0055, 0.0005)*see(0.0055));
      }
      if (dress) {
        if (cut < 1.5 && !onArm && !(uG[15].x > 0.05 && uG[15].x < 0.5)) shade *= 1.0 - 0.18*lineAt(p.y - uB[2].x, 0.0007);   /* r126: a slip dress is cut in one piece: no seam at the waist */
        /* a dress of woven cloth closes with a zip down the middle of the back */
        if (!knitU && !(fab > 4.5 && fab < 5.5) && uG[0].z < 5.5) seam(p.x, p.y, 0.0, 0.0, bk*step(uB[1].x - 0.02, p.y)*(onArm ? 0.0 : 1.0), shade);
        shade *= 1.0 - 0.13*lineAt(p.y - hem - 0.022, 0.0006)*step(p.y, uB[1].x);
      }
    }
  } else {
    float top = uG[3].z, cut = uG[4].y, band = top - 0.036, front = step(abz.z, p.z), bkL = 1.0 - front;
    bool trs = LOK < 1.5, jeans = trs && cut > 0.5 && cut < 1.5, tailL = trs && cut > 1.5, soft = fab > 4.5 && fab < 5.5;
    float sk = thr > 0.5 ? 2.0 : leather ? 1.0 : 0.0, inBand = step(band, p.y), below = step(p.y, band);
    shade *= 1.0 - 0.24*lineAt(p.y - band, 0.0007);
    rise(band - p.y, -gUp, 0.40, 1.0, rs);   /* the band is two layers of cloth */
    if (!trs && uG[4].z > 0.5) { float kp = fract(th*3.8197), dp = smoothstep(uB[1].x + 0.03, uB[1].x - 0.05, p.y);   /* r143: the fold of each pleat lies in shadow, its face takes the light */
      shade *= 1.0 - dp*(0.24*smoothstep(0.79, 0.85, kp) - 0.055*smoothstep(0.25, 0.78, kp)*(1.0 - step(0.80, kp))); }
    if (thr > 0.5) gThr = max(gThr, max(stitches(p.y - band - 0.0035, arc), stitches(p.y - top + 0.0035, arc)));
    if (soft && trs) {
      /* soft trousers: the band is gathered on elastic, and a cord hangs from it in front */
      shade *= 1.0 - 0.13*inBand*(0.5 + 0.5*sin(arc*640.0))*clamp(0.010/px, 0.0, 1.0);
      shade *= 1.0 - 0.34*front*lineAt(abs(abs(p.x) - 0.010 - 0.05*(band - p.y)) , 0.0011)*step(band - 0.105, p.y)*below;
    }
    if (trs) shade *= 1.0 - 0.20*smoothstep(0.034, 0.002, q.x)*smoothstep(uB[19].y + 0.012, uB[19].y - 0.05, p.y)*smoothstep(uG[3].y, uG[3].y + 0.10, p.y);   /* r140: between the legs less light arrives */
    /* the seam down the outside; on trousers, one down the inside of each leg too */
    float dOut = trs ? mix((ath - 1.5708)*rT, (lang - 1.5708)*rL, legK) : p.z - abz.z + 0.004;
    seam(dOut, p.y, thr > 0.5 ? 1.0 : sk, thr, below, shade);
    bool jeansLike = thr > 0.5 && (jeans || !trs || cut < 0.5);
    if (trs) {
      seam((lang + 1.5708)*rL, p.y, sk, thr, legK*step(p.y, uB[19].y - 0.02), shade);
      /* the opening in front */
      shade *= 1.0 - 0.2*(soft ? 0.0 : 1.0)*lineAt(p.x, 0.0006)*front*step(uB[19].y + 0.01, p.y)*below;
      if (!soft && !jeansLike && !leather) {
        /* a pocket each side: its mouth runs at a slant from the band to the side seam. Behind, a dart and a narrow pocket with a button */
        float pd = sdSeg(vec2((1.5708 - ath)*rT, band - p.y), vec2(0.052, 0.0), vec2(0.003, 0.165));
        shade *= 1.0 - 0.22*front*lineAt(pd, 0.0006)*(1.0 - legK);
        /* r164: the mouth of the pocket stands a little open: the cloth under it lies in a soft shadow, and the edge of the upper cloth takes the light */
        { vec2 pc = vec2((1.5708 - ath)*rT, band - p.y); float sd = -0.049*pc.y - 0.165*(pc.x - 0.052);   /* over 0 on the side of the side seam */
          float pm = front*(1.0 - legK)*step(0.0, pc.y)*step(pc.y, 0.165);
          shade *= 1.0 - 0.11*pm*step(0.0, sd)*smoothstep(0.011, 0.0, pd);
          shade *= 1.0 + 0.045*pm*step(sd, 0.0)*smoothstep(0.0045, 0.0, pd); }
        /* r164: the fly: one row of stitches beside the opening, which curves in to it at its lower end */
        { float fy = p.y - band, fd = fy > -0.100 ? abs(p.x - 0.027) : abs(length(vec2(p.x, fy + 0.100)) - 0.027);
          shade *= 1.0 - 0.15*lineAt(fd, 0.0006)*step(0.0, p.z)*step(0.0, p.x)*step(fy, 0.0)*step(-0.127, fy); }
        /* r164: cotton trousers and shorts have a stitched hem */
        if (!tailL) shade *= 1.0 - 0.13*lineAt(p.y - uG[3].y - 0.022, 0.0006);
        if (tailL || cut < 0.5) {
          vec2 wq = vec2(ub - 0.092, p.y - (band - 0.072)); float wd = max(abs(wq.x) - 0.060, abs(wq.y) - 0.0042);
          shade *= 1.0 - bkL*(0.26*lineAt(wd, 0.0006)) - 0.14*bkL*lineAt(wq.x, 0.0005)*step(0.0, wq.y)*step(p.y, band);
          button(length(vec2(wq.x, wq.y + 0.013)) - 0.0050, 0.0050, 0.60, bkL, shade);
        }
      }
      if (soft && uG[3].y < 0.12*H) {
        /* and each leg ends in a ribbed band */
        float cb = smoothstep(0.058, 0.054, p.y - uG[3].y);
        shade *= 1.0 - 0.15*cb*(0.5 + 0.5*sin(lang*30.0))*clamp(0.010/px, 0.0, 1.0) - 0.20*lineAt(p.y - uG[3].y - 0.056, 0.0006);
      }
      if (!soft && !jeansLike) {
        /* loops for a belt */
        float lx = front > 0.5 ? q.x - abz.x*0.52 : ub - 0.085; if (bkL > 0.5 && ub < 0.04) lx = ub;
        float loop = max(abs(lx) - 0.0048, abs(p.y - (top - 0.018)) - 0.022);
        shade *= 1.0 - 0.22*lineAt(loop, 0.0005); shade *= 1.0 + 0.04*step(loop, 0.0);
        if (trs) { float bt = length(vec2(p.x - 0.007, p.y - (top - 0.018))) - 0.0060;   /* r130 */
          shade *= (1.0 - 0.30*lineAt(bt, 0.0006)*step(0.0, p.z)) * (1.0 + 0.07*step(bt, 0.0)*step(0.0, p.z)); }
      }
    }
    if (jeansLike) {
      float jy = p.y - band;
      if (trs) { float t = clamp((uB[19].y - p.y)/(uB[19].y - uB[20].y), 0.0, 1.3), lx = mix(uB[19].x, uB[20].x, min(t, 1.0));
        /* worn denim is paler where it is rubbed most: down the front of each thigh, on each knee, and across the seat */
        float wear = exp(-pow((q.x - lx)/0.040, 2.0)) * smoothstep(-0.05, 0.25, t) * (0.55 + 0.45*exp(-pow((t - 1.0)/0.16, 2.0))) * smoothstep(1.3, 1.05, t) * step(0.0, p.z);
        float seat = bkL * exp(-pow((ub - 0.085)/0.060, 2.0)) * exp(-pow((p.y - (uB[1].x - 0.02))/0.075, 2.0));
        shade *= 1.0 + 0.27*wear + 0.14*seat; }
      /* the curved stitch of the fly, two pocket mouths with a metal stud at each end, a stitched hem */
      float jd = jy > -0.105 ? abs(p.x - 0.03) : abs(length(vec2(p.x, jy + 0.105)) - 0.03), jm = step(0.0, p.z) * step(0.0, p.x) * step(jy, 0.0) * step(-0.137, jy);
      shade *= 1.0 - 0.12*lineAt(jd, 0.0006)*jm; gThr = max(gThr, 0.60*jm*stitches(jd - 0.003, p.y));   /* r123: one quiet row */
      if (!trs) seam(p.x, p.y, 2.0, 1.0, front*step(p.y, band - 0.137), shade);                            /* a skirt of denim: the front seam goes on down to the hem */
      float pr = length(vec2(q.x - abz.x*1.05, jy)), pk = abs(pr - abz.x*0.62), pm = step(0.0, p.z)*step(jy, 0.0);
      shade *= 1.0 - 0.16*lineAt(pk, 0.0006)*pm; gThr = max(gThr, pm*max(stitches(pr - abz.x*0.62 - 0.003, q.x + p.y), stitches(pr - abz.x*0.62 - 0.009, q.x + p.y)));
      gThr = max(gThr, step(0.0, p.z)*(1.0 - smoothstep(0.0, px, length(vec2(q.x - abz.x*0.43 - 0.005, jy + 0.007)) - 0.0026))*clamp(0.006/px, 0.0, 1.0));
      shade *= 1.0 - 0.2*lineAt(p.y - uG[3].y - 0.014, 0.0006); gThr = max(gThr, stitches(p.y - uG[3].y - 0.012, arc)*step(p.y, uG[3].y + 0.05));
      if (trs) { float bt = length(vec2(p.x - 0.007, p.y - (top - 0.018))) - 0.0066;   /* r130: the metal button of the band */
        gThr = max(gThr, step(0.0, p.z)*(1.0 - smoothstep(0.0, px, bt))*clamp(0.012/px, 0.0, 1.0)); shade *= 1.0 - 0.28*lineAt(bt, 0.0007)*step(0.0, p.z); }
      { float lx = front > 0.5 ? q.x - abz.x*0.52 : ub - 0.085; if (bkL > 0.5 && ub < 0.04) lx = ub;
        float loop = max(abs(lx) - 0.0055, abs(p.y - (top - 0.018)) - 0.024);
        shade *= 1.0 - 0.26*lineAt(loop, 0.0005); shade *= 1.0 + 0.05*step(loop, 0.0); }
      /* behind: a yoke that dips to the middle, and a patch pocket each side with its two rows of stitches */
      float yy = band - 0.034 - 0.036*clamp(1.0 - ub/(1.5708*rT), 0.0, 1.0);
      seam(p.y - yy, ub, 2.0, 1.0, bkL*step(1.5708, ath), shade);
      vec2 bp = vec2(ub - 0.090, p.y - (band - 0.150));
      float bd = max(abs(bp.x) - (0.062 + 0.05*bp.y), max(bp.y - 0.062, -bp.y - 0.076 + 0.226*abs(bp.x)));
      shade *= 1.0 - 0.16*bkL*lineAt(bd, 0.0006) - 0.03*bkL*step(bd, 0.0);
      gThr = max(gThr, bkL*step(bd, 0.0)*max(max(stitches(bd + 0.0028, bp.x + bp.y), stitches(bd + 0.0085, bp.x + bp.y)), stitches(bp.y - 0.014 + 0.016*cos(bp.x/0.062*3.14159), bp.x)*step(bd, -0.010)));
    } else if (tailL) {
      /* tailored: a crease is pressed down the middle of each panel, front and back */
      float crY = smoothstep(uB[19].y + (frontP ? -0.006 : -0.03), uB[19].y + (frontP ? -0.065 : -0.08), p.y), cr = lineAt(uv.x, 0.0009) * crY;
      shade *= 1.0 + 0.1*cr; n = normalize(n + tu*(-uv.x*18.0)*step(abs(uv.x), 0.004)*crY);
    }
    if (!trs) {
      /* a skirt: two darts fall from the band in front and two behind. A straight skirt shows them plainly */
      float dx = q.x - abz.x*0.46, dy = band - p.y;
      if (!jeansLike) shade *= 1.0 - (cut > 0.5 ? 0.17 : 0.08)*lineAt(dx, 0.0006)*step(0.0, dy)*step(dy, 0.085);
      shade *= 1.0 - 0.13*lineAt(p.y - uG[3].y - 0.024, 0.0006);
      /* it closes with a zip in the middle of the back; a straight skirt is slit there at the hem, so that the legs can move */
      if (!jeansLike && uG[4].z < 0.2) { float slit = cut > 0.5 ? smoothstep(uG[3].y + 0.150, uG[3].y + 0.138, p.y) : 0.0;
        seam(p.x, p.y, 0.0, 0.0, bkL*below*(1.0 - slit), shade); shade *= 1.0 - bkL*slit*(0.36*lineAt(p.x, 0.0011) + 0.08*smoothstep(0.02, 0.0, p.x)*step(0.0, p.x)); }
    }
  }
  rs -= n*dot(rs, n); { float rm = length(rs); if (rm > 0.85) rs *= 0.85/rm; }
  n = normalize(n - rs);
  mix2 = max(mix2, clamp(gThr, 0.0, 1.0));
}
void main(){
  vec3 ro = uCamPos, rd = camRay(vUv);
  /* the booth first: it is always there */
  float tb = 0.5; for (int i = 0; i < 48; i++) { float h = sdBooth(ro + rd*tb); if (h < 0.0005) break; tb += h; if (tb > 60.0) break; }
  vec3 pb = ro + rd*tb;
  vec3 nb = normalize(vec3(0.0, sdBooth(pb + vec3(0, 0.002, 0)) - sdBooth(pb - vec3(0, 0.002, 0)), sdBooth(pb + vec3(0, 0, 0.002)) - sdBooth(pb - vec3(0, 0, 0.002))));
  vec3 n = nb; float t = tb, id = 5.0;
  float pa = abs(dFdy(vUv.y)) * uLens.y, cov = 0.0;   /* one pixel, as a slope */
  vec2 bt = boxT(ro, rd);
  if (bt.y > max(bt.x, 0.0) && bt.x < tb) {
    float tt = max(bt.x, 0.0); bool hit = false; float ph = 1e9, pt = 1.0; int steps = HDK > 0.5 ? 260 : 120;
    if (uZon > 0.5) { float z = texture(tZ, vUv*0.5 + 0.5).x; if (z < -0.5) steps = 0; else tt = max(tt, z + abs(uCamPos.z) - 2.0 - 0.005); }
    for (int i = 0; i < steps; i++) {
      float h = mapFig(ro + rd*tt);
      if (h < 0.00022) { hit = true; break; }
      /* the ray came near a surface and is leaving it: that surface covers part of this pixel */
      if (h > ph) cov = max(cov, 1.0 - ph/(pa*pt));
      ph = h; pt = tt;
      tt += h * 0.8;
      if (tt > min(bt.y, tb)) break;
    }
    if (hit) { t = tt; vec3 p = ro + rd*t; n = nrmIdFig(p, 0.0007, id); }
  }
  float shade, mix2, fab;
  gPx = uFlags.z / clamp(abs(dot(n, rd)), 0.30, 1.0);
  detail(ro + rd*t, id, n, shade, mix2, fab);
  o0 = vec4(n, t - uCamPos.z / -rd.z);
  o1 = vec4(id + 0.45*clamp(cov, 0.0, 1.0), shade, mix2, fab);
}`;

  /* the guide. One ray for each block of eight by eight pixels walks toward the figure as a cone as wide as the block, and stops where the
     cone first touches anything. Every ray of that block can start there; where the cone touches nothing, none of them needs to walk at all */
  const FS_Z = COMMON + `
in vec2 vUv;
out vec4 o0;
void main(){
  vec3 ro = uCamPos, rd = camRay(vUv);
  float sx = abs(dFdx(vUv.x))*uLens.x, sy = abs(dFdy(vUv.y))*uLens.y, cone = 0.5*length(vec2(sx, sy)) + 0.2*max(sx, sy);
  vec2 bt = boxT(ro, rd); float tOut = -1.0;
  if (bt.y > max(bt.x, 0.0)) {
    float tt = max(bt.x, 0.0); bool left = false;
    for (int i = 0; i < 72; i++) {
      /* where cloth flares, the figure can be up to twice as near as its distance reads. The cone stops and steps as if it always were */
      float h = mapFig(ro + rd*tt), r = 2.0*cone*tt;
      if (h < r + 0.0004) break;
      tt += (h - r)*0.5 + 0.0002;
      if (tt > bt.y) { left = true; break; }
    }
    if (!left) tOut = tt;
  }
  o0 = vec4(tOut < 0.0 ? -1.0 : tOut - abs(uCamPos.z) + 2.0, 0.0, 0.0, 1.0);
}`;

  const FS_L = COMMON + `
in vec2 vUv;
uniform sampler2D tG0, tG1;
uniform int uFrame;
uniform ivec4 uLay;            /* lighting scale k, G width, G height, 1: a quick walk with long steps, for a figure that turns */
layout(location = 0) out vec4 o0;   /* lamp, room and grey bounce, bounce off a scarf, 1 */
layout(location = 1) out vec4 o1;   /* bounce off skin, off the upper cloth, off the lower cloth, off the outer layer */
uint hsh(uint x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
float h01(uint x){ return float(hsh(x) >> 8) * (1.0/16777216.0); }
vec2 seq(uint seed, int salt){
  uint s = seed + uint(salt)*0x9e3779b9U;
  vec2 u0 = vec2(h01(s), h01(s ^ 0x68bc21ebU));
  return fract(u0 + float(uFrame) * vec2(0.7548776662, 0.5698402910));
}
float shadow(vec3 ro, vec3 rd, float tmax){
  vec2 bt = boxT(ro, rd); if (!(bt.y > max(bt.x, 0.0) && bt.x < tmax)) return 1.0;
  float t = max(bt.x, 0.004); float te = min(tmax, bt.y);
  int cap = uLay.w > 0 ? 16 : 48; float mul = uLay.w > 0 ? 1.0 : 0.85, low = uLay.w > 0 ? 0.008 : 0.0022;
  for (int i = 0; i < cap; i++) {
    float h = mapFig(ro + rd*t);
    if (h < 0.0007) return 0.0;
    t += max(h*mul, low);
    if (t > te) break;
  }
  return 1.0;
}
/* light arriving at a point from the lamp, as a share of what a lit white card would return */
/* w: the direction to the lamp. d: how far it is. Nothing in the way is counted here: a shadow ray is walked after it, in main */
float lamp(vec3 p, vec3 n, vec2 u, out vec3 w, out float d){
  vec3 lp = uKey[0].xyz + (u.x - 0.5)*uKey[1].xyz + (u.y - 0.5)*uKey[2].xyz;
  vec3 ln = normalize(cross(uKey[1].xyz, uKey[2].xyz));
  w = lp - p; float d2 = dot(w, w); d = sqrt(d2); w /= d;
  float cs = dot(n, w), cl = abs(dot(w, ln));
  if (cs <= 0.0) return 0.0;
  float area = length(uKey[1].xyz) * length(uKey[2].xyz);
  return uKey[0].w * cs * cl * area / (3.14159265 * d2);
}
/* the room beyond the open front of the booth: brighter above, and toward the viewer */
float room(vec3 d){ return uBooth.w * mix(0.5, 1.5, smoothstep(-0.35, 0.9, d.y)) * mix(0.6, 1.5, smoothstep(-0.6, 0.9, d.z)); }
void main(){
  ivec2 lp = ivec2(gl_FragCoord.xy);
  ivec2 px = min(lp*uLay.x + uLay.x/2, ivec2(uLay.y, uLay.z) - 1);
  vec4 g0 = texelFetch(tG0, px, 0);
  vec3 n = g0.xyz;
  vec2 uv = (vec2(px) + 0.5) / vec2(uLay.yz) * 2.0 - 1.0;
  vec3 ro = uCamPos, rd = camRay(uv); float t = g0.w + uCamPos.z / -rd.z; vec3 p = ro + rd*t;
  uint seed = uint(px.x)*1973u + uint(px.y)*9277u + 7u;
  vec3 w1 = vec3(0.0), w2 = vec3(0.0); float d1 = 0.0, d2 = 0.0;
  float key = lamp(p, n, seq(seed, 1), w1, d1);
  float amb = 0.0, eo = 0.0, es = 0.0; vec3 e3 = vec3(0.0);
  vec2 u = seq(seed, 3);
  float r = sqrt(u.x), th = 6.2831853*u.y;
  vec3 tb = normalize(abs(n.y) < 0.95 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0))), bb = cross(n, tb);
  vec3 bd = normalize(tb*(r*cos(th)) + bb*(r*sin(th)) + n*sqrt(max(0.0, 1.0 - u.x)));
  vec3 bo = p + n*0.002;
  float tb1 = -1.0;
  vec2 bt = boxT(bo, bd);
  if (bt.y > max(bt.x, 0.0)) {
    float tt = max(bt.x, 0.003), te = min(bt.y, 3.0);
    int cap = uLay.w > 0 ? 14 : 44; float mul = uLay.w > 0 ? 1.0 : 0.85, low = uLay.w > 0 ? 0.01 : 0.0025;
    for (int i = 0; i < cap; i++) {
      float h = mapFig(bo + bd*tt);
      if (h < 0.0009) { tb1 = tt; break; }
      tt += max(h*mul, low);
      if (tt > te) break;
    }
  }
  /* the point that the bounce ray found on the figure, and the lamp's light there */
  bool hitq = tb1 > 0.0; vec3 q = bo, nq = n; float hid = 0.0, dq = 0.0;
  if (hitq) { q = bo + bd*tb1; nq = nrmIdFig(q, 0.0012, hid); dq = lamp(q, nq, seq(seed, 4), w2, d2); }
  /* two shadow rays go to the lamp: from the point that is seen, and from the point that its bounce ray found. One call walks both */
  for (int i = ZERO; i < 2; i++) {
    bool a = i == 0; float e = a ? key : dq;
    if (e > 1e-4) { float s = shadow(a ? p + n*0.0015 : q + nq*0.0015, a ? w1 : w2, (a ? d1 : d2) - 0.02); if (a) key *= s; else dq *= s; }
  }
  if (hitq) {
    dq += uBooth.w*0.6;
    if (hid < 1.5) e3.x += dq; else if (hid < 2.5) e3.y += dq; else if (hid < 3.5) e3.z += dq; else if (hid > 5.5 && hid < 6.5) eo += dq; else if (hid > 10.5) es += dq; else amb += dq*0.8;
  } else {
    /* the booth: floor and back wall, taken as flat planes */
    float tf = bd.y < -1e-4 ? (FLOOR - bo.y)/bd.y : 1e9, tw = bd.z < -1e-4 ? (-uBooth.x - bo.z)/bd.z : 1e9;
    float tm = min(tf, tw);
    if (tm < 9.0) {
      vec3 qb = bo + bd*tm; vec3 nb = tf < tw ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
      float db = lamp(qb, nb, vec2(0.5), w2, d2) + uBooth.w*0.7;
      amb += uBooth.z * db;
    } else amb += room(bd);
  }
  if (isnan(key) || isinf(key)) key = 0.0; if (isnan(amb) || isinf(amb)) amb = 0.0; if (any(isnan(e3)) || any(isinf(e3))) e3 = vec3(0.0); if (isnan(eo) || isinf(eo)) eo = 0.0; if (isnan(es) || isinf(es)) es = 0.0;
  o0 = vec4(key, amb, es, 1.0);
  o1 = vec4(e3, eo);
}`;

  const FS_C = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tG0, tG1, tL0, tL1;
uniform vec3 uSkin, uSkinB, uUpA, uUpB, uUp2, uLow, uLow2, uOut, uOut2, uShoe, uWall, uTint, uSole, uBag, uBelt, uMetal, uTights, uHat, uHat2, uScarf, uScarf2;
uniform vec4 uView;            /* split position 0..1, exposure, halo behind the head, the figure's own exposure */
uniform vec3 uCamPos; uniform vec4 uLens;
uniform vec4 uKey[3];
uniform ivec4 uLay;            /* lighting scale k, blur radius, L width, L height */
uniform vec4 uHalo;            /* centre x, centre y (ndc), radius, spare */
uniform sampler2D tWall;       /* what is painted on the back wall */
uniform vec4 uWallRect;        /* where: x0, y0, 1/width, 1/height, in metres on the wall */
uniform vec4 uInk;             /* how much paint, its albedo, spare, spare */
uniform vec3 uUpPrevA, uUpPrevB;
uniform float uRim, uCut;
uniform vec4 uSpec;            /* skin sheen, its width, cloth nap, the turntable's white */
uniform vec4 uLayT;            /* a cloth being laid: how far down it has come, softness, where it starts, share of the bounce */
out vec4 o;
vec3 camRay(vec2 uv){ return normalize(vec3((uv.x + uLens.z)*uLens.x, (uv.y + uLens.w)*uLens.y, -1.0)); }
vec3 toSrgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
uniform vec3 uWall2;           /* a second colour, worked into the backdrop */
uniform vec4 uPaint;           /* a backdrop painted by hand: how cloudy, how much lighter behind the figure, how much of the second colour, spare */
float wh(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x + p.y + p.z)); }
float wn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(wh(i), wh(i + vec3(1.0, 0.0, 0.0)), f.x), mix(wh(i + vec3(0.0, 1.0, 0.0)), wh(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(wh(i + vec3(0.0, 0.0, 1.0)), wh(i + vec3(1.0, 0.0, 1.0)), f.x), mix(wh(i + vec3(0.0, 1.0, 1.0)), wh(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
/* The wall and the floor are one sheet of canvas, painted with a broad brush: large soft clouds of the colour, lighter and darker,
   brushed on a slant; a second colour worked in here and there; and a lighter place behind the figure, where the painter stood closest */
vec3 backdrop(vec3 p){
  if (uPaint.x + uPaint.y + uPaint.z < 0.001) return uWall;
  vec3 q = vec3(p.x*0.9 + p.y*0.38, p.y*1.2 - p.x*0.22, p.z*0.9);
  float a = wn(q*1.05 + 3.1), b = wn(q*2.3 + vec3(7.7, 1.3, 4.1)), c = wn(q*5.3 + 11.0), d = wn(vec3(q.x*15.0, q.y*2.6, q.z*8.0) + 5.0);
  float cloud = a*0.56 + b*0.30 + c*0.14 - 0.5;
  vec2 h = p.xy - vec2(0.0, 1.2); float hot = exp(-dot(h, h)/1.7);
  vec3 col = uWall * (1.0 + uPaint.x*(1.5*cloud + 0.22*(d - 0.5)) + uPaint.y*(hot - 0.4));
  float two = clamp(uPaint.z*(0.5 + 2.2*(b - 0.5) + 1.4*(0.5 - a)), 0.0, 1.0);
  return mix(col, uWall2 * (1.0 + uPaint.x*0.8*cloud), two);
}
/* the person's own face on the front of the head, from js/face.js. The picture holds the face divided by its mean skin colour, so it follows every reading of the skin */
uniform sampler2D tFace;
uniform vec4 uFace;            /* 1 when there is one, the height of the top of the head, the height of the head, the angle of the figure */
uniform vec4 uHair;            /* the colour of the hair painted on the head, and 1 when it is painted */
uniform vec3 uFaceK;           /* the mean skin colour of the photo */
vec3 faceTurn(vec3 d, float a){ float c = cos(a), s = sin(a); return vec3(c*d.x - s*d.z, d.y, s*d.x + c*d.z); }
vec3 faced(vec3 alb, vec3 p, vec3 n){
  vec3 q = faceTurn(p - vec3(0.0, 0.0, 0.015), uFace.w) + vec3(0.0, 0.0, 0.015), m = faceTurn(n, uFace.w);
  float v = (uFace.y - q.y)/uFace.z, a = abs(atan(q.x, q.z + 0.004))/3.14159265; if (v > 1.25) return alb;
  vec3 skin = alb;
  if (uHair.w > 0.5) {
    /* the hairline: over the forehead, down in front of the ear, and to the nape */
    float ang = atan(q.x, q.z + 0.004), edge = mix(0.27, 0.46, smoothstep(0.20, 0.36, a)); edge = mix(edge, 1.02, smoothstep(0.50, 0.66, a));
    float st = wn(vec3(ang*26.0, v*2.2, 3.0)), h = smoothstep(edge + 0.035, edge - 0.035, v + 0.03*(st - 0.5));
    alb = mix(alb, uHair.rgb*(0.72 + 0.56*st), h);
  }
  vec4 f = texture(tFace, vec2(0.5 + q.x/(0.8*uFace.z), v/1.1));
  float w = f.a * smoothstep(0.12, 0.42, m.z) * step(0.0, v) * step(v, 1.1);
  vec3 lin = f.rgb*f.rgb*(f.rgb*0.305306011 + 0.682171111) + f.rgb*0.012522878;
  return mix(alb, skin*clamp(lin/max(uFaceK, vec3(0.01)), 0.0, 2.6), w);
}
/* the photo of a garment, cut out of the product's picture, on the front of the cloth that is worn there: top or dress, trousers or skirt, jacket or coat.
   The picture is turned with the figure, and covers the height and the width of that garment; where it is clear, or seen from behind, the cloth keeps its colour */
uniform sampler2D tGar0, tGar1, tGar2;
uniform vec4 uGar0, uGar1, uGar2;   /* 1 when there is a photo, the hem, the top, half the width, in the figure's own metres */
vec3 garb(vec3 alb, vec3 p, vec3 n, sampler2D tex, vec4 U){
  vec3 q = faceTurn(p - vec3(0.0, 0.0, 0.015), uFace.w) + vec3(0.0, 0.0, 0.015), m = faceTurn(n, uFace.w);
  float u = 0.5 + q.x/(2.0*U.w), v = (U.z - q.y)/max(U.z - U.y, 0.001);
  float w = smoothstep(0.02, 0.30, m.z) * smoothstep(0.0, 0.035, 1.0 - abs(2.0*u - 1.0)) * smoothstep(0.0, 0.02, v) * smoothstep(0.0, 0.02, 1.0 - v);
  if (w < 0.002) return alb;
  /* the level from the camera and the two sizes: an implicit derivative here is taken inside a branch, and at an edge it picks a wrong mip (a dark dotted line) */
  vec2 ts = vec2(textureSize(tex, 0)), gs = vec2(textureSize(tG0, 0));
  float lu = uLens.x * uCamPos.z / (max(gs.x, 1.0) * U.w), lv = 2.0 * uLens.y * uCamPos.z / (max(gs.y, 1.0) * max(U.z - U.y, 0.001));
  vec4 c = textureLod(tex, vec2(u, v), max(log2(max(lu * ts.x, lv * ts.y)), 0.0));
  vec3 lin = c.rgb*c.rgb*(c.rgb*0.305306011 + 0.682171111) + c.rgb*0.012522878;
  return mix(alb, lin, w * c.a);
}
vec3 shadeAt(ivec2 px, vec2 uv){
  ivec2 gs = textureSize(tG0, 0);
  vec4 g0 = texelFetch(tG0, px, 0), g1 = texelFetch(tG1, px, 0);
  vec3 n = g0.xyz; float id = floor(g1.x + 0.02), t = g0.w;
  /* the light was gathered on a coarser grid: bring it up, keeping to the surface it belongs to */
  int k = uLay.x, R = uLay.y; ivec2 lp = px / k; vec4 a0 = vec4(0.0), a1 = vec4(0.0); float ws = 0.0;
  ivec2 lmax = ivec2(uLay.z, uLay.w) - 1;
  vec2 fr = (vec2(px) + 0.5)/float(k) - (vec2(lp) + 0.5);
  for (int dy = -R; dy <= R + 1; dy++) for (int dx = -R; dx <= R + 1; dx++) {
    ivec2 lq = lp + ivec2(dx, dy) - ivec2(fr.x < 0.0 ? 1 : 0, fr.y < 0.0 ? 1 : 0);
    if (k == 1 && R == 0) { lq = lp; }
    lq = clamp(lq, ivec2(0), lmax);
    ivec2 sq = min(lq*k + k/2, gs - 1);
    vec4 h0 = texelFetch(tG0, sq, 0); float hid = floor(texelFetch(tG1, sq, 0).x + 0.02);
    vec2 dd = (vec2(lq) + 0.5) - (vec2(px) + 0.5)/float(k);
    float w = exp(-dot(dd, dd) * (R > 0 ? 0.6 : 1.6)) * pow(max(dot(n, h0.xyz), 0.0), 12.0) * exp(-abs(t - h0.w)*40.0) * (abs(hid - id) < 0.5 ? 1.0 : 0.0005) + 1e-7;
    a0 += w*texelFetch(tL0, lq, 0); a1 += w*texelFetch(tL1, lq, 0); ws += w;
    if (k == 1 && R == 0) break;
  }
  if (k == 1 && R == 0) { a0 = texelFetch(tL0, lp, 0); a1 = texelFetch(tL1, lp, 0); ws = 1.0; }
  float inv = 1.0/max(a0.w, 1e-9);   /* thin edges find few matching samples: their small weights must still add up to one */
  float D = a0.x*inv, A = a0.y*inv, ES = a0.z*inv; vec3 E = a1.xyz*inv; float EO = a1.w*inv;
  vec3 rd = camRay(uv), p = uCamPos + rd*(t + uCamPos.z / -rd.z);
  bool right = p.x > 0.0;
  vec3 upNew = right ? uUpB : uUpA, upOld = right ? uUpPrevB : uUpPrevA;
  /* light off one cloth reaches a little way across the centre line */
  float side = smoothstep(-0.05, 0.05, p.x);
  vec3 bounceNew = mix(uUpA, uUpB, side), bounceOld = mix(uUpPrevA, uUpPrevB, side);
  float layF = (uLayT.z - p.y + 0.34*p.x*p.x + 0.035*p.x) - uLayT.x;
  float laid = 1.0 - smoothstep(-uLayT.y, uLayT.y, layF);
  vec3 up = mix(upOld, upNew, laid), upBounce = mix(bounceOld, bounceNew, uLayT.w);
  vec3 skinHere = right ? uSkinB : uSkin, skinNear = mix(uSkin, uSkinB, side);
  bool outer = id > 5.5 && id < 6.5, shoe = id > 6.5, cloth = (id > 1.5 && id < 3.5) || outer, fig = id < 3.5 || id > 5.5, metal = id > 7.5 && id < 9.5 && g1.z > 0.5;
  /* tights are thin where the leg faces you and denser toward its edges */
  float tg = id < 1.5 ? g1.z * mix(1.0, 0.62 + 0.38*pow(1.0 - max(dot(n, -rd), 0.0), 1.3), step(g1.z, 0.9)) : 0.0;
  vec3 alb = id < 1.5 ? mix(skinHere, uTights, tg) : id < 2.5 ? mix(up, uUp2, g1.z) : id < 3.5 ? mix(uLow, uLow2, g1.z) : id < 4.5 ? vec3(0.42) : id < 5.5 ? backdrop(p) : outer ? mix(uOut, uOut2, g1.z) : id < 7.5 ? mix(uShoe, uSole, g1.z) : id < 9.5 ? mix(id < 8.5 ? uBag : uBelt, uMetal, g1.z) : id < 10.5 ? mix(uHat, uHat2, g1.z) : mix(uScarf, uScarf2, g1.z);
  if (uFace.x > 0.5 && id < 1.5) alb = faced(alb, p, n);
  if (id > 1.5 && id < 6.5) {
    if (id < 2.5) { if (uGar0.x > 0.5) alb = garb(alb, p, n, tGar0, uGar0); }
    else if (id < 3.5) { if (uGar1.x > 0.5) alb = garb(alb, p, n, tGar1, uGar1); }
    else if (id > 5.5) { if (uGar2.x > 0.5) alb = garb(alb, p, n, tGar2, uGar2); }
  }
  if (id > 4.5 && id < 5.5 && n.z > 0.85 && uInk.x > 0.001) {
    vec2 wuv = (p.xy - uWallRect.xy) * uWallRect.zw;
    if (wuv.x > 0.0 && wuv.x < 1.0 && wuv.y > 0.0 && wuv.y < 1.0) alb = mix(alb, vec3(uInk.y), texture(tWall, vec2(wuv.x, 1.0 - wuv.y)).r * uInk.x);
  }
  if (cloth || shoe) alb = alb*0.86 + 0.02;   /* no cloth is perfectly black: its folds must still read */
  alb *= g1.y;
  if (id > 1.5 && id < 2.5 && uLayT.x < 50.0) alb *= 1.0 + 0.26*exp(-pow((layF + 0.007)/0.008, 2.0)) - 0.36*exp(-pow((layF - 0.024)/0.021, 2.0));
  vec3 irr = vec3(D + A) + skinNear*E.x + upBounce*E.y + uLow*E.z + uOut*EO + uScarf*ES;
  float lum = dot(irr, vec3(0.3333));
  /* in shade a surface is lit mostly by itself, so its colour deepens there rather than greying */
  if (fig) alb = pow(max(alb, vec3(1e-4)), vec3(1.0 + 0.22*(1.0 - smoothstep(0.08, 0.75, lum))));
  vec3 col = alb * irr;
  vec3 l = normalize(uKey[0].xyz - p), hv = normalize(l - rd);
  float nh = max(dot(n, hv), 0.0), nv = max(dot(n, -rd), 0.0), nl = max(dot(n, l), 0.0);
  float vis = clamp(D*1.4, 0.0, 1.0);
  if (id < 1.5) {
    /* the form is finished satin: a broad soft highlight, stronger at grazing angles */
    float a = uSpec.y, a2 = a*a, dd = nh*nh*(a2 - 1.0) + 1.0; float sp = a2/(3.14159*dd*dd);
    /* what a finished surface throws back does not depend on the colour under it: a deep skin shows its form in its sheen */
    vec3 sc = mix(vec3(1.0), alb/max(dot(alb, vec3(0.3333)), 1e-3), 0.55);
    col += sc * uSpec.x * sp * vis * nl * (1.0 + 5.0*pow(1.0 - nv, 5.0));
    col += mix(alb, vec3(0.5), 0.55) * 0.19 * pow(1.0 - nv, 3.2) * (D*0.5 + A + 0.05);
    /* two strip lights behind the form, one each side: a thin bright edge on skull, neck and shoulder */
    col += mix(alb, vec3(0.9), 0.5) * uRim * pow(1.0 - nv, 4.0) * smoothstep(0.15, 0.75, abs(n.x) + 0.35*n.y) * smoothstep(-0.9, -0.2, n.z);
  } else if (cloth || shoe) {
    float fab = g1.w;
    float sheen = fab < 0.5 ? 0.30 : fab < 1.5 ? 0.75 : fab < 2.5 ? 0.25 : fab < 3.5 ? 0.35 : fab < 4.5 ? 0.6 : fab < 5.5 ? 0.4 : fab < 6.5 ? 0.12 : fab < 7.5 ? 1.5 : fab < 8.5 ? 1.0 : fab < 9.5 ? 0.7 : fab < 10.5 ? 0.26 : fab < 11.5 ? 0.9 : fab < 12.5 ? 1.15 : 0.16;
    bool leather = fab > 5.5 && fab < 6.5, silk = fab > 1.5 && fab < 2.5, nylon = fab > 12.5;
    float gloss = silk ? 0.11 : leather ? 0.15 : nylon ? 0.085 : 0.012;
    col += mix(alb, vec3(dot(alb, vec3(0.33))), 0.25) * sheen * pow(1.0 - nv, 3.5) * (D*0.5 + A);
    /* the nap of a cloth catches light whatever its dye: this is what shows a thigh under black wool */
    col += vec3(uSpec.z) * (0.6 + sheen) * (pow(1.0 - nv, 2.2) * (D*0.5 + A) + 0.55 * pow(nh, 5.0) * vis * nl);
    col += mix(alb, vec3(0.9), 0.4) * uRim * 0.8 * pow(1.0 - nv, 4.0) * smoothstep(0.15, 0.75, abs(n.x) + 0.35*n.y)
         * (outer || (id > 1.5 && id < 3.5) ? smoothstep(-0.60, -0.20, n.x*sign(p.x)) : 1.0);   /* r154: a lamp behind one side does not light a surface that faces the other side. r163: also on trousers and skirts (the walls of the fold between two wide legs had a light line) */
    col += mix(alb, vec3(1.0), 0.35) * gloss * pow(nh, silk ? 26.0 : leather ? 46.0 : nylon ? 30.0 : 14.0) * vis;
    if (leather) col += mix(alb, vec3(1.0), 0.7) * 0.10 * pow(nh, 7.0) * vis * nl;                    /* leather: a tight highlight and a broad one under it */
    if (metal) col += uMetal * (0.9*pow(nh, 22.0)*vis + 0.30*pow(1.0 - nv, 2.0)*(D*0.5 + A));           /* polished metal */
    if (fab > 6.5 && fab < 7.5) col *= mix(0.62, 1.0, pow(1.0 - nv, 1.4));                              /* velvet drinks the light where you look straight at it */
    if (fab > 7.5 && fab < 8.5) col *= mix(0.80, 1.0, pow(1.0 - nv, 1.2));                              /* corduroy is a pile too, in rows */
    if (fab > 11.5 && fab < 12.5) col *= mix(0.84, 1.0, pow(1.0 - nv, 1.3));                            /* and suede is a short one */
    if (silk) {
      /* silk is satin: a little deeper than its dye everywhere. Its threads lie side by side down the cloth, so the light
         does not make a spot on it: it lies in a band across each fold, and along the edges */
      col *= 0.84;
      vec3 tw = normalize(vec3(0.0, 1.0, 0.0) - n*n.y + vec3(0.0, 1e-4, 0.0)); float th_ = dot(tw, hv), across = pow(max(1.0 - th_*th_, 0.0), 9.0);
      col += mix(alb, vec3(1.0), 0.6) * ((0.20*pow(nh, 4.5) + 0.12*across*pow(max(nh, 0.0), 1.5))*mix(0.62, 1.0, vis)*nl + 0.24*pow(1.0 - nv, 2.3)*(D*0.5 + A));
    }
  } else if (id < 4.5) {
    col = (vec3(uSpec.w) * irr + vec3(0.03) * pow(1.0 - nv, 3.0)) * g1.y;   /* a matte white disc: the card that fills the legs from below */
  } else {
    /* a little more light on the wall behind the head */
    vec2 hc = (uv - uHalo.xy) * vec2(uLens.x/uLens.y, 1.0) / uHalo.z;
    col *= 1.0 + uView.z * exp(-dot(hc, hc));
  }
  /* the figure is exposed for itself: where the reading is taken, on the cheek, the form is the colour of the reading */
  if (fig) col *= uView.w;
  col *= uTint * uView.y;
  float mx = max(col.r, max(col.g, col.b));
  if (mx > 0.8) col *= (0.8 + 0.2*(1.0 - exp(-(mx - 0.8)*5.0))) / mx;
  return col;
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy); ivec2 gs = textureSize(tG0, 0);
  vec3 col = shadeAt(px, vUv);
  /* where a nearer surface covers part of this pixel, give it that share: this is what keeps an outline from stepping */
  float idc = texelFetch(tG1, px, 0).x, cov = clamp((idc - floor(idc + 0.02))/0.45, 0.0, 1.0);
  /* a cut-out keeps the figure and lets the booth go clear */
  float idf = floor(idc + 0.02); bool clear = uCut > 0.5 && idf > 4.5 && idf < 5.5; float alpha = clear ? 0.0 : 1.0;
  if (cov > 0.03) {
    float best = texelFetch(tG0, px, 0).w - 0.004; ivec2 bq = px; bool found = false;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      ivec2 q = clamp(px + ivec2(i, j), ivec2(0), gs - 1);
      float tq = texelFetch(tG0, q, 0).w;
      if (tq < best) { best = tq; bq = q; found = true; }
    }
    if (found) { vec3 cn = shadeAt(bq, vUv + vec2(bq - px)*2.0/vec2(gs)); if (clear) { col = cn; alpha = cov; } else col = mix(col, cn, cov); }
  }
  o = vec4(toSrgb(col), alpha);
}`;

  /* the last pass: soften stair-steps, lay grain, and carry one picture into the next */
  const FS_P = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D tNew, tOld;
uniform vec4 uMapNew, uMapOld;   /* scale x, scale y, offset x, offset y: where to read each picture */
uniform vec4 uMix;               /* how much of the new picture, wipe position, wipe softness, grain */
uniform vec4 uFx;                /* time, vignette, blur of new, blur of old: each in pixels of the picture that is read */
out vec4 o;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 fxaa(sampler2D tx, vec2 uv){
  vec2 px = 1.0/vec2(textureSize(tx, 0));
  vec3 nw = texture(tx, uv + vec2(-1.0, -1.0)*px).rgb, ne = texture(tx, uv + vec2(1.0, -1.0)*px).rgb;
  vec3 sw = texture(tx, uv + vec2(-1.0, 1.0)*px).rgb, se = texture(tx, uv + vec2(1.0, 1.0)*px).rgb, m = texture(tx, uv).rgb;
  float lnw = luma(nw), lne = luma(ne), lsw = luma(sw), lse = luma(se), lm = luma(m);
  float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
  vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
  float red = max((lnw + lne + lsw + lse)*0.03125, 0.0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * px;
  vec3 a = 0.5*(texture(tx, uv + dir*(1.0/3.0 - 0.5)).rgb + texture(tx, uv + dir*(2.0/3.0 - 0.5)).rgb);
  vec3 b = a*0.5 + 0.25*(texture(tx, uv + dir*-0.5).rgb + texture(tx, uv + dir*0.5).rgb);
  float lb = luma(b);
  return (lb < lmin || lb > lmax) ? a : b;
}
/* r107: a picture with few pixels, brought up with a smooth curve (cubic B-spline, four reads) */
vec3 smoothUp(sampler2D tx, vec2 uv){
  vec2 ts = vec2(textureSize(tx, 0)), st = uv*ts - 0.5, i = floor(st), f = st - i, f2 = f*f, f3 = f2*f;
  vec2 w0 = (1.0 - 3.0*f + 3.0*f2 - f3)/6.0, w1 = (4.0 - 6.0*f2 + 3.0*f3)/6.0, w3 = f3/6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1/g0)/ts, h1 = (i + 1.5 + w3/g1)/ts;
  return g0.y*(g0.x*texture(tx, vec2(h0.x, h0.y)).rgb + g1.x*texture(tx, vec2(h1.x, h0.y)).rgb) + g1.y*(g0.x*texture(tx, vec2(h0.x, h1.y)).rgb + g1.x*texture(tx, vec2(h1.x, h1.y)).rgb);
}
vec3 soft(sampler2D tx, vec2 uv, float r){
  if (r < -0.5) return smoothUp(tx, uv);
  if (r < 0.01) return fxaa(tx, uv);
  vec3 c = vec3(0.0); float w = 0.0; vec2 px = 1.0/vec2(textureSize(tx, 0));   /* r109: the radius is in pixels of this picture */
  for (int i = 0; i < 12; i++) { float a = float(i)*2.39996, rr = sqrt((float(i) + 0.5)/12.0)*r; vec2 d = vec2(cos(a), sin(a))*rr*px; c += texture(tx, uv + d).rgb; w += 1.0; }
  return c/w;
}
void main(){
  vec2 uv = vUv*0.5 + 0.5;
  vec2 un = uv*uMapNew.xy + uMapNew.zw, uo = uv*uMapOld.xy + uMapOld.zw;
  vec3 cn = soft(tNew, un, uFx.z);
  vec3 c = cn;
  if (uMix.x < 0.999) {
    vec3 co = soft(tOld, clamp(uo, 0.0, 1.0), uFx.w);
    float m = uMix.x;
    if (uMix.z > 0.0) m = 1.0 - smoothstep(uMix.y - uMix.z, uMix.y + uMix.z, 1.0 - uv.y + (uv.x - 0.5)*0.12);   /* the new picture is laid from the top down */
    c = mix(co, cn, m);
  }
  vec2 v = vUv; c *= 1.0 - uFx.y * dot(v, v) * 0.5;
  c += (ign(gl_FragCoord.xy + uFx.x) - 0.5) * uMix.w;
  o = vec4(c, 1.0);
}`;

  function hexLin(hex) { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); return c.map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); }
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const sstep = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---- the figure, from five measures in centimetres ----
     Every other size (how wide and how deep the chest, waist and hips are, how thick the neck, arms and legs are, how long the hands and feet are)
     comes from straight-line fits to the measures of 1,986 women in ANSUR II (US Army, 2012, public domain).
     Each row: constant, then the weight of height, shoulders, chest, waist and hips. All in centimetres. */
  const FIT = { chestB: [2.5173, 0.0190, 0.1942, 0.1501, 0.0188, -0.0147], chestD: [-3.0256, 0.0036, -0.0918, 0.3059, 0.0025, 0.0133],
    waistB: [-1.7315, 0.0316, -0.0532, 0.0107, 0.3083, 0.0250], waistD: [0.4329, -0.0332, 0.0105, 0.0002, 0.3106, 0.0071],
    hipB: [0.2298, 0.0206, -0.0512, -0.0080, -0.0100, 0.3450], hipD: [-0.0597, -0.0312, -0.0003, 0.0100, 0.0610, 0.2210],
    delt: [3.3482, -0.0377, 0.5826, 0.1359, 0.0629, 0.0840], neck: [11.2738, 0.0058, 0.1500, 0.0960, 0.0508, 0.0205],
    biceps: [-0.3919, -0.0284, 0.0627, 0.0985, 0.0496, 0.1953], forearm: [2.8462, 0.0143, 0.1288, 0.0530, 0.0156, 0.1003], wrist: [2.4069, 0.0369, 0.0768, 0.0204, 0.0033, 0.0202],
    thigh: [-4.3537, -0.0551, 0.1108, -0.0221, 0.0148, 0.7030], lowThigh: [0.1300, 0.0005, 0.0485, -0.0137, -0.0210, 0.4023], calf: [3.2811, 0.0156, 0.0919, 0.0298, -0.0381, 0.2782], ankle: [4.1075, 0.0317, 0.0803, 0.0076, -0.0142, 0.0958],
    hand: [0.0085, 0.0755, 0.1255, -0.0009, -0.0039, 0.0158], foot: [0.1899, 0.1142, 0.1004, 0.0018, -0.0051, 0.0236], footB: [3.1360, 0.0147, 0.0542, 0.0059, -0.0005, 0.0122] };
  const FITM = {"chestB": [3.4037, 0.0204, 0.2194, 0.1212, 0.0127, -0.0116], "chestD": [-0.9339, 0.018, -0.1886, 0.2656, 0.0194, 0.0102], "waistB": [-0.7613, 0.016, -0.013, 0.0114, 0.252, 0.061], "waistD": [0.4403, -0.0123, -0.0072, -0.0067, 0.3318, -0.0462], "hipB": [1.5079, 0.0271, 0.0159, -0.0379, 0.0254, 0.2871], "hipD": [-0.6403, -0.0258, -0.0112, 0.0184, 0.0731, 0.2098], "delt": [2.2866, -0.0394, 0.6054, 0.2005, 0.0038, 0.0876], "neck": [14.0496, -0.0259, 0.1903, 0.1491, 0.0457, 0.0222], "biceps": [-0.5382, -0.0497, 0.0871, 0.2825, -0.1197, 0.2237], "forearm": [2.3882, 0.0081, 0.1034, 0.1635, -0.0647, 0.1145], "wrist": [2.9887, 0.0354, 0.064, 0.0285, -0.0002, 0.0268], "thigh": [-3.2312, -0.0688, 0.0151, 0.0497, -0.0427, 0.745], "lowThigh": [2.9418, 0.0033, 0.0017, 0.0398, -0.008, 0.3323], "calf": [5.3579, -0.0126, 0.0909, 0.0808, -0.0286, 0.2593], "ankle": [3.6437, 0.0263, 0.0358, 0.0284, -0.0277, 0.1253], "hand": [0.6172, 0.0847, 0.0738, 0.012, -0.0075, 0.002], "foot": [0.5026, 0.115, 0.0843, 0.0183, -0.0257, 0.0334], "footB": [2.5185, 0.0201, 0.0249, 0.0146, -0.0145, 0.0287]};   /* the same fits for the 4,082 men of ANSUR II */
  /* Real measures go together: given two of chest, waist and hips, the third lies within a few centimetres of a value the other two predict
     (fits to the same 1,986 women; the spread is 4.3 cm). A measure far outside that (one ruler dragged a long way) is drawn part of the way back,
     so the figure stays a body. Measures that all grow together are not changed. */
  function likely(m0) {
    const pull = (v, e, L) => e + L * Math.tanh((v - e) / L);
    if (m0.sex === 'm') return { sex: 'm', height: m0.height,
      bust: pull(m0.bust, 22.6526 + 0.0335 * m0.height + 0.5237 * m0.waist + 0.2754 * m0.hip, 16),
      waist: pull(m0.waist, -22.5779 - 0.1311 * m0.height + 0.6402 * m0.bust + 0.7051 * m0.hip, 22),
      hip: pull(m0.hip, 9.6805 + 0.1667 * m0.height + 0.2080 * m0.bust + 0.4357 * m0.waist, 21),
      shoulders: pull(m0.shoulders, 10.913 + 0.1202 * m0.height + 0.0902 * m0.bust, 6.5) };
    return { height: m0.height,
      bust: pull(m0.bust, 18.70 + 0.0464 * m0.height + 0.6198 * m0.waist + 0.1790 * m0.hip, 16),
      waist: pull(m0.waist, -14.05 - 0.1074 * m0.height + 0.6242 * m0.bust + 0.5224 * m0.hip, 22),
      hip: pull(m0.hip, 9.59 + 0.2281 * m0.height + 0.1683 * m0.bust + 0.4876 * m0.waist, 21),
      shoulders: pull(m0.shoulders, 8.92 + 0.1499 * m0.height + 0.0337 * m0.bust, 6.5) };
  }
  function bodyModel(m0) {
    const m = likely(m0), H = m.height / 100, c = 0.01, TAU = 2 * Math.PI, man = m0.sex === 'm', FT = man ? FITM : FIT;
    const fit = (k, lo) => { const f = FT[k]; return Math.max(lo || 0, (f[0] + f[1] * m.height + f[2] * m.shoulders + f[3] * m.bust + f[4] * m.waist + f[5] * m.hip) * c); };
    /* half the width and half the depth at the chest, the waist and the hips */
    let aB = fit('chestB', 0.20) / 2 + 0.004, bB = fit('chestD', 0.15) / 2, aW = fit('waistB', 0.17) * 0.97 / 2, bW = fit('waistD', 0.115) / 2, aH = fit('hipB', 0.25) / 2, bH = fit('hipD', 0.15) / 2;
    /* one measure far from the others (one ruler dragged a long way) must still give a body. A waist cannot be much wider than both the chest
       and the hips: the rest of it goes forward. And a large waist carries the ribs above it and the hips below it out with it. */
    const gW = m.waist * c / TAU, aWmax = Math.max(aB, aH) * 1.03, lift = (v, w, k) => v + k * Math.max(w - v, 0);
    if (aW > aWmax) { aW = aWmax; bW = Math.sqrt(Math.max(2 * gW * gW - aW * aW, aW * aW * 0.36)); }
    aB = lift(aB, aW, 0.45); aH = lift(aH, aW, 0.5); bH = lift(bH, bW, 0.5); const bLow = bW;
    const rW = bW / aW, sh = m.shoulders * c / 2;
    /* round parts, as radii */
    const rN = fit('neck', 0.26) / TAU, rBi = fit('biceps', 0.19) * 0.93 / TAU, rFo = fit('forearm', 0.18) * 0.95 / TAU, rWr = fit('wrist', 0.12) / TAU;
    const rKn = fit('lowThigh', 0.27) * 0.94 / TAU, rCa = fit('calf', 0.27) / TAU, rAn = fit('ankle', 0.17) / TAU, rTh = aH * 0.5;
    const thD = cl(Math.sqrt(Math.max(2 * Math.pow(fit('thigh', 0.40) / TAU, 2) - rTh * rTh, 0)) / rTh, 1, 1.32);
    /* the head hardly grows with height: a tall person's head is a smaller share of them */
    const hk = (0.2175 * (0.72 + 0.28 * m.height / 162.85)) / (0.124 * H);
    const B = new Float32Array(30 * 4), set = (i, a, b, c2, d) => { B[i * 4] = a; B[i * 4 + 1] = b; B[i * 4 + 2] = c2; B[i * 4 + 3] = d || 0; };
    const Y = { top: H, chin: H - 0.124 * H * hk, neck: 0.83 * H, sh: 0.816 * H, bust: (man ? 0.728 : 0.722) * H, waist: (man ? 0.603 : 0.628) * H, hip: 0.528 * H, crotch: 0.488 * H, knee: 0.285 * H, ankle: 0.05 * H };
    /* the chest stands forward with its depth, the belly with the depth of the waist */
    const zB = 0.010 + 0.25 * (bB - 0.110), zW = 0.002 + 0.30 * (bW - 0.086);
    /* the chest is the ribs with two soft forms on them. The fits give the depth through both; the ribs alone are less deep */
    const backZ = zB - bB, apexZ = zB + bB, pr = cl(0.026 + 0.22 * (2 * bB - 0.20), 0.018, 0.060), fzMax = 0.6 * aB + 0.010;
    let bR = lift(bB - pr * 0.3, bLow, 0.45), zR = backZ + bR, fz = 0.08, fx = aB * 0.57, fc = 0;
    /* the forms cannot be larger than the ribs can carry: a chest measure far above the rest makes the ribs deeper as well */
    for (let i = 0; i < 5; i++) { const front = zR + bR * Math.sqrt(Math.max(0.05, 1 - (fx / aB) * (fx / aB))), want = (apexZ - front) * 2.0; fz = cl(want, 0.050, fzMax);
      if (want > fzMax && i < 4) { bR += 0.30 * (want - fzMax) * 0.5; zR = backZ + bR; }
      fx = Math.max(aB * 0.57, aB - fz * 0.82 * 0.9); fc = Math.min(apexZ - fz, front - 0.5 * fz); }
    /* a man's chest: the depth is the ribs themselves, with two wide low forms that rise about a centimetre from them */
    if (man) { bR = lift(bB - 0.004, bLow, 0.45); zR = backZ + bR; fx = aB * 0.46; fz = 0.078; fc = zR + bR * Math.sqrt(1 - 0.46 * 0.46) + 0.009 - fz; }
    const knots = [[0.452 * H, aH * 0.88, bH * 0.65, -0.012], [Y.hip, aH, bH, -0.019], [Y.waist, aW, bW, zW], [Y.bust, aB, bR, zR], [0.800 * H, aB + 0.6 * Math.max(sh * 0.95 - aB, 0), 0.5 * bB + 0.026, -0.004]];
    knots.forEach((k, i) => set(i, k[0], k[1], k[2], k[3]));
    const capN = 0.842 * H, capS = (capN - 0.810 * H) / sh;
    set(5, capN, 0.44 * H, rN, H);
    set(26, capS, 0.05 * H, 1 / Math.sqrt(1 + capS * capS));
    set(6, 0, 0.812 * H, -0.024 * H); set(7, 0, 0.905 * H, -0.007 * H);
    const hy = v => H - (1 - v) * H * hk;
    set(8, 0, hy(0.947), -0.012 * H * hk); set(9, 0.0435 * H * hk, 0.053 * H * hk, 0.0565 * H * hk);
    set(10, 0, hy(0.9155), 0.011 * H * hk); set(11, (man ? 0.0375 : 0.0345) * H * hk, 0.0395 * H * hk, 0.0445 * H * hk);
    const sjx = Math.max(fit('delt', 0.36) / 2 - rBi, sh - 0.022);
    set(12, 0.022, 0.829 * H, -0.016 * H, 0.0150 * H); set(13, Math.max(sh - 0.022, sjx - 0.016), 0.8000 * H, -0.010 * H, 0.0165 * H);
    set(29, sh * 0.66, 0.860 * H, -0.020 * H, 0.0105 * H);
    set(27, 0.034, 0.8140 * H, 0.033 * H, 0.0034 * H); set(28, sh - 0.034, 0.8120 * H, 0.004 * H, 0.0052 * H);
    const tor = y => { if (y <= knots[0][0]) return knots[0].slice(1); if (y >= knots[4][0]) return knots[4].slice(1);
      const i = y < knots[1][0] ? 0 : y < knots[2][0] ? 1 : y < knots[3][0] ? 2 : 3, t = (y - knots[i][0]) / (knots[i + 1][0] - knots[i][0]), t2 = t * t, t3 = t2 * t;
      return [1, 2, 3].map(j => { const p1 = knots[i][j], p2 = knots[i + 1][j], m1 = i > 0 ? 0.5 * (p2 - knots[i - 1][j]) : 0, m2 = i < 3 ? 0.5 * (knots[i + 2][j] - p1) : 0; return (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2; }); };
    /* the arm: the outside of the shoulder is where the fits put it. It hangs as near the body as the trunk and the hip allow, the elbow a little bent */
    const rDe = rBi * 1.0, Sj = [sjx, 0.811 * H - rDe, -0.010 * H], L1 = 0.170 * H, L2 = 0.147 * H, rEl = rFo * 0.97;
    const needE = (tor(Sj[1] - L1)[0] - 0.008 + rEl - Sj[0]) / L1, needW = (aH * 0.97 + 0.0125 * H + 0.004 - Sj[0]) / (L1 + 0.45 * L2);
    const a1 = cl(Math.max(needE, needW), 0.045, 0.30);
    const ud = [Math.sin(a1), -Math.cos(a1), -0.035], ul = Math.hypot(ud[0], ud[1], ud[2]); ud[0] /= ul; ud[1] /= ul; ud[2] /= ul;
    const El = [Sj[0] + ud[0] * L1, Sj[1] + ud[1] * L1, Sj[2] + ud[2] * L1];
    const fd = [Math.sin(0.45 * a1), -Math.cos(0.45 * a1), 0.20], fl = Math.hypot(fd[0], fd[1], fd[2]); fd[0] /= fl; fd[1] /= fl; fd[2] /= fl;
    const Wr = [El[0] + fd[0] * L2, El[1] + fd[1] * L2, El[2] + fd[2] * L2];
    const hs = fit('hand', 0.15) / 0.107;
    set(14, Sj[0], Sj[1], Sj[2], rDe);
    set(15, El[0], El[1], El[2], rBi * 1.02);
    set(16, Wr[0], Wr[1], Wr[2], rEl);
    set(17, Wr[0] + fd[0] * 0.047 * H, Wr[1] + fd[1] * 0.047 * H, Wr[2] + fd[2] * 0.047 * H, rWr * 1.06);
    set(18, hs, fit('foot', 0.20) / (0.132 * H), fit('footB', 0.075) / (0.044 * H), hk);
    /* the legs come down from the hips; the knees stand a little apart, the ankles under them */
    const ax = Math.max(0.043 * H, rAn + 0.030), kx = Math.max(rKn + 0.016, ax + 0.002), yCa = 0.208 * H, yAn = 0.052 * H;
    const rS = rAn + (rKn - rAn) * (yCa - yAn) / (Y.knee - yAn), rC = Math.max(rCa, rS + 0.002);
    set(19, rTh, Y.crotch, -0.016, rTh);
    set(20, kx, Y.knee, 0.004, rKn);
    set(21, ax, yAn, -0.006, rAn);
    set(22, ax + (kx - ax) * 0.68 + 0.001, yCa, -0.001 - (rC - rS) * 1.15, 0); set(23, rC * 0.955 * 1.14, 0.078 * H, rC * 1.0);
    set(24, thD, 1.34, 1.14, man ? 1 : 0);
    set(25, fx, Y.bust + (man ? 0.012 : 0.002) * H - 0.30 * Math.max(fz - 0.085, 0), fc, fz);
    const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    return { B, H, Y, aB, aW, aH, bB, bW, bH, bR, zR, apexZ, form: [fx, Y.bust + 0.002 * H, fc, fz], sh, rW, rN, tor, Sj, El, Wr, ud, fd, L1, L2, hk, hs, rBi, rKn, rCa, rAn,
      hip: [rTh, Y.crotch, -0.016], knee: [kx, Y.knee, 0.004], ankle: [ax, yAn, -0.006],
      legAt(y) { return y > Y.knee ? lerp3(this.knee, this.hip, (y - Y.knee) / (Y.crotch - Y.knee)) : lerp3(this.ankle, this.knee, cl((y - yAn) / (Y.knee - yAn), 0, 1)); },
      legR(y) { return y > Y.knee ? rKn + (rTh - rKn) * (y - Y.knee) / (Y.crotch - Y.knee) : rAn + (rKn - rAn) * cl((y - yAn) / (Y.knee - yAn), 0, 1); } };
  }

  /* where things end, as shares of the height */
  const HEM = { blazer: 0.458, top: { cropped: 0.694, waist: 0.632, hip: 0.528, thigh: 0.452 }, skirt: { short: 0.371, knee: 0.288, calf: 0.184, ankle: 0.078 }, dress: { short: 0.371, knee: 0.288, calf: 0.184, ankle: 0.078 }, trousers: { short: 0.371, knee: 0.300, cropped: 0.163, ankle: 0.074 /* r143 */, full: 0.040, floor: 0.012 }, layer: { waist: 0.612, hip: 0.492, thigh: 0.418, knee: 0.292, calf: 0.196 } };
  const SLEEVE = { none: 0, cap: 0.046, short: 0.082, elbow: 0.185, threeq: 0.252, long: 0.312 };
  const NECK = { crew: 0, scoop: 1, v: 2, boat: 3, high: 4, square: 5, strap: 6, hood: 7 };
  /* 0 poplin, 1 a fine knit, 2 silk, 3 denim, 4 wool, 5 jersey, 6 leather, 7 velvet, 8 corduroy, 9 tweed, 10 linen, 11 a thick knit, 12 suede, 13 nylon */
  const FABRIC = [[/suede/i, 12], [/leather/i, 6], [/velvet/i, 7], [/corduroy/i, 8], [/tweed|boucl/i, 9], [/nylon/i, 13], [/cashmere|merino|wool jersey/i, 1], [/cotton.* knit|jersey.* knit/i, 5], [/wool.* knit/i, 11], [/knit/i, 1], [/silk|satin/i, 2], [/denim/i, 3], [/wool|flannel|crepe/i, 4], [/linen/i, 10], [/jersey|soft cotton|thick cotton/i, 5], [/./, 0]];
  const fabricOf = p => { if (!p) return 0; const s = (p.cloth || '') + ' ' + (p.cut === 'knit' ? 'knit' : p.cut === 'jeans' ? 'denim' : ''); return FABRIC.find(f => f[0].test(s))[1]; };
  const PATTERN = { stripe: 0, pin: 1, check: 2, herringbone: 3, houndstooth: 4, glen: 5, pane: 6, dot: 7 };
  /* sewing thread on denim: yellow-brown on blue, its own tone on black or white. Metal on leather and nylon */
  const threadFor = hex => { const c = hexLin(hex || '#808080'), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], blue = c[2] > c[0] * 1.6; /* r124: black and grey denim have thread of their own tone */ return l < 0.012 ? '#4a4a4c' : blue ? (l < 0.085 ? '#866538' /* r156: dark blue denim, a darker thread */ : '#b8853c') : l < 0.05 ? '#4a4a4c' : l > 0.5 ? '#d9d2c2' : '#b8853c'; };
  const second = (own, base, fab) => own || (fab === 3 ? threadFor(base) : fab === 6 || fab === 13 ? '#bdbab4' : base) || '#808080';
  /* shoes: sole thickness and heel rise in metres, half the heel's width at the floor, the sole (0 leather, 1 rubber in a second colour, 2 dark and ridged),
     how far forward the opening over the instep runs (a share of the height; 0 closed), how pointed the toe is, how high the back stands (a share of the height) */
  const SHOE = { sandal: [0.007, 0.003, 0, 0, 0.056, -1, 0.066], heelsandal: [0.006, 0.050, 0.016, 0, 0.056, -1, 0.066],   /* r170 */
    '': [0.003, 0.003, 0, 0, 0.056, 0.55, 0.036],   /* r140 */ pointed: [0.004, 0.006, 0, 0, 0.053, 1.0, 0.040], loafer: [0.007, 0.012, 0.024, 0, 0.034, 0.35, 0.041], sneaker: [0.014, 0.004, 0, 1, 0, 0, 0.044],
    pump: [0.004, 0.068, 0.0065, 0, 0.054, 1.0, 0.040], block: [0.006, 0.048, 0.017, 0, 0.051, 0.7, 0.040], chunky: [0.020, 0.014, 0.027, 2, 0.034, 0.15, 0.042],
    'boot:': [0.008, 0.014, 0.025, 0, 0, 0.35, 0], 'boot:pointed': [0.006, 0.016, 0.022, 0, 0, 0.9, 0], 'boot:block': [0.006, 0.052, 0.017, 0, 0, 0.75, 0], 'boot:chunky': [0.022, 0.016, 0.028, 2, 0, 0.1, 0], 'boot:pump': [0.005, 0.070, 0.0075, 0, 0, 1.0, 0], 'boot:sneaker': [0.021, 0.004, 0, 1, 0, 0, 0] };

  /* Turn an outfit into the numbers the shader reads. upper: a top, a dress or 'drape'. lower: trousers or a skirt.
     outer: a jacket or a coat worn over them. shoes: flat shoes or boots. */
  function garmentParams(body, upper, lower, sym, outer, shoes, acc) {
    acc = acc || {};
    const G = new Float32Array(33 * 4), HD = 26, SC = 30, H = body.H, set = (i, a, b, c2, d) => { G[i * 4] = a || 0; G[i * 4 + 1] = b || 0; G[i * 4 + 2] = c2 || 0; G[i * 4 + 3] = d || 0; };
    const two = p => p && p.colours && p.colours.length > 1, share2 = p => { const tot = p.colours.reduce((a, c2) => a + (c2.share || 1), 0); return p.colours.slice(1).reduce((a, c2) => a + (c2.share || 1), 0) / tot; };
    /* the size of one repeat of a pattern, in metres, and how much of it is the second colour. A coat carries a larger figure than a shirt */
    const big = p => p.kind === 'layer' && /calf|knee|thigh|ankle/.test(p.hem || '');
    const period = p => ({ pin: /wool|flannel|tweed/i.test(p.cloth || '') ? 0.017 : 0.012, check: 0.030, herringbone: big(p) ? 0.0052 : 0.0042, houndstooth: big(p) ? 0.030 : 0.018, glen: 0.066, pane: 0.062, dot: 0.026 })[p.pattern] || 0.036;
    const width = p => p.pattern === 'pin' ? (/wool|flannel|tweed/i.test(p.cloth || '') ? 0.085 : Math.min(0.42, Math.max(0.16, share2(p)))) : p.pattern === 'check' ? Math.min(0.5, share2(p)) : p.pattern === 'pane' ? 0.03 : p.pattern === 'dot' ? 0.40 : share2(p);
    const cuffAt = sl => { const onUp = sl <= body.L1, c0 = onUp ? [body.Sj[0] + body.ud[0] * sl, body.Sj[1] + body.ud[1] * sl, body.Sj[2] + body.ud[2] * sl] : [body.El[0] + body.fd[0] * (sl - body.L1), body.El[1] + body.fd[1] * (sl - body.L1), body.El[2] + body.fd[2] * (sl - body.L1)], nn = onUp ? body.ud : body.fd, nl = Math.hypot(nn[0], nn[1], nn[2]); return [c0, [nn[0] / nl, nn[1] / nl, nn[2] / nl]]; };
    let upEase = 0;
    /* shoes first: a sole and a heel decide where the floor is */
    const SH = shoes ? (SHOE[(shoes.hem === 'low' || !shoes.hem ? '' : 'boot:') + (shoes.cut || '')] || SHOE[shoes.hem === 'low' || !shoes.hem ? '' : 'boot:']) : null, lift = SH ? SH[0] + SH[1] : 0;
    const tuck = !!(upper && upper !== 'drape' && upper.kind !== 'dress' && upper.tuck && lower), bandTop = body.Y.waist + 0.008 * H;
    if (upper === 'drape') { set(0, 1, sym ? 1 : 0, 0, 0); set(1, 0.008, 0, body.sh + body.B[14 * 4 + 3] + 0.016, Math.max(body.aB * 0.74, body.tor(body.Y.bust)[1]) + 0.016); set(8, 4, 0); }
    else if (upper) {
      const dress = upper.kind === 'dress', cut = upper.cut === 'knit' ? 1 : upper.cut === 'shirt' ? 2 : 0;
      const hem = tuck ? bandTop - 0.017 * H : (dress ? 0.647 : (HEM.top[upper.hem] || HEM.top.waist)) * H;
      const ease = upEase = cut === 1 ? 0.011 : cut === 2 ? 0.010 : 0.007, relax = dress ? 0 : cut === 1 ? 0.5 : cut === 2 ? 0.75 : 0.2;
      let aM = 0, bM = 0; for (let y = Math.max(hem, body.Y.hip); y <= body.Y.bust + 1e-6; y += 0.01) { const r = body.tor(y); aM = Math.max(aM, r[0]); bM = Math.max(bM, r[1]); }
      const sl = SLEEVE[upper.sleeve || 'none'] * H; let se = cut === 1 ? 0.0085 : cut === 2 ? 0.0070 /* r151 */ : 0.0055; if (outer && outer.sleeve !== 'none') se = Math.min(se, 0.0038);
      set(0, 2, hem, cut === 2 ? 2 : (NECK[upper.neck] != null ? NECK[upper.neck] : 1), sl);
      set(1, ease, relax, aM, bM);
      set(2, cut, se, two(upper) ? period(upper) : 0, two(upper) ? width(upper) : 0);
      if (sl > 0) { const c = cuffAt(sl); set(6, c[0][0], c[0][1], c[0][2]); set(7, c[1][0], c[1][1], c[1][2], 1); }
      if (dress) set(5, 1, (HEM.dress[upper.hem] || HEM.dress.knee) * H, upper.cut === 'shirt' ? 0.14 : upper.cut === 'full' || upper.cut === 'pleated' ? 0.20 : upper.cut === 'slip' ? 0.022 : upper.cut === 'column' ? 0.012 : 0.05, body.Y.waist);
      set(15, dress && upper.cut === 'pleated' ? 1 : dress && upper.cut === 'slip' ? 0.3 : dress && (upper.cut === 'knit' || (upper.cut === 'column' && /jersey|knit|merino|cashmere/i.test(upper.cloth || ''))) ? 0.1 : 0, PATTERN[upper.pattern] || 0, cut === 2 && upper.sleeve === 'short' && /thick cotton/i.test(upper.cloth || '') ? 0.842 * H - 0.07 * H - 0.125 : 0, 0);
    }
    if (lower) {
      const tr = lower.kind === 'trousers', inBoot = tr && lower.cut === 'slim' && lower.hem !== 'short' && lower.hem !== 'knee' && !!shoes && (shoes.hem === 'knee' || shoes.hem === 'calf');   /* r168 */
      const hem = inBoot ? (shoes.hem === 'knee' ? 0.262 : 0.215) * H - 0.036 : tr && lower.hem === 'floor' ? 0.010 - lift : (HEM[lower.kind][lower.hem] || HEM[lower.kind].knee) * H - (tr && lower.hem === 'full' && SH ? 0.5 * SH[1] : 0), cutL = lower.cut === 'jeans' || ((lower.cut === 'flare' || lower.cut === 'wide' || lower.cut === 'slim') && /denim/i.test(lower.cloth || '')) ? 1 : lower.cut === 'tailored' || lower.cut === 'wide' ? 2 : 0;
      const top = bandTop;
      if (tr) { const c0 = body.legAt(hem), short = lower.hem === 'short' || lower.hem === 'knee', wide = lower.cut === 'wide', slim = lower.cut === 'slim', taper = lower.cut === 'tailored' && lower.hem === 'ankle';   /* r143 */
        const flare = lower.cut === 'flare', rr = short ? body.legR(hem) + (wide ? 0.040 : 0.019 /* r152 */) : Math.max(body.legR(Math.max(hem, 0.052 * H)) + (slim ? 0.007 : 0.012), (wide ? 0.108 : flare ? 0.092 : slim ? 0 : taper ? 0.0585 : cutL === 2 ? 0.070 : cutL === 1 ? 0.0565 : 0.054) * H / 1.7);   /* r140: jeans and plain trousers are narrower at the hem */
        set(3, 1, hem, top, rr); set(4, taper ? 0.010 : cutL === 2 || wide ? 0.012 : slim ? 0.006 : 0.008, cutL, c0[0] + (wide ? 0.026 : taper ? 0.009 : short ? (cutL === 2 ? 0.019 : 0.012) /* r152 */ : cutL === 2 ? 0.014 : 0.008), c0[2]); }
      else { set(3, 2, hem, top, lower.cut === 'pencil' ? -0.075 : lower.cut === 'full' ? 0.17 : lower.cut === 'pleated' ? 0.105 : lower.cut === 'slip' ? -0.030 : !lower.cut && lower.hem !== 'short' && !/leather|suede|denim/i.test(lower.cloth || '') ? (lower.hem === 'ankle' ? 0.075 : lower.hem === 'calf' ? 0.085 : 0.10) /* r151 */ : 0.06); set(4, 0.009, lower.cut === 'pencil' ? 1 : 0, lower.cut === 'pleated' ? 1 : lower.cut === 'slip' ? 0.3 : 0, 0); }
      if (tuck) set(9, 0, 0, 1, /silk|satin/i.test(upper.cloth || '') ? 0.0095 : upper.cut === 'shirt' ? 0.0085 : upper.cut === 'knit' ? 0.0080 : 0.0050);
      else if (upEase && upper.kind !== 'dress') set(9, Math.max(0, G[16] + 0.0016 + 0.0045 - upEase), 0, 0, 0);
      if (tr && lower.cut === 'flare') G[23 * 4 + 2] = body.legR(body.Y.knee) + 0.010;
      else if (tr && lower.cut === 'tailored' && lower.hem === 'ankle') G[23 * 4 + 2] = Math.max(body.legR(body.Y.knee) + 0.0185, G[3 * 4 + 3] + 0.006);   /* r143: formal trousers above the ankle narrow from the knee */
      /* r140: jeans and plain trousers follow the thigh to the knee and fall straight from there */
      else if (tr && lower.cut !== 'wide' && lower.cut !== 'tailored' && lower.cut !== 'slim' && lower.hem !== 'short' && lower.hem !== 'knee') G[23 * 4 + 2] = Math.max(body.legR(body.Y.knee) + 0.0125, G[3 * 4 + 3] + 0.0035);
      if (two(lower)) set(16, period(lower), width(lower), PATTERN[lower.pattern] || 0, 0);
    }
    if (outer) {
      /* 0 plain, 1 a knit (a cardigan), 2 tailored (lapels), 3 a jacket with a shirt collar, 4 a long coat with a collar and a belt */
      const cutO = outer.cut === 'knit' ? 1 : outer.cut === 'tailored' ? 2 : outer.cut === 'jacket' ? 3 : outer.cut === 'trench' ? 4 : 0;
      /* r123: a blazer ends below the seat; it is drawn in at the waist and does not flare */
      const blz = cutO === 2 && (outer.hem === 'hip' || !HEM.layer[outer.hem]), hem = (blz ? HEM.blazer : cutO === 3 && outer.hem === 'waist' ? 0.565 /* r136: a short jacket ends at the high hip */ : HEM.layer[outer.hem] || HEM.layer.hip) * H, closed = outer.open === false;
      const puff = outer.vol === 'puff';   /* r169: padded, sewn across into tubes */
      const ease = Math.max(upEase + 0.0105, cutO === 1 ? 0.0165 : 0.0195) + (puff ? 0.0130 : 0), relax = puff ? 0.86 : cutO === 1 ? 0.78 : blz && outer.vol !== 'big' ? 0.60 : cutO === 3 && hem > 0.54 * H ? (/nylon/i.test(outer.cloth || '') ? 0.62 : 0.55) /* r135, r136: a short jacket comes in towards the waist */ : 0.9;
      let aM = 0, bM = 0; for (let y = Math.max(hem, body.Y.hip); y <= body.Y.bust + 1e-6; y += 0.01) { const r = body.tor(y); aM = Math.max(aM, r[0]); bM = Math.max(bM, r[1]); }
      if (upper && upper !== 'drape') { aM = Math.max(aM, G[6]); bM = Math.max(bM, G[7]); }   /* a coat clears what is under it */
      const zipped = /leather|nylon/i.test(outer.cloth || '') && cutO === 3;
      const biker = cutO === 3 && /leather/i.test(outer.cloth || '') && !closed;   /* r143 */
      const lap = cutO === 2 || biker ? 1 : cutO >= 3 ? (/nylon/i.test(outer.cloth || '') ? 0.3 : 2) : 0, open = closed ? 0 : cutO === 1 ? 0.034 : cutO === 3 ? 0.050 : 0.042;
      const yBreak = (cutO === 2 ? 0.652 : cutO === 4 ? 0.700 : biker ? 0.708 : cutO === 3 ? (puff ? 0.832 : closed ? 0.790 : 0.770) : cutO === 1 ? (closed ? 0.720 : 0.690) : (closed ? 0.740 : 0.700)) * H;
      set(10, 1, hem, ease, relax);
      set(11, aM, bM, open, lap);
      const sl = outer.sleeve === 'none' ? 0 : (SLEEVE[outer.sleeve || 'long'] + (!outer.sleeve || outer.sleeve === 'long' ? 0.007 : 0)) * H;
      if (sl > 0) { const c = cuffAt(sl); set(12, c[0][0], c[0][1], c[0][2], puff ? 0.0205 : cutO === 1 ? 0.0106 : cutO === 2 ? 0.0108 : 0.0118); set(13, c[1][0], c[1][1], c[1][2], 1); }
      const skirtFl = lower && lower.kind !== 'trousers' ? Math.max(0, G[3 * 4 + 3]) + 0.03 : upper && upper.kind === 'dress' ? G[5 * 4 + 2] + 0.03 : 0;
      const overTr = lower && lower.kind === 'trousers' && hem < body.Y.hip + 0.04 * H ? Math.max(0, G[4 * 4] + 0.0145 - ease) : 0;   /* where the legs join the hip, trousers stand out a little more than their ease */
      set(14, Math.max(cutO === 4 ? 0.045 : blz ? 0 : hem < body.Y.hip - 0.05 * H ? 0.022 : 0, hem < body.Y.hip ? skirtFl : 0), overTr, yBreak, cutO);
      const nb = cutO === 2 ? (hem < 0.45 * H ? 3 : 2) : cutO === 1 ? 5 : cutO === 3 ? (zipped ? 0 : 5) : cutO === 4 ? 4 : 0, span = Math.max(0.06, yBreak - Math.max(hem + 0.05 * H, cutO === 2 ? 0.52 * H : cutO === 3 && hem < 0.45 * H ? 0.42 * H /* r135 */ : hem + 0.03 * H));
      /* r125: a trench coat has its rows of buttons from the chest to below the belt, two rows above the belt and two below it */
      set(18, nb, cutO === 4 ? Math.max(0.045, (yBreak - 0.016 - (body.Y.waist + 0.004)) / 1.5) : blz && nb === 2 ? 0.060 * H : nb > 1 ? span / (nb - 1) : 0.1, cutO === 4 ? 1 : 0, puff ? 1 : 0);
      if (two(outer)) set(19, period(outer), width(outer), PATTERN[outer.pattern] || 0, 0);
      G[9 * 4 + 1] = 1;
      G[23 * 4] = cutO === 2 ? (outer.vol === 'big' ? 0.024 : blz ? 0.020 : 0.012 /* r154: a long coat */) : cutO === 4 ? 0.004 : 0;
      G[23 * 4 + 1] = cutO === 4 && closed ? Math.max(0, ease - (upEase + 0.0052)) : 0;
    }
    if (shoes) { const boot = shoes.hem === 'ankle' || shoes.hem === 'calf' || shoes.hem === 'knee';
      /* r168: a tall boot stands free of the leg when no trousers hang over it; narrow trousers go into it */
      const under = !!lower && lower.kind === 'trousers' && lower.hem !== 'short' && lower.hem !== 'knee', inBoot = under && lower.cut === 'slim', free = boot && shoes.hem !== 'ankle' && (!under || inBoot) ? (inBoot ? 0.0085 : 0.0065) : 0;
      set(17, boot ? 2 : 1, (boot ? (shoes.hem === 'knee' ? 0.262 : shoes.hem === 'calf' ? 0.215 : 0.112) : SH[6]) * H, boot ? free : SH[4], SH[5]); set(20, SH[0], SH[1], SH[2], SH[3]); }
    /* a belt lies on the band of trousers or a skirt when the top is tucked in or ends above it, or round the waist of a dress */
    if (acc.belt && upper && upper !== 'drape') { const bh = acc.belt.cut === 'wide' ? 0.044 : 0.030, onDress = upper.kind === 'dress';
      if (onDress) set(22, 1, bh, body.Y.waist + 0.004, 1); else if (lower && (tuck || G[1] > bandTop - 0.004)) set(22, 1, bh, bandTop - 0.005 - bh / 2, 0); }
    G[23 * 4 + 3] = acc.tights ? (acc.tights.cut === 'sheer' ? 0.80 : 1) : 0;
    if (acc.bag) {
      const cross = acc.bag.hem === 'cross', big = acc.bag.cut === 'big';
      if (!cross && acc.bag.hem !== 'back') {
        /* carried: the handle passes through the hand, and the bag hangs beside the leg, turned a little toward the front */
        const hw = big ? 0.165 : 0.120, hh = big ? 0.135 : 0.090, hd = big ? 0.055 : 0.048, rise = big ? 0.115 : 0.078, grip = [body.Wr[0] + body.fd[0] * 0.066 * H, body.Wr[1] + body.fd[1] * 0.066 * H, body.Wr[2] + body.fd[2] * 0.066 * H];
        const yaw = 0.98, cy = grip[1] - rise - hh + 0.010, hipW = body.tor(body.Y.hip)[0], down = Math.max(0, body.Y.hip - cy), ext = hw * Math.cos(yaw) + hd, xNat = grip[0] + 0.012;
        /* a coat is firm: the bag hangs outside it. A skirt is soft: the hand holds the bag a little way out, and the bag presses the rest of the skirt in */
        const xCoat = outer && G[10 * 4 + 1] < cy + hh ? hipW + 0.03 + G[14 * 4] * down + ext : 0;
        const xSkirt = Math.max(lower && lower.kind !== 'trousers' && lower.hem !== 'short' ? hipW + Math.max(0, G[3 * 4 + 3]) * down + 0.02 + ext : 0, upper && upper.kind === 'dress' && G[5 * 4 + 1] < cy + hh ? hipW + G[5 * 4 + 2] * down + 0.02 + ext : 0);
        const bx = Math.max(xNat, xCoat, Math.min(xSkirt, xNat + 0.035));
        set(21, 1, hw, hh, hd); set(24, bx, cy, grip[2] + 0.030, yaw); set(25, hw * 0.60, rise, 0.0052, xSkirt > bx + 0.002 ? 1 : 0);
      } else if (acc.bag.hem === 'back') {
        /* a pack on the back. Its top is at the shoulders. It leans on the back where the back stands furthest out, with whatever is worn between */
        const big = acc.bag.cut === 'big', hw = big ? 0.150 : 0.132, hh = big ? 0.225 : 0.192, hd = big ? 0.074 : 0.058, yTop = body.Y.sh + 0.014 * H, yc = yTop - hh;
        const eAt = y => { const r = body.tor(y), k = sstep(body.Y.bust + 0.02, body.Y.bust - 0.10, y);
          return outer ? G[10 * 4 + 2] + G[14 * 4] * Math.max(0, body.Y.hip - y) + G[10 * 4 + 3] * k * Math.max(0, G[11 * 4 + 1] - r[1]) : upper && upper !== 'drape' ? G[1 * 4] + G[1 * 4 + 1] * k * Math.max(0, G[1 * 4 + 3] - r[1]) : 0; };
        let zF = 1; for (let y = yc - hh + 0.03; y <= yTop - 0.03; y += 0.02) { const r = body.tor(y); zF = Math.min(zF, r[2] - r[1] - eAt(y)); }
        const rT = body.tor(yTop - 0.05), lean = cl((rT[2] - rT[1] - eAt(yTop - 0.05) - zF) / (2 * hh) * 0.7, 0, 0.09);
        const xs = Math.min(body.sh - 0.052, body.rN * 1.16 + 0.060), yE = body.Y.bust + 0.014 * H, xE = xs + 0.085 * Math.max(0, body.B[13 * 4 + 1] - yE), rE = body.tor(yE);
        const zA = rE[2] + (rE[1] + eAt(yE)) * Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.min(xE / (rE[0] + eAt(yE)), 1), 2))), zc = body.B[3 * 4 + 3];
        set(21, 3, hw, hh, hd); set(24, xs, yc, zF - 0.004, lean); set(25, yE, fabricOf(acc.bag), Math.atan2(xE, zA - zc), Math.atan2(hw * 0.80, zF - zc));
      } else {
        /* across the body: the bag lies on the front of one hip, and its strap goes up over the other shoulder */
        const hw = big ? 0.135 : 0.098, hh = big ? 0.095 : 0.066, hd = big ? 0.040 : 0.030, yTop = body.Y.hip + 0.050 * H, yc = yTop - hh, th = 0.72, r = body.tor(yc);
        const overSkirt = lower && lower.kind !== 'trousers' ? Math.max(0, G[3 * 4 + 3]) * Math.max(0, body.Y.hip - yc) : 0;
        const ease = outer ? G[10 * 4 + 2] + G[10 * 4 + 3] * Math.max(0, G[11 * 4] - r[0]) : upper && upper.kind === 'dress' ? G[1 * 4] : tuck || !upper ? (lower ? G[4 * 4] + 0.003 : 0) : G[1 * 4] + G[9 * 4] + G[1 * 4 + 1] * Math.max(0, G[1 * 4 + 2] - r[0]);
        const a = r[0] + ease + overSkirt, b = r[1] + ease + overSkirt * 0.8, nx = Math.sin(th) / a, nz = Math.cos(th) / b, nl = Math.hypot(nx, nz), sx = a * Math.sin(th), sz = r[2] + b * Math.cos(th);
        set(21, 2, hw, hh, hd); set(24, sx + nx / nl * (hd + 0.004), yc, sz + nz / nl * (hd + 0.004), Math.atan2(nx, nz));
        const A = [-(body.rN + 0.050), body.B[5 * 4] - body.B[26 * 4] * (body.rN + 0.050) + 0.01], Bp = [sx - 0.01, yTop - 0.012], dx = Bp[0] - A[0], dy = Bp[1] - A[1], dl = Math.hypot(dx, dy), n2 = [-dy / dl, dx / dl];
        set(25, n2[0], n2[1], A[0] * n2[0] + A[1] * n2[1], yTop - 0.022);
      }
    }
    /* a scarf. hem 'hang': wound once round the neck, two ends down the front, over everything. hem 'tuck': its ends are inside the coat (with no coat it hangs).
       cut 'long': the ends reach the hip. Its cloth decides how thick it is: a thick knit most, silk least */
    if (acc.scarf && upper !== 'drape') {
      const s = acc.scarf, fabS = fabricOf(s), tuckS = s.hem === 'tuck' && !!outer, long = s.cut === 'long';
      const bulk = fabS === 11 ? 1 : fabS === 1 || fabS === 5 ? 0.84 : fabS === 2 ? 0.5 : 0.74;
      if (tuckS) { const yE = outer.open === false ? G[14 * 4 + 2] - 0.035 : Math.max(G[10 * 4 + 1] + 0.06, 0.60 * H); set(SC, 2, fabS, yE, yE); }
      else set(SC, 1, fabS, (long ? 0.505 : 0.570) * H, (long ? 0.470 : 0.538) * H);
      if (two(s)) set(SC + 1, s.pattern === 'stripe' || !s.pattern ? 0.075 : period(s), width(s), PATTERN[s.pattern] || 0, 0);
      set(SC + 2, bulk, 0, 0, 0);
    }
    /* a hat. Every size is a share of the head (hs is the head's own scale), so the same hat fits a small head and a large one.
       cut 'cap': a baseball cap. 'beanie': a knitted hat. 'pom': a knitted hat with a pom-pom. 'sun': a sun hat (vol 'big': a wider brim).
       A second colour, if the piece has one, is the brim and the button of a cap, the turned-up band and the pom-pom of a knitted hat, the ribbon of a sun hat */
    if (acc.hat) {
      const hat = acc.hat, hs = H * body.hk, zR = 0.0565 * hs, two = hat.colours && hat.colours.length > 1 ? 1 : 0;
      /* front, back: how far below the top of the head the edge lies in front and behind, as shares of the head */
      /* knee: where the edge stops being level and begins to fall toward the nape, in front of the middle of the skull (0.95: at the forehead, so it falls all the way) */
      const edge = (front, back, knee) => { const u = (knee + 0.95) * zR; return [H - front * hs, (back - front) * hs / u, knee * zR]; };
      if (hat.cut === 'beanie' || hat.cut === 'pom') { const e = edge(0.0470, 0.0700, 0.95), lift = 0.0050 * hs, pom = hat.cut === 'pom' ? 0.0215 * hs : 0;
        set(HD, 2, two, 0, Math.max(0, lift + 1.72 * pom - 0.03)); set(HD + 1, 11, 0.0034 * hs, e[0], e[1]); set(HD + 3, lift, 0.0340 * hs, pom, e[2]); }
      else if (hat.cut === 'sun') { const e = edge(0.0395, 0.0465, 0.95);
        set(HD, 3, 1, 0, 0); set(HD + 1, 10, 0.0026 * hs, e[0], e[1]); set(HD + 2, (hat.vol === 'big' ? 0.070 : 0.054) * hs, 0, 0.16, 2.4 / hs); set(HD + 3, 0.0100 * hs, 0.0150 * hs, 0, e[2]); }
      else { const e = edge(0.0450, 0.0660, 0.25), W = 0.0560 * hs, t = 0.0024 * hs, B = body.B;
        /* the brim is sewn to the front of the crown: where that is, is found on the skull itself, at the height of the edge */
        const ell = (p, i) => { const q = [0, 1, 2].map(j => (p[j] - B[i * 4 + j]) / B[i * 4 + 4 + j]), k0 = Math.hypot(q[0], q[1], q[2]), k1 = Math.hypot(q[0] / B[i * 4 + 4], q[1] / B[i * 4 + 5], q[2] / B[i * 4 + 6]); return k0 * (k0 - 1) / k1; };
        const smn = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
        const skull = p => smn(smn(ell(p, 8), ell(p, 10), B[26 * 4 + 1]), Math.hypot(p[0], p[1] - (H - 0.1115 * hs), p[2] - 0.03 * hs) - 0.01 * hs, 0.05 * H);
        let z0 = B[8 * 4 + 2], z1 = z0 + 0.25; for (let i = 0; i < 24; i++) { const zm = 0.5 * (z0 + z1); if (skull([0, e[0], zm]) < t) z0 = zm; else z1 = zm; }
        set(HD, 1, two, z0, 0); set(HD + 1, fabricOf(hat), t, e[0], e[1]); set(HD + 2, 0.0380 * hs, W, 0.30, 0.0146 * hs / (W * W)); set(HD + 3, 0.0020 * hs, 0, 0, e[2]); }
    }
    G[8 * 4] = upper === 'drape' ? 4 : fabricOf(upper); G[8 * 4 + 1] = fabricOf(lower); G[8 * 4 + 2] = fabricOf(outer);
    return G;
  }
  /* the box a garment takes on the figure, in its own metres: the hem, the top and half the width (with the sleeves, when it has them).
     The front photo of the garment is laid over this box. slot: 0 top or dress, 1 trousers or skirt, 2 jacket or coat */
  function garmentSpan(body, g, slot) {
    const H = body.H, B = body, Y = B.Y, lift = g[80] + g[81], torA = y => B.tor(y)[0];
    let y0, y1, half = 0.06;
    if (slot === 0) {
      const dress = g[5 * 4] > 0.5, hem = dress ? g[5 * 4 + 1] : g[0 * 4 + 1], ease = g[1 * 4], relax = g[1 * 4 + 1], aM = g[1 * 4 + 2], sl = g[0 * 4 + 3], neck = g[0 * 4 + 2], flare = dress ? g[5 * 4 + 2] : 0;
      y0 = hem; y1 = B.B[5 * 4] + (neck > 3.5 && neck < 4.5 ? 0.034 : 0.012) * H;
      for (let y = y0; y <= y1; y += 0.008) { const a = torA(y), e = ease + relax * Math.max(aM - a, 0) + (dress ? flare * Math.max(Y.hip - y, 0) : 0); half = Math.max(half, a + e); }
      half = Math.max(half, B.B[13 * 4] + B.B[13 * 4 + 3] + ease * 0.5, B.sh + ease * 0.25);
      if (sl > 0.001) half = Math.max(half, B.Sj[0] + B.rBi + ease, Math.abs(g[6 * 4]) + 0.045 + ease);
    } else if (slot === 1) {
      y0 = g[3 * 4 + 1]; y1 = g[3 * 4 + 2]; const e = g[4 * 4], kind = g[3 * 4], w0 = g[3 * 4 + 3];
      if (kind < 1.5) {
        half = Math.max(half, Math.abs(g[4 * 4 + 2]) + w0, B.hip[0] + w0 + 0.01, B.aH + e);
        for (let y = y0; y <= y1; y += 0.008) half = Math.max(half, torA(y) + e + 0.006);
      } else {
        for (let y = y0; y <= y1; y += 0.008) { const ty = y - B.B[1 * 4], yy = ty > 0 ? y : B.B[1 * 4] + 0.5 * (ty + Math.sqrt(ty * ty + 0.0016)); half = Math.max(half, torA(yy) + e + w0 * Math.max(B.B[1 * 4] - y, 0) + 0.004); }
      }
    } else {
      y0 = g[10 * 4 + 1]; y1 = B.B[5 * 4] + 0.022 * H; const ease = g[10 * 4 + 2], relax = g[10 * 4 + 3], aM = g[11 * 4], widen = g[14 * 4], build = g[23 * 4];
      for (let y = y0; y <= y1; y += 0.008) { const a = torA(y), e = ease + widen * Math.max(Y.hip - y, 0) + relax * Math.max(aM - a, 0); half = Math.max(half, a + e); }
      half = Math.max(half, B.B[13 * 4] + build + B.B[13 * 4 + 3] + ease * 0.5, B.sh + build + ease * 0.3);
      if (g[13 * 4 + 3] > 0.5) half = Math.max(half, B.Sj[0] + B.rBi + ease, Math.abs(g[12 * 4]) + 0.048 + ease);
    }
    return [y0 + lift, y1 + lift, Math.max(0.06, half)];
  }

  function Stage(canvas, opts) {
    opts = opts || {};
    let gl = null; try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }); } catch (e) {}
    if (!gl) { this.ok = false; return; }
    const f32 = gl.getExtension('EXT_color_buffer_float'), f16 = f32 || gl.getExtension('EXT_color_buffer_half_float');
    if (!f16) { this.ok = false; return; }
    this.fmt = f32 ? gl.RGBA32F : gl.RGBA16F;
    this.ok = true; this.gl = gl; this.canvas = canvas;
    /* Making a drawing program can take seconds. begin() asks the graphics card for one and returns at once; done() reads the result, and waits if the program is not ready.
       With opts.wait the stage is made "cold": nothing is drawn until warmUp() has seen the programs ready. Where the browser can say when they are ready
       (KHR_parallel_shader_compile) the page stays free until then. Where it cannot, the result is read after the page had time to show its text. */
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const begin = fs => { const p = gl.createProgram(), v = mk(gl.VERTEX_SHADER, VS), f = mk(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, v); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p); return { p, v, f, u: null }; };
    const done = o => { const p = o.p; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('program: ' + (gl.getShaderInfoLog(o.f) || gl.getShaderInfoLog(o.v) || gl.getProgramInfoLog(p))); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i); u[inf.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, inf.name); } o.u = u; return o; };
    const par = opts.wait ? gl.getExtension('KHR_parallel_shader_compile') : null, isDone = o => !par || !!gl.getProgramParameter(o.p, par.COMPLETION_STATUS_KHR);
    this.parallel = !!par; this.warm = false; this.noRead = !!opts.wait;
    /* with opts.wait the programs are asked for in warmUp(), after the page has shown its text: on some drivers the request itself keeps the graphics card busy, and the first picture of the page would wait for it */
    let four = null; const beginAll = () => { if (four) return; this.pG = begin(FS_G); this.pL = begin(FS_L); this.pC = begin(FS_C); this.pP = begin(FS_P); four = [this.pG, this.pL, this.pC, this.pP]; /* the request is sent to the graphics card now. Without this a browser may keep it back until the next picture of the canvas, and a page that waits for the programs before it draws would wait for ever */ gl.flush(); };
    this.pG = this.pL = this.pC = this.pP = null; if (!opts.wait) beginAll();
    const finish = () => { if (this.warm || !this.ok) return; beginAll(); try { four.forEach(done); } catch (e) { this.ok = false; this.error = e; if (this.onFail) this.onFail(e); return; } this.warm = true; this.warmAt = performance.now(); if (this.onWarm) this.onWarm(); this.kick(); };
    const poll = () => { if (this.warm || !this.ok) return; if (gl.isContextLost()) { this.ok = false; this.error = new Error('The drawing context was lost.'); if (this.onFail) this.onFail(this.error); return; } if (four.every(isDone)) finish(); else setTimeout(poll, 50); };
    this.warmUp = () => { if (this.warm || !this.ok || this._warming) return; this._warming = true; let asked = false; const ask = () => { if (asked) return; asked = true; beginAll(); (par ? poll : finish)(); }; requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ask, 0))); /* a page that is not on the screen gets no frames from the browser: the figure is asked for after 1.5 s all the same */ setTimeout(ask, 1500); };
    /* the guide is made a moment after the first picture, so that it does not hold the first picture back. Without it the page still works */
    this.pZ = null; this.guide = opts.guide !== false; let zb = null;
    this._mkGuide = () => { if (this.pZ || !this.guide) return; if (!zb) { zb = begin(FS_Z); gl.flush(); if (par) return; } if (!isDone(zb)) return; try { this.pZ = done(zb); if (this.Z && this.body && this.garm && this.lens) this._renderZ(this._ctx()); } catch (e) { this.guide = false; this.pZ = null; } };
    this.prepOn = opts.prep;   /* true: always prepare pictures ahead; false: never; not given: only on a machine that draws quickly */
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.scene = { measures: { height: 170, shoulders: 38, bust: 90, waist: 72, hip: 98 }, upper: 'drape', lower: null, body: true, plate: false };
    this.col = { skin: '#d7bd96', upA: '#719470', upB: '#719470', up2: '#12354e', low: '#34454c', low2: null, out: '#3a3a3a', out2: null, shoe: '#1c1c1c' };
    this.prevUp = { a: null, b: null }; this.lay = null;
    this.look = { split: 2, exposure: 1.0, fig: 0.5, grain: 0.014, tint: [1, 1, 1], halo: 0.16, vignette: 0.12, key: 40.0, room: 0.15, lamp: [0, 1.1, 1.6, 1.15, 0.76], wall: 0.22, rim: 0.55, ink: 0, paint: 0.92, spec: 0.085, specW: 0.45, nap: 0.012, disc: 0.40 };
    this.frameBox = { cx: 0, cy: 0.9, h: 1.2 };   /* what the lens is cropped to: centre x, centre y and height, in metres at the figure */
    this.camZ = CAM_Z; this.camY = CAM_Y;            /* the camera stands this far back, at this share of the figure's height */
    this.kL = opts.kL || 2; this.maxIter = opts.maxIter || 48; this.adaptive = opts.adaptive !== false && !opts.kL;
    /* r86: a change is shown at once as a draft: the same view on few pixels (dPx). The fine picture is drawn after it, in strips of 'rows' rows,
       when nothing has moved for stillMs. fast: this machine draws the fine picture within one frame, so it gets no draft.
       D: the buffers of the draft. shown: the buffer whose picture is on the screen. xf: the draft gives way to the fine picture. */
    this.dOn = opts.draft !== false; this.dPx = opts.draftPx || 110000; this.dFix = !!opts.draftPx; this.dMax = 240000; this.dTop = opts.draftPx ? 0 : 560000; this._dl = 0; this.rows = opts.rows || 0; this.rowsFix = !!opts.rows; this.fast = false;
    this.D = null; this.shown = null; this.xf = null; this.fineOK = false; this.fineY = 0; this.lY = 0; this._tCh = 0; this.stillMs = opts.stillMs != null ? opts.stillMs : 110; this.dIter = 16; this._hv = null; this.dirtyC = true; this._ds = 0; this._dq = 0; this._dk = 0; this.dK = 2; this.dN = 1; this._dS = 0; this._late = 0; this.noFence = false;
    this.frame = 0; this.dirtyG = true; this.dirtyL = true; this.w = 0; this.h = 0; this.raf = 0; this.waiters = [];
    this.tr = null; this.cost = []; this.paused = false;
    /* finished pictures are kept, each under a name that says everything it shows. Asked for the same picture again, the stage shows it at once */
    this.keep = opts.keep !== false; this.shots = new Map(); this.poster = null; this.wallTag = '#0'; this._rfb = gl.createFramebuffer();
    this.wall = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.wall); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    this.wallRect = [0, 0, 1, 1];
    /* the photos of the clothes worn now, one for the upper cloth, one for the lower, one for the outer layer. They come from the page: nothing is asked of the network here */
    this.gar = [null, null, null]; this.garTags = ['', '', '']; this.garUploaded = ['', '', '']; this._spanG = null; this._spanB = null;
    this.garDummy = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.garDummy); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.body = bodyModel(this.scene.measures);
    this._alloc();
    gl.flush(); if (!opts.wait) { finish(); if (!this.ok) return; }
  }
  Stage.prototype._tex = function (w, h, fmt, filter) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt || this.fmt, w, h); const f = filter || gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  Stage.prototype._fbo2 = function (w, h) { const gl = this.gl, f = gl.createFramebuffer(), a = this._tex(w, h), b = this._tex(w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, b, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); return { f, a, b, w, h, tex: [a, b] }; };
  Stage.prototype._fbo1 = function (w, h) { const gl = this.gl, f = gl.createFramebuffer(), a = this._tex(w, h, gl.RGBA8, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); return { f, a, w, h, tex: [a] }; };
  Stage.prototype._fboZ = function (w, h) { const gl = this.gl, f = gl.createFramebuffer(), a = this._tex(w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); return { f, a, w, h, tex: [a] }; };
  Stage.prototype._free = function (o) { if (!o) return; const gl = this.gl; gl.deleteFramebuffer(o.f); o.tex.forEach(t => gl.deleteTexture(t)); };
  Stage.prototype._alloc = function () {
    const w = this.canvas.width, h = this.canvas.height; if (w === this.w && h === this.h && this.kL === this._kAlloc) return;
    const sized = w !== this.w || h !== this.h; this.w = w; this.h = h; this._kAlloc = this.kL;
    if (sized) { this._dropShots(); if (this.pre) { this._free(this.pre.G); this._free(this.pre.L); this.pre = null; } this.prep = null; this.prepQ = []; [this.G, this.ldr, this.old, this.Z].forEach(o => this._free(o)); this.G = this._fbo2(w, h); this.ldr = this._fbo1(w, h); this.old = this._fbo1(w, h); this.Z = this._fboZ(Math.ceil(w / 8), Math.ceil(h / 8)); this.dirtyG = true; this.tr = null;
      this.shown = null; this.xf = null; this.fineOK = false; this.fineY = 0; this._mkD(); if (!this.rowsFix) this.rows = Math.max(8, Math.ceil(h / Math.max(1, Math.ceil(w * h / 2.4e5)))); }
    this._free(this.L); this.L = this._fbo2(Math.ceil(w / this.kL), Math.ceil(h / this.kL)); this.dirtyL = true; this.lOK = false; this.lY = 0; if (this._hv && this._hv.kind === 'L') this._hvDrop();
  };
  /* a change of figure or dress keeps the light already gathered and lets the new light take over from it, so the picture
     moves without falling back to grain. A change of lens or lamp starts the light again. */
  /* r86: the buffers of the draft. No draft for a picture that is small already */
  Stage.prototype._mkD = function () {
    const D0 = this.D; if (D0) { [D0.G, D0.L, D0.ldr, D0.Z].forEach(o => this._free(o)); if (this.shown === D0.ldr) this.shown = null; if (this.xf && this.xf.from === D0.ldr) this.xf = null; } this.D = null;
    /* a large picture gets a larger draft (a third of its width and height), as long as this machine draws drafts quickly */ const w = this.w, h = this.h, ds = Math.sqrt(Math.min(this.dMax, Math.max(this.dPx, this.dFix ? 0 : w * h / 9)) / Math.max(1, w * h)); if (!this.dOn || ds > 0.7 || w < 16 || h < 16) return;
    const dw = Math.max(2, Math.round(w * ds)), dh = Math.max(2, Math.round(h * ds));
    this.D = { G: this._fbo2(dw, dh), L: this._fbo2(Math.ceil(dw / this.dK), Math.ceil(dh / this.dK)), ldr: this._fbo1(dw, dh), Z: this._fboZ(Math.ceil(dw / 8), Math.ceil(dh / 8)), w: dw, h: dh, k: this.dK, frame: 0, live: false, lOK: false, carry: false };
  };
  /* one heavy step (a strip of the fine picture, one pass of its light) is given to the graphics card at a time. The next one waits until this one is finished:
     work never stands in a queue in front of a press, and the page keeps its frames. */
  Stage.prototype._hvMark = function (kind, now, whole) { const gl = this.gl; let sync = null; try { if (!this.noFence) sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch (e) { sync = null; } this._hv = { sync, t0: now, kind, n: 0, whole: !!whole }; };
  Stage.prototype._hvDrop = function () { const h = this._hv; if (!h) return; try { if (h.sync) this.gl.deleteSync(h.sync); } catch (e) {} this._hv = null; };
  /* true: the last heavy step is still being worked out */
  Stage.prototype._hvPoll = function (now) {
    const h = this._hv, gl = this.gl; if (!h) return false; let st = gl.SIGNALED; try { if (h.sync) st = gl.clientWaitSync(h.sync, 0, 0); } catch (e) { st = gl.SIGNALED; }
    if (st === gl.TIMEOUT_EXPIRED && now - h.t0 < 1200 && !gl.isContextLost()) { h.n++; return true; }
    /* a graphics card that does not say when it has finished (three times in a row): no more waiting for it, one step in every frame */
    if (st === gl.TIMEOUT_EXPIRED) { if (++this._late >= 3) this.noFence = true; } else this._late = 0;
    this._hvDrop(); const ms = now - h.t0;
    if (h.kind === 'strip') { this._sMs = (this._sMs || 0) + ms; this._sN = (this._sN || 0) + 1;
      /* a strip should take about one frame: quicker, and the next strip is taller; slower, and it is lower */
      if (!this.rowsFix) { if (ms <= 20) this.rows = Math.min(this.h, Math.ceil(this.rows * 1.6)); else if (ms > 40) this.rows = Math.max(Math.ceil(this.h / 48), Math.floor(this.rows * Math.max(0.4, 26 / ms))); }
      if (h.whole) { this._quick = ms <= 24 ? (this._quick || 0) + 1 : 0; if (this._quick >= 2 && !this.rowsFix) this.fast = true; }
      /* the cost of a fine picture that was drawn in strips: the sum of its strips */
      if (this.fineOK) { const all = this._sMs; this._sMs = 0; this._sN = 0; this.gCost = all; if (this.onCost) this.onCost(all, true); } }
    else if (h.kind === 'one') { if (this.fast) { this._slow1 = ms > 60 ? (this._slow1 || 0) + 1 : 0; if (this._slow1 >= 2) { this.fast = false; this._slow1 = 0; this._quick = 0; } } }
    /* a pass of the light should take about one frame too */
    else if (h.kind === 'L') { if (this.adaptive) { this._slowL = ms > 34 ? (this._slowL || 0) + 1 : 0; if (this._slowL >= 3) { this._slowL = 0;
      /* a little too slow: the same light, a strip at a time (it takes longer and looks the same). Much too slow: a coarser grid */
      if (ms > 90 && this.kL < 4) { this.kL++; this.lRows = 0; } else this.lRows = Math.max(Math.ceil(this.L.h / 8), Math.floor((this.lRows || this.L.h) * Math.max(0.5, 26 / ms))); } } }
    return false;
  };
  Stage.prototype.setScene = function (patch) { Object.assign(this.scene, patch); this.dirtyG = true; this.softReq = true; this.kick(); };
  /* colours change without gathering the light again. lay: the upper cloth arrives from the top down over this many ms */
  Stage.prototype.setColours = function (patch, lay) {
    if (lay && (patch.upA || patch.upB)) { this.prevUp = { a: this._upNow('a'), b: this._upNow('b') }; this.lay = { t0: performance.now(), dur: lay }; }
    Object.assign(this.col, patch); this.dirtyC = true; this.kick();
  };
  Stage.prototype._upNow = function (k) { return k === 'a' ? this.col.upA : (this.col.upB || this.col.upA); };
  Stage.prototype.setLook = function (patch) { const L = this.look, ch = k => patch[k] != null && JSON.stringify(patch[k]) !== JSON.stringify(L[k]), relight = ch('key') || ch('room') || ch('lamp') || ch('wall'); Object.assign(L, patch);   /* the light is gathered again only if the light has changed */ if (relight) { this.dirtyL = true; this.hardReq = true; if (this.D) this.D.relight = true; } this.dirtyC = true; this.kick(); };
  Stage.prototype.setFrame = function (box) { this.frameBox = Object.assign({}, this.frameBox, box); this.dirtyG = true; this.hardReq = true; this.kick(); };
  /* the lens for a frame box: scale and shift in the camera's image plane */
  const CAM_Z = 9.0, CAM_Y = 0.56;   /* the camera stands this far back, at this share of the figure's height */
  Stage.prototype._lens = function (box, w, h, H) {
    const camY = this.camY * H, d = this.camZ, ty = (box.h / 2) / d, tx = ty * w / h;
    return [tx, ty, box.cx / d / tx, (box.cy - camY) / d / ty, camY, d];
  };
  Stage.prototype._H = function () { return this.scene.measures.height / 100; };
  /* a point in the booth, as a share of the canvas: x from the left, y from the top */
  Stage.prototype.project = function (x, y, z, box) {
    /* shoes raise the figure: a point on it is that much higher. A stage that has drawn nothing yet works the lift out from its scene */
    let lift = 0; if (this.garm) lift = this.garm[80] + this.garm[81]; else if (this.scene && this.scene.measures) { try { const s = this.scene, g = garmentParams(bodyModel(s.measures), s.upper, s.lower, s.sym, s.outer, s.shoes, s); lift = g[80] + g[81]; } catch (e) {} }
    y += lift;
    const L = this._lens(box || this.frameBox, this.canvas.width, this.canvas.height, this._H()), d = L[5] - (z || 0), xc = x / d, yc = (y - L[4]) / d;
    return { x: (xc / L[0] - L[2]) * 0.5 + 0.5, y: 1 - ((yc / L[1] - L[3]) * 0.5 + 0.5) };
  };
  /* the same point before there is a stage: the page shows its words and the paper figure first, and asks for the 3D drawing after that.
     sc: a scene as setScene takes it. w, h: the size of the picture */
  Stage.projectFor = function (sc, x, y, z, box, w, h) {
    const H = sc.measures.height / 100; let lift = 0; try { const g = garmentParams(bodyModel(sc.measures), sc.upper, sc.lower, sc.sym, sc.outer, sc.shoes, sc); lift = g[80] + g[81]; } catch (e) {}
    const camY = CAM_Y * H, ty = (box.h / 2) / CAM_Z, tx = ty * w / h, d = CAM_Z - (z || 0), xc = x / d, yc = (y + lift - camY) / d;
    return { x: (xc / tx - box.cx / CAM_Z / tx) * 0.5 + 0.5, y: 1 - ((yc / ty - (box.cy - camY) / CAM_Z / ty) * 0.5 + 0.5) };
  };
  /* the part of the back wall the lens sees, in metres */
  Stage.prototype.wallView = function (box) {
    const L = this._lens(box || this.frameBox, this.canvas.width, this.canvas.height, this._H()), dz = L[5] + 0.9;
    return { x0: (-1 + L[2]) * L[0] * dz, x1: (1 + L[2]) * L[0] * dz, y0: L[4] + (-1 + L[3]) * L[1] * dz, y1: L[4] + (1 + L[3]) * L[1] * dz };
  };
  /* paint a canvas on the wall: white where it is drawn. It fills what the lens sees through the given frame box. */
  /* tag: a name for what is painted, if the same painting can come again. Without one, every painting counts as new */
  Stage.prototype._faceTex = function (src) {
    const gl = this.gl; if (!this.faceTex) this.faceTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.faceTex);
    if (src) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, src ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0);
  };
  /* f: { img, mean, hair (a colour or ''), tag }, or null for the plain head */
  Stage.prototype.setFace = function (f) {
    if (!this.ok || (this.face ? this.face.tag : '') === (f ? f.tag : '')) return; if (f && this._faceOf !== f.img) { this._faceTex(f.img); this._faceOf = f.img; }
    this.face = f || null; this.dirtyC = true; this.kick();
  };
  /* g: [upper, lower, outer], each { img, tag } or null. The picture is a cut-out of the garment with a clear background: img is an image or a canvas already decoded by the page */
  Stage.prototype.setGarments = function (g) {
    if (!this.ok) return; const gl = this.gl, list = [0, 1, 2].map(i => (g && g[i]) || null), tags = list.map(x => (x && x.tag) || '');
    if (tags.join('|') === this.garTags.join('|')) return;
    for (let i = 0; i < 3; i++) { const src = list[i]; if (!src || src.tag === this.garUploaded[i]) continue;
      let t = this.gar[i]; if (!t) t = this.gar[i] = gl.createTexture();
      gl.activeTexture(gl.TEXTURE6 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src.img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0); this.garUploaded[i] = src.tag;
    }
    this.garTags = tags; this.dirtyC = true; this.kick();
  };
  Stage.prototype.setWall = function (source, box, tag) {
    const gl = this.gl; if (!this.ok) return; this.wallTag = tag || ('#' + (this._wv = (this._wv || 0) + 1)); gl.bindTexture(gl.TEXTURE_2D, this.wall);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const v = this.wallView(box); this.wallRect = [v.x0, v.y0, 1 / (v.x1 - v.x0), 1 / (v.y1 - v.y0)]; this.dirtyC = true; this.kick();
  };
  /* r90: a part of the wall painting is replaced: the canvas is laid with its top left corner at x, y of the last whole painting. The rest stays as it is */
  Stage.prototype.setWallPart = function (source, x, y, box, tag) {
    const gl = this.gl; if (!this.ok) return; this.wallTag = tag || ('#' + (this._wv = (this._wv || 0) + 1)); gl.bindTexture(gl.TEXTURE_2D, this.wall);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RED, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D);
    const v = this.wallView(box); this.wallRect = [v.x0, v.y0, 1 / (v.x1 - v.x0), 1 / (v.y1 - v.y0)]; this.dirtyC = true; this.kick();
  };
  /* the painting stays as it is: only the part of the wall that it covers, and its name. Nothing is drawn again if neither has changed */
  Stage.prototype.setWallView = function (box, tag) {
    if (!this.ok) return; const v = this.wallView(box), r = [v.x0, v.y0, 1 / (v.x1 - v.x0), 1 / (v.y1 - v.y0)], tg = tag || this.wallTag;
    if (tg === this.wallTag && r.every((n, i) => n === this.wallRect[i])) return; this.wallTag = tg; this.wallRect = r; this.dirtyC = true; this.kick();
  };
  /* r90: while the page is being used (a press, a scroll, a drag, a key) the heavy steps of the fine picture wait for this many ms: the page keeps its frames.
     The draft stays on the screen meanwhile. Only on a machine that draws the fine picture in steps */
  Stage.prototype.calm = function (ms) { const t = performance.now() + ms; if (t > (this._calm || 0)) this._calm = t; };
  /* r108: the wait is over now (the last change of a row of changes has been made) */
  Stage.prototype.calmEnd = function () { this._calm = 0; this.kick(); };
  Stage.prototype._lampU = function (H, lk) {
    const lp = lk.lamp, pos = [lp[0], H + lp[1], lp[2]], tgt = [0, 0.8 * H, 0], sx = lp[3], sy = lp[4];
    const n = [tgt[0] - pos[0], tgt[1] - pos[1], tgt[2] - pos[2]], nl = Math.hypot(n[0], n[1], n[2]); n[0] /= nl; n[1] /= nl; n[2] /= nl;
    let ux = [n[2], 0, -n[0]]; const ul = Math.hypot(ux[0], ux[1], ux[2]) || 1; ux = ux.map(v => v / ul); const vx = [n[1] * ux[2] - n[2] * ux[1], n[2] * ux[0] - n[0] * ux[2], n[0] * ux[1] - n[1] * ux[0]];
    return [pos[0], pos[1], pos[2], lk.key, ux[0] * sx, ux[1] * sx, ux[2] * sx, 0, vx[0] * sy, vx[1] * sy, vx[2] * sy, 0];
  };
  /* c: what is being drawn. body, garm, lens, ph (height of the picture in pixels), bodyOn, plate */
  Stage.prototype._common = function (P, c) {
    const gl = this.gl, u = P.u, lk = this.look, lens = c.lens;
    gl.uniform3f(u.uCamPos, 0, lens[4], lens[5]);
    gl.uniform4f(u.uLens, lens[0], lens[1], lens[2], lens[3]);
    if (u.uB) gl.uniform4fv(u.uB, c.body.B);
    if (u.uG) gl.uniform4fv(u.uG, c.garm);
    if (u.uFlags) gl.uniform4f(u.uFlags, c.bodyOn ? 1 : 0, c.plate ? 1 : 0, lens[1] * 2 * lens[5] / c.ph, c.turn || 0);
    if (u.uKey) gl.uniform4fv(u.uKey, this._lampU(c.body.H, lk));
    if (u.uBooth) gl.uniform4f(u.uBooth, 0.9, 0.8, lk.wall, lk.room);
  };
  /* ---- kept pictures ---- */
  /* the name of a picture: everything it shows. Colours of things that are not worn are left out, so the same picture has the same name whatever was worn before */
  Stage.prototype._key = function (scene, col) {
    const sc = scene || this.scene, c = col || this.col, off = { bag: !sc.bag, belt: !sc.belt, metal: !sc.bag && !sc.belt, out: !sc.outer, out2: !sc.outer, low: !sc.lower, low2: !sc.lower, shoe: !sc.shoes, sole: !sc.shoes, tights: !sc.tights, hat: !sc.hat, hat2: !sc.hat, scarf: !sc.scarf, scarf2: !sc.scarf };
    const cols = Object.keys(c).filter(k => c[k] != null && !off[k]).sort().map(k => k + ':' + c[k]).join(',');
    return JSON.stringify([this.w, this.h, sc, cols, this.look, this.frameBox, this.turn || 0, this.wallTag, this.wallRect, this.maxIter, this.face ? this.face.tag : '', this.garTags.join('|')]);
  };
  Stage.prototype._dropShots = function () { if (!this.shots) return; const gl = this.gl; this.shots.forEach(v => gl.deleteTexture(v.tex)); this.shots.clear(); this.poster = null; };
  Stage.prototype._keepShot = function (key) {
    const gl = this.gl, w = this.w, h = this.h; if (this.shots.has(key)) return;
    const max = Math.max(2, Math.min(24, Math.floor(56e6 / (w * h * 4))));   /* about 56 MB of pictures at most */
    while (this.shots.size >= max) { const k = this.shots.keys().next().value; gl.deleteTexture(this.shots.get(k).tex); this.shots.delete(k); }
    const tex = this._tex(w, h, gl.RGBA8, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ldr.f); gl.bindTexture(gl.TEXTURE_2D, tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    this.shots.set(key, { tex });
  };
  Stage.prototype._showShot = function (tex) {
    const gl = this.gl, w = this.w, h = this.h;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this._rfb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.ldr.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); this.shown = this.ldr; this.xf = null; if (this.D) this.D.live = false;
  };
  /* ---- pictures prepared ahead ----
     list: scenes that may be asked for next, most likely first: [{ scene: a change to the scene, col: a change to the colours }].
     While the stage has nothing to do, it works each of them out in buffers of its own, a little at a time, and keeps the finished picture.
     It stops the moment the stage has work of its own. On a machine that draws slowly, or has little memory, it does nothing */
  Stage.prototype.prepare = function (list) {
    if (!this.ok || !this.warm || !this.keep || this.prepOn === false || this.garTags.some(Boolean)) return;
    if (this.prepOn !== true && (this.gCost == null || this.gCost > 70 || (navigator.deviceMemory && navigator.deviceMemory < 4) || this.w * this.h > 2.2e6)) return;
    this.prepQ = (list || []).map(x => ({ scene: Object.assign({}, this.scene, x.scene), col: Object.assign({}, this.col, x.col) })); this.prep = null; this._prepKick(60);
  };
  Stage.prototype._prepKick = function (ms) {
    if (this._prepT || !this.prepQ || (!this.prepQ.length && !this.prep)) return; const gl = this.gl;
    /* the next step is not begun until the graphics card has finished the last one: work never queues up in front of a press */
    const go = () => { this._prepT = 0;
      if (this._prepSync) { let st = gl.SIGNALED; try { st = gl.clientWaitSync(this._prepSync, 0, 0); } catch (e) {} if (st === gl.TIMEOUT_EXPIRED) { this._prepT = setTimeout(go, 8); return; }
        gl.deleteSync(this._prepSync); this._prepSync = null; const took = performance.now() - this._prepAt; this._prepSlow = took > 90 ? (this._prepSlow || 0) + 1 : 0; }
      if (this._prepSlow >= 3 && this.prepOn !== true) { this.prepQ = []; this.prep = null; return; }   /* this machine is too slow to work ahead without being felt: stop */
      this._prepStep(); };
    this._prepT = setTimeout(go, ms || 24);
  };
  Stage.prototype._prepStep = function () {
    const gl = this.gl; if (!this.ok || !this.warm || gl.isContextLost()) return;
    if (this.garTags.some(Boolean)) { this.prepQ = []; this.prep = null; return; }   /* a garment photo belongs to the clothes worn now: pictures of other clothes are not worked out ahead */
    if (this.raf || this.dirtyG || this.dirtyL || !this.fineOK || this._hv || this.xf || this.frame < this.maxIter || this.tr || this.lay || this.paused || this.poster || document.hidden) { this._prepKick(300); return; }   /* the stage is busy: later */
    const w = this.w, h = this.h; let j = this.prep;
    if (j && j.at !== this._key()) j = this.prep = null;   /* what is on the stage has changed since this one was begun: its picture would no longer fit */
    if (!j) {
      const q = this.prepQ.shift(); if (!q) return;
      const key = this._key(q.scene, q.col); if (this.shots.has(key)) { this._prepKick(); return; }
      if (!this.pre) this.pre = { G: this._fbo2(w, h), L: this._fbo2(Math.ceil(w / this.kL), Math.ceil(h / this.kL)), k: this.kL };
      if (this.pre.k !== this.kL) { this._free(this.pre.L); this.pre.L = this._fbo2(Math.ceil(w / this.kL), Math.ceil(h / this.kL)); this.pre.k = this.kL; }
      const sc = q.scene, body = bodyModel(sc.measures), garm = garmentParams(body, sc.upper, sc.lower, sc.sym, sc.outer, sc.shoes, sc);
      const c = { body, garm, lens: this._lens(this.frameBox, w, h, body.H), ph: h, bodyOn: sc.body, plate: sc.plate, turn: this.turn || 0 };
      const useZ = !!(this.pZ && this.guide && this.Z); if (useZ) this._renderZ(c);
      this._renderG(this.pre.G, c, useZ ? this.Z : null);
      this.prep = { key, c, col: q.col, f: 0, at: this._key() };
    } else {
      this._renderL(this.pre.L, this.pre.G, j.c, j.f++, this.pre.k, 0);
      if (j.f >= this.maxIter) {
        const max = Math.max(2, Math.min(24, Math.floor(56e6 / (w * h * 4))));
        while (this.shots.size >= max) { const k = this.shots.keys().next().value; if (k === this._key()) { const v = this.shots.get(k); this.shots.delete(k); this.shots.set(k, v); if (this.shots.size < 2) break; continue; } gl.deleteTexture(this.shots.get(k).tex); this.shots.delete(k); }
        const tex = this._tex(w, h, gl.RGBA8, gl.NEAREST); if (!this._wfb) this._wfb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this._wfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        this._compose({ f: this._wfb }, this.pre.G, this.pre.L, j.c, j.f, this.pre.k, j.col, this.look, this.frameBox, { fine: true });
        gl.bindFramebuffer(gl.FRAMEBUFFER, this._wfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this.shots.set(j.key, { tex, ahead: true }); this.prep = null; if (this.onPrepared) this.onPrepared(this.shots.size);
      }
    }
    this._prepAt = performance.now(); try { this._prepSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch (e) { this._prepSync = null; }
    this._prepKick();
  };
  /* is a finished picture of the scene as it stands (or as it would stand with this change) already kept? */
  Stage.prototype.kept = function (patch) { if (!this.keep) return false; if (!patch) return this.shots.has(this._key()); const sc = this.scene; this.scene = Object.assign({}, sc, patch); const k = this._key(); this.scene = sc; return this.shots.has(k); };
  Stage.prototype.kick = function () { if (!this.raf && this.ok && this.warm && !this.paused && !this.gpuWait) this.raf = requestAnimationFrame(() => { this.raf = 0; this.tick(); }); };
  Stage.prototype._renderZ = function (c, Z) {
    const gl = this.gl; Z = Z || this.Z;
    gl.bindFramebuffer(gl.FRAMEBUFFER, Z.f); gl.viewport(0, 0, Z.w, Z.h); gl.disable(gl.BLEND);
    gl.useProgram(this.pZ.p); this._common(this.pZ, c); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  /* Z: the guide for this same view, if there is one */
  Stage.prototype._renderG = function (T, c, Z, y0, y1) {
    const gl = this.gl, part = y1 != null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, T.w, T.h); gl.disable(gl.BLEND); if (part) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, T.w, Math.max(1, y1 - y0)); }
    gl.useProgram(this.pG.p); this._common(this.pG, c);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, Z ? Z.a : this.wall); gl.uniform1i(this.pG.u.tZ, 0); gl.uniform1f(this.pG.u.uZon, Z ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (part) gl.disable(gl.SCISSOR_TEST);
  };
  Stage.prototype._renderL = function (T, G, c, frame, k, alpha, y0, y1, quick) {
    const gl = this.gl, P = this.pL, part = y1 != null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, T.w, T.h); if (part) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, T.w, Math.max(1, y1 - y0)); }
    gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, alpha || 1 / (frame + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.useProgram(P.p); this._common(P, c);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.a); gl.uniform1i(P.u.tG0, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.b); gl.uniform1i(P.u.tG1, 1);
    /* each pass draws fresh samples, also when the count starts again: light carried through a turn must not repeat its own grain */
    if (!part || y0 === 0) this.seqN = ((this.seqN || 0) + 1) % 16384; gl.uniform1i(P.u.uFrame, this.seqN); gl.uniform4i(P.u.uLay, k, G.w, G.h, quick ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); if (part) gl.disable(gl.SCISSOR_TEST);
  };
  Stage.prototype._compose = function (T, G, L, c, frame, k, col, look, box, o) {
    const gl = this.gl, P = this.pC, u = P.u; o = o || {};
    gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.f : null); gl.viewport(0, 0, G.w, G.h); gl.useProgram(P.p); this._common(P, c);
    [G.a, G.b, L.a, L.b, this.wall].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(u.tG0, 0); gl.uniform1i(u.tG1, 1); gl.uniform1i(u.tL0, 2); gl.uniform1i(u.tL1, 3); gl.uniform1i(u.tWall, 4);
    if (!this.faceTex) this._faceTex(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.faceTex); gl.uniform1i(u.tFace, 5); gl.activeTexture(gl.TEXTURE0);
    { const F = this.face, g = c.garm, Yb = c.body.Y; gl.uniform4f(u.uFace, F ? 1 : 0, Yb.top + g[80] + g[81], Yb.top - Yb.chin, c.turn || 0); const hr = F && F.hair ? hexLin(F.hair) : [0, 0, 0]; gl.uniform4f(u.uHair, hr[0], hr[1], hr[2], F && F.hair ? 1 : 0); gl.uniform3fv(u.uFaceK, hexLin(F ? F.mean : '#808080')); }
    /* the photos of the garments worn now: the stage's own picture, not a small one made for other clothes */
    { const on = o.gar === true; for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE6 + i); gl.bindTexture(gl.TEXTURE_2D, on && this.gar[i] ? this.gar[i] : this.garDummy); gl.uniform1i(u['tGar' + i], 6 + i); } gl.activeTexture(gl.TEXTURE0);
      let B = this._spanB; if (this._spanG !== c.garm || !B) { this._spanG = c.garm; B = this._spanB = [garmentSpan(c.body, c.garm, 0), garmentSpan(c.body, c.garm, 1), garmentSpan(c.body, c.garm, 2)]; }
      const U = [u.uGar0, u.uGar1, u.uGar2]; for (let i = 0; i < 3; i++) { const k = on && this.garTags[i] ? 1 : 0; gl.uniform4f(U[i], k, B[i][0], B[i][1], B[i][2]); } }
    const upA = hexLin(col.upA || '#808080'), upB = hexLin(col.upB || col.upA || '#808080');
    gl.uniform3fv(u.uSkin, hexLin(col.skin)); gl.uniform3fv(u.uSkinB, hexLin(col.skinB || col.skin)); gl.uniform3fv(u.uUpA, upA); gl.uniform3fv(u.uUpB, upB); gl.uniform3fv(u.uUp2, hexLin(second(col.up2, col.upA, c.garm[32]))); gl.uniform3fv(u.uLow, hexLin(col.low || '#808080')); gl.uniform3fv(u.uLow2, hexLin(second(col.low2, col.low, c.garm[33]))); gl.uniform3fv(u.uOut, hexLin(col.out || '#808080')); gl.uniform3fv(u.uOut2, hexLin(second(col.out2, col.out, c.garm[34]))); gl.uniform3fv(u.uShoe, hexLin(col.shoe || '#1c1c1c')); gl.uniform3fv(u.uSole, hexLin(col.sole || '#ece8df')); gl.uniform3fv(u.uBag, hexLin(col.bag || '#1c1c1c')); gl.uniform3fv(u.uBelt, hexLin(col.belt || '#1c1c1c')); gl.uniform3fv(u.uMetal, hexLin(col.metal || '#c9c4b8')); gl.uniform3fv(u.uTights, hexLin(col.tights || '#161618')); if (u.uHat) gl.uniform3fv(u.uHat, hexLin(col.hat || '#1c1c1c')); if (u.uHat2) gl.uniform3fv(u.uHat2, hexLin(col.hat2 || col.hat || '#1c1c1c')); if (u.uScarf) gl.uniform3fv(u.uScarf, hexLin(col.scarf || '#8a8b8e')); if (u.uScarf2) gl.uniform3fv(u.uScarf2, hexLin(second(col.scarf2, col.scarf || '#8a8b8e', c.garm[30 * 4 + 1])));
    const lay = o.lay;
    gl.uniform3fv(u.uUpPrevA, lay ? hexLin(lay.a) : upA); gl.uniform3fv(u.uUpPrevB, lay ? hexLin(lay.b) : upB);
    gl.uniform4f(u.uLayT, lay ? lay.T : 99, 0.008, lay ? lay.top : 0, lay ? lay.mix : 1);
    if (look.wallCol) gl.uniform3fv(u.uWall, look.wallCol); else gl.uniform3f(u.uWall, look.wall, look.wall * 1.003, look.wall * 1.012);
    if (u.uWall2) gl.uniform3fv(u.uWall2, look.wallCol2 || look.wallCol || [look.wall, look.wall, look.wall]); if (u.uPaint) { const pk = look.paintK || [0, 0, 0]; gl.uniform4f(u.uPaint, pk[0], pk[1], pk[2], 0); } gl.uniform3fv(u.uTint, look.tint);
    gl.uniform4f(u.uView, o.split != null ? o.split : look.split, look.exposure, o.halo != null ? o.halo : look.halo, look.fig);
    if (u.uRim) gl.uniform1f(u.uRim, look.rim || 0); if (u.uCut) gl.uniform1f(u.uCut, o.cut ? 1 : 0);
    if (u.uSpec) gl.uniform4f(u.uSpec, look.spec, look.specW, look.nap, look.disc);
    const blur = o.fine || (frame < 3 && !o.stood) ? 2 : 1;   /* the first rough passes and the finished print are smoothed over a wider patch */
    gl.uniform4i(u.uLay, k, blur, L.w, L.h);
    const H = c.body.H, hx = (0 - box.cx) / (box.h / 2 * G.w / G.h), hy = (0.93 * H - box.cy) / (box.h / 2);
    gl.uniform4f(u.uHalo, hx, hy, 0.5 * H / box.h, 0);
    gl.uniform4fv(u.uWallRect, this.wallRect); gl.uniform4f(u.uInk, o.ink != null ? o.ink : look.ink, look.paint, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  Stage.prototype._post = function (now) {
    const gl = this.gl, P = this.pP, u = P.u, lk = this.look; let mix = 1, mn = [1, 1, 0, 0], mo = [1, 1, 0, 0], wipe = [0, 0], bn = 0, bo = 0;
    const tr = this.tr;
    if (tr) {
      if (tr.t0 == null) tr.t0 = now;
      const t = this.freeze != null ? this.freeze : cl((now - tr.t0) / tr.dur, 0, 1), e = tr.ease(t);   /* freeze: hold a transition at one moment, to look at it */
      if (tr.kind === 'zoom') {
        /* both pictures are crops of the same view, so each can be laid exactly over the other */
        const A = tr.from, B = tr.to, asp = this.w / this.h, lerp = (a, b) => a + (b - a) * e;
        const hh = Math.exp(lerp(Math.log(A.h), Math.log(B.h))), cx = lerp(A.cx, B.cx), cy = lerp(A.cy, B.cy);
        const map = F => { const s = hh / F.h; return [s, s, 0.5 - 0.5 * s + (cx - F.cx) / (F.h * asp), 0.5 - 0.5 * s + (cy - F.cy) / F.h]; };
        mn = map(B); mo = map(A);
        const zin = B.h < A.h; mix = zin ? sstep(0.60, 0.86, t) : sstep(0.08, 0.32, t);
        const stops = Math.abs(Math.log2(A.h / B.h));
        bo = zin ? 1.6 * e * stops : 0.6 * e; bn = zin ? 0.5 * (1 - e) : 1.6 * (1 - e) * stops;
      } else if (tr.kind === 'wipe') { mix = 0.5; wipe = [e * 1.36 - 0.18, 0.10]; }
      else mix = e;
      if (t >= 1 && this.freeze == null) { this.tr = null; mix = 1; mn = [1, 1, 0, 0]; bn = 0; wipe = [0, 0]; if (tr.done) tr.done(); }
    }
    const S = this.shown || this.ldr; let from = this.old;
    if (this.xf) { if (tr || this.xf.from === S) this.xf = null; else { const t = this.freeze != null ? 1 : cl((now - this.xf.t0) / this.xf.dur, 0, 1); mix = t * t * (3 - 2 * t); from = this.xf.from; if (t >= 1) { this.xf = null; mix = 1; } } }
    /* r107: a draft (few pixels) is brought up with a smooth curve; the edge filter is for the fine picture only */
    { const dl = this.D ? this.D.ldr : null; if (dl && S === dl && bn < 0.82) bn = -1; if (dl && from === dl && bo < 0.82) bo = -1; }   /* r109: the smooth curve is as soft as 12 reads on a circle of 0.82 draft pixels */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.a); gl.uniform1i(u.tNew, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, from.a); gl.uniform1i(u.tOld, 1);
    gl.uniform4fv(u.uMapNew, mn); gl.uniform4fv(u.uMapOld, mo);
    gl.uniform4f(u.uMix, mix, wipe[0], wipe[1], lk.grain);
    gl.uniform4f(u.uFx, (now * 0.06) % 64, lk.vignette, bn, bo);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  /* keep the picture as it is now, to be carried into the next one */
  Stage.prototype.hold = function () { if (!this.ok || !this.ldr) return; const S = this.shown || this.ldr, gl = this.gl;
    if (S !== this.ldr) { /* a draft is on the screen: it is copied at the size of the fine picture, enlarged with the smooth curve
         (r108. Before: straight-line reads, so the part of the old picture that a change had not yet covered showed steps on every outline) */
      const P = this.pP, u = P.u; gl.bindFramebuffer(gl.FRAMEBUFFER, this.old.f); gl.viewport(0, 0, this.old.w, this.old.h); gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.a); gl.uniform1i(u.tNew, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.a); gl.uniform1i(u.tOld, 1);
      gl.uniform4fv(u.uMapNew, [1, 1, 0, 0]); gl.uniform4fv(u.uMapOld, [1, 1, 0, 0]); gl.uniform4f(u.uMix, 1, 0, 0, 0); gl.uniform4f(u.uFx, 0, 0, -1, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    else { const t = this.ldr; this.ldr = this.old; this.old = t; this.shown = null; /* the fine buffer holds an older picture now: it is made again */ this.dirtyC = true; if (this.poster) this._showShot(this.poster.tex); }
    this.tr = null; this.xf = null; };
  /* kinds: 'zoom' (from one frame box to another), 'wipe' (laid from the top down), 'fade' */
  Stage.prototype.transition = function (kind, dur, extra) {
    const eo = t => 1 - Math.pow(1 - t, 3), eio = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    this.tr = Object.assign({ kind, dur, t0: null, ease: kind === 'zoom' ? eio : eo }, extra || {}); this.xf = null; this.kick();
  };
  Stage.prototype._ctx = function () { return { body: this.body, garm: this.garm, lens: this.lens, ph: this.h, bodyOn: this.scene.body, plate: this.scene.plate, turn: this.turn || 0 }; };
  /* turn the figure on its plate, in radians */
  /* r108: how many pixels the next draft gets, from the time of the last draft frame (ms).
     Slow (two frames over 42 ms): 0.7 times the pixels, and never more again.
     In time (six frames under 19 ms, one after the other): 1.35 times, up to dMax (240000 at the start).
     A machine that is in time at dMax goes on in steps of 1.25, up to dTop and under 40 % of the pixels of the fine picture: more pixels, less blur.
     Above 240000 a frame over 25 ms, two times, takes the last step back and ends the climb. */
  Stage.prototype._dAdapt = function (ms) {
    /* the light costs most of a draft: before the shapes lose pixels, the light goes to a coarser grid, and then a part of it is brought up to date in each frame */
    if (ms > 24 && this.D && this.dN < 4) { if (++this._dk >= 2) { this._dk = 0; if (this.D.k < 4) { this.dK = this.D.k + 1; this._dNew = true; } else this.dN *= 2; } return; }
    this._dk = 0;
    if (ms > 42) { this._dq = 0; this._dl = 0; if (++this._ds >= 2 && this.dPx > 50000) { this._ds = 0; this.dPx = Math.max(50000, Math.round(this.dPx * 0.7)); this.dMax = this.dPx; this.dTop = 0; this._dNew = true; } return; }
    this._ds = 0;
    if (this.dMax > 240000 && ms > 25) { this._dq = 0; if (++this._dl >= 2) { this._dl = 0; this.dMax = Math.max(240000, Math.round(this.dMax / 1.25)); this.dPx = this.dMax; this.dTop = 0; this._dNew = true; } return; }
    if (ms >= 19) { this._dq = 0; return; }
    this._dl = 0;
    if (this.dPx < this.dMax) { if (++this._dq >= 6) { this._dq = 0; this.dPx = Math.min(this.dMax, Math.round(this.dPx * 1.35)); this._dNew = true; } }
    else if (this.dMax < this.dTop && this.w * this.h * 0.4 > this.dMax) { if (++this._dq >= 6) { this._dq = 0; this.dMax = Math.min(this.dTop, Math.round(this.dMax * 1.25)); this.dPx = this.dMax; this._dNew = true; } }
    else this._dq = 0;
  };
  Stage.prototype.setTurn = function (a) { a = a || 0; if (a === (this.turn || 0)) return; this.turn = a; this.dirtyG = true; this.softReq = true; this.calm(160); this.kick(); };
  Stage.prototype._ctxD = function (D) { return { body: this.body, garm: this.garm, lens: this.lens, ph: D.h, bodyOn: this.scene.body, plate: this.scene.plate, turn: this.turn || 0 }; };
  /* One frame. r86: (1) new shapes are drawn at once as a draft; (2) at most one heavy step of the fine picture, when the last one is finished and nothing moves;
     (3) the light of the draft; (4) the picture on the screen is made again only if something in it has changed. */
  Stage.prototype.tick = function () {
    const s = this.scene; if (!this.ok || !this.warm) return;
    this._alloc();
    const now = performance.now(), gl = this.gl;
    /* how long the frame that drew the shapes in one go took, from that frame to this one. The page can ask for fewer pixels if it is slow */
    if (this._tG) { const ms = now - this._tG; this._tG = 0; this.gCost = ms; if (this.onCost) this.onCost(ms, false); }
    /* the draft itself must be quick: if it is not, the next draft has fewer pixels. If it is quick again and again, more */
    if (this._tD) { const ms = now - this._tD; this._tD = 0; this._dAdapt(ms); }
    const busyHv = this._hvPoll(now);
    if (this._dNew && this.dirtyG && !this.tr && !this.lay) { this._dNew = false; this._mkD(); }
    const D = this.fast ? null : this.D; if (!D && this.D) this.D.live = false;
    let drewG = false, drewD = false;
    if (this.poster && (this.lay || this._key() !== this.poster.key)) { if ((!this.dirtyG && this.poster.fresh) || !this.fineOK) this.dirtyG = true; this.poster = null; }   /* the kept picture no longer shows what is asked for */
    if (!this.dirtyG && !this.fineOK && !this.poster && !(D && D.live)) this.dirtyG = true;   /* nothing to show: draw */
    if (this.dirtyG) {
      this.body = bodyModel(s.measures); this.garm = garmentParams(this.body, s.upper, s.lower, s.sym, s.outer, s.shoes, s);
      this.lens = this._lens(this.frameBox, this.w, this.h, this.body.H);
      /* a finished picture of exactly this is kept: it goes up now, and the shapes and the light are worked out behind it in the frames that follow */
      const shot = this.keep && !this.lay && this.freeze == null && !this.poster ? this.shots.get(this._key()) : null;
      if (shot) {
        this.poster = { key: this._key(), tex: shot.tex, fresh: true };
        this._showShot(shot.tex); this._post(now);
        if (this.onFrame) this.onFrame(this.maxIter, this.maxIter, 0);
        this.kick(); return;
      }
      this.dirtyG = false; this.dirtyL = true; this._tCh = now; this.fineOK = false; this.fineY = 0; this.lY = 0; this._sMs = 0; this._sN = 0; if (this._hv) this._hvDrop();
      if (this.poster) this.poster.fresh = false;
      if (D && !this.poster) {
        /* the draft: the same view on few pixels, in this frame */
        const cd = this._ctxD(D), useZ = !!(this.pZ && this.guide && D.Z); if (useZ) this._renderZ(cd, D.Z);
        this._renderG(D.G, cd, useZ ? D.Z : null); D.carry = !!(this.softReq && !this.hardReq && D.lOK && !D.relight); D.relight = false; D.frame = 0; D.live = true; drewD = true; this._tD = now;
      } else if (!D) {
        const cz = this._ctx(), useZ = !!(this.pZ && this.guide && this.Z); if (useZ) this._renderZ(cz);
        this._renderG(this.G, cz, useZ ? this.Z : null); this.fineOK = true; this.fineY = this.h; drewG = true;
        if (this.fast) this._hvMark('one', now); else this._tG = now;
      }
    }
    if (this.dirtyL) { this.carry = !!(this.softReq && !this.hardReq && this.lOK); this.softReq = this.hardReq = false; this.frame = 0; this.lY = 0; this.dirtyL = false; this._tLast = 0; if (this._hv && this._hv.kind === 'L') this._hvDrop(); }
    const c = this._ctx(); let lit = false, litD = false;
    const sliced = !!this.D && !this.fast, calm = sliced && now < (this._calm || 0), moving = !!(this.tr || this.lay || this.busy || calm);
    /* (2) one heavy step */
    if (!this.fineOK) {
      if (!busyHv && !this._hv && !moving && now - this._tCh >= (this.poster ? 50 : this.stillMs)) {
        const useZ = !!(this.pZ && this.guide && this.Z); if (this.fineY === 0 && useZ) this._renderZ(c);
        const y0 = this.fineY, y1 = Math.min(this.h, y0 + Math.max(1, this.rows)), whole = y0 === 0 && y1 >= this.h;
        this._renderG(this.G, c, useZ ? this.Z : null, y0, y1); this.fineY = y1; this._hvMark('strip', now, whole);
        if (y1 >= this.h) { this.fineOK = true; this.frame = 0; this.lY = 0; }
      }
    } else if (this.frame < this.maxIter) {
      /* in the frame that drew new shapes in one go, the light already gathered stands in: the new picture is up one pass sooner */
      const stood0 = drewG && this.carry;
      if (!stood0 && !calm && (!sliced || (!busyHv && !this._hv))) {
        /* carried light: the old picture gives way a fifth at a time, then counts as nine passes of the new one */
        const f = this.frame, a = this.carry ? (f < 12 ? 0.2 : 1 / (f - 2)) : 0;
        if (sliced && this.lRows && this.lRows < this.L.h) { const y0 = this.lY, y1 = Math.min(this.L.h, y0 + this.lRows); this._renderL(this.L, this.G, c, f, this.kL, a, y0, y1); this.lY = y1; if (y1 >= this.L.h) { this.lY = 0; this.frame++; lit = true; } }
        else { this._renderL(this.L, this.G, c, f, this.kL, a); this.frame++; lit = true; }
        if (this.frame >= 4) this.lOK = true; if (sliced) this._hvMark('L', now);
        /* a picture drawn in one go: if gathering light is slow on this machine, gather it on a coarser grid (as before r86) */
        else if (lit && this.adaptive) { if (this._tLast && this.frame > 2 && this.frame < 9) { this.cost.push(now - this._tLast); if (this.cost.length >= 4) { const avg = this.cost.reduce((x, y) => x + y, 0) / this.cost.length; this.cost = []; if (avg > 55 && this.kL < 4) { this.kL++; } } } this._tLast = now; }
      }
    }
    /* (3) the light of the draft: a few passes in a frame, they are small */
    if (D && D.live && D.frame < this.dIter && !(this.fineOK && this.shown === this.ldr && !this.xf)) {
      const cd = this._ctxD(D), n = D.carry || D.frame >= 9 ? 1 : 3;   /* while the figure turns, the light of the frame before stands in: one pass keeps it up to date */
     
      for (let i = 0; i < n && D.frame < this.dIter; i++) { const f = D.frame, a = D.carry ? (f < 8 ? 0.28 : 1 / (f - 3)) : 0, N = this.dN, h = D.L.h;
        if (calm && D.carry && f === 0) { const q = this._dS++ % N; if (N === 1) this._renderL(D.L, D.G, cd, f, D.k, a, null, null, true); else this._renderL(D.L, D.G, cd, f, D.k, 0.5, Math.floor(h * q / N), Math.floor(h * (q + 1) / N), true); }
        else this._renderL(D.L, D.G, cd, f, D.k, a);
        D.frame++; }
      litD = true; if (D.frame >= 3) D.lOK = true;   /* a new draft gets 3 passes in its first frame. With 4 here, a figure that turned never carried its light, and each frame gathered all of it again */
    }
    let lay = null;
    if (this.lay) { const t = this.freeze != null ? this.freeze : cl((now - this.lay.t0) / this.lay.dur, 0, 1), e = 1 - Math.pow(1 - Math.pow(t, 1.5), 2.2), top = this.body.Y.neck + 0.03, span = s.upper === 'drape' ? 0.42 : top - 0.25 * this.body.H;
      lay = { a: this.prevUp.a, b: this.prevUp.b, T: -0.06 + e * (span + 0.12), top, mix: sstep(0.4, 1.0, t) }; if (t >= 1 && this.freeze == null) { this.lay = null; lay = null; this.dirtyC = true; } }
    const done = this.fineOK && this.frame >= this.maxIter && this.lY === 0;
    /* (4) the picture. The fine one takes the place of the draft when its light has had a few passes */
    const draft = !!(D && D.live) && !(this.fineOK && (this.frame >= (this.carry ? 2 : 6) || done));
    let drew = false;
    if (this.poster && !done) { /* the kept picture stays up until the new one is as finished as it is */ }
    else if (draft) {
      if (drewD || litD || lay || this.dirtyC || this.freeze != null || this.shown !== D.ldr) { this._compose(D.ldr, D.G, D.L, this._ctxD(D), D.frame, D.k, this.col, this.look, this.frameBox, { lay, fine: true, stood: false, gar: true }); this.shown = D.ldr; drew = true; }
    } else if (this.fineOK) {
      const was = this.shown;
      if (drewG || lit || lay || this.dirtyC || this.freeze != null || was !== this.ldr || this.poster) {
        this._compose(this.ldr, this.G, this.L, c, this.frame, this.kL, this.col, this.look, this.frameBox, { lay, fine: done, stood: drewG && this.carry, gar: true }); this.poster = null; drew = true;
        if (D && D.live && was === D.ldr && !this.tr && this.freeze == null) this.xf = { t0: now, dur: 170, from: D.ldr };
        this.shown = this.ldr; if (D) D.live = false;
      }
    }
    this.dirtyC = false;
    /* the screen is drawn again only when the picture on it has changed: work behind the picture (a strip, a pass of light under a draft) leaves the screen as it is */
    if (drew || this.tr || this.xf || this.freeze != null || !this._posted) { this._post(now); this._posted = true; }
    if (this.onFrame) this.onFrame(this.poster ? this.maxIter : draft ? Math.min(D.frame, 3) : this.frame, this.maxIter, this.frame);
    /* a finished picture is kept once it has stood a moment: not every step of a colour that is still changing */
    if (this.keep) { clearTimeout(this._keepT); if (done && !this.tr && !this.lay && !this.busy && !this.xf && this.shown === this.ldr && this.freeze == null) { const key = this._key();
      this._keepT = setTimeout(() => { if (this.ok && !this.raf && !this.dirtyG && !this.dirtyL && this.fineOK && this.frame >= this.maxIter && !this.tr && !this.lay && !this.xf && this.shown === this.ldr && this._key() === key) this._keepShot(key); }, 260); } }
    if (!done || ((this.tr || this.lay) && this.freeze == null) || this.busy || this.xf || this._hv || (draft && D.frame < this.dIter)) this.kick();
    else { const w = this.waiters; this.waiters = []; w.forEach(f => f()); if (!this.pZ && this.guide) this._mkGuide(); }
  };
  /* fn runs when the graphics card has finished everything that was asked so far, at the latest after 90 s. The page stays free while it waits: some drivers make
     the machine code of a program at its first use, and a read of the picture at that moment would hold the page for all that time. */
  /* this stage is given up: it asks for no more frames and does no more work ahead. Its drawing context may be used by a new stage */
  Stage.prototype.stop = function () { this.ok = false; this.paused = true; this.prepQ = []; this.prep = null; if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } if (this._prepT) { clearTimeout(this._prepT); this._prepT = 0; } this.onFrame = this.onCost = this.onFail = this.onWarm = this.onPrepared = null; };
  Stage.prototype.whenDrawn = function (fn) {
    const gl = this.gl; let s = null;
    /* the wait must cover the first use of each program: two pictures are asked for now if the browser has given no frame yet (a page that is not on the screen) */
    try { for (let i = 0; i < 3 && this.ok && this.warm && this.frame < 2; i++) this.tick(); } catch (e) {}
    try { s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch (e) { s = null; } if (!s) { this.noRead = false; fn(); return; }
    /* no more pictures are asked for while it waits: on a slow graphics card they would only stand in a queue */
    this.gpuWait = true; const go = () => { this.gpuWait = false; this.noRead = false; this.kick(); fn(); };
    const t0 = performance.now(), chk = () => { let r = gl.WAIT_FAILED; try { r = gl.clientWaitSync(s, 0, 0); } catch (e) {} if (r === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 90000 && !gl.isContextLost()) { setTimeout(chk, 50); return; } try { gl.deleteSync(s); } catch (e) {} go(); };
    setTimeout(chk, 0);
  };
  Stage.prototype.settled = function () { return new Promise(res => { this.waiters.push(res); this.kick(); }); };
  /* the colour the picture shows at a point in the booth, averaged over a few pixels */
  Stage.prototype.sample = function (x, y, z) {
    if (!this.ok || !this.warm || !this.ldr || this.gpuWait || this.noRead) return null;
    const S = this.shown || this.ldr, gl = this.gl, p = this.project(x, y, z), px = Math.round(p.x * S.w), py = Math.round((1 - p.y) * S.h), n = S === this.ldr ? 5 : 3, buf = new Uint8Array(n * n * 4);
    if (px < n || py < n || px > S.w - n || py > S.h - n) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.f); gl.readPixels(px - (n >> 1), py - (n >> 1), n, n, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let r = 0, g = 0, b = 0; for (let i = 0; i < buf.length; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; } const k = 1 / (n * n);
    return [r * k, g * k, b * k];
  };
  /* the picture at a point of the canvas (shares of its width and height, from the top left): its colour, and what is there:
     1 the form, 2 the upper cloth, 3 the lower cloth, 4 the base, 5 the booth, 6 the outer layer, 7 the shoes */
  Stage.prototype.sampleAt = function (u, v) {
    const gl = this.gl; if (!this.ok || !this.warm || !this.ldr || this.tr || this.gpuWait || this.noRead) return null;
    const S = this.shown || this.ldr, GG = S === this.ldr ? (this.fineOK ? this.G : null) : this.D && this.D.G, px = Math.round(u * S.w), py = Math.round((1 - v) * S.h), n = 3, buf = new Uint8Array(n * n * 4);
    if (px < 2 || py < 2 || px > S.w - 3 || py > S.h - 3) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.f); gl.readPixels(px - 1, py - 1, n, n, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let r = 0, g = 0, b = 0; for (let i = 0; i < buf.length; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; } const k = 1 / (n * n);
    let id = 0;
    if (this.fmt === gl.RGBA32F && GG) { try { const f = this._f4 || (this._f4 = new Float32Array(4)); gl.bindFramebuffer(gl.FRAMEBUFFER, GG.f); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(px, py, 1, 1, gl.RGBA, gl.FLOAT, f); gl.readBuffer(gl.COLOR_ATTACHMENT0); id = Math.floor(f[0] + 0.02); } catch (e) { id = 0; } }
    return { rgb: [r * k, g * k, b * k], id };
  };
  /* a small picture of one outfit, taken in the same booth. o: measures, upper, lower, col, box, w, h, iters, body */
  Stage.prototype.thumb = function (o) {
    const gl = this.gl, w = o.w, h = o.h, key = w + 'x' + h; if (!this.ok || !this.warm || this.gpuWait || this.noRead) return null;
    if (!this._tb || this._tb.key !== key) { if (this._tb) [this._tb.G, this._tb.L, this._tb.out].forEach(x => this._free(x)); this._tb = { key, G: this._fbo2(w, h), L: this._fbo2(w, h), out: this._fbo1(w, h) }; }
    const T = this._tb, body = bodyModel(o.measures), garm = garmentParams(body, o.upper, o.lower, o.sym, o.outer, o.shoes, o), iters = o.iters || 10;
    const c = { body, garm, lens: this._lens(o.box, w, h, body.H), ph: h, bodyOn: !!o.body, plate: !!o.plate, turn: o.turn || 0 };
    this._renderG(T.G, c); for (let i = 0; i < iters; i++) this._renderL(T.L, T.G, c, i, 1);
    this._compose(T.out, T.G, T.L, c, Math.min(iters, 13), 1, o.col, o.look || this.look, o.box, { split: o.split != null ? o.split : 2, halo: o.halo || 0, ink: o.ink || 0, cut: !!o.cut, fine: true });
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.out.f); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h);
    for (let r = 0; r < h; r++) im.data.set(px.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);
    x.putImageData(im, 0, 0); this.kick(); return cv;
  };
  /* r90: the same picture, made without making the page wait. The passes go to the graphics card in two steps, the pixels are copied into a buffer
     on the card, and they are read when the card says it is done. cb(canvas), or cb(null) when it could not be made. One picture at a time. */
  Stage.prototype.thumbAsync = function (o, cb) {
    const gl = this.gl, w = o.w, h = o.h, key = w + 'x' + h;
    if (!this.ok || !this.warm || this.gpuWait || this.noRead || this._ta) { cb(null); return; }
    if (!gl.fenceSync || !gl.getBufferSubData) { cb(this.thumb(o)); return; }
    if (!this._tb || this._tb.key !== key) { if (this._tb) [this._tb.G, this._tb.L, this._tb.out].forEach(x => this._free(x)); this._tb = { key, G: this._fbo2(w, h), L: this._fbo2(w, h), out: this._fbo1(w, h) }; }
    const T = this._tb, body = bodyModel(o.measures), garm = garmentParams(body, o.upper, o.lower, o.sym, o.outer, o.shoes, o), iters = o.iters || 10;
    const c = { body, garm, lens: this._lens(o.box, w, h, body.H), ph: h, bodyOn: !!o.body, plate: !!o.plate, turn: o.turn || 0 }, look = o.look || this.look;
    const job = this._ta = { i: 0, t0: performance.now() }; let s = null, pbo = null, over = false;
    const end = cv => { if (over) return; over = true; if (this._ta === job) this._ta = null; try { if (s) gl.deleteSync(s); } catch (e) {} try { if (pbo) gl.deleteBuffer(pbo); } catch (e) {} cb(cv); };
    const live = () => this.ok && this._ta === job && this._tb === T && !gl.isContextLost();
    const read = () => { if (!live()) return end(null);
      let r = gl.WAIT_FAILED; try { r = gl.clientWaitSync(s, 0, 0); } catch (e) {}
      if (r === gl.TIMEOUT_EXPIRED) { if (performance.now() - job.t0 < 30000) { setTimeout(read, 10); return; } return end(null); }
      if (r === gl.WAIT_FAILED) return end(null);
      const px = new Uint8Array(w * h * 4);
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (e) { try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (x) {} return end(null); }
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h);
      for (let q = 0; q < h; q++) im.data.set(px.subarray((h - 1 - q) * w * 4, (h - q) * w * 4), q * w * 4);
      x.putImageData(im, 0, 0); end(cv); };
    const step = () => { if (!live()) return end(null);
      try {
        if (job.i === 0) this._renderG(T.G, c);
        const n = Math.min(iters, job.i + 5); for (; job.i < n; job.i++) this._renderL(T.L, T.G, c, job.i, 1);
        if (job.i < iters) { gl.flush(); setTimeout(step, 14); return; }
        this._compose(T.out, T.G, T.L, c, Math.min(iters, 13), 1, o.col, look, o.box, { split: o.split != null ? o.split : 2, halo: o.halo || 0, ink: o.ink || 0, cut: !!o.cut, fine: true });
        gl.bindFramebuffer(gl.FRAMEBUFFER, T.out.f); pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); this.kick(); setTimeout(read, 6);
      } catch (e) { try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (x) {} end(null); } };
    step();
  };
  /* r90: pixels read without making the page wait: they are copied into a buffer on the card now, and read when the card says it is done.
     Call it with the frame buffer bound and the read buffer chosen. cb(array), or cb(null). cb is called one time, and never inside this call. */
  Stage.prototype._readLater = function (x, y, w, h, type, cb, ms) {
    const gl = this.gl, n = w * h * 4, out = type === gl.FLOAT ? new Float32Array(n) : new Uint8Array(n), t0 = performance.now(); let pbo = null, s = null, over = false;
    const end = v => { if (over) return; over = true; try { if (s) gl.deleteSync(s); } catch (e) {} try { if (pbo) gl.deleteBuffer(pbo); } catch (e) {} cb(v); };
    try { pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, out.byteLength, gl.STREAM_READ); gl.readPixels(x, y, w, h, gl.RGBA, type, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }
    catch (e) { try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (e2) {} s = null; }
    const chk = () => { if (over) return; if (!s || !this.ok || gl.isContextLost()) return end(null);
      let r = gl.WAIT_FAILED; try { r = gl.clientWaitSync(s, 0, 0); } catch (e) {}
      if (r === gl.TIMEOUT_EXPIRED) { if (performance.now() - t0 < (ms || 30000)) { setTimeout(chk, 5); return; } return end(null); }
      if (r === gl.WAIT_FAILED) return end(null);
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (e) { try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (e2) {} return end(null); }
      end(out); };
    setTimeout(chk, 3);
  };
  /* the same reading as sampleAt, without making the page wait. cb({ rgb, id }) or cb(null). One reading at a time */
  Stage.prototype.sampleAtAsync = function (u, v, cb) {
    const gl = this.gl; if (!this.ok || !this.warm || !this.ldr || this.tr || this.gpuWait || this.noRead || this._sa) { cb(null); return; }
    if (!gl.fenceSync || !gl.getBufferSubData) { cb(this.sampleAt(u, v)); return; }
    const S = this.shown || this.ldr, GG = S === this.ldr ? (this.fineOK ? this.G : null) : this.D && this.D.G, px = Math.round(u * S.w), py = Math.round((1 - v) * S.h);
    if (px < 2 || py < 2 || px > S.w - 3 || py > S.h - 3) { cb(null); return; }
    const wantId = this.fmt === gl.RGBA32F && !!GG, job = this._sa = {}; let rgb = null, id = 0, left = wantId ? 2 : 1;
    const fin = () => { if (--left) return; if (this._sa === job) this._sa = null; cb(rgb ? { rgb, id } : null); };
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, S.f);
      this._readLater(px - 1, py - 1, 3, 3, gl.UNSIGNED_BYTE, b => { if (b) { let r = 0, g = 0, bl = 0; for (let i = 0; i < b.length; i += 4) { r += b[i]; g += b[i + 1]; bl += b[i + 2]; } rgb = [r / 9, g / 9, bl / 9]; } fin(); }, 3000);
      if (wantId) { gl.bindFramebuffer(gl.FRAMEBUFFER, GG.f); gl.readBuffer(gl.COLOR_ATTACHMENT1);
        this._readLater(px, py, 1, 1, gl.FLOAT, f => { if (f) id = Math.floor(f[0] + 0.02); fin(); }, 3000); gl.readBuffer(gl.COLOR_ATTACHMENT0); }
    } catch (e) { if (this._sa === job) this._sa = null; left = -1e9; cb(null); }
  };
  /* the same reading as ids, without making the page wait. cb({ ids, w, h, body }) or cb(null) */
  Stage.prototype.idsAsync = function (o, cb) {
    const gl = this.gl, w = o.w, h = o.h, key = w + 'x' + h; if (!this.ok || !this.warm || this.gpuWait || this.noRead) { cb(null); return; }
    if (!gl.fenceSync || !gl.getBufferSubData) { cb(this.ids(o)); return; }
    let once = false; const end = v => { if (once) return; once = true; cb(v); };
    try {
      if (!this._ib || this._ib.key !== key) { if (this._ib) this._free(this._ib.G); this._ib = { key, G: this._fbo2(w, h) }; }
      const T = this._ib, body = bodyModel(o.measures), garm = garmentParams(body, o.upper, o.lower, o.sym, o.outer, o.shoes, o);
      const c = { body, garm, lens: this._lens(o.box, w, h, body.H), ph: h, bodyOn: o.body !== false, plate: !!o.plate, turn: o.turn || 0 };
      this._renderG(T.G, c); gl.bindFramebuffer(gl.FRAMEBUFFER, T.G.f); gl.readBuffer(gl.COLOR_ATTACHMENT1);
      this._readLater(0, 0, w, h, gl.FLOAT, px => { if (!px) return end(null);
        const out = new Uint8Array(w * h); for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) out[r * w + x] = Math.floor(px[((h - 1 - r) * w + x) * 4] + 1e-3);
        end({ ids: out, w, h, body }); }, 20000);
      gl.readBuffer(gl.COLOR_ATTACHMENT0); this.kick();
    } catch (e) { end(null); }
  };

  /* What each pixel is, without any light: 0 nothing, 1 body, 2 upper, 3 lower, 4 plate, 5 wall, 6 outer, 7 shoes, 8 bag (also a pack), 9 belt, 10 hat, 11 scarf. Row 0 is the top.
     For checking by machine that no skin or under-layer shows through cloth. o: as for thumb. */
  Stage.prototype.ids = function (o) {
    const gl = this.gl, w = o.w, h = o.h, key = w + 'x' + h; if (!this.ok || !this.warm || this.gpuWait || this.noRead) return null;
    if (!this._ib || this._ib.key !== key) { if (this._ib) this._free(this._ib.G); this._ib = { key, G: this._fbo2(w, h) }; }
    const T = this._ib, body = bodyModel(o.measures), garm = garmentParams(body, o.upper, o.lower, o.sym, o.outer, o.shoes, o);
    const c = { body, garm, lens: this._lens(o.box, w, h, body.H), ph: h, bodyOn: o.body !== false, plate: !!o.plate, turn: o.turn || 0 };
    let Z = null; if (o.guide) { this._mkGuide(); if (this.pZ) { Z = this._fboZ(Math.ceil(w / 8), Math.ceil(h / 8)); this._renderZ(c, Z); } }   /* guide: take the picture the quick way, to check that it gives the same picture */
    this._renderG(T.G, c, Z); if (Z) this._free(Z); gl.bindFramebuffer(gl.FRAMEBUFFER, T.G.f); gl.readBuffer(gl.COLOR_ATTACHMENT1);
    const px = new Float32Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px); gl.readBuffer(gl.COLOR_ATTACHMENT0);
    const out = new Uint8Array(w * h); for (let r = 0; r < h; r++) for (let x = 0; x < w; x++) out[r * w + x] = Math.floor(px[((h - 1 - r) * w + x) * 4] + 1e-3);
    this.kick(); return { ids: out, w, h, body };
  };

  /* A reading off the picture that does not depend on the window: the same scene taken small, at a fixed size and a fixed number
     of passes, and averaged over patches given in the booth's own metres. o: as for thumb, and rects: [[x0, y0, x1, y1, z], ...].
     Returns the mean colour of each patch, [[r, g, b], ...] */
  Stage.prototype.meter = function (o) {
    const w = 168, h = 208, cv = this.thumb(Object.assign({ iters: 24, body: true }, o, { w, h, look: Object.assign({}, this.look, { exposure: 1 }) })); if (!cv) return null;
    const L = this._lens(o.box, w, h, o.measures.height / 100), g = cv.getContext('2d');
    const at = (x, y, z) => { const d = L[5] - (z || 0); return [(((x / d) / L[0] - L[2]) * 0.5 + 0.5) * w, (1 - ((((y - L[4]) / d) / L[1] - L[3]) * 0.5 + 0.5)) * h]; };
    return o.rects.map(q => { const a = at(q[0], q[3], q[4]), b = at(q[2], q[1], q[4]), x0 = Math.round(Math.min(a[0], b[0])), y0 = Math.round(Math.min(a[1], b[1])), nw = Math.max(1, Math.round(Math.abs(b[0] - a[0]))), nh = Math.max(1, Math.round(Math.abs(b[1] - a[1])));
      const px = g.getImageData(x0, y0, nw, nh).data, n = px.length / 4; let r = 0, gg = 0, bb = 0; for (let i = 0; i < px.length; i += 4) { r += px[i]; gg += px[i + 1]; bb += px[i + 2]; } return [r / n, gg / n, bb / n]; });
  };

  window.StylerStage = Stage; window.stylerBody = bodyModel; window.stylerLikely = likely; window.stylerGarments = garmentParams; window.STYLER_HEM = HEM; window.STYLER_SLEEVE = SLEEVE;
})();


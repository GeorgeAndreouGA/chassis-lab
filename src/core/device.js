/**
 * Device profile: what kind of screen and how much memory we are running on.
 *
 * Used to pick the car model variant (car/model.js), pixel-ratio caps and the
 * starting quality tier (core/quality.js), and the touch UI (ui/mobile.js).
 *
 *   device.touch      primary input is a finger (pointer: coarse)
 *   device.phone      small touch screen (shorter side < 600 CSS px)
 *   device.tablet     larger touch screen (iPad, Android tablet)
 *   device.lowMemory  navigator.deviceMemory <= 3 GB (Chrome/Android only), or a phone
 *   device.detail     'mobile' | 'full'   which car file to load (see carVariant)
 *
 * Override with `?detail=mobile|full` (also remembered in localStorage when chosen
 * from the Quality tab) and `?device=phone|tablet|desktop` for testing.
 */
const DETAIL_KEY = 'chassis-lab:detail';

export function detectDevice(gpu) {
  const params = new URLSearchParams(location.search);
  const forced = params.get('device');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac: tell it apart by the touch points.
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mobileUA = /Android|iPhone|iPod|Mobile/i.test(ua) || iPad;
  const touch = forced ? forced !== 'desktop' : coarse || (mobileUA && navigator.maxTouchPoints > 0);
  const short = Math.min(screen.width, screen.height);
  const phone = forced ? forced === 'phone' : touch && short < 600;
  const tablet = forced ? forced === 'tablet' : touch && !phone;
  const memGB = navigator.deviceMemory ?? null; // undefined on Safari / Firefox
  const lowMemory = (memGB !== null && memGB <= 3) || phone;
  const mobileGpu = !!gpu?.isMobile;

  let detail = params.get('detail');
  if (detail !== 'mobile' && detail !== 'full') detail = stored();
  if (detail !== 'mobile' && detail !== 'full') detail = phone || (memGB !== null && memGB <= 2) ? 'mobile' : 'full';

  return { touch, phone, tablet, iPad, memGB, lowMemory, mobileGpu, detail, detailAuto: !params.get('detail') && !stored() };
}

/** Remembers the car-detail choice from the Quality tab ('auto' clears it). */
export function storeDetail(v) {
  try {
    if (v === 'auto') localStorage.removeItem(DETAIL_KEY);
    else localStorage.setItem(DETAIL_KEY, v);
  } catch {
    /* blocked storage: the choice lasts for this page only */
  }
}

function stored() {
  try {
    return localStorage.getItem(DETAIL_KEY);
  } catch {
    return null;
  }
}

/**
 * Which files to load for a manifest entry, in order (each later file replaces
 * the one before when it arrives).
 *   full   the light copy first (fast first paint, and drawn while things move),
 *          then the full-detail car.glb. Only heavy cars have one (marked by
 *          `fileLite` in the manifest); the file used is the phone copy
 *          car-mobile.glb, because an old sloppy car-lite.glb tears the paint
 *   mobile only car-mobile.glb; falls back to car-lite.glb for cars baked
 *          before the mobile variant existed, then to car.glb
 */
export function carVariant(info, device) {
  if (device.detail === 'mobile') {
    const f = info.fileMobile ?? info.fileLite ?? info.file;
    return [['full', f]];
  }
  return info.fileLite ? [['lite', info.fileMobile ?? info.fileLite], ['full', info.file]] : [['full', info.file]];
}

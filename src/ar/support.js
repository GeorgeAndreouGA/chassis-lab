/**
 * What kind of AR this browser can do, and if not, why not.
 *
 *   webxr     Android Chrome (ARCore) and other browsers with WebXR immersive-ar:
 *             the live scene is drawn over the camera (ar/session.js)
 *   quicklook iPhone / iPad Safari: no WebXR there, so the car is exported to a USDZ file
 *             and handed to AR Quick Look (ar/usdz.js)
 *   insecure  a phone that could do WebXR, but the page is plain http:// (WebXR only exists
 *             on https:// and localhost). The Pi over the LAN is exactly this case.
 *   none      this browser or phone has no AR (or the WebXR session cannot start)
 *   desktop   a computer: AR is for phones, the card offers a QR code instead
 *
 * `?ar=webxr|quicklook|insecure|none|desktop` forces a result (tests and screenshots).
 */
export async function detectAr(device) {
  const forced = new URLSearchParams(location.search).get('ar');
  if (['webxr', 'quicklook', 'insecure', 'none', 'desktop'].includes(forced)) return { kind: forced, forced: true };

  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);

  if (navigator.xr?.isSessionSupported) {
    try {
      if (await navigator.xr.isSessionSupported('immersive-ar')) return { kind: 'webxr' };
    } catch {
      /* blocked by a permissions policy: fall through */
    }
  }
  if (ios && quickLookSupported()) return { kind: 'quicklook' };
  // WebXR does not exist outside secure contexts: say so instead of "not supported"
  if (!window.isSecureContext && (android || device?.touch)) return { kind: 'insecure' };
  if (device?.touch) return { kind: 'none' };
  return { kind: 'desktop' };
}

/** `<a rel="ar">` is how Safari (and Chrome on iOS) open AR Quick Look. */
export function quickLookSupported() {
  try {
    return document.createElement('a').relList?.supports?.('ar') === true;
  } catch {
    return false;
  }
}

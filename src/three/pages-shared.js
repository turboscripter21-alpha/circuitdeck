export const CSS = `
  @font-face{font-family:"Barlow Semi Condensed";font-style:normal;font-weight:700;font-display:swap;src:url(/assets/barlow-semi-condensed-latin-700-normal-BpqDG8I9.woff2) format("woff2")}
  @font-face{font-family:"Barlow Semi Condensed";font-style:normal;font-weight:600;font-display:swap;src:url(/assets/barlow-semi-condensed-latin-600-normal-BkLiAYu4.woff2) format("woff2")}
`;

export function waitFonts() {
  return (document.fonts?.ready || Promise.resolve()).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export async function nextFrames(n = 2) {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
}

// Pixel-compare two data-URL PNGs drawn into a 2d canvas. Returns mismatch stats.
export function diffDataUrls(aUrl, bUrl) {
  return Promise.all([loadImg(aUrl), loadImg(bUrl)]).then(([a, b]) => {
    const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
    const ca = document.createElement('canvas'); ca.width = w; ca.height = h;
    const cb = document.createElement('canvas'); cb.width = w; cb.height = h;
    const cd = document.createElement('canvas'); cd.width = w; cd.height = h;
    const xa = ca.getContext('2d'), xb = cb.getContext('2d'), xd = cd.getContext('2d');
    xa.drawImage(a, 0, 0); xb.drawImage(b, 0, 0);
    const A = xa.getImageData(0, 0, w, h).data;
    const B = xb.getImageData(0, 0, w, h).data;
    const D = xd.createImageData(w, h);
    let sum = 0, max = 0, miss = 0, transparent = 0;
    const TH = 4; // 4/255 per channel, ignore tiny AA / GPU noise
    for (let i = 0; i < A.length; i += 4) {
      const dr = Math.abs(A[i] - B[i]), dg = Math.abs(A[i + 1] - B[i + 1]);
      const db = Math.abs(A[i + 2] - B[i + 2]), da = Math.abs(A[i + 3] - B[i + 3]);
      const m = Math.max(dr, dg, db, da);
      max = Math.max(max, m);
      const err = (dr + dg + db + da) / 4;
      sum += err;
      const hit = m > TH;
      if (hit) miss++;
      if (A[i + 3] === 0 && B[i + 3] === 0) transparent++;
      D.data[i] = hit ? 255 : 0;
      D.data[i + 1] = hit ? 40 : 0;
      D.data[i + 2] = hit ? 40 : 0;
      D.data[i + 3] = 255;
    }
    const n = w * h;
    xd.putImageData(D, 0, 0);
    return {
      width: w, height: h, pixels: n,
      mismatch: miss,
      mismatchPct: +(100 * miss / n).toFixed(4),
      mae: +(sum / n).toFixed(4),
      max,
      identical: miss === 0,
      diffDataUrl: cd.toDataURL('image/png'),
    };
  });
}

function loadImg(url) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
}

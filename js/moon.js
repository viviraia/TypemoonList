// Draws a waxing moon. "share" is the lit part of the disc, from 0 (new) to 1 (full).
(function (g) {
  const TM = (g.TM = g.TM || {});

  // Right half-disc, closed by the terminator: half an ellipse whose width follows the lit share.
  function litPath(share, r) {
    const f = Math.min(1, Math.max(0, share));
    const rx = (Math.abs(1 - 2 * f) * r).toFixed(3);
    const sweep = f < 0.5 ? 0 : 1;
    return `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx} ${r} 0 0 ${sweep} 0 ${-r}Z`;
  }

  const small = (share, cls) =>
    `<svg class="moon ${cls || ''}" viewBox="-11 -11 22 22" aria-hidden="true"><circle class="moon-dark" r="10"/>` +
    (share > 0 ? `<path class="moon-lit" d="${litPath(share, 10)}"/>` : '') + '</svg>';

  // Status marks reuse the phases: new, thin crescent, half, full; red disc for dropped.
  const PHASE = { none: 0, planned: 0.14, progress: 0.5, hold: 0.5, done: 1, dropped: 1 };
  const mark = status => small(PHASE[status] || 0, 'mark mark-' + status);

  // A ring of equal arcs around the moon, clockwise from the top. Each arc is lit from its start by its share.
  function ringArcs(shares, r) {
    const slot = (2 * Math.PI) / shares.length, gap = 0.1;
    const at = a => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
    return shares.map((share, i) => {
      const from = i * slot + gap / 2, length = slot - gap;
      const arc = f => (f > 0 ? `M${at(from)}A${r} ${r} 0 0 1 ${at(from + length * Math.min(1, f))}` : '');
      return { track: arc(1), lit: arc(share) };
    });
  }

  TM.moon = { litPath, small, mark, ringArcs };
})(globalThis);

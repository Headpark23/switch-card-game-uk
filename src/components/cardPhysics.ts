/**
 * Physical linen-card motion helpers (Web Animations API, GPU-composited).
 * Gives played and drawn cards a 3D parabolic arc, height-coupled air shadow,
 * subtle opponent 3D face-reveal flip, and a crisp baize landing settle.
 */

type PlayFlight = {
  dx: number;
  dy: number;
  mine: boolean;
  index?: number;
  duration: number;
  endRotate?: number;
};

type DrawFlight = {
  dx: number;
  dy: number;
  mine: boolean;
  index?: number;
  duration: number;
  delay?: number;
};

/** Realistic card throw from a player's hand or opponent's seat onto the center pile. */
export function animateCardPlay(el: HTMLElement, { dx, dy, mine, index = 0, duration, endRotate = -2 }: PlayFlight): Animation {
  const dir = index % 2 === 0 ? 1 : -1;
  const spin = (mine ? -12 : 14) + dir * 6;
  const midSpin = (mine ? -4 : 5) + dir * 3;
  // Parabolic lift: card arcs upward in screen-Y and slightly sideways mid-flight.
  const arcX = dir * Math.min(26, Math.max(10, Math.abs(dy) * 0.08));
  const liftY = -Math.min(46, Math.max(20, Math.hypot(dx, dy) * 0.16));
  const midX = dx * 0.44 + arcX;
  const midY = dy * 0.44 + liftY;
  const finalRot = endRotate + (index % 3 - 1) * 1.4;

  const frames: Keyframe[] = mine
    ? [
        {
          offset: 0,
          transform: `perspective(820px) translate3d(${dx}px, ${dy}px, 0) rotate(${spin}deg) rotateX(18deg) scale(0.86)`,
          filter: 'drop-shadow(0 6px 8px rgba(0, 0, 0, .42))',
          opacity: 0.94,
        },
        {
          offset: 0.42,
          transform: `perspective(820px) translate3d(${midX}px, ${midY}px, 0) rotate(${midSpin}deg) rotateX(12deg) scale(1.16)`,
          filter: 'drop-shadow(0 28px 22px rgba(0, 0, 0, .58))',
          opacity: 1,
        },
        {
          offset: 0.84,
          transform: `perspective(820px) translate3d(0, 2px, 0) rotate(${finalRot + 0.8}deg) rotateX(2deg) scale(1.03)`,
          filter: 'drop-shadow(0 6px 8px rgba(0, 0, 0, .62))',
          opacity: 1,
        },
        {
          offset: 0.93,
          transform: `perspective(820px) translate3d(0, 0, 0) rotate(${finalRot - 0.4}deg) scale(0.988)`,
          filter: 'drop-shadow(0 3px 5px rgba(0, 0, 0, .65))',
          opacity: 1,
        },
        {
          offset: 1,
          transform: `perspective(820px) translate3d(0, 0, 0) rotate(${finalRot}deg) scale(1)`,
          filter: 'drop-shadow(0 4px 7px rgba(0, 0, 0, .6))',
          opacity: 1,
        },
      ]
    : [
        {
          offset: 0,
          transform: `perspective(820px) translate3d(${dx}px, ${dy}px, 0) rotate(${spin}deg) rotateY(138deg) rotateX(18deg) scale(0.56)`,
          filter: 'drop-shadow(0 6px 8px rgba(0, 0, 0, .4))',
          opacity: 0.88,
        },
        {
          offset: 0.44,
          transform: `perspective(820px) translate3d(${midX}px, ${midY}px, 0) rotate(${midSpin}deg) rotateY(22deg) rotateX(10deg) scale(1.14)`,
          filter: 'drop-shadow(0 28px 22px rgba(0, 0, 0, .58))',
          opacity: 1,
        },
        {
          offset: 0.85,
          transform: `perspective(820px) translate3d(0, 2px, 0) rotate(${finalRot - 0.8}deg) rotateY(0deg) scale(1.035)`,
          filter: 'drop-shadow(0 6px 8px rgba(0, 0, 0, .62))',
          opacity: 1,
        },
        {
          offset: 0.94,
          transform: `perspective(820px) translate3d(0, 0, 0) rotate(${finalRot + 0.3}deg) scale(0.988)`,
          filter: 'drop-shadow(0 3px 5px rgba(0, 0, 0, .65))',
          opacity: 1,
        },
        {
          offset: 1,
          transform: `perspective(820px) translate3d(0, 0, 0) rotate(${finalRot}deg) scale(1)`,
          filter: 'drop-shadow(0 4px 7px rgba(0, 0, 0, .6))',
          opacity: 1,
        },
      ];

  return el.animate(frames, {
    duration: Math.max(220, duration),
    easing: 'cubic-bezier(.2, .72, .25, 1)',
    fill: 'both',
  });
}

/** Realistic card peel-off from the stacked deck and curved slide into a player's hand. */
export function animateCardDraw(el: HTMLElement, { dx, dy, mine, index = 0, duration, delay = 0 }: DrawFlight): Animation {
  const dir = index % 2 === 0 ? 1 : -1;
  const arcX = dir * 16;
  const pitch = mine ? -12 : 14;
  const rot = (mine ? 9 : -9) + dir * 3;

  return el.animate(
    [
      {
        offset: 0,
        transform: 'perspective(760px) translate3d(0, 0, 0) rotate(0deg) scale(1)',
        filter: 'drop-shadow(0 4px 6px rgba(0, 0, 0, .5))',
        opacity: 1,
      },
      {
        offset: 0.16,
        transform: `perspective(760px) translate3d(${dx * 0.1}px, ${dy * 0.1 - 12}px, 0) rotate(${dir * -4}deg) rotateX(${pitch}deg) scale(1.08)`,
        filter: 'drop-shadow(0 18px 16px rgba(0, 0, 0, .56))',
        opacity: 1,
      },
      {
        offset: 0.58,
        transform: `perspective(760px) translate3d(${dx * 0.62 + arcX}px, ${dy * 0.62 - 14}px, 0) rotate(${rot}deg) rotateX(${pitch * 0.6}deg) scale(0.98)`,
        filter: 'drop-shadow(0 20px 18px rgba(0, 0, 0, .48))',
        opacity: 1,
      },
      {
        offset: 0.88,
        transform: `perspective(760px) translate3d(${dx * 0.94}px, ${dy * 0.94}px, 0) rotate(${rot * 0.3}deg) scale(0.78)`,
        filter: 'drop-shadow(0 8px 10px rgba(0, 0, 0, .38))',
        opacity: 0.88,
      },
      {
        offset: 1,
        transform: `perspective(760px) translate3d(${dx}px, ${dy}px, 0) rotate(0deg) scale(0.68)`,
        filter: 'drop-shadow(0 3px 5px rgba(0, 0, 0, .25))',
        opacity: 0,
      },
    ],
    {
      duration: Math.max(240, duration),
      delay,
      easing: 'cubic-bezier(.22, .68, .28, 1)',
      fill: 'both',
    },
  );
}

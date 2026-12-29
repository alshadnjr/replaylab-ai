import React from 'react';

/** An "R" folded from one strip of paper. The hole in it is a rewind arrow. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="rl-logo shrink-0">
      <path className="rl-logo-stem" d="M12 6h14v52H12z" />
      <path className="rl-logo-bowl" fillRule="evenodd" d="M26 6h11a16 16 0 0 1 0 32H26zM29 22l12-8v16z" />
      <g className="rl-logo-leg">
        <path className="rl-logo-strip" d="M26 38h13l15 20H38.5z" />
        <path className="rl-logo-fold" d="M26 38h13L26 47z" />
      </g>
    </svg>
  );
}

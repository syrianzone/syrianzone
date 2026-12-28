import React from 'react';

/** One bitter orange with its leaf. */
export default function Orange(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="14.6" r="8.2" fill="#f07c12" />
      <circle cx="11.2" cy="13.6" r="6.6" fill="#ff9d2e" />
      <circle cx="8.6" cy="11.4" r="1.5" fill="#ffd9a0" />
      <path fill="#1f7a45" d="M12.200 5.900C12.600 2.900 15.400 1 19 1.800 18.200 5.200 15.300 6.800 12.200 5.900z" />
    </svg>
  );
}

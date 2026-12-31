import React from 'react';

/** The box of the shop, tied with a ribbon. */
export function Box(): React.ReactElement {
  return (
    <svg viewBox="0 0 44 40" aria-hidden="true">
      <path fill="#0f2350" d="M4 16h36v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <path fill="#2352a8" d="M4 14h36v18a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <rect x="1" y="9" width="42" height="9" rx="3" fill="#3d74d6" />
      <path fill="#ffd35c" d="M18 9h8v27h-8z" />
      <path fill="#ffd35c" stroke="#b97708" strokeWidth="1.6" strokeLinejoin="round" d="M22 9C16 9 8 8 9 3.6 10-.6 18 1.6 22 9zM22 9c6 0 14-1 13-5.4C34-.6 26 1.6 22 9z" />
      <path fill="none" stroke="#9cc0ff" strokeWidth="1.8" strokeLinecap="round" d="M5 12h8" />
    </svg>
  );
}

/** The same box in one colour, behind the words on the picture of a result. */
export function BoxMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 44 40" fill="currentColor" aria-hidden="true">
      <path d="M1 12a3 3 0 0 1 3-3h13.4v7.6H4a3 3 0 0 1-3-3zM26.6 9H40a3 3 0 0 1 3 3v1.6a3 3 0 0 1-3 3H26.6zM4 18.4h13.4V38H8a4 4 0 0 1-4-4zM26.6 18.4H40V34a4 4 0 0 1-4 4h-9.4zM19 9h6v29h-6z" />
      <path d="M21 7.6C15.6 7.8 9.6 7 10.2 3.7 11 .4 17.6 1.2 21 7.6zM23 7.6c5.4.2 11.4-.6 10.8-3.9C33 .4 26.4 1.2 23 7.6z" />
    </svg>
  );
}

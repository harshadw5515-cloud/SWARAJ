import React from 'react';

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = 'w-6 h-6' }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Minimalist architectural wooden chair & timber joinery monogram */}
      <rect
        x="3.5"
        y="3.5"
        width="29"
        height="29"
        rx="7.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeOpacity="0.4"
      />
      <path
        d="M11 10.5H25V16.5C25 18.1569 23.6569 19.5 22 19.5H14C12.3431 19.5 11 18.1569 11 16.5V10.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M11 19.5L9.5 26.5M25 19.5L26.5 26.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M11.5 23.25H24.5"
        stroke="#B47B44"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M14.5 14.5H21.5"
        stroke="#B47B44"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

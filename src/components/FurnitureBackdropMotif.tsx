import React from 'react';

/**
 * Minimalist architectural line-art furniture background motif rendered behind
 * post-login screens at low opacity (4.5%–6%) so it adds bespoke brand craft
 * without ever reducing text legibility or clashing with cards.
 */
export function FurnitureBackdropMotif() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none print:hidden"
    >
      {/* Subtle Neutral Slate & Signature Orange Ambient Depth Gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 86% 10%, rgba(224, 138, 60, 0.065), transparent 44%), radial-gradient(circle at 12% 86%, rgba(30, 45, 61, 0.055), transparent 46%), radial-gradient(circle at 50% 0%, rgba(15, 23, 42, 0.035), transparent 52%)',
        }}
      />

      {/* Large Subtle Swaraj Furniture Orange "S" Watermark Across All Post-Login Views */}
      <div className="absolute inset-0 flex items-center justify-center pt-12 px-4">
        <img
          src={`${import.meta.env.BASE_URL}assets/aistudio/Gemini_Generated_Image_gwifdggwifdggwif_94daf1de.png`}
          alt=""
          className="w-[min(88vw,740px)] sm:w-[min(76vw,860px)] max-h-[88vh] object-contain opacity-[0.17] brightness-105 contrast-110 mix-blend-multiply"
        />
      </div>

      {/* Bottom-Right Minimalist Mid-Century Lounge Chair & Side Table Outline (Desktop & Mobile) */}
      <svg
        viewBox="0 0 460 360"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="absolute -bottom-8 -right-10 sm:right-2 w-[300px] sm:w-[400px] lg:w-[460px] h-auto text-[#1E293B] opacity-[0.06]"
      >
        {/* Lounge Chair Backrest */}
        <path
          d="M112 72C112 58 124 48 138 48H258C272 48 284 58 284 72L274 172H122L112 72Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Vertical Tuft Seam Detail */}
        <path
          d="M198 58V162"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeDasharray="3 5"
        />
        {/* Seat Cushion */}
        <rect
          x="96"
          y="172"
          width="204"
          height="42"
          rx="14"
          stroke="currentColor"
          strokeWidth="2.2"
        />
        {/* Left & Right Sculpted Wooden Armrests */}
        <path
          d="M84 146C84 138 90 132 98 132H118"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M92 132V232"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M312 146C312 138 306 132 298 132H278"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M304 132V232"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Under-frame Rail & Tapered Legs */}
        <path
          d="M92 224H304"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M116 224L98 308"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M280 224L298 308"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M108 268H288"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Minimalist Round Wood Side Table */}
        <ellipse
          cx="374"
          cy="208"
          rx="54"
          ry="11"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="M342 218L332 308"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M406 218L416 308"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M374 219V308"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Floor Baseline */}
        <path
          d="M62 308H438"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeDasharray="6 6"
        />
      </svg>

      {/* Top-Left Minimalist Architectural 3-Seater Sofa Silhouette (Desktop & Tablet) */}
      <svg
        viewBox="0 0 520 260"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="hidden md:block absolute top-24 -left-16 w-[380px] lg:w-[440px] h-auto text-[#334155] opacity-[0.05]"
      >
        {/* Back Frame */}
        <path
          d="M72 78C72 64 83 54 96 54H424C437 54 448 64 448 78V148H72V78Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Three Back Cushions */}
        <line x1="197" y1="58" x2="197" y2="148" stroke="currentColor" strokeWidth="1.6" />
        <line x1="323" y1="58" x2="323" y2="148" stroke="currentColor" strokeWidth="1.6" />
        {/* Armrests */}
        <rect
          x="42"
          y="108"
          width="30"
          height="84"
          rx="10"
          stroke="currentColor"
          strokeWidth="2"
        />
        <rect
          x="448"
          y="108"
          width="30"
          height="84"
          rx="10"
          stroke="currentColor"
          strokeWidth="2"
        />
        {/* Seat Deck & Base Plinth */}
        <rect
          x="72"
          y="148"
          width="376"
          height="32"
          rx="6"
          stroke="currentColor"
          strokeWidth="2"
        />
        <line x1="197" y1="148" x2="197" y2="180" stroke="currentColor" strokeWidth="1.6" />
        <line x1="323" y1="148" x2="323" y2="180" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M52 192H468"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Tapered Solidwood Legs */}
        <path d="M74 192L64 232" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M446 192L456 232" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M260 192V226" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path
          d="M32 232H488"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeDasharray="6 6"
        />
      </svg>
    </div>
  );
}

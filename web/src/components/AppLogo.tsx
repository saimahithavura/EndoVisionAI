import React from 'react';

interface AppLogoProps {
  color?: string;
  size?: number | string;
  className?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({ color = "currentColor", size = 100, className = "" }) => {
  return (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      stroke={color} 
      strokeWidth="3.5" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Top Arc and Arrow */}
      <path d="M 13.3 40.2 A 38 38 0 0 1 81.1 28.2" />
      <path d="M 77.2 29.8 L 84.4 34.0 L 85.8 25.8" />
      
      {/* Bottom Arc and Arrow */}
      <path d="M 86.7 59.8 A 38 38 0 0 1 18.9 71.8" />
      <path d="M 22.8 70.2 L 15.6 66.0 L 14.2 74.2" />

      {/* Tooth Center */}
      <path 
        d="M 50 36.04 C 43.54 30.05, 33.85 32.05, 33.85 46.01 C 33.85 63.97, 45.16 69.95, 47.42 67.96 L 52.58 67.96 C 54.85 69.95, 66.15 63.97, 66.15 46.01 C 66.15 32.05, 56.46 30.05, 50 36.04 Z" 
        strokeWidth="4.5" 
      />
    </svg>
  );
};

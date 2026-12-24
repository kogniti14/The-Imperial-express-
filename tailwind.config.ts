import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        imperial: {
          50: '#EEF2F9',
          100: '#D6E0F0',
          200: '#AEC1E1',
          300: '#7B98CA',
          400: '#496DAE',
          500: '#274A88',
          600: '#1C386A',
          700: '#142A52',
          800: '#0E1F3E',
          900: '#0B1730',
          950: '#060E1E',
        },
        gold: {
          50: '#FCF8EC',
          100: '#F6EBC9',
          200: '#EDD690',
          300: '#E2BD59',
          400: '#D5A734',
          500: '#C59B38',
          600: '#A67C24',
          700: '#825F1C',
          800: '#654918',
          900: '#4F3915',
        },
        ivory: {
          50: '#FFFFFF',
          100: '#FAF9F6',
          200: '#F3F0E8',
          300: '#E8E3D5',
        },
      },
      fontFamily: {
        serif: ['var(--font-display)', 'Georgia', 'Cambria', 'Times New Roman', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        'imperial': '0 10px 40px -12px rgba(11, 23, 48, 0.16)',
        'imperial-lg': '0 22px 60px -16px rgba(11, 23, 48, 0.24)',
        'gold': '0 8px 28px -8px rgba(197, 155, 56, 0.42)',
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-out both',
        'slide-up': 'slideUp 0.55s cubic-bezier(0.16, 1, 0.3, 1) both',
        'float-slow': 'floatSlow 7s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;

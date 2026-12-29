import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Type steps: 13, 14, 16, 20, 28, 44, then the landing headline. 13px is the smallest.
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.25rem' }],
        sm: ['0.875rem', { lineHeight: '1.375rem' }],
        base: ['1rem', { lineHeight: '1.625rem' }],
        lg: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.01em' }],
        xl: ['1.75rem', { lineHeight: '2.125rem', letterSpacing: '-0.02em' }],
        '2xl': ['clamp(2rem, 4.2vw, 2.75rem)', { lineHeight: '1.08', letterSpacing: '-0.03em' }],
        hero: ['clamp(2.75rem, 6.6vw, 5.25rem)', { lineHeight: '0.98', letterSpacing: '-0.045em' }],
      },
      borderRadius: {
        chip: '6px',
        ctl: '9px',
        panel: '14px',
      },
    },
  },
  plugins: [],
};

export default config;

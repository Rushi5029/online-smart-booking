/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        // Harmonized Online Smart Booking midnight-teal / emerald palette
        rail: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#0b4f4a',
          900: '#072a2b',
          950: '#041618',
        },
        // Warm amber/gold accent for timers, highlights, and primary CTAs
        saffron: {
          50: '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          300: '#fcd34d',
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
        },
      },
      boxShadow: {
        card: '0 4px 24px -6px rgba(7, 42, 43, 0.08), 0 1px 3px rgba(7, 42, 43, 0.04)',
        elevated: '0 20px 45px -16px rgba(7, 42, 43, 0.22), 0 4px 12px rgba(7, 42, 43, 0.08)',
      },
    },
  },
  plugins: [],
};

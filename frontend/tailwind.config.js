/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Every colour below reads a CSS variable so the light/dark theme can swap it
        // (values live in src/index.css). `snow` is always pure white.
        white: 'rgb(var(--c-white) / <alpha-value>)',
        snow: '#ffffff',
        ink: '#0B0F19',
        fg: {
          DEFAULT: 'var(--fg)',
          muted: 'var(--fg-muted)',
          subtle: 'var(--fg-subtle)',
        },
        dark: { DEFAULT: 'rgb(var(--c-space) / <alpha-value>)' },
        surface: {
          DEFAULT: 'rgb(var(--c-surface) / <alpha-value>)',
          raised: 'rgb(var(--c-surface-raised) / <alpha-value>)',
          overlay: 'rgb(var(--c-surface-overlay) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'var(--line)',
          strong: 'var(--line-strong)',
        },
        space: {
          DEFAULT: 'rgb(var(--c-space) / <alpha-value>)',
          50: 'rgb(var(--c-surface) / <alpha-value>)',
          100: 'rgb(var(--c-surface-raised) / <alpha-value>)',
          200: 'rgb(var(--c-surface-overlay) / <alpha-value>)',
          300: '#222E47',
          400: '#2A3856',
          500: '#334265',
          600: '#3C4D74',
        },
        cyan: {
          DEFAULT: 'rgb(var(--c-cyan) / <alpha-value>)',
          50: '#00D4E6',
          100: '#00B8CC',
          200: '#00A0B3',
          300: '#008899',
          400: '#007080',
          500: '#005866',
          600: '#00404D',
        },
        coral: {
          DEFAULT: 'rgb(var(--c-coral) / <alpha-value>)',
          50: '#FF5252',
          100: '#FF3838',
          200: '#FF1F1F',
          300: '#FF0505',
          400: '#EB0000',
          500: '#CC0000',
          600: '#AD0000',
        },
        // Status colours: bright on dark, darker (readable) on light.
        emerald: { 300: 'rgb(var(--c-emerald-300) / <alpha-value>)', 400: 'rgb(var(--c-emerald-400) / <alpha-value>)' },
        green: { 400: 'rgb(var(--c-green-400) / <alpha-value>)', DEFAULT: 'rgb(var(--c-green) / <alpha-value>)' },
        amber: { 300: 'rgb(var(--c-amber-300) / <alpha-value>)', 400: 'rgb(var(--c-amber-400) / <alpha-value>)' },
        yellow: { 300: 'rgb(var(--c-yellow-300) / <alpha-value>)', 400: 'rgb(var(--c-yellow-400) / <alpha-value>)', DEFAULT: 'rgb(var(--c-yellow) / <alpha-value>)' },
        red: { 300: 'rgb(var(--c-red-300) / <alpha-value>)', 400: 'rgb(var(--c-red-400) / <alpha-value>)' },
        blue: { 300: 'rgb(var(--c-blue-300) / <alpha-value>)', 400: 'rgb(var(--c-blue-400) / <alpha-value>)' },
        purple: { 300: 'rgb(var(--c-purple-300) / <alpha-value>)', 400: 'rgb(var(--c-purple-400) / <alpha-value>)' },
        orange: { 400: 'rgb(var(--c-orange-400) / <alpha-value>)' },
        pink: { 400: 'rgb(var(--c-pink-400) / <alpha-value>)' },
        indigo: { 300: 'rgb(var(--c-indigo-300) / <alpha-value>)', 400: 'rgb(var(--c-indigo-400) / <alpha-value>)' },
        violet: { 400: 'rgb(var(--c-violet-400) / <alpha-value>)' },
        sky: { 400: 'rgb(var(--c-sky-400) / <alpha-value>)' },
        teal: { 400: 'rgb(var(--c-teal-400) / <alpha-value>)' },
        rose: { 400: 'rgb(var(--c-rose-400) / <alpha-value>)' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      backdropBlur: {
        xs: '2px',
      },
      animation: {
        'gradient-mesh': 'gradientMesh 15s ease infinite',
        'float': 'float 6s ease-in-out infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'shimmer': 'shimmer 2s linear infinite',
      },
      keyframes: {
        gradientMesh: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-20px)' },
        },
        glow: {
          '0%': { boxShadow: '0 0 5px rgba(0, 240, 255, 0.2)' },
          '100%': { boxShadow: '0 0 20px rgba(0, 240, 255, 0.6)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
};

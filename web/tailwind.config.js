/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#05070e',
          900: '#080c18',
          800: '#0b1020',
          700: '#121a2e',
          600: '#1a2440',
          500: '#26314f',
        },
        gold: {
          600: '#c9932f',
          500: '#f2b950',
          400: '#ffd07a',
          300: '#ffe3af',
        },
        jade: {
          600: '#1f9e8c',
          500: '#35d0ba',
          400: '#6fe7d4',
        },
        chalk: {
          100: '#eef2fb',
          200: '#c9d3e6',
          300: '#93a1ba',
          400: '#66738c',
          500: '#4c5870',
          600: '#363f52',
        },
      },
      fontFamily: {
        // Inter: dễ đọc, đủ dấu tiếng Việt; Roboto là dự phòng trên Android
        title: ['Inter', 'Roboto', 'system-ui', 'sans-serif'],
        body: ['Inter', 'Roboto', 'system-ui', 'sans-serif'],
        mono: ['Inter', 'Roboto', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 40px rgba(242, 185, 80, 0.18)',
        card: '0 20px 50px -20px rgba(0, 0, 0, 0.9)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(16px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        'sweep': { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
        'pulse-live': { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
        'float-slow': { '0%,100%': { transform: 'translate3d(0,0,0)' }, '50%': { transform: 'translate3d(0,-14px,0)' } },
      },
      animation: {
        'fade-up': 'fade-up .6s ease-out both',
        sweep: 'sweep 2.6s linear infinite',
        'pulse-live': 'pulse-live 1.6s ease-in-out infinite',
        'float-slow': 'float-slow 9s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}

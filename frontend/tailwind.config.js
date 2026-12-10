/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#10131d',
        panel: '#191e2b',
        muted: '#9299aa',
        lime: '#c8f169',
      },
      boxShadow: { glow: '0 20px 70px rgba(200,241,105,.12)' },
    },
  },
  plugins: [],
};

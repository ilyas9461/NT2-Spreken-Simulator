/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        duo: {
          blue: '#01689b',
          darkBlue: '#154273',
          lightBlue: '#e5f1f8',
          orange: '#e17000',
          green: '#39870c',
        }
      }
    },
  },
  plugins: [],
}

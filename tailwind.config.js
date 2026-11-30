module.exports = {
  content: ['./src/**/*.js'],
  theme: { extend: {
    fontFamily: { display: ['Georgia', 'serif'] },
    keyframes: { 'low-blink': { '0%,100%': { opacity: '1' }, '50%': { opacity: '.35' } } },
    animation: { 'low-blink': 'low-blink 1s ease-in-out infinite' }
  } },
  plugins: []
};

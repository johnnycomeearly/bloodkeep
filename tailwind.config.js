module.exports = {
  // the big embedded data files (models, blood images, sounds) hold no styles and are very slow to scan
  content: ['./src/**/*.js', '!./src/enemyMeshes.js', '!./src/bloodTextures.js', '!./src/audio/voiceAssets.js', '!./src/audio/fightMusic.js', '!./src/audio/sampleAssets.js'],
  theme: { extend: {
    fontFamily: { display: ['Georgia', 'serif'] },
    keyframes: { 'low-blink': { '0%,100%': { opacity: '1' }, '50%': { opacity: '.35' } } },
    animation: { 'low-blink': 'low-blink 1s ease-in-out infinite' }
  } },
  plugins: []
};

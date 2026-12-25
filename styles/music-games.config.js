// The music games use rounder corners.
module.exports = require('./theme')(
  ['Projects/guessthesong/**/*.{html,js}', 'Projects/yearguesser/**/*.{html,js}'],
  { borderRadius: { DEFAULT: '8px', lg: '12px', xl: '16px' } },
)

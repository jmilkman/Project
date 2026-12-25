// Job Resume Tailor has its own panel and error colours.
module.exports = require('./theme')(['Projects/job_resume_tailor/**/*.{html,js}'], {
  colors: {
    'surface-container-low': '#111a30',
    'surface-container-high': '#1e2740',
    'surface-container-highest': '#252f4c',
    error: '#f28b82',
  },
})

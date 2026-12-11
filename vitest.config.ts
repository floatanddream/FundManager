const { defineConfig } = require('vitest/config')

module.exports = defineConfig({
    root: __dirname,
    test: {
        include: ['apps/**/*.test.ts'],
        pool: 'forks'
    }
})

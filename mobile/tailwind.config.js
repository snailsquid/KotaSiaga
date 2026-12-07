const { hairlineWidth } = require('nativewind/theme');

module.exports = {
  darkMode: 'class',
  content: ['./App.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        border: 'rgb(var(--border) / <alpha-value>)',
        input: 'rgb(var(--input) / <alpha-value>)',
        ring: 'rgb(var(--ring) / <alpha-value>)',
        background: 'rgb(var(--background) / <alpha-value>)',
        foreground: 'rgb(var(--foreground) / <alpha-value>)',
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          foreground: 'rgb(var(--primary-foreground) / <alpha-value>)',
          container: 'rgb(var(--primary-container) / <alpha-value>)',
          'container-foreground': 'rgb(var(--primary-container-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--secondary) / <alpha-value>)',
          foreground: 'rgb(var(--secondary-foreground) / <alpha-value>)',
          container: 'rgb(var(--secondary-container) / <alpha-value>)',
          'container-foreground': 'rgb(var(--secondary-container-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'rgb(var(--destructive) / <alpha-value>)',
          foreground: 'rgb(var(--destructive-foreground) / <alpha-value>)',
          container: 'rgb(var(--destructive-container) / <alpha-value>)',
          'container-foreground': 'rgb(var(--destructive-container-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'rgb(var(--muted) / <alpha-value>)',
          foreground: 'rgb(var(--muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          foreground: 'rgb(var(--accent-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'rgb(var(--popover) / <alpha-value>)',
          foreground: 'rgb(var(--popover-foreground) / <alpha-value>)',
        },
        card: {
          DEFAULT: 'rgb(var(--card) / <alpha-value>)',
          foreground: 'rgb(var(--card-foreground) / <alpha-value>)',
        },
        surface: {
          low: 'rgb(var(--surface-low) / <alpha-value>)',
          container: 'rgb(var(--surface-container) / <alpha-value>)',
          high: 'rgb(var(--surface-high) / <alpha-value>)',
          highest: 'rgb(var(--surface-highest) / <alpha-value>)',
        },
        inverse: {
          surface: 'rgb(var(--inverse-surface) / <alpha-value>)',
          foreground: 'rgb(var(--inverse-foreground) / <alpha-value>)',
        },
        risk: {
          safe: 'rgb(var(--risk-safe) / <alpha-value>)',
          'safe-foreground': 'rgb(var(--risk-safe-foreground) / <alpha-value>)',
          caution: 'rgb(var(--risk-caution) / <alpha-value>)',
          'caution-foreground': 'rgb(var(--risk-caution-foreground) / <alpha-value>)',
          danger: 'rgb(var(--risk-danger) / <alpha-value>)',
          'danger-foreground': 'rgb(var(--risk-danger-foreground) / <alpha-value>)',
        },
      },
      borderWidth: {
        hairline: hairlineWidth(),
      },
    },
  },
  plugins: [],
};

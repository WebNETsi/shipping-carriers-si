import { defineConfig } from 'tsup'

const external = ['payload', '@payloadcms/ui', 'react', 'react-dom', 'react/jsx-runtime', 'pdf-lib']

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      'carriers/posta/index': 'src/carriers/posta/index.ts',
      'carriers/dpd/index': 'src/carriers/dpd/index.ts',
      'carriers/expressone/index': 'src/carriers/expressone/index.ts',
      'carriers/gls/index': 'src/carriers/gls/index.ts',
      'checkout/index': 'src/checkout/index.ts',
      'payload/index': 'src/payload/index.ts',
    },
    format: ['esm'],
    target: 'node20',
    dts: true,
    clean: false,
    splitting: true,
    external,
  },
  {
    // The admin panel: a client component, kept in its own file so the directive survives.
    entry: { 'payload/client': 'src/payload/client.tsx', 'checkout/client': 'src/checkout/client.tsx' },
    format: ['esm'],
    target: 'es2022',
    dts: true,
    clean: false,
    splitting: false,
    external,
    banner: { js: "'use client';" },
  },
  {
    entry: { cli: 'src/cli/index.ts' },
    format: ['esm'],
    target: 'node20',
    dts: false,
    clean: false,
    splitting: false,
    external,
    banner: { js: '#!/usr/bin/env node' },
  },
])

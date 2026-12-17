// Modules that exist in a shop project but not in this package — only so the examples typecheck here.
declare module 'leaflet'
declare module 'leaflet/dist/leaflet.css'
declare module '@payload-config' {
  const config: any
  export default config
}

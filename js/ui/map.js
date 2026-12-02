import { icon } from './dom.js?v=2.0';

export const map = L.map('map', { zoomControl: false }).setView([50.45, 30.52], 12);
L.control.zoom({ position: 'bottomright' }).addTo(map);
export const isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const tiles = {
  'Stadia (localhost)': L.tileLayer('https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.png',
    { maxZoom: 20, attribution: '© Stadia Maps © OpenMapTiles © OpenStreetMap contributors' }),
  'OpenStreetMap': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }),
  'Супутник (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Tiles © Esri' }),
  'Топографічна (OpenTopoMap)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    { maxZoom: 17, attribution: '© OpenStreetMap contributors, SRTM · © OpenTopoMap (CC-BY-SA)' }),
};

export const overlays = {
  'Тінь рельєфу': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',
    { maxNativeZoom: 16, maxZoom: 20, opacity: 0.4, attribution: 'Hillshade © Esri' }),
};
tiles[isLocal ? 'Stadia (localhost)' : 'OpenStreetMap'].addTo(map);
L.control.layers(tiles, overlays, { position: 'topright' }).addTo(map);

export const VTX_ICON = L.divIcon({ className: 'vtx', iconSize: [10, 10] });
export const MID_ICON = L.divIcon({ className: 'mid', iconSize: [8, 8] });
export const MOVE_ICON = L.divIcon({ className: 'moveI', html: icon('move', 'sm'), iconSize: [24, 24] });
export const PIN_ICON = L.divIcon({ className: 'pinI', iconSize: [24, 24], iconAnchor: [12, 23],
  html: '<svg viewBox="0 0 24 24"><path d="M12 21.5s7-6.2 7-11.7a7 7 0 1 0-14 0c0 5.5 7 11.7 7 11.7z" fill="#e8664f" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="9.8" r="2.4" fill="#fff"/></svg>' });

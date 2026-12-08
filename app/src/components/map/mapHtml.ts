import { LEAFLET_CSS, LEAFLET_JS } from './leafletAssets';
import { C } from '../../theme';
import { API_URL } from '../../lib/api';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string; // precio
  status: 'libre' | 'pocos' | 'lleno' | 'cerrado';
}

export type MapCommand =
  | { type: 'markers'; markers: MapMarker[]; selectedId?: string | null; fit?: boolean }
  | { type: 'select'; id: string | null }
  | { type: 'center'; lat: number; lng: number; zoom?: number }
  | { type: 'user'; lat: number; lng: number }
  | { type: 'pick'; lat: number; lng: number };

export type MapEvent =
  | { type: 'ready' }
  | { type: 'markerPress'; id: string }
  | { type: 'mapPress' }
  | { type: 'moved'; lat: number; lng: number };

// Teselas de OpenStreetMap (estilo de CARTO) servidas por nuestro Worker: /tiles las guarda en la
// caché de Cloudflare y agrega la llave del proveedor en el servidor. {r} pide la versión @2x en
// pantallas de alta densidad. EXPO_PUBLIC_TILE_URL permite apuntar a otro servidor de teselas.
const TILE_URL = process.env.EXPO_PUBLIC_TILE_URL ?? `${API_URL}/tiles/{z}/{x}/{y}{r}.png`;
const ATTRIBUTION = '© OpenStreetMap · © CARTO';

/** Documento HTML del mapa (Leaflet incrustado). Funciona igual en WebView (Android/iOS) e iframe (web). */
export function buildMapHtml(opts: { lat: number; lng: number; zoom: number; pickMode?: boolean }) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${LEAFLET_CSS}
html,body,#map{margin:0;height:100%;width:100%;background:${C.piedra}}
.leaflet-container{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.leaflet-control-attribution{font-size:9px;background:rgba(255,255,255,.7)!important}
.pin{position:relative;transform:translate(-50%,-100%);display:inline-block}
.pin .t{background:${C.anil};padding:2px;border-radius:9px;box-shadow:0 2px 6px rgba(22,26,51,.3)}
.pin .i{border:1.5px solid rgba(255,255,255,.55);border-radius:7px;padding:3px 7px;color:#fff;font:800 13px/1.1 system-ui,-apple-system,Roboto,sans-serif;white-space:nowrap;letter-spacing:-.2px}
.pin .i small{font-weight:700;opacity:.8;font-size:10px;margin-right:1px}
.pin .stem{width:0;height:0;margin:0 auto;border-left:6px solid transparent;border-right:6px solid transparent;border-top:7px solid ${C.anil}}
.pin .d{position:absolute;top:-4px;right:-4px;width:11px;height:11px;border-radius:50%;border:2px solid #fff}
.pin.libre .d{background:${C.libre}}.pin.pocos .d{background:${C.retama}}.pin.lleno .d,.pin.cerrado .d{background:${C.lleno}}
.pin.lleno .t,.pin.cerrado .t{background:${C.lleno}}.pin.lleno .stem,.pin.cerrado .stem{border-top-color:${C.lleno}}
.pin.sel .t{background:${C.carmin}}.pin.sel .stem{border-top-color:${C.carmin}}.pin.sel{transform:translate(-50%,-100%) scale(1.15);transform-origin:bottom center}
.me{width:16px;height:16px;border-radius:50%;background:${C.retama};border:3px solid #fff;box-shadow:0 0 0 6px rgba(244,180,0,.25);transform:translate(-50%,-50%)}
.cross{position:absolute;left:50%;top:50%;z-index:999;pointer-events:none;transform:translate(-50%,-100%)}
.cross .t{background:${C.carmin};width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#fff;font:800 18px system-ui;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.3)}
.cross .stem{width:0;height:0;margin:0 auto;border-left:7px solid transparent;border-right:7px solid transparent;border-top:9px solid ${C.carmin}}
</style></head><body><div id="map"></div>
${opts.pickMode ? '<div class="cross"><div class="t">P</div><div class="stem"></div></div>' : ''}
<script>${LEAFLET_JS}</script>
<script>
(function(){
  var PICK=${opts.pickMode ? 'true' : 'false'};
  function post(m){var s=JSON.stringify(m);if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s)}else if(window.parent!==window){window.parent.postMessage(s,'*')}}
  var map=L.map('map',{zoomControl:false,attributionControl:true}).setView([${opts.lat},${opts.lng}],${opts.zoom});
  L.tileLayer(${JSON.stringify(TILE_URL)},{maxZoom:19,minZoom:9,keepBuffer:4,attribution:${JSON.stringify(ATTRIBUTION)}}).addTo(map);
  var layer=L.layerGroup().addTo(map),markers={},sel=null,me=null,data=[],prog=0;
  // Los movimientos hechos por la app (encuadre, centrado) no cuentan como gesto del usuario
  function auto(fn){prog++;fn();setTimeout(function(){prog=Math.max(0,prog-1)},900)}
  function icon(m){return L.divIcon({className:'',iconSize:null,html:'<div class="pin '+m.status+(m.id===sel?' sel':'')+'"><div class="t"><div class="i"><small>S/</small>'+m.label+'</div></div><div class="stem"></div><span class="d"></span></div>'})}
  function draw(fit){layer.clearLayers();markers={};var b=[];
    data.forEach(function(m){var mk=L.marker([m.lat,m.lng],{icon:icon(m),zIndexOffset:m.id===sel?1000:0,keyboard:true,title:m.label});
      mk.on('click',function(e){L.DomEvent.stopPropagation(e);post({type:'markerPress',id:m.id})});mk.addTo(layer);markers[m.id]=mk;b.push([m.lat,m.lng])});
    if(fit&&b.length>1){auto(function(){map.fitBounds(b,{padding:[48,48],maxZoom:16})})}}
  map.on('click',function(){post({type:'mapPress'})});
  map.on('moveend',function(){var c=map.getCenter();if(PICK||!prog){post({type:'moved',lat:c.lat,lng:c.lng})}});
  window.__recv=function(m){
    if(m.type==='markers'){data=m.markers||[];sel=m.selectedId||null;draw(!!m.fit)}
    else if(m.type==='select'){sel=m.id;draw(false);if(sel&&markers[sel]){auto(function(){map.panTo(markers[sel].getLatLng(),{animate:true})})}}
    else if(m.type==='center'){auto(function(){map.setView([m.lat,m.lng],m.zoom||map.getZoom(),{animate:true})})}
    else if(m.type==='user'){if(me){me.setLatLng([m.lat,m.lng])}else{me=L.marker([m.lat,m.lng],{icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:null}),interactive:false}).addTo(map)}}
    else if(m.type==='pick'){map.setView([m.lat,m.lng],17)}
  };
  window.addEventListener('message',function(e){try{var m=typeof e.data==='string'?JSON.parse(e.data):e.data;if(m&&m.__pk){window.__recv(m)}}catch(_){}});
  document.addEventListener('message',function(e){try{var m=JSON.parse(e.data);if(m&&m.__pk){window.__recv(m)}}catch(_){}});
  auto(function(){map.invalidateSize()});
  setTimeout(function(){post({type:'ready'})},50);
})();
</script></body></html>`;
}

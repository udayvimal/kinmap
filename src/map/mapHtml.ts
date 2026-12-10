import { LEAFLET_CSS, LEAFLET_JS } from './leafletAssets';

/**
 * Self-contained Leaflet page rendered inside a WebView.
 * Map data and tiles © OpenStreetMap contributors (free, no API key), with the
 * OSM France humanitarian tiles as a fallback.
 */
export function buildMapHtml(): string {
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>${LEAFLET_CSS}</style>
<style>
  html, body, #map { margin:0; padding:0; height:100%; width:100%; background:#E8ECF2; }
  .leaflet-control-attribution { font-size:9px; background:rgba(255,255,255,.75) !important; }
  .leaflet-control-zoom { display:none; }
  .pin { position:relative; width:46px; height:56px; }
  .pin .bubble { position:absolute; left:0; top:0; width:46px; height:46px; border-radius:23px;
    background:#fff; box-shadow:0 3px 10px rgba(15,23,42,.28); display:flex; align-items:center; justify-content:center; }
  .pin .av { width:38px; height:38px; border-radius:19px; color:#fff; font:700 14px/38px -apple-system,Roboto,sans-serif;
    text-align:center; letter-spacing:.3px; }
  .pin .tail { position:absolute; left:17px; top:40px; width:0; height:0; border-left:6px solid transparent;
    border-right:6px solid transparent; border-top:10px solid #fff; filter:drop-shadow(0 2px 1px rgba(15,23,42,.15)); }
  .pin .dot { position:absolute; right:-1px; top:-1px; width:13px; height:13px; border-radius:7px; border:2.5px solid #fff; }
  .pin.sel .bubble { box-shadow:0 0 0 3px #4F46E5, 0 4px 14px rgba(79,70,229,.45); }
  .pin.stale .av { filter:grayscale(.65); opacity:.75; }
  .pin.sos .bubble { box-shadow:0 0 0 3px #E11D48; }
  .pin.sos::before { content:''; position:absolute; left:-12px; top:-12px; width:70px; height:70px; border-radius:35px;
    background:rgba(225,29,72,.35); animation:pulse 1.4s ease-out infinite; }
  @keyframes pulse { 0% { transform:scale(.5); opacity:1 } 100% { transform:scale(1.4); opacity:0 } }
  .me { width:18px; height:18px; border-radius:9px; background:#2563EB; border:3px solid #fff; box-shadow:0 0 0 6px rgba(37,99,235,.18), 0 2px 6px rgba(0,0,0,.3); }
  .end { width:14px; height:14px; border-radius:7px; border:3px solid #fff; box-shadow:0 1px 4px rgba(0,0,0,.35); }
</style>
</head><body><div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
(function(){
  var post = function(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch(e){} };
  window.onerror = function(m){ post({type:'error', message:String(m)}); };
  var map = L.map('map', { zoomControl:false, attributionControl:true, worldCopyJump:true }).setView([22.5, 79], 4);
  // OpenStreetMap standard tiles (free, no API key). Falls back to the OSM France
  // "Humanitarian" style if the main server refuses or is unreachable.
  var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom:19, attribution:'&copy; OpenStreetMap contributors' });
  var hot = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
    subdomains:'abc', maxZoom:19, attribution:'&copy; OpenStreetMap contributors, tiles OSM France' });
  var errors = 0, switched = false;
  osm.on('tileerror', function(){ errors++; if (errors > 6 && !switched) { switched = true; map.removeLayer(osm); hot.addTo(map); } });
  osm.on('tileload', function(){ errors = 0; });
  osm.addTo(map);

  var markers = {}, accuracyCircle = null, meMarker = null, meCircle = null, path = null, pathEnds = [];
  var selected = null, fittedOnce = false, lastMembers = [];
  map.on('click', function(){ post({type:'mapTap'}); });

  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function icon(m){
    var cls = 'pin' + (m.id === selected ? ' sel' : '') + (m.stale ? ' stale' : '') + (m.sos ? ' sos' : '');
    var html = '<div class="'+cls+'"><div class="tail"></div><div class="bubble"><div class="av" style="background:'+esc(m.color)+'">'+esc(m.initials)+'</div></div>'
      + '<div class="dot" style="background:'+esc(m.statusColor)+'"></div></div>';
    return L.divIcon({ html:html, className:'', iconSize:[46,56], iconAnchor:[23,52] });
  }
  function drawAccuracy(){
    if (accuracyCircle) { map.removeLayer(accuracyCircle); accuracyCircle = null; }
    var m = lastMembers.find(function(x){ return x.id === selected; });
    if (m && m.accuracy && m.accuracy < 2000) {
      accuracyCircle = L.circle([m.lat, m.lng], { radius:m.accuracy, color:'#4F46E5', weight:1, fillOpacity:.08 }).addTo(map);
    }
  }
  function fitAll(){
    var pts = lastMembers.map(function(m){ return [m.lat, m.lng]; });
    if (meMarker) pts.push(meMarker.getLatLng());
    if (pts.length === 1) map.setView(pts[0], 15, { animate:true });
    else if (pts.length > 1) map.fitBounds(pts, { padding:[60,60], maxZoom:16, animate:true });
  }
  window.kinmap = {
    setMembers: function(list){
      lastMembers = list.filter(function(m){ return typeof m.lat === 'number' && typeof m.lng === 'number'; });
      var seen = {};
      lastMembers.forEach(function(m){
        seen[m.id] = 1;
        var mk = markers[m.id];
        if (!mk) {
          mk = L.marker([m.lat, m.lng], { icon:icon(m), zIndexOffset: m.sos ? 1000 : 0 }).addTo(map);
          mk.on('click', function(){ post({type:'select', id:m.id}); });
          markers[m.id] = mk;
        } else {
          mk.setLatLng([m.lat, m.lng]);
          mk.setIcon(icon(m));
          mk.setZIndexOffset(m.sos ? 1000 : (m.id === selected ? 500 : 0));
        }
      });
      Object.keys(markers).forEach(function(id){ if (!seen[id]) { map.removeLayer(markers[id]); delete markers[id]; } });
      drawAccuracy();
      if (!fittedOnce && lastMembers.length) { fittedOnce = true; fitAll(); }
    },
    setMe: function(fix){
      if (!fix) { if (meMarker) { map.removeLayer(meMarker); meMarker = null; } if (meCircle) { map.removeLayer(meCircle); meCircle = null; } return; }
      var ll = [fix.lat, fix.lng];
      if (!meMarker) meMarker = L.marker(ll, { icon: L.divIcon({ html:'<div class="me"></div>', className:'', iconSize:[18,18], iconAnchor:[9,9] }), zIndexOffset:-100, interactive:false }).addTo(map);
      else meMarker.setLatLng(ll);
      if (fix.accuracy && fix.accuracy < 1500) {
        if (!meCircle) meCircle = L.circle(ll, { radius:fix.accuracy, color:'#2563EB', weight:0, fillOpacity:.1, interactive:false }).addTo(map);
        else { meCircle.setLatLng(ll); meCircle.setRadius(fix.accuracy); }
      }
      if (!fittedOnce && !lastMembers.length) { fittedOnce = true; map.setView(ll, 15); }
    },
    select: function(id){
      selected = id;
      lastMembers.forEach(function(m){ var mk = markers[m.id]; if (mk) mk.setIcon(icon(m)); });
      drawAccuracy();
    },
    focus: function(lat, lng, zoom){ map.flyTo([lat, lng], zoom || 16, { duration:.6 }); },
    fitAll: fitAll,
    setPath: function(points, color){
      if (path) { map.removeLayer(path); path = null; }
      pathEnds.forEach(function(p){ map.removeLayer(p); }); pathEnds = [];
      if (!points || !points.length) return;
      var lls = points.map(function(p){ return [p.lat, p.lng]; });
      path = L.polyline(lls, { color: color || '#4F46E5', weight:5, opacity:.85, lineJoin:'round' }).addTo(map);
      var mk = function(ll, c){ return L.marker(ll, { icon:L.divIcon({ html:'<div class="end" style="background:'+c+'"></div>', className:'', iconSize:[14,14], iconAnchor:[7,7] }) }).addTo(map); };
      pathEnds.push(mk(lls[0], '#16A34A'));
      if (lls.length > 1) pathEnds.push(mk(lls[lls.length-1], '#E11D48'));
      if (lls.length === 1) map.setView(lls[0], 16); else map.fitBounds(lls, { padding:[40,40], maxZoom:17 });
    },
    focusPoint: function(lat, lng){ map.setView([lat, lng], Math.max(map.getZoom(), 16), { animate:true }); }
  };
  post({type:'ready'});
})();
</script></body></html>`;
}

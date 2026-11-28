import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { LatLng, LngLat, ServiceStreet } from '@/api/mapping';
import { colors, drv, fixed } from '@/theme/tokens';
import type { RoadMapState } from '@/lib/use-road-route';
import { t } from '@/lib/i18n';
import { smoothStreet, toMapPoints } from '@/lib/street-smooth';
import { useAppearance } from '@/lib/appearance';

// react-native-webview 14 turida `ref` ko'rsatilmagan (ish vaqtida forwardRef).
type WebViewHandle = { injectJavaScript: (js: string) => void };
const MapWebView = WebView as React.ComponentType<
  React.ComponentProps<typeof WebView> & React.RefAttributes<WebViewHandle>
>;

export interface MapPoint {
  lat: number;
  lng: number;
}

/** Ish sessiyasi ko'chasi — bajarilgan (yashil) / qolgan (kulrang). */
export interface MapSessionStreet {
  id: string;
  path: LngLat[];
  done: boolean;
  /** Ovozli yo'l ko'rsatish: keyingi (sariq) yoki qolib ketgan (to'q sariq) ko'cha. */
  mark?: 'next' | 'skipped' | null;
}

interface Props {
  center: LatLng;
  live: LatLng[];
  saved: ServiceStreet[];
  /** Mahalla chegarasi (geozona) — [lng,lat] halqalar. */
  boundary?: LngLat[][];
  follow?: boolean;
  /** Yuk mashinasining jonli GPS pozitsiyasi (Wialon). */
  vehicle?: LatLng | null;
  /** Haydovchi telefonining joylashuvi (moviy nuqta). */
  me?: LatLng | null;
  // ── HAYDOVCHI ish sessiyasi (ixtiyoriy; mapper ishlatmaydi) ────────────────
  /** Sessiya ko'chalari: bajarilgan = accent, qolgan = kulrang. */
  streets?: MapSessionStreet[];
  /** Berilsa ko'chalar bosiladigan bo'ladi (qo'lda belgilash). */
  onStreetPress?: (id: string) => void;
  /** Manzil belgisi (mahalla markazi / poligon). */
  target?: (MapPoint & { tone?: 'brand' | 'amber' }) | null;
  /** Taxminiy yo'nalish chizig'i (punktir). */
  route?: MapPoint[] | null;
  /** Haqiqiy yo'l (Google): sahifa hisoblaydi, chizadi va onRoutes'ga qaytaradi. */
  road?: RoadMapState | null;
  onRoutes?: (id: string, data: unknown, error: string | null) => void;
  /** Boshqa (och rangli) yo'l tanlandi. */
  onRouteSelect?: (index: number) => void;
  /** Yurish rejimi: xarita telefon ortidan boradi, belgi yo'l tomonga qaraydi. */
  navigate?: { bearing: number } | null;
  /** Haydovchi xaritani qo'lda surdi (yurish rejimi to'xtaydi). */
  onUserPan?: () => void;
  /** Poligon (chiqindixona) zonasi — halqa yoki markaz+radius. */
  zone?: { center: MapPoint; radiusM: number | null; boundary: LngLat[] | null } | null;
  /** Mashina belgisi rangi (default: sky — mapper). */
  vehicleTone?: 'sky' | 'brand' | 'amber';
  /** O'zgarganda xarita hamma elementlarga qayta moslanadi (fitBounds). */
  fitKey?: string;
  /** fitBounds chekkalari (px) — xarita ustidagi kartalar/panel ostida qolmasin. */
  fitPadding?: { top: number; right: number; bottom: number; left: number };
  /** Google zoom tugmalari (default: bor). Ustida o'z tugmalari bo'lgan ekranlar o'chiradi. */
  zoomControl?: boolean;
  // ── MAPPER tahrirlash (ixtiyoriy) ───────────────────────────────────────────
  /** Berilsa saqlangan ko'chalar bosiladigan bo'ladi (ko'chani tanlash). */
  onSavedPress?: (id: string) => void;
  /** Tanlangan ko'cha — qalinroq, oq hoshiyali. */
  selectedId?: string | null;
  /**
   * Chiziq tahrirlovchisi: cho'qqilarni surish, o'rtadagi nuqtani tortib yangi
   * cho'qqi qo'shish, cho'qqini bosib o'chirish. `append` = xaritani bosish
   * chiziq oxiriga nuqta qo'shadi (qo'lda chizish).
   */
  edit?: { path: LngLat[]; append: boolean } | null;
  /** Tahrirlovchida chiziq o'zgardi — yangi [lng,lat] ro'yxati. */
  onEditChange?: (path: LngLat[]) => void;
  /** Berilsa (fitKey o'zgarganda) xarita faqat shu nuqtalarga yaqinlashadi. */
  focus?: LngLat[] | null;
  /** Mapper chiziqlari qalinligi ko'paytuvchisi (saqlangan / tahrir / jonli
   *  chiziq). 1 = odatdagi; kichigi — ingichka, kattasi — qalin. */
  lineScale?: number;
  /** Mahalla chegarasi (geozona) qalinligi ko'paytuvchisi. 1 = odatdagi. */
  boundaryScale?: number;
  /** Mahalladan tashqarini biroz qoraytiradi — ko'z ichidagi ko'chalarga tushadi. */
  spotlight?: boolean;
}

/** Ko'cha holati: o'zak rangi va to'q hoshiyasi. Sun'iy yo'ldosh tuprog'i va
 *  daraxtlari ustida ajralishi uchun o'zak yorqin, hoshiya o'sha rangning to'qi. */
const STREET_COLOR: Record<string, { core: string; casing: string }> = {
  approved: { core: '#22E584', casing: '#053B21' },
  submitted: { core: '#FFC12E', casing: '#4A2A00' },
  draft: { core: '#F4F7F5', casing: '#26352D' },
  rejected: { core: '#FF6250', casing: '#500D06' },
};

/** Ko'prik xabaridagi koordinatalarni tekshiradi (sahifa — ishonchsiz manba). */
export function parseEditPath(data: unknown): LngLat[] | null {
  if (!Array.isArray(data) || data.length > 100000) return null;
  const out: LngLat[] = [];
  for (const p of data) {
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [lng, lat] = p;
    if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
    out.push([lng, lat]);
  }
  return out;
}

// Google Maps JS API key — reused from the web frontend (browser key). Because
// it is HTTP-referrer restricted, the WebView loads its HTML under `baseUrl`
// (below) so requests carry an allowed Referer. If the map shows the grey
// "can't load Google Maps" banner, add EXPO_PUBLIC_MAPS_REFERRER's origin to
// the key's allowed referrers in Google Cloud Console (or unrestrict the key).
const MAPS_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
const MAPS_REFERRER = process.env.EXPO_PUBLIC_MAPS_REFERRER ?? 'https://tozalive.uz';
/** Shu vaqt ichida 'ready' kelmasa — "Xarita ochilmadi" + qayta urinish. */
const MAP_LOAD_TIMEOUT_MS = 25000;

function streetToPath(s: ServiceStreet): LatLng[] {
  return smoothStreet(s.coordinates ?? []).map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
}

// ── The map runs inside a WebView as a plain Google Maps JS page. This is what
// actually renders in Expo Go (the native react-native-maps provider needs a
// native Android/iOS key Expo Go can't inject → the blank white map). RN pushes
// state in via window.__apply({...}); the page posts 'ready'/'error' back. ──────
function buildHtml(center: LatLng): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    html, body, #map { height: 100%; margin: 0; padding: 0; background: ${fixed.canvas}; }
    #err { position:absolute; inset:0; display:none; align-items:center; justify-content:center;
           font: 15px/1.4 -apple-system, Roboto, sans-serif; color:${fixed.body};
           text-align:center; padding:24px; background:${fixed.canvas}; }
    .rt { padding:6px 10px; border-radius:8px; white-space:nowrap; box-shadow:0 2px 8px rgba(0,0,0,.35); }
    .rt-main { background:#0B2BD6; } .rt-alt { background:#2B4056; }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="err">Xaritani yuklab bo‘lmadi.<br/>Internet yoki API kalitini tekshiring.</div>
  <script>
    var map, liveLine, liveCasing, liveHead, savedLines = [], zonePolys = [], first = true;
    var vehicleMarker, meMarker, meAccuracy;
    var streetMap = {}, targetMarker, routeLine, zoneShapes = [], lastFit = null, tappable = false;
    // Tahrirlovchi: editLine (editable) va editCasing bitta MVCArray'ni bo'lishadi.
    var editLine = null, editCasing = null, editListeners = [], lastEditJson = null, appendMode = false, savedTappable = false;
    function round7(n){ return Math.round(n * 1e7) / 1e7; }
    function editCoords(){ return editLine.getPath().getArray().map(function(p){ return [round7(p.lng()), round7(p.lat())]; }); }
    function emitEdit(){ var c = editCoords(); lastEditJson = JSON.stringify(c); post('edit', c); }
    function setEditPath(coords){
      editListeners.forEach(function(l){ google.maps.event.removeListener(l); }); editListeners = [];
      editLine.setPath((coords || []).map(function(c){ return { lat: c[1], lng: c[0] }; }).filter(ok));
      var path = editLine.getPath();
      editCasing.setPath(path);
      ['insert_at', 'remove_at', 'set_at'].forEach(function(ev){
        editListeners.push(google.maps.event.addListener(path, ev, emitEdit));
      });
    }
    var CENTER = { lat: ${center.latitude}, lng: ${center.longitude} };
    // Ko'prik: mobil — ReactNativeWebView; web — ota oynaga (iframe).
    function post(type, data){
      var msg = JSON.stringify({ type: type, data: data });
      try {
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
        else if (window.parent && window.parent !== window) window.parent.postMessage({ __tozaMap: true, payload: msg }, '*');
      } catch(e){}
    }
    // Koordinata validatsiyasi — noto'g'ri nuqta (NaN / chegaradan tashqari /
    // (0,0) "null island") HECH QACHON chizilmaydi. Chizishda xatoga yo'l qo'ymaymiz.
    function ok(p){ return !!p && isFinite(p.lat) && isFinite(p.lng)
      && p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180
      && !(Math.abs(p.lat) < 1e-7 && Math.abs(p.lng) < 1e-7); }
    function clean(arr){ return (arr || []).filter(ok); }
    // 'auth' — kalit/referrer rad etildi (qayta urinish yordam bermaydi); 'net' — skript yuklanmadi.
    function gmErr(kind){ document.getElementById('err').style.display = 'flex'; post('error', kind === 'auth' ? 'auth' : 'net'); }
    window.gm_authFailure = function(){ gmErr('auth'); };

    function initMap(){
      if (!window.google || !google.maps){ gmErr('net'); return; }
      map = new google.maps.Map(document.getElementById('map'), {
        center: CENTER, zoom: 17, mapTypeId: 'hybrid', tilt: 0,
        disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: false,
        zoomControl: true, keyboardShortcuts: false, isFractionalZoomEnabled: true
      });
      map.addListener('zoom_changed', styleSaved);
      // Ekran o'lchami keyin aniqlansa (aylantirish, panel) — qo'l tegmagan bo'lsa qayta moslanadi.
      var userMoved = function(){ lastFitRun = null; };
      map.addListener('dragstart', userMoved);
      document.getElementById('map').addEventListener('wheel', userMoved, { passive: true });
      document.getElementById('map').addEventListener('touchmove', userMoved, { passive: true });
      window.addEventListener('resize', function(){ if (lastFitRun) lastFitRun(); });
      // Qo'lda chizish: xaritani bosish chiziq oxiriga nuqta qo'shadi.
      map.addListener('click', function(e){ if (editLine && appendMode && e.latLng) editLine.getPath().push(e.latLng); });
      map.addListener('dragstart', function(){ post('pan', null); });
      post('ready', null);
    }

    // ── Haqiqiy yo'l ─────────────────────────────────────────────────────────
    // Marshrutlar shu sahifada saqlanadi: RN faqat so'rov raqami, tanlangan yo'l
    // va o'tilgan qismni yuboradi (minglab nuqta har safar ko'prikdan o'tmaydi).
    var roadAsked = null, roads = [], roadsId = null, roadShapes = [], roadKey = null;
    function pt(p){ return p && typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : p ? { lat: p.lat, lng: p.lng } : null; }
    // Duglas–Peyker (metr): katta marshrut yengillashadi, shakli saqlanadi.
    function thin(path, tol){
      if (path.length < 3) return path;
      var keep = new Uint8Array(path.length); keep[0] = keep[path.length - 1] = 1;
      var stack = [[0, path.length - 1]], ky = 111320, kx = ky * Math.cos(path[0].lat * Math.PI / 180);
      while (stack.length){
        var r = stack.pop(), a = path[r[0]], b = path[r[1]], far = 0, at = -1;
        var dx = (b.lng - a.lng) * kx, dy = (b.lat - a.lat) * ky, l2 = dx * dx + dy * dy;
        for (var i = r[0] + 1; i < r[1]; i++){
          var px = (path[i].lng - a.lng) * kx, py = (path[i].lat - a.lat) * ky;
          var f = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
          var d = Math.hypot(px - f * dx, py - f * dy);
          if (d > far){ far = d; at = i; }
        }
        if (far > tol){ keep[at] = 1; stack.push([r[0], at], [at, r[1]]); }
      }
      return path.filter(function(_, i){ return keep[i]; });
    }
    function fromNew(r){
      var steps = [];
      (r.legs || []).forEach(function(l){ (l.steps || []).forEach(function(s){
        steps.push({ maneuver: String(s.maneuver || ''), meters: s.distanceMeters || 0, seconds: (s.staticDurationMillis || 0) / 1000 });
      }); });
      return { path: clean((r.path || []).map(pt)), meters: r.distanceMeters, seconds: (r.durationMillis || 0) / 1000, steps: steps };
    }
    function fromOld(r){
      var steps = [], path = [], m = 0, sec = 0;
      (r.legs || []).forEach(function(l){
        m += l.distance.value; sec += (l.duration_in_traffic || l.duration).value;
        (l.steps || []).forEach(function(s){
          steps.push({ maneuver: String(s.maneuver || ''), meters: s.distance.value, seconds: s.duration.value });
          (s.path || []).forEach(function(p){ path.push(pt(p)); });
        });
      });
      return { path: clean(path), meters: m, seconds: sec, steps: steps };
    }
    function askNew(q){
      return google.maps.importLibrary('routes').then(function(lib){
        if (!lib.Route || !lib.Route.computeRoutes) throw new Error('NO_ROUTE_CLASS');
        return lib.Route.computeRoutes({ origin: q.from, destination: q.to, travelMode: 'DRIVING',
          routingPreference: 'TRAFFIC_AWARE', computeAlternativeRoutes: true,
          fields: ['path', 'distanceMeters', 'durationMillis', 'legs'] });
      }).then(function(res){ return (res.routes || []).map(fromNew); });
    }
    function askOld(q){
      return google.maps.importLibrary('routes').then(function(lib){
        return new lib.DirectionsService().route({ origin: q.from, destination: q.to, travelMode: 'DRIVING',
          provideRouteAlternatives: true, drivingOptions: { departureTime: new Date() } });
      }).then(function(res){ return (res.routes || []).map(fromOld); });
    }
    function why(err){ return String((err && (err.code || err.message)) || err).slice(0, 120); }
    function askRoad(q){
      roadAsked = q.id;
      var firstErr = '';
      askNew(q).then(function(list){ if (!list.length) throw new Error('EMPTY'); return list; })
        .catch(function(err){ firstErr = why(err); return askOld(q); })
        .then(function(list){
          if (roadAsked !== q.id) return;
          roads = list.slice(0, 3).filter(function(r){ return r.path.length > 1; });
          roads.forEach(function(r){ r.path = thin(r.path, 8); });
          roadsId = q.id;
          post('routes', { id: q.id, routes: roads.map(function(r){
            return { meters: r.meters, seconds: r.seconds, steps: r.steps, path: r.path.map(function(p){ return [p.lat, p.lng]; }) };
          }) });
        })
        .catch(function(err){ if (roadAsked === q.id) post('routes', { id: q.id, error: firstErr + ' | ' + why(err) }); });
    }
    // Server hisoblagan yo'l (Google bermaganda) — RN bir marta uzatadi.
    var lastState = null;
    window.__roads = function(id, list){
      if (roadsId === id) return;
      roadAsked = id; roadsId = id;
      roads = (list || []).map(function(r){ return { path: clean(r.path) }; }).filter(function(r){ return r.path.length > 1; });
      if (lastState) window.__apply(lastState);
    };
    function clearRoad(){ roadShapes.forEach(function(x){ x.setMap(null); }); roadShapes = []; roadKey = null; }
    // Yorliq joyi: tanlangan yo'l — o'rtasi; boshqasi — tanlangandan eng uzoq nuqtasi.
    function labelAt(path, main){
      if (!main) return path[Math.floor(path.length / 2)];
      var best = null, far = -1, si = Math.max(1, Math.floor(path.length / 80)), sj = Math.max(1, Math.floor(main.length / 120));
      for (var i = 0; i < path.length; i += si){
        var near = Infinity;
        for (var j = 0; j < main.length; j += sj){
          var d = Math.hypot(path[i].lat - main[j].lat, (path[i].lng - main[j].lng) * 0.79);
          if (d < near) near = d;
        }
        if (near > far){ far = near; best = path[i]; }
      }
      return best;
    }
    function drawRoad(road){
      if (!road || !roads.length){ clearRoad(); return; }
      var sel = roads[road.selected] ? road.selected : 0;
      // Yangi yo'l javobi RN'ga yetguncha eski yorliq/kesim chizilmaydi.
      var key = JSON.stringify([roadsId, sel, road.labels, road.cut]);
      if (key === roadKey) return;
      clearRoad(); roadKey = key;
      function line(path, color, weight, z, click){
        var l = new google.maps.Polyline({ map: map, path: path, strokeColor: color, strokeOpacity: 1, strokeWeight: weight, zIndex: z, clickable: !!click });
        if (click) l.addListener('click', click);
        roadShapes.push(l);
      }
      function tag(at, text, main, click){
        if (!at || !text) return;
        var m = new google.maps.Marker({ map: map, position: at, zIndex: main ? 9 : 8, clickable: !!click,
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 0 },
          label: { text: text, className: 'rt ' + (main ? 'rt-main' : 'rt-alt'), color: '#FFFFFF', fontSize: '14px', fontWeight: '700' } });
        if (click) m.addListener('click', click);
        roadShapes.push(m);
      }
      roads.forEach(function(r, i){
        if (i === sel) return;
        var pick = function(){ post('route', i); };
        line(r.path, '#3D4FB8', 9, 4, pick); line(r.path, '#B9C6FF', 6, 5, pick);
        tag(labelAt(r.path, roads[sel].path), road.labels[i], false, pick);
      });
      var rest = roads[sel].path;
      if (road.cut && rest[road.cut.index + 1]) rest = [road.cut.at].concat(rest.slice(road.cut.index + 1));
      line(rest, '#1A0F8F', 11, 6); line(rest, '#3B2BFF', 8, 7);
      if (roads.length > 1) tag(labelAt(roads[sel].path, null), road.labels[sel], true);
    }

    function clearSaved(){ savedLines.forEach(function(l){ l.setMap(null); }); savedLines = []; }
    // Chiziq qalinligi yaqinlikka qarab: uzoqdan ingichka (bo'tqa bo'lmaydi), yaqindan yo'l kengligida.
    var savedStyled = [], savedKey = null, zoneKey = null, lineK = 1, lastFitRun = null;
    function zoomK(){ return Math.max(0.5, Math.min(1.5, 1 + ((map.getZoom() || 17) - 17) * 0.17)); }
    function styleSaved(){
      var z = zoomK() * lineK;
      savedStyled.forEach(function(x){ x.line.setOptions({ strokeWeight: Math.max(1, x.base * z + x.add * Math.max(0.55, zoomK())) }); });
    }
    function stroke(path, color, opacity, zIndex, base, add){
      var l = new google.maps.Polyline({ path: path, map: map, clickable: false, strokeColor: color, strokeOpacity: opacity, zIndex: zIndex });
      savedLines.push(l);
      savedStyled.push({ line: l, base: base, add: add });
    }
    function clearZones(){ zonePolys.forEach(function(p){ p.setMap(null); }); zonePolys = []; }

    // Applies the whole render state pushed from React Native.
    window.__apply = function(state){
      if (!map) return;
      lastState = state;
      if (map.__zc !== (state.zoomControl !== false)){ map.__zc = state.zoomControl !== false; map.setOptions({ zoomControl: map.__zc }); }
      // mahalla boundary (geozona) — high-visibility on satellite: a dark casing
      // under a bright cyan outline reads clearly over green/urban imagery, and
      // stays distinct from the street colours (green/amber/red).
      var bk = state.boundaryScale > 0 ? state.boundaryScale : 1;
      var bw = Math.max(1, Math.round(3 * bk));
      var zk = JSON.stringify([state.boundary, bw, state.spotlight]);
      if (zk !== zoneKey){
        zoneKey = zk;
        clearZones();
        var rings = (state.boundary || []).map(clean).filter(function(r){ return r.length >= 3; });
        if (state.spotlight && rings.length){
          // Tashqi katta to'rtburchak + teskari yo'nalishdagi teshiklar = faqat tashqarisi qorayadi.
          var c = rings[0][0], far = 0.6;
          var box = [{ lat: c.lat - far, lng: c.lng - far }, { lat: c.lat - far, lng: c.lng + far }, { lat: c.lat + far, lng: c.lng + far }, { lat: c.lat + far, lng: c.lng - far }];
          var holes = rings.map(function(r){
            var a = 0;
            for (var i = 0; i < r.length; i++){ var q = r[(i + 1) % r.length]; a += r[i].lng * q.lat - q.lng * r[i].lat; }
            return a > 0 ? r.slice().reverse() : r;
          });
          zonePolys.push(new google.maps.Polygon({ paths: [box].concat(holes), map: map, clickable: false, zIndex: 0,
            strokeOpacity: 0, fillColor: '#03130C', fillOpacity: 0.42 }));
        }
        rings.forEach(function(ring){
          // dark casing (contrast halo)
          zonePolys.push(new google.maps.Polygon({
            paths: ring, map: map, clickable: false, zIndex: 1,
            strokeColor: '#04121C', strokeOpacity: 0.45, strokeWeight: bw + 3, fillOpacity: 0
          }));
          // bright cyan boundary (spotlight bo'lsa ichi bo'yalmaydi — surat toza qoladi)
          zonePolys.push(new google.maps.Polygon({
            paths: ring, map: map, clickable: false, zIndex: 2,
            strokeColor: '#22E0F5', strokeOpacity: 1, strokeWeight: bw,
            fillColor: '#22E0F5', fillOpacity: state.spotlight ? 0 : 0.07
          }));
        });
      }
      // Mapper chiziqlari qalinligi (foydalanuvchi tanlaydi): w(asosiy px).
      var k = state.lineScale > 0 ? state.lineScale : 1;
      function w(n){ return Math.max(1, Math.round(n * k)); }
      // saved streets — avval hamma hoshiya, ustidan hamma o'zak: chorrahada chiziqlar
      // bir-birini kesmay, bitta yo'l tarmog'i bo'lib qo'shiladi. Faqat o'zgarganda
      // qayta quriladi (yozish paytida har GPS nuqtada miltillamasin).
      lineK = k;
      savedTappable = !!state.savedTappable;
      var sk = JSON.stringify([state.saved, savedTappable]);
      if (sk !== savedKey){
        savedKey = sk;
        clearSaved(); savedStyled = [];
        (state.saved || []).forEach(function(s){
          var path = clean(s.path);
          if (path.length < 2) return;
          stroke(path, '#000000', 0.22, 2, 5, 9);
          if (s.selected) stroke(path, '#FFFFFF', 1, 6, 8, 7);
          else stroke(path, s.casing, 0.92, 3, 5, 3.5);
          stroke(path, s.color, 1, s.selected ? 7 : 4, s.selected ? 8 : 5, 0);
          if (savedTappable && s.id){
            // Keng, deyarli shaffof bosish zonasi — ingichka chiziqni barmoq bilan topish oson.
            var hit = new google.maps.Polyline({ path: path, map: map, clickable: true, zIndex: 8,
              strokeColor: '#000000', strokeOpacity: 0.01, strokeWeight: 30 });
            (function(id){ hit.addListener('click', function(){ if (savedTappable && !appendMode) post('saved', id); }); })(s.id);
            savedLines.push(hit);
          }
        });
      }
      styleSaved();

      // Chiziq tahrirlovchisi (sariq; cho'qqilari suriladi, bosilsa o'chadi).
      if (state.edit){
        appendMode = !!state.edit.append;
        if (!editLine){
          editCasing = new google.maps.Polyline({ map: map, clickable: false, zIndex: 20,
            strokeColor: '#0B1F14', strokeOpacity: 0.6, strokeWeight: 12 });
          editLine = new google.maps.Polyline({ map: map, editable: true, zIndex: 21,
            strokeColor: '#FFD400', strokeOpacity: 1, strokeWeight: 6 });
          editLine.addListener('click', function(e){
            if (e && e.vertex != null && editLine.getPath().getLength() > 2) editLine.getPath().removeAt(e.vertex);
          });
          lastEditJson = null;
        }
        editCasing.setOptions({ strokeWeight: w(6) + 6 });
        editLine.setOptions({ strokeWeight: w(6) });
        var want = JSON.stringify(state.edit.path || []);
        if (want !== lastEditJson){ setEditPath(state.edit.path || []); lastEditJson = want; }
        map.setOptions({ draggableCursor: appendMode ? 'crosshair' : null });
      } else if (editLine){
        editListeners.forEach(function(l){ google.maps.event.removeListener(l); }); editListeners = [];
        editLine.setMap(null); editCasing.setMap(null); editLine = null; editCasing = null;
        lastEditJson = null; appendMode = false;
        map.setOptions({ draggableCursor: null });
      }
      // live track — oq hoshiyali qizil: yozilayotgan chiziq saqlanganlardan ustun turadi.
      var live = clean(state.live || []);
      if (live.length > 1){
        if (!liveCasing){
          liveCasing = new google.maps.Polyline({ map: map, strokeColor: '#FFFFFF', strokeOpacity: 0.95, strokeWeight: 12, zIndex: 9 });
        }
        if (!liveLine){
          liveLine = new google.maps.Polyline({ map: map, strokeColor: '#FF3B2F', strokeOpacity: 1, strokeWeight: 7, zIndex: 10 });
        }
        liveCasing.setOptions({ strokeWeight: w(7) + 5 });
        liveLine.setOptions({ strokeWeight: w(7) });
        liveCasing.setPath(live);
        liveLine.setPath(live);
      } else {
        if (liveCasing){ liveCasing.setPath([]); }
        if (liveLine){ liveLine.setPath([]); }
      }
      // live head marker
      if (live.length > 0){
        var head = live[live.length - 1];
        if (!liveHead){
          liveHead = new google.maps.Marker({ map: map, zIndex: 13, icon: {
            path: google.maps.SymbolPath.CIRCLE, scale: 9,
            fillColor: '#FF3B2F', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3
          }});
        }
        liveHead.setPosition(head);
        if (state.follow){
          // Yozish: ko'cha kengligida yaqinlashadi; chizuvchi pastki panel ostida qolmasin.
          lastFitRun = null; // kutilayotgan qayta moslash yaqinlashuvni bekor qilmasin
          if (!map.__fol){ map.__fol = true; if (map.getZoom() < 17.5) map.setZoom(17.5); }
          var pad = state.fitPad, off = pad ? (pad.bottom - pad.top) / 2 : 0;
          map.panTo({ lat: head.lat - off * 156543 * Math.cos(head.lat * Math.PI / 180) / Math.pow(2, map.getZoom()) / 111320, lng: head.lng });
        }
      } else if (liveHead){ liveHead.setMap(null); liveHead = null; }
      if (!state.follow) map.__fol = false;

      // session streets — diff by id (no flicker on the 10 s poll).
      tappable = !!state.tappable;
      var seen = {};
      (state.streets || []).forEach(function(st){
        var path = clean(st.path);
        if (path.length < 2) return;
        seen[st.id] = true;
        // Qolgan — oq, bajarilgan — yashil; keyingisi — sariq, qolib ketgani — to'q sariq;
        // hammasi to'q hoshiyada (surat ustida ajralsin).
        var mark = st.done ? null : st.mark;
        var color = st.done ? '#22E584' : mark === 'next' ? '#FFD400' : mark === 'skipped' ? '#FF7A1A' : '#FFFFFF';
        var casing = st.done ? '#053B21' : mark ? '#2B1A00' : '#14241C';
        var e = streetMap[st.id];
        if (!e){
          e = {
            casing: new google.maps.Polyline({ map: map, path: path, clickable: false, zIndex: 3,
              strokeColor: casing, strokeOpacity: 0.9, strokeWeight: 9 }),
            line: new google.maps.Polyline({ map: map, path: path, clickable: false, zIndex: 4,
              strokeColor: color, strokeOpacity: 1, strokeWeight: 7 }),
            hit: new google.maps.Polyline({ map: map, path: path, clickable: true, zIndex: 8,
              strokeColor: '#000000', strokeOpacity: 0.01, strokeWeight: 30 })
          };
          (function(id){ e.hit.addListener('click', function(){ if (tappable) post('street', id); }); })(st.id);
          streetMap[st.id] = e;
        } else {
          e.casing.setPath(path); e.line.setPath(path); e.hit.setPath(path);
        }
        e.casing.setOptions({ strokeColor: casing, strokeWeight: st.done || mark ? 11 : 8, zIndex: mark ? 6 : 3 });
        e.line.setOptions({ strokeColor: color, strokeWeight: st.done || mark ? 7 : 4.5, zIndex: mark ? 7 : 4 });
      });
      Object.keys(streetMap).forEach(function(id){
        if (seen[id]) return;
        var e = streetMap[id];
        e.casing.setMap(null); e.line.setMap(null); e.hit.setMap(null);
        delete streetMap[id];
      });

      // landfill zone (amber)
      zoneShapes.forEach(function(z){ z.setMap(null); }); zoneShapes = [];
      if (state.zone && ok(state.zone.center)){
        var zring = clean(state.zone.boundary || []);
        if (zring.length >= 3){
          zoneShapes.push(new google.maps.Polygon({ paths: zring, map: map, clickable: false, zIndex: 2,
            strokeColor: '${fixed.warn}', strokeOpacity: 1, strokeWeight: 3, fillColor: '${fixed.warn}', fillOpacity: 0.16 }));
        } else {
          zoneShapes.push(new google.maps.Circle({ center: state.zone.center, radius: state.zone.radiusM || 150,
            map: map, clickable: false, zIndex: 2,
            strokeColor: '${fixed.warn}', strokeOpacity: 1, strokeWeight: 3, fillColor: '${fixed.warn}', fillOpacity: 0.16 }));
        }
      }

      // route (dashed, estimated straight line)
      if (state.road && state.road.request.engine === 'google' && roadAsked !== state.road.request.id) askRoad(state.road.request);
      if (!state.road){ roadAsked = null; roads = []; roadsId = null; }
      drawRoad(state.road);
      // Haqiqiy yo'l chizilgan bo'lsa to'g'ri punktir chiziq kerak emas.
      var rpath = roads.length ? [] : clean(state.route || []);
      if (rpath.length >= 2){
        if (!routeLine){
          routeLine = new google.maps.Polyline({ map: map, clickable: false, zIndex: 5, strokeOpacity: 0,
            icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 5, scale: 3 },
                      offset: '0', repeat: '16px' }] });
        }
        routeLine.setPath(rpath);
      } else if (routeLine){ routeLine.setMap(null); routeLine = null; }

      // target pin
      if (state.target && ok(state.target)){
        var tcolor = state.target.tone === 'amber' ? '${fixed.warn}' : '${fixed.brand}';
        var ticon = { path: 'M 0,0 C -2,-14 -11,-17 -11,-27 A 11,11 0 1,1 11,-27 C 11,-17 2,-14 0,0 z',
          fillColor: tcolor, fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2.5, scale: 1.25,
          anchor: new google.maps.Point(0, 0) };
        if (!targetMarker){ targetMarker = new google.maps.Marker({ map: map, zIndex: 11, clickable: false, icon: ticon }); }
        else { targetMarker.setIcon(ticon); }
        targetMarker.setPosition({ lat: state.target.lat, lng: state.target.lng });
      } else if (targetMarker){ targetMarker.setMap(null); targetMarker = null; }

      // vehicle (yuk mashinasi) — jonli GPS. Kattaroq sky belgi, oq halqa.
      if (ok(state.vehicle)){
        var vcolor = state.vehicleTone === 'brand' ? '${fixed.brand}' : state.vehicleTone === 'amber' ? '${fixed.warn}' : '${fixed.sky}';
        var vicon = { path: google.maps.SymbolPath.CIRCLE, scale: state.vehicleTone === 'sky' ? 9 : 10,
          fillColor: vcolor, fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3.5 };
        if (!vehicleMarker){
          vehicleMarker = new google.maps.Marker({ map: map, zIndex: 12, title: 'Mashina', clickable: false, icon: vicon });
        } else if (vehicleMarker.__c !== vcolor){ vehicleMarker.setIcon(vicon); }
        vehicleMarker.__c = vcolor;
        vehicleMarker.setPosition(state.vehicle);
        if (state.follow) map.panTo(state.vehicle);
      } else if (vehicleMarker){ vehicleMarker.setMap(null); vehicleMarker = null; }

      // me (haydovchi telefoni) — klassik moviy nuqta.
      if (ok(state.me)){
        if (!meMarker){
          meMarker = new google.maps.Marker({ map: map, zIndex: 10, title: 'Siz', icon: {
            path: google.maps.SymbolPath.CIRCLE, scale: 6,
            fillColor: '#2A7FFF', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3
          }});
        }
        var heading = state.navigate ? Math.round(state.navigate.bearing / 5) * 5 : null;
        if (meMarker.__h !== heading){
          meMarker.__h = heading;
          meMarker.setIcon(heading == null
            ? { path: google.maps.SymbolPath.CIRCLE, scale: 6, fillColor: '#2A7FFF', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3 }
            : { path: 'M 0,-14 L 10,11 L 0,6 L -10,11 z', scale: 1.15, rotation: heading, fillColor: '#2A7FFF', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2.5 });
        }
        meMarker.setPosition(state.me);
        if (state.navigate){
          if (!map.__nav){ map.__nav = true; if (map.getZoom() < 16) map.setZoom(17); }
          map.panTo(state.me);
        }
      } else if (meMarker){ meMarker.setMap(null); meMarker = null; }

      if (!state.navigate) map.__nav = false;

      // first paint (and whenever fitKey changes): fit to whatever we have
      if (!state.follow && (first || state.fitKey !== lastFit)){
        first = false;
        lastFit = state.fitKey;
        lastFitRun = null;
        var fit = function(bounds, max){
          var run = lastFitRun = function(){ map.fitBounds(bounds, state.fitPad || 48); if (map.getZoom() > max) map.setZoom(max); };
          run();
          // Telefonda ustma-ust kelgan ikki moslash bir-birini yarim yo'lda to'xtatadi va
          // mahallaning bir cheti ekrandan chiqib qoladi: xarita tinchigach bir marta takrorlaymiz.
          google.maps.event.addListenerOnce(map, 'idle', function(){ if (lastFitRun === run) run(); });
        };
        var b = new google.maps.LatLngBounds();
        var any = false;
        // focus — faqat tanlangan ko'cha / tahrirlanayotgan chiziqqa yaqinlashish.
        if (state.focus && state.focus.length){
          state.focus.forEach(function(c){ var p = { lat: c[1], lng: c[0] }; if (ok(p)){ b.extend(p); any = true; } });
          if (any) fit(b, 19);
          return;
        }
        (state.boundary || []).forEach(function(ring){ clean(ring).forEach(function(p){ b.extend(p); any = true; }); });
        (state.saved || []).forEach(function(s){ clean(s.path).forEach(function(p){ b.extend(p); any = true; }); });
        (state.streets || []).forEach(function(s){ clean(s.path).forEach(function(p){ b.extend(p); any = true; }); });
        live.forEach(function(p){ b.extend(p); any = true; });
        if (ok(state.vehicle)){ b.extend(state.vehicle); any = true; }
        if (ok(state.me)){ b.extend(state.me); any = true; }
        if (state.target && ok(state.target)){ b.extend({ lat: state.target.lat, lng: state.target.lng }); any = true; }
        if (state.zone && ok(state.zone.center)){
          b.extend(state.zone.center); any = true;
          clean(state.zone.boundary || []).forEach(function(p){ b.extend(p); });
        }
        if (state.road && roads.length){ (roads[state.road.selected] || roads[0]).path.forEach(function(p){ b.extend(p); any = true; }); }
        if (state.navigate){ /* yurish rejimi: xarita haydovchi ortida */ }
        else if (any) fit(b, 18);
        else if (ok(state.center)){ map.setCenter(state.center); map.setZoom(16); }
      }
    };

    var s = document.createElement('script');
    s.src = 'https://maps.googleapis.com/maps/api/js?key=${MAPS_KEY}&callback=initMap&loading=async';
    s.async = true; s.onerror = function(){ gmErr('net'); };
    document.head.appendChild(s);
  </script>
</body>
</html>`;
}

/**
 * Xarita sahifasi o'z joyidan ketmasin: Google logotipi / "Shartlar" / "Xato
 * haqida xabar" havolalari WebView ichida ochilsa xarita yo'qoladi va orqaga
 * qaytish yo'q. Asosiy ramkadagi begona manzil tashqi brauzerda ochiladi;
 * iframe va resurslar (plitkalar, skriptlar) cheklanmaydi.
 */
function allowMapNavigation(req: { url: string; isTopFrame?: boolean }): boolean {
  const url = req.url || '';
  if (req.isTopFrame === false) return true;
  if (url === 'about:blank' || url.startsWith('data:')) return true;
  if (url === MAPS_REFERRER || url.startsWith(`${MAPS_REFERRER.replace(/\/$/, '')}/`)) return true;
  if (/^https:\/\//i.test(url)) void Linking.openURL(url).catch(() => {});
  return false;
}

export function MapCanvas({
  center,
  live,
  saved,
  boundary,
  follow,
  vehicle,
  me,
  streets,
  onStreetPress,
  target,
  route,
  road,
  onRoutes,
  onRouteSelect,
  navigate,
  onUserPan,
  zone,
  vehicleTone,
  fitKey,
  fitPadding,
  zoomControl,
  onSavedPress,
  selectedId,
  edit,
  onEditChange,
  focus,
  lineScale,
  boundaryScale,
  spotlight,
}: Props) {
  useAppearance();
  const webRef = useRef<WebViewHandle | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  /** null — hammasi joyida; 'net' — internet/yuklanmadi; 'auth' — kalit rad etildi. */
  const [failed, setFailed] = useState<null | 'net' | 'auth'>(null);
  /** Har qayta yuklashda yangilanadi — yuklash taymeri qaytadan boshlanadi. */
  const [attempt, setAttempt] = useState(0);
  /** Web: iframe qayta yuklash uchun kalit. */
  const [frameKey, setFrameKey] = useState(0);

  // Build the HTML exactly ONCE. If it rebuilt when `center` changes (the mahalla
  // detail loads async), the WebView would remount but `ready` would stay stale,
  // so the first apply never fires and the geozone only appears on the 2nd entry.
  // The final view is set by fitBounds() on first paint, so the initial center is
  // just a placeholder — no need to rebuild.
  const [html] = useState(() => buildHtml(center));

  const state = useMemo(
    () => ({
      live: live.map((p) => ({ lat: p.latitude, lng: p.longitude })),
      saved: saved.map((s) => ({
        id: s.id,
        selected: !!selectedId && s.id === selectedId,
        color: (STREET_COLOR[s.status] ?? STREET_COLOR.submitted).core,
        casing: (STREET_COLOR[s.status] ?? STREET_COLOR.submitted).casing,
        path: streetToPath(s).map((p) => ({ lat: p.latitude, lng: p.longitude })),
      })),
      boundary: (boundary ?? []).map((ring) =>
        ring.map(([lng, lat]) => ({ lat, lng })),
      ),
      center: { lat: center.latitude, lng: center.longitude },
      follow: !!follow,
      vehicle: vehicle ? { lat: vehicle.latitude, lng: vehicle.longitude } : null,
      me: me ? { lat: me.latitude, lng: me.longitude } : null,
      streets: (streets ?? []).map((st) => ({ id: st.id, done: st.done, mark: st.mark ?? null, path: toMapPoints(smoothStreet(st.path)) })),
      tappable: !!onStreetPress,
      target: target ?? null,
      route: route ?? null,
      road: road ? { ...road, given: null } : null,
      navigate: navigate ?? null,
      zone: zone ? { ...zone, boundary: toMapPoints(zone.boundary) } : null,
      vehicleTone: vehicleTone ?? 'sky',
      fitKey: fitKey ?? '',
      fitPad: fitPadding ?? null,
      zoomControl: zoomControl !== false,
      savedTappable: !!onSavedPress,
      edit: edit ?? null,
      focus: focus ?? null,
      lineScale: lineScale ?? 1,
      boundaryScale: boundaryScale ?? 1,
      spotlight: !!spotlight,
    }),
    [
      live,
      saved,
      boundary,
      follow,
      center.latitude,
      center.longitude,
      vehicle,
      me,
      streets,
      onStreetPress,
      target,
      route,
      road,
      navigate,
      zone,
      vehicleTone,
      fitKey,
      fitPadding,
      zoomControl,
      onSavedPress,
      selectedId,
      edit,
      focus,
      lineScale,
      boundaryScale,
      spotlight,
    ],
  );

  // Ko'cha bosilishi — eng so'nggi callback (WebView xabari eskirgan closure
  // ushlamasligi uchun ref orqali).
  const pressRef = useRef(onStreetPress);
  const savedPressRef = useRef(onSavedPress);
  const editRef = useRef(onEditChange);
  const roadRef = useRef({ onRoutes, onRouteSelect, onUserPan });
  useEffect(() => {
    roadRef.current = { onRoutes, onRouteSelect, onUserPan };
  }, [onRoutes, onRouteSelect, onUserPan]);
  useEffect(() => {
    pressRef.current = onStreetPress;
    savedPressRef.current = onSavedPress;
    editRef.current = onEditChange;
  }, [onStreetPress, onSavedPress, onEditChange]);

  // So'nggi holat ref'da — sahifa qayta yuklansa (WebView jarayoni o'ldirilsa)
  // yangi "ready" kelganda darhol qayta yuboriladi; aks holda `ready` allaqachon
  // true bo'lgani uchun effekt ishlamay, xarita bo'sh qolardi.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const applyState = useCallback((next: typeof state) => {
    if (Platform.OS === 'web') {
      const win = frameRef.current?.contentWindow as (Window & { __apply?: (s: unknown) => void }) | null | undefined;
      win?.__apply?.(JSON.parse(JSON.stringify(next)));
      return;
    }
    webRef.current?.injectJavaScript(`window.__apply(${JSON.stringify(next)}); true;`);
  }, []);

  // Server yo'llari holatdan OLDIN uzatiladi — xarita ularga ham moslanadi.
  const given = road?.given ?? null;
  useEffect(() => {
    if (!ready || !given) return;
    const list = JSON.stringify(given.routes.map((r) => ({ path: r.path })));
    if (Platform.OS === 'web') {
      const win = frameRef.current?.contentWindow as (Window & { __roads?: (id: string, r: unknown) => void }) | null | undefined;
      win?.__roads?.(given.id, JSON.parse(list));
      return;
    }
    webRef.current?.injectJavaScript(`window.__roads(${JSON.stringify(given.id)}, ${list}); true;`);
  }, [ready, given]);

  // Push state into the page whenever it changes (and once the map is ready).
  useEffect(() => {
    if (!ready) return;
    applyState(state);
  }, [ready, state, applyState]);

  /** WebView jarayoni tizim tomonidan o'chirildi (fondan qaytish) — qayta yuklaymiz. */
  const reloadMap = () => {
    setReady(false);
    setFailed(null);
    setAttempt((n) => n + 1);
    if (Platform.OS === 'web') setFrameKey((k) => k + 1);
    else (webRef.current as unknown as { reload?: () => void } | null)?.reload?.();
  };

  // Google skripti hech javob bermasa (sekin/uzilgan internet) spinner abadiy aylanmasin.
  useEffect(() => {
    if (ready || failed || !MAPS_KEY) return undefined;
    const id = setTimeout(() => setFailed('net'), MAP_LOAD_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [ready, failed, attempt]);

  /** Xarita yuklanmadi — sabab va bitta "Qayta urinish" tugmasi. */
  const failedView = failed ? (
    <View accessibilityRole="alert" className="absolute inset-0 items-center justify-center bg-canvas px-8">
      <Ionicons name="cloud-offline-outline" size={44} color={drv.ink2} />
      <Text className="mt-3 text-center font-m800 text-[19px]" style={{ color: drv.ink }}>
        {t.mapFailedTitle}
      </Text>
      <Text className="mt-1.5 text-center font-m600 text-[14px] leading-[20px]" style={{ color: drv.ink2 }}>
        {failed === 'auth' ? t.mapNotSetUp : t.mapFailedText}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.retry}
        onPress={reloadMap}
        className="mt-5 min-h-[58px] flex-row items-center justify-center rounded-dmd px-7 active:opacity-90"
        style={{ backgroundColor: drv.brand }}
      >
        <Ionicons name="refresh" size={22} color="#FFFFFF" />
        <Text className="ml-2.5 font-m800 text-[16px] text-white">{t.retry}</Text>
      </Pressable>
    </View>
  ) : null;

  const onMessage = (e: WebViewMessageEvent) => handleBridge(e.nativeEvent.data);

  // Web: xarita iframe ichida — xabarlar window 'message' orqali keladi
  // (faqat o'z iframe'imizdan).
  const handleRef = useRef<(raw: string) => void>(() => {});
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const listener = (e: MessageEvent) => {
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      const d = e.data as { __tozaMap?: boolean; payload?: unknown } | null;
      if (d && d.__tozaMap && typeof d.payload === 'string') handleRef.current(d.payload);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  function handleBridge(raw: string) {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'ready') {
        setReady(true);
        setFailed(null);
        applyState(stateRef.current);
      }
      if (msg.type === 'error') setFailed(msg.data === 'auth' ? 'auth' : 'net');
      if (msg.type === 'street' && typeof msg.data === 'string') pressRef.current?.(msg.data);
      if (msg.type === 'saved' && typeof msg.data === 'string') savedPressRef.current?.(msg.data);
      if (msg.type === 'routes' && typeof msg.data?.id === 'string') {
        roadRef.current.onRoutes?.(msg.data.id, msg.data.routes, typeof msg.data.error === 'string' ? msg.data.error : null);
      }
      if (msg.type === 'route' && Number.isInteger(msg.data) && msg.data >= 0 && msg.data < 3) roadRef.current.onRouteSelect?.(msg.data);
      if (msg.type === 'pan') roadRef.current.onUserPan?.();
      if (msg.type === 'edit') {
        const path = parseEditPath(msg.data);
        if (path) editRef.current?.(path);
      }
    } catch {
      /* ignore malformed bridge messages */
    }
  }
  useEffect(() => {
    handleRef.current = handleBridge;
  });

  if (!MAPS_KEY) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas px-8">
        {/* Sozlash xatosi (EXPO_PUBLIC_GOOGLE_MAPS_API_KEY yo'q) — haydovchiga oddiy tilda. */}
        <Text className="text-center font-m700 text-[16px]" style={{ color: drv.ink }}>
          {t.mapFailedTitle}
        </Text>
        <Text className="mt-1.5 text-center font-m600 text-[14px] leading-[20px]" style={{ color: drv.ink2 }}>
          {t.mapNotSetUp}
        </Text>
      </View>
    );
  }

  if (Platform.OS === 'web') {
    // Web (brauzer): o'sha HTML sahifa iframe ichida, ko'prik — postMessage.
    return (
      <View className="flex-1 bg-canvas">
        {React.createElement('iframe', {
          key: frameKey,
          ref: frameRef,
          srcDoc: html,
          title: 'map',
          style: { border: 0, width: '100%', height: '100%', flex: 1 },
        })}
        {!ready && !failed && (
          <View className="absolute inset-0 items-center justify-center bg-canvas" pointerEvents="none">
            <ActivityIndicator color={colors.primary} />
            <Text className="mt-2 font-m600 text-[14px] text-muted">{t.mapLoading}</Text>
          </View>
        )}
        {failedView}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-canvas">
      <MapWebView
        ref={webRef}
        originWhitelist={['https://*', 'about:*']}
        source={{ html, baseUrl: MAPS_REFERRER }}
        onShouldStartLoadWithRequest={allowMapNavigation}
        onMessage={onMessage}
        onContentProcessDidTerminate={reloadMap}
        onRenderProcessGone={reloadMap}
        javaScriptEnabled
        domStorageEnabled
        geolocationEnabled
        allowsInlineMediaPlayback
        androidLayerType="hardware"
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: colors.canvas }}
      />
      {!ready && !failed && (
        <View className="absolute inset-0 items-center justify-center bg-canvas">
          <ActivityIndicator color={colors.primary} />
          <Text className="mt-2 font-m600 text-[14px] text-muted">{t.mapLoading}</Text>
        </View>
      )}
      {failedView}
    </View>
  );
}

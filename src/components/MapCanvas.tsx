import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { LatLng, LngLat, ServiceStreet } from '@/api/mapping';
import { colors, drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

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
}

/** Ko'cha holati rangi: tasdiqlangan — yashil, rad — qizil, qoralama — kulrang,
 *  ko'rib chiqilmoqda — sariq. */
const STREET_COLOR: Record<string, string> = {
  approved: colors.primary,
  rejected: colors.record,
  draft: '#9AA7A0',
  submitted: colors.amber,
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

function streetToPath(s: ServiceStreet): LatLng[] {
  return (s.coordinates ?? []).map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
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
    html, body, #map { height: 100%; margin: 0; padding: 0; background: ${colors.canvas}; }
    #err { position:absolute; inset:0; display:none; align-items:center; justify-content:center;
           font: 15px/1.4 -apple-system, Roboto, sans-serif; color:${colors.body};
           text-align:center; padding:24px; background:${colors.canvas}; }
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
    function gmErr(){ document.getElementById('err').style.display = 'flex'; post('error', 'gm_auth'); }
    window.gm_authFailure = gmErr;

    function initMap(){
      if (!window.google || !google.maps){ gmErr(); return; }
      map = new google.maps.Map(document.getElementById('map'), {
        center: CENTER, zoom: 17, mapTypeId: 'hybrid', tilt: 0,
        disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: false,
        zoomControl: true, keyboardShortcuts: false
      });
      // Qo'lda chizish: xaritani bosish chiziq oxiriga nuqta qo'shadi.
      map.addListener('click', function(e){ if (editLine && appendMode && e.latLng) editLine.getPath().push(e.latLng); });
      post('ready', null);
    }

    function clearSaved(){ savedLines.forEach(function(l){ l.setMap(null); }); savedLines = []; }
    function clearZones(){ zonePolys.forEach(function(p){ p.setMap(null); }); zonePolys = []; }

    // Applies the whole render state pushed from React Native.
    window.__apply = function(state){
      if (!map) return;
      if (map.__zc !== (state.zoomControl !== false)){ map.__zc = state.zoomControl !== false; map.setOptions({ zoomControl: map.__zc }); }
      // mahalla boundary (geozona) — high-visibility on satellite: a dark casing
      // under a bright cyan outline reads clearly over green/urban imagery, and
      // stays distinct from the street colours (green/amber/red).
      clearZones();
      var bk = state.boundaryScale > 0 ? state.boundaryScale : 1;
      var bw = Math.max(1, Math.round(3 * bk));
      (state.boundary || []).forEach(function(rawRing){
        var ring = clean(rawRing);
        if (ring.length < 3) return;
        // dark casing (contrast halo)
        zonePolys.push(new google.maps.Polygon({
          paths: ring, map: map, clickable: false, zIndex: 1,
          strokeColor: '#04121C', strokeOpacity: 0.5, strokeWeight: bw + 4,
          fillOpacity: 0
        }));
        // bright cyan boundary + faint tint
        zonePolys.push(new google.maps.Polygon({
          paths: ring, map: map, clickable: false, zIndex: 2,
          strokeColor: '#22E0F5', strokeOpacity: 1, strokeWeight: bw,
          fillColor: '#22E0F5', fillOpacity: 0.07
        }));
      });
      // Mapper chiziqlari qalinligi (foydalanuvchi tanlaydi): w(asosiy px).
      var k = state.lineScale > 0 ? state.lineScale : 1;
      function w(n){ return Math.max(1, Math.round(n * k)); }
      // saved streets
      clearSaved();
      savedTappable = !!state.savedTappable;
      (state.saved || []).forEach(function(s){
        var path = clean(s.path);
        if (path.length < 2) return;
        if (s.selected){
          savedLines.push(new google.maps.Polyline({ path: path, map: map, clickable: false, zIndex: 6,
            strokeColor: '#FFFFFF', strokeOpacity: 0.95, strokeWeight: w(8) + 5 }));
        }
        savedLines.push(new google.maps.Polyline({
          path: path, map: map, strokeColor: s.color, strokeOpacity: 1, clickable: false,
          strokeWeight: w(s.selected ? 8 : 5), zIndex: s.selected ? 7 : 3
        }));
        if (savedTappable && s.id){
          // Keng, deyarli shaffof bosish zonasi — ingichka chiziqni barmoq bilan topish oson.
          var hit = new google.maps.Polyline({ path: path, map: map, clickable: true, zIndex: 8,
            strokeColor: '#000000', strokeOpacity: 0.01, strokeWeight: 30 });
          (function(id){ hit.addListener('click', function(){ if (savedTappable && !appendMode) post('saved', id); }); })(s.id);
          savedLines.push(hit);
        }
      });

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
      // live track — a wide translucent casing under a solid line reads clearly
      // over satellite imagery (a subtle "glow").
      var live = clean(state.live || []);
      if (live.length > 1){
        if (!liveCasing){
          liveCasing = new google.maps.Polyline({ map: map, strokeColor: '${colors.record}', strokeOpacity: 0.28, strokeWeight: 16, zIndex: 5 });
        }
        if (!liveLine){
          liveLine = new google.maps.Polyline({ map: map, strokeColor: '${colors.record}', strokeOpacity: 1, strokeWeight: 6, zIndex: 6 });
        }
        liveCasing.setOptions({ strokeWeight: w(6) + 10 });
        liveLine.setOptions({ strokeWeight: w(6) });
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
          liveHead = new google.maps.Marker({ map: map, icon: {
            path: google.maps.SymbolPath.CIRCLE, scale: 7,
            fillColor: '${colors.record}', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3
          }});
        }
        liveHead.setPosition(head);
        if (state.follow) map.panTo(head);
      } else if (liveHead){ liveHead.setMap(null); liveHead = null; }

      // session streets — diff by id (no flicker on the 10 s poll).
      tappable = !!state.tappable;
      var seen = {};
      (state.streets || []).forEach(function(st){
        var path = clean(st.path);
        if (path.length < 2) return;
        seen[st.id] = true;
        // Qolgan ko'cha to'q kulrang: och yashil "bajarildi"dan bir qarashda ajraladi.
        var color = st.done ? '${drv.accent}' : '#5F6E66';
        var e = streetMap[st.id];
        if (!e){
          e = {
            casing: new google.maps.Polyline({ map: map, path: path, clickable: false, zIndex: 3,
              strokeColor: '#0B1F14', strokeOpacity: 0.55, strokeWeight: 11 }),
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
        e.line.setOptions({ strokeColor: color, strokeWeight: st.done ? 9 : 6 });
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
            strokeColor: '${drv.warn}', strokeOpacity: 1, strokeWeight: 3, fillColor: '${drv.warn}', fillOpacity: 0.16 }));
        } else {
          zoneShapes.push(new google.maps.Circle({ center: state.zone.center, radius: state.zone.radiusM || 150,
            map: map, clickable: false, zIndex: 2,
            strokeColor: '${drv.warn}', strokeOpacity: 1, strokeWeight: 3, fillColor: '${drv.warn}', fillOpacity: 0.16 }));
        }
      }

      // route (dashed, estimated straight line)
      var rpath = clean(state.route || []);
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
        var tcolor = state.target.tone === 'amber' ? '${drv.warn}' : '${drv.brand}';
        var ticon = { path: 'M 0,0 C -2,-14 -11,-17 -11,-27 A 11,11 0 1,1 11,-27 C 11,-17 2,-14 0,0 z',
          fillColor: tcolor, fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2.5, scale: 1.25,
          anchor: new google.maps.Point(0, 0) };
        if (!targetMarker){ targetMarker = new google.maps.Marker({ map: map, zIndex: 11, clickable: false, icon: ticon }); }
        else { targetMarker.setIcon(ticon); }
        targetMarker.setPosition({ lat: state.target.lat, lng: state.target.lng });
      } else if (targetMarker){ targetMarker.setMap(null); targetMarker = null; }

      // vehicle (yuk mashinasi) — jonli GPS. Kattaroq sky belgi, oq halqa.
      if (ok(state.vehicle)){
        var vcolor = state.vehicleTone === 'brand' ? '${drv.brand}' : state.vehicleTone === 'amber' ? '${drv.warn}' : '${colors.sky}';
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
        meMarker.setPosition(state.me);
      } else if (meMarker){ meMarker.setMap(null); meMarker = null; }

      // first paint (and whenever fitKey changes): fit to whatever we have
      if (first || state.fitKey !== lastFit){
        first = false;
        lastFit = state.fitKey;
        var b = new google.maps.LatLngBounds();
        var any = false;
        // focus — faqat tanlangan ko'cha / tahrirlanayotgan chiziqqa yaqinlashish.
        if (state.focus && state.focus.length){
          state.focus.forEach(function(c){ var p = { lat: c[1], lng: c[0] }; if (ok(p)){ b.extend(p); any = true; } });
          if (any){ map.fitBounds(b, state.fitPad || 48); if (map.getZoom() > 19) map.setZoom(19); }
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
        if (any){ map.fitBounds(b, state.fitPad || 48); if (map.getZoom() > 18) map.setZoom(18); }
        else if (ok(state.center)){ map.setCenter(state.center); map.setZoom(16); }
      }
    };

    var s = document.createElement('script');
    s.src = 'https://maps.googleapis.com/maps/api/js?key=${MAPS_KEY}&callback=initMap&loading=async';
    s.async = true; s.onerror = gmErr;
    document.head.appendChild(s);
  </script>
</body>
</html>`;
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
}: Props) {
  const webRef = useRef<WebViewHandle | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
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
        color: STREET_COLOR[s.status] ?? colors.amber,
        path: streetToPath(s).map((p) => ({ lat: p.latitude, lng: p.longitude })),
      })),
      boundary: (boundary ?? []).map((ring) =>
        ring.map(([lng, lat]) => ({ lat, lng })),
      ),
      center: { lat: center.latitude, lng: center.longitude },
      follow: !!follow,
      vehicle: vehicle ? { lat: vehicle.latitude, lng: vehicle.longitude } : null,
      me: me ? { lat: me.latitude, lng: me.longitude } : null,
      streets: streets ?? [],
      tappable: !!onStreetPress,
      target: target ?? null,
      route: route ?? null,
      zone: zone ?? null,
      vehicleTone: vehicleTone ?? 'sky',
      fitKey: fitKey ?? '',
      fitPad: fitPadding ?? null,
      zoomControl: zoomControl !== false,
      savedTappable: !!onSavedPress,
      edit: edit ?? null,
      focus: focus ?? null,
      lineScale: lineScale ?? 1,
      boundaryScale: boundaryScale ?? 1,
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
    ],
  );

  // Ko'cha bosilishi — eng so'nggi callback (WebView xabari eskirgan closure
  // ushlamasligi uchun ref orqali).
  const pressRef = useRef(onStreetPress);
  const savedPressRef = useRef(onSavedPress);
  const editRef = useRef(onEditChange);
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

  // Push state into the page whenever it changes (and once the map is ready).
  useEffect(() => {
    if (!ready) return;
    applyState(state);
  }, [ready, state, applyState]);

  /** WebView jarayoni tizim tomonidan o'chirildi (fondan qaytish) — qayta yuklaymiz. */
  const reloadMap = () => {
    setReady(false);
    setFailed(false);
    if (Platform.OS === 'web') setFrameKey((k) => k + 1);
    else (webRef.current as unknown as { reload?: () => void } | null)?.reload?.();
  };

  /** Xarita yuklanmadi (internet yo'q) — sabab va bitta "Qayta urinish" tugmasi. */
  const failedView = failed ? (
    <View accessibilityRole="alert" className="absolute inset-0 items-center justify-center bg-canvas px-8">
      <Ionicons name="cloud-offline-outline" size={44} color={drv.ink2} />
      <Text className="mt-3 text-center font-m800 text-[20px]" style={{ color: drv.ink }}>
        {t.mapFailedTitle}
      </Text>
      <Text className="mt-1.5 text-center font-m600 text-[15px] leading-[22px]" style={{ color: drv.ink2 }}>
        {t.mapFailedText}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.retry}
        onPress={reloadMap}
        className="mt-5 min-h-[58px] flex-row items-center justify-center rounded-dmd px-7 active:opacity-90"
        style={{ backgroundColor: drv.brand }}
      >
        <Ionicons name="refresh" size={22} color="#FFFFFF" />
        <Text className="ml-2.5 font-m800 text-[17px] text-white">{t.retry}</Text>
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
        setFailed(false);
        applyState(stateRef.current);
      }
      if (msg.type === 'error') setFailed(true);
      if (msg.type === 'street' && typeof msg.data === 'string') pressRef.current?.(msg.data);
      if (msg.type === 'saved' && typeof msg.data === 'string') savedPressRef.current?.(msg.data);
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
        <Text className="text-center font-m700 text-[17px]" style={{ color: drv.ink }}>
          {t.mapFailedTitle}
        </Text>
        <Text className="mt-1.5 text-center font-m600 text-[15px] leading-[22px]" style={{ color: drv.ink2 }}>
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
            <Text className="mt-2 font-m600 text-[15px] text-muted">{t.mapLoading}</Text>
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
        originWhitelist={['*']}
        source={{ html, baseUrl: MAPS_REFERRER }}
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
          <Text className="mt-2 font-m600 text-[15px] text-muted">{t.mapLoading}</Text>
        </View>
      )}
      {failedView}
    </View>
  );
}

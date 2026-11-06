import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { LatLng, LngLat, ServiceStreet } from '@/api/mapping';
import { colors, drv } from '@/theme/tokens';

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
    var CENTER = { lat: ${center.latitude}, lng: ${center.longitude} };
    function post(type, data){ try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, data: data })); } catch(e){} }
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
      (state.boundary || []).forEach(function(rawRing){
        var ring = clean(rawRing);
        if (ring.length < 3) return;
        // dark casing (contrast halo)
        zonePolys.push(new google.maps.Polygon({
          paths: ring, map: map, clickable: false, zIndex: 1,
          strokeColor: '#04121C', strokeOpacity: 0.5, strokeWeight: 7,
          fillOpacity: 0
        }));
        // bright cyan boundary + faint tint
        zonePolys.push(new google.maps.Polygon({
          paths: ring, map: map, clickable: false, zIndex: 2,
          strokeColor: '#22E0F5', strokeOpacity: 1, strokeWeight: 3,
          fillColor: '#22E0F5', fillOpacity: 0.07
        }));
      });
      // saved streets
      clearSaved();
      (state.saved || []).forEach(function(s){
        var path = clean(s.path);
        if (path.length < 2) return;
        savedLines.push(new google.maps.Polyline({
          path: path, map: map, strokeColor: s.color, strokeOpacity: 1, strokeWeight: 5
        }));
      });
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
        var color = st.done ? '${drv.accent}' : '#C4CDC6';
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
        e.line.setOptions({ strokeColor: color, strokeWeight: st.done ? 8 : 7 });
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
}: Props) {
  const webRef = useRef<WebViewHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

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
        color: s.status === 'approved' ? colors.primary : colors.amber,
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
    ],
  );

  // Ko'cha bosilishi — eng so'nggi callback (WebView xabari eskirgan closure
  // ushlamasligi uchun ref orqali).
  const pressRef = useRef(onStreetPress);
  useEffect(() => {
    pressRef.current = onStreetPress;
  }, [onStreetPress]);

  // Push state into the page whenever it changes (and once the map is ready).
  useEffect(() => {
    if (!ready || !webRef.current) return;
    webRef.current.injectJavaScript(
      `window.__apply(${JSON.stringify(state)}); true;`,
    );
  }, [ready, state]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg.type === 'ready') setReady(true);
      if (msg.type === 'error') setFailed(true);
      if (msg.type === 'street' && typeof msg.data === 'string') pressRef.current?.(msg.data);
    } catch {
      /* ignore malformed bridge messages */
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View className="flex-1 items-center justify-center bg-canvas">
        <Text className="text-muted px-8 text-center">
          Xarita faqat mobil qurilmada (Android/iOS) ishlaydi. Expo Go’da oching.
        </Text>
      </View>
    );
  }

  if (!MAPS_KEY) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas px-8">
        <Text className="text-center text-[13px] text-record">
          Google Maps API kaliti topilmadi. driver/.env ичида{'\n'}
          EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ni sozlang.
        </Text>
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
          <Text className="mt-2 text-[12px] text-muted">Xarita yuklanmoqda…</Text>
        </View>
      )}
    </View>
  );
}

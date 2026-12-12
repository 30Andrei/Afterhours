import type { EventSummary, MapCoordinate } from '@/lib/events'

export type NearbyEventMapItem = Pick<
  EventSummary,
  'id' | 'artist_name' | 'venue_name' | 'event_at' | 'latitude' | 'longitude'
>

const FALLBACK_COORDINATE = { latitude: 44.4268, longitude: 26.1025 }

function serializeForScript(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function createNearbyEventsMapHtml(
  center: MapCoordinate | null,
  events: NearbyEventMapItem[],
  radiusKm: number
) {
  const payload = serializeForScript({
    center,
    events,
    fallbackCenter: FALLBACK_COORDINATE,
    radiusKm,
  })

  return `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
    <style>
      html, body, #map { width: 100%; height: 100%; margin: 0; background: #101010; }
      .leaflet-container { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .leaflet-control-attribution {
        background: rgba(10, 10, 10, .82) !important;
        color: #6B7280 !important;
        font-size: 9px !important;
        padding: 3px 6px !important;
      }
      .leaflet-control-attribution a { color: #9CA3AF !important; }
      .leaflet-control-zoom {
        border: 0 !important;
        box-shadow: 0 8px 24px rgba(0, 0, 0, .35) !important;
      }
      .leaflet-control-zoom a {
        background: #141414 !important;
        color: #D4FF00 !important;
        border-color: #262629 !important;
      }
      .leaflet-control-zoom a:hover { background: #1C1C1E !important; }
      .leaflet-popup-content-wrapper {
        background: #141414;
        color: #FFFFFF;
        border: 1px solid rgba(212, 255, 0, .28);
        border-radius: 14px;
        box-shadow: 0 14px 36px rgba(0, 0, 0, .55);
      }
      .leaflet-popup-content { margin: 0; width: 210px !important; }
      .leaflet-popup-tip { background: #141414; }
      .leaflet-popup-close-button { color: #9CA3AF !important; padding: 8px !important; }
      .nearby-event-popup { padding: 15px; }
      .nearby-event-popup strong {
        display: block;
        margin-bottom: 9px;
        color: #FFFFFF;
        font-size: 15px;
        line-height: 20px;
        text-transform: uppercase;
      }
      .nearby-event-popup span {
        display: block;
        color: #9CA3AF;
        font-size: 12px;
        line-height: 17px;
      }
      .nearby-event-popup .venue { color: #D4FF00; margin-bottom: 3px; }
      .nearby-event-popup button {
        width: 100%;
        margin-top: 13px;
        padding: 9px 12px;
        border: 0;
        border-radius: 9px;
        background: #D4FF00;
        color: #0A0A0A;
        font-size: 11px;
        font-weight: 900;
        letter-spacing: .7px;
      }
      .event-marker {
        width: 40px;
        height: 40px;
        display: grid;
        place-items: center;
        border: 3px solid #0A0A0A;
        border-radius: 50% 50% 50% 8px;
        background: #D4FF00;
        box-shadow: 0 7px 18px rgba(212, 255, 0, .28);
        transform: rotate(-45deg);
      }
      .event-marker::after {
        content: "";
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #0A0A0A;
      }
      .user-location {
        width: 18px;
        height: 18px;
        border: 3px solid #FFFFFF;
        border-radius: 50%;
        background: #D4FF00;
        box-shadow: 0 0 0 8px rgba(212, 255, 0, .16), 0 0 22px rgba(212, 255, 0, .7);
      }
      .user-location-label {
        background: #141414;
        color: #D4FF00;
        border: 1px solid rgba(212, 255, 0, .3);
        border-radius: 8px;
        box-shadow: 0 8px 20px rgba(0, 0, 0, .35);
        font-size: 10px;
        font-weight: 900;
        letter-spacing: .8px;
        padding: 5px 8px;
      }
      .user-location-label::before { border-top-color: #141414 !important; }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
      const payload = ${payload};
      const initial = payload.center || payload.fallbackCenter;
      const map = L.map('map').setView([initial.latitude, initial.longitude], 12);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_5otg_1_a047686d825d569c19facb55', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
      }).addTo(map);

      const postEvent = id => {
        const message = JSON.stringify({ type: 'nearby-event', id });
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
        else window.parent.postMessage(message, '*');
      };

      const bounds = [];
      if (payload.center) {
        const center = [payload.center.latitude, payload.center.longitude];
        bounds.push(center);
        const userIcon = L.divIcon({
          className: '',
          html: '<div class="user-location"></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        });
        L.marker(center, { icon: userIcon, zIndexOffset: 1000 })
          .addTo(map)
          .bindTooltip('YOU ARE HERE', {
            permanent: true,
            direction: 'top',
            offset: [0, -15],
            className: 'user-location-label'
          });
        L.circle(center, {
          radius: payload.radiusKm * 1000,
          color: '#D4FF00',
          weight: 1,
          opacity: 0.45,
          fillOpacity: 0.03
        }).addTo(map);
      }

      payload.events.forEach(event => {
        const coordinate = [event.latitude, event.longitude];
        bounds.push(coordinate);
        const eventIcon = L.divIcon({
          className: '',
          html: '<div class="event-marker"></div>',
          iconSize: [40, 40],
          iconAnchor: [20, 38],
          popupAnchor: [0, -36]
        });
        const marker = L.marker(coordinate, { icon: eventIcon }).addTo(map);
        const popup = document.createElement('div');
        popup.className = 'nearby-event-popup';
        const title = document.createElement('strong');
        title.textContent = event.artist_name;
        const venue = document.createElement('span');
        venue.className = 'venue';
        venue.textContent = event.venue_name;
        const date = document.createElement('span');
        date.textContent = new Date(event.event_at).toLocaleString();
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'GET TICKETS';
        button.addEventListener('click', () => postEvent(event.id));
        popup.append(title, venue, date, button);
        marker.bindPopup(popup);
      });

      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 });
      }
    </script>
  </body>
</html>`
}

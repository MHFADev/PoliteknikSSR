"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Circle, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type Location = {
  latitude: number;
  longitude: number;
  radius_meters: number;
};

export type MapFocus = { latitude: number; longitude: number; zoom: number; key: number };

const markerIcon = L.divIcon({
  className: "",
  html: '<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg"><path d="M17 43C17 43 3 28.6 3 17a14 14 0 1 1 28 0C31 28.6 17 43 17 43Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.5"/><circle cx="17" cy="17" r="6" fill="#ffffff"/></svg>',
  iconSize: [34, 44],
  iconAnchor: [17, 44],
});

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function FocusHandler({ focus }: { focus: MapFocus | null }) {
  const map = useMapEvents({});
  const lastKey = useRef(0);
  useEffect(() => {
    if (!focus || focus.key === lastKey.current) return;
    lastKey.current = focus.key;
    map.flyTo([focus.latitude, focus.longitude], Math.max(map.getZoom(), focus.zoom), {
      duration: 0.8,
    });
  }, [focus, map]);
  return null;
}

export function MapPickerInner({
  value,
  onChange,
  focus,
  accuracy,
}: {
  value: Location;
  onChange: (loc: Location) => void;
  focus?: MapFocus | null;
  accuracy?: number | null;
}) {
  const mapRef = useRef<L.Map | null>(null);
  const [layer, setLayer] = useState<"peta" | "satelit">("peta");

  useEffect(() => {
    return () => {
      mapRef.current?.remove();
    };
  }, []);

  return (
    <div
      data-testid="location-map"
      style={{
        height: 340,
        width: "100%",
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid #d1d5db",
        position: "relative",
        zIndex: 0,
      }}
    >
      <MapContainer
        center={[value.latitude, value.longitude]}
        zoom={16}
        zoomControl
        scrollWheelZoom
        style={{ height: "100%", width: "100%" }}
        ref={mapRef}
      >
        {layer === "peta" ? (
          <TileLayer
            key="peta"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
            subdomains="abcd"
            maxZoom={20}
          />
        ) : (
          <TileLayer
            key="satelit"
            attribution="Esri, Maxar, Earthstar Geographics"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
        )}
        {accuracy != null && accuracy > 0 && (
          <Circle
            center={[value.latitude, value.longitude]}
            radius={accuracy}
            pathOptions={{
              color: "#60a5fa",
              weight: 1,
              dashArray: "4 4",
              fillColor: "#60a5fa",
              fillOpacity: 0.08,
            }}
          />
        )}
        <Circle
          center={[value.latitude, value.longitude]}
          radius={value.radius_meters}
          pathOptions={{ color: "#1d4ed8", weight: 2, fillColor: "#3b82f6", fillOpacity: 0.15 }}
        />
        <Marker
          position={[value.latitude, value.longitude]}
          icon={markerIcon}
          draggable
          autoPan
          eventHandlers={{
            dragend: (e) => {
              const pos = (e.target as L.Marker).getLatLng();
              onChange({ ...value, latitude: pos.lat, longitude: pos.lng });
            },
          }}
        />
        <ClickHandler
          onPick={(lat, lng) => onChange({ ...value, latitude: lat, longitude: lng })}
        />
        <FocusHandler focus={focus ?? null} />
      </MapContainer>
      <div style={{ position: "absolute", top: 10, right: 10, zIndex: 1000, display: "flex", gap: 4 }}>
        {(["peta", "satelit"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setLayer(kind)}
            aria-pressed={layer === kind}
            style={{
              minHeight: 44, padding: "0 14px", borderRadius: 999, cursor: "pointer",
              border: "1px solid #bfdbfe", fontSize: 13, fontWeight: 600,
              background: layer === kind ? "#2563eb" : "#ffffff",
              color: layer === kind ? "#ffffff" : "#1d4ed8",
            }}
          >
            {kind === "peta" ? "Peta" : "Satelit"}
          </button>
        ))}
      </div>
    </div>
  );
}

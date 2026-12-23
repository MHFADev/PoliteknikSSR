"use client";

import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, Circle, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type Location = {
  latitude: number;
  longitude: number;
  radius_meters: number;
};

export type MapFocus = { latitude: number; longitude: number; zoom: number; key: number };

const markerIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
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
        scrollWheelZoom={false}
        style={{ height: "100%", width: "100%" }}
        ref={mapRef}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {accuracy != null && accuracy > 0 && (
          <Circle
            center={[value.latitude, value.longitude]}
            radius={accuracy}
            pathOptions={{
              color: "#2563eb",
              weight: 1,
              dashArray: "4 4",
              fillColor: "#2563eb",
              fillOpacity: 0.08,
            }}
          />
        )}
        <Circle
          center={[value.latitude, value.longitude]}
          radius={value.radius_meters}
          pathOptions={{ color: "#0f766e", weight: 2, fillColor: "#2BA8A2", fillOpacity: 0.15 }}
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
    </div>
  );
}

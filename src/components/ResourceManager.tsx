import React, { useState } from 'react';
import { Crosshair, Plus, Trash2, Truck } from 'lucide-react';
import { ResourceType, UserResource } from '../types/floodlens';

interface ResourceManagerProps {
  resources: UserResource[];
  onAddResource: (res: UserResource) => void;
  onToggleAvailable: (id: string) => void;
  onRemoveResource: (id: string) => void;
  onClearAllResources: () => void;
  pickOnMapMode: boolean;
  onTogglePickOnMap: () => void;
  pickedCoords: { lat: number; lon: number } | null;
}

export const ResourceManager: React.FC<ResourceManagerProps> = ({
  resources,
  onAddResource,
  onToggleAvailable,
  onRemoveResource,
  onClearAllResources,
  pickOnMapMode,
  onTogglePickOnMap,
  pickedCoords
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<ResourceType>('boat');
  const [manualLat, setManualLat] = useState<string | null>(null);
  const [manualLon, setManualLon] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  const latStr = manualLat ?? (pickedCoords ? pickedCoords.lat.toFixed(5) : '13.0063');
  const lonStr = manualLon ?? (pickedCoords ? pickedCoords.lon.toFixed(5) : '80.2565');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(latStr);
    const lon = Number(lonStr);
    if (!name.trim() || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    onAddResource({
      id: `res-user-${Date.now()}`,
      name: name.trim(),
      type,
      lat,
      lon,
      available: true,
      notes: notes.trim() || 'User-entered resource',
      source: 'user_entered'
    });
    setName('');
    setNotes('');
  };

  return (
    <section className="card" style={{ marginTop: 16 }} aria-labelledby="resources-heading">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginBottom: 8
        }}
      >
        <h2 id="resources-heading" className="card-title" style={{ margin: 0 }}>
          <Truck size={17} color="#b45309" aria-hidden="true" />
          Response Teams, Boats, Vehicles &amp; Supplies (
          {resources.filter((r) => r.available).length} active / {resources.length} total)
        </h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${pickOnMapMode ? 'btn-amber' : ''}`}
            style={{ padding: '5px 10px', fontSize: '0.78rem' }}
            aria-pressed={pickOnMapMode}
            onClick={() => {
              setManualLat(null);
              setManualLon(null);
              onTogglePickOnMap();
            }}
          >
            <Crosshair size={13} aria-hidden="true" />
            {pickOnMapMode ? 'Click Map to Set Coords (Active)' : 'Pick Coords on Map'}
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '5px 10px', fontSize: '0.78rem' }}
            onClick={onClearAllResources}
            disabled={resources.length === 0}
          >
            Clear All Resources
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="resource-form-grid">
        <div>
          <label htmlFor="res-name" style={{ fontSize: '0.78rem', fontWeight: 600, display: 'block' }}>
            Resource Name
          </label>
          <input
            id="res-name"
            type="text"
            placeholder="e.g. Rescue Boat Velachery-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #94a3b8' }}
          />
        </div>
        <div>
          <label htmlFor="res-type" style={{ fontSize: '0.78rem', fontWeight: 600, display: 'block' }}>
            Type
          </label>
          <select
            id="res-type"
            value={type}
            onChange={(e) => setType(e.target.value as ResourceType)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #94a3b8' }}
          >
            <option value="boat">Boat</option>
            <option value="response_team">Response Team</option>
            <option value="vehicle">Vehicle</option>
            <option value="supplies">Supplies</option>
          </select>
        </div>
        <div>
          <label htmlFor="res-lat" style={{ fontSize: '0.78rem', fontWeight: 600, display: 'block' }}>
            Latitude
          </label>
          <input
            id="res-lat"
            type="text"
            value={latStr}
            onChange={(e) => setManualLat(e.target.value)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #94a3b8' }}
          />
        </div>
        <div>
          <label htmlFor="res-lon" style={{ fontSize: '0.78rem', fontWeight: 600, display: 'block' }}>
            Longitude
          </label>
          <input
            id="res-lon"
            type="text"
            value={lonStr}
            onChange={(e) => setManualLon(e.target.value)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #94a3b8' }}
          />
        </div>
        <div>
          <label htmlFor="res-notes" style={{ fontSize: '0.78rem', fontWeight: 600, display: 'block' }}>
            Notes / Capacity
          </label>
          <input
            id="res-notes"
            type="text"
            placeholder="Optional details"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #94a3b8' }}
          />
        </div>
        <button type="submit" className="btn btn-primary" style={{ padding: '7px 12px' }}>
          <Plus size={14} aria-hidden="true" /> Add Resource
        </button>
      </form>

      {resources.length === 0 ? (
        <div className="notice-box notice-warn" style={{ marginTop: 0 }}>
          No response resources entered. Stage 4 will not invent units and will report that
          no resources are available to dispatch.
        </div>
      ) : (
        <div className="table-wrap" style={{ maxHeight: 190 }}>
          <table aria-label="Entered response resources">
            <thead>
              <tr>
                <th scope="col">Available</th>
                <th scope="col">Name</th>
                <th scope="col">Type</th>
                <th scope="col">Location (Lat, Lon)</th>
                <th scope="col">Source</th>
                <th scope="col">Notes</th>
                <th scope="col">Remove</th>
              </tr>
            </thead>
            <tbody>
              {resources.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={r.available}
                      aria-label={`Mark ${r.name} available`}
                      onChange={() => onToggleAvailable(r.id)}
                    />
                  </td>
                  <td>
                    <strong>{r.name}</strong>
                  </td>
                  <td>
                    <span className="badge badge-amber">{r.type}</span>
                  </td>
                  <td className="mono">
                    {r.lat.toFixed(5)}, {r.lon.toFixed(5)}
                  </td>
                  <td>
                    <span className="badge badge-slate">{r.source}</span>
                  </td>
                  <td>{r.notes}</td>
                  <td>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '3px 6px' }}
                      onClick={() => onRemoveResource(r.id)}
                      aria-label={`Remove ${r.name}`}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

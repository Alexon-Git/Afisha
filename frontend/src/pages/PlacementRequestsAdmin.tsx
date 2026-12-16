import React, { useEffect, useRef, useState } from 'react';
import { PLACEMENT_REQUESTS_UPDATED_EVENT, PlacementRequest, placementRequestsApi } from '../services/api';

const types = { event: 'Мероприятие', advertising: 'Реклама', partnership: 'Партнёрство' };
// How long a new request stays highlighted while the admin is looking at the list.
export const NEW_REQUEST_HIGHLIGHT_MS = 2000;

export default function PlacementRequestsAdmin() {
  const [items, setItems] = useState<PlacementRequest[]>([]);
  const [error, setError] = useState(false);
  const markTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    placementRequestsApi.list()
      .then((r) => {
        if (!active) return;
        const loaded = r.data.items;
        setItems(loaded);
        const fresh = loaded.filter(item => item.status === 'new');
        if (fresh.length === 0) return;
        markTimer.current = window.setTimeout(() => {
          fresh.forEach(item => {
            placementRequestsApi.updateStatus(item.id, 'reviewed')
              .then(() => {
                if (!active) return;
                setItems(prev => prev.map(row => (row.id === item.id ? { ...row, status: 'reviewed' } : row)));
                window.dispatchEvent(new Event(PLACEMENT_REQUESTS_UPDATED_EVENT));
              })
              .catch(() => {});
          });
        }, NEW_REQUEST_HIGHLIGHT_MS);
      })
      .catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      if (markTimer.current !== null) window.clearTimeout(markTimer.current);
    };
  }, []);

  return <main className="max-w-7xl mx-auto p-6 space-y-4">
    <a href="/admin/">К мероприятиям</a>
    <h1 className="text-2xl font-bold">Заявки на размещение</h1>
    <p className="text-sm text-gray-600">Контакты доступны только администратору.</p>
    {error && <p role="alert" className="text-red-700">Не удалось загрузить заявки</p>}
    <ul className="divide-y bg-white rounded shadow">
      {!error && items.length === 0 && <li className="p-4">Заявок пока нет</li>}
      {items.map(item => <li key={item.id}
        data-status={item.status}
        className={`p-4 space-y-1 transition-colors ${item.status === 'new' ? 'bg-red-50 border-l-4 border-red-500' : ''}`}>
        {item.status === 'new' && <span className="inline-block rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Новая</span>}
        <div><strong>{types[item.request_type]}</strong> · {item.contact_name} · {item.contact_email}{item.contact_phone ? ` · ${item.contact_phone}` : ''}</div>
        {item.organization && <div>{item.organization}</div>}
        <p className="whitespace-pre-wrap">{item.message}</p>
        <small>{new Date(item.created_at).toLocaleString('ru-RU')} · {item.status}</small>
      </li>)}
    </ul>
  </main>;
}

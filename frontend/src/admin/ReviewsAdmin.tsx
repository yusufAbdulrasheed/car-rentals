import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import { Stars } from '../components/Stars';
import type { AdminReview } from '../types';
import { Avatar, Empty, Pill, useToast } from './ui';

export default function ReviewsAdmin() {
  const toast = useToast();
  const [items, setItems] = useState<AdminReview[] | null>(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState<'all' | 'hidden' | 'low'>('all');

  const load = useCallback(() => {
    api
      .adminReviews()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load reviews'));
  }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => (items ?? []).filter((r) => (show === 'hidden' ? r.hidden : show === 'low' ? r.rating <= 3 : true)), [items, show]);
  const avg = items && items.length ? items.filter((r) => !r.hidden).reduce((s, r) => s + r.rating, 0) / Math.max(1, items.filter((r) => !r.hidden).length) : 0;

  const toggle = async (r: AdminReview) => {
    try {
      await api.setReviewHidden(r.id, !r.hidden);
      toast(r.hidden ? 'Review is public again' : 'Review hidden from the site');
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
    }
  };

  return (
    <>
      <div className="a-toolbar">
        <div className="a-seg" role="tablist" aria-label="Filter reviews">
          {([['all', 'All'], ['low', '3 stars or fewer'], ['hidden', 'Hidden']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={show === k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>
              {label}
            </button>
          ))}
        </div>
        {items && items.length > 0 && (
          <span className="a-muted">
            {items.length} review{items.length > 1 ? 's' : ''} · average <strong>{avg.toFixed(1)}</strong> / 5
          </span>
        )}
      </div>
      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && (
        <section className="a-card a-flush">
          {shown.length === 0 ? (
            <Empty title={items.length === 0 ? 'No reviews yet' : 'Nothing here'} text={items.length === 0 ? 'Customers can review a rental once it has finished.' : undefined} />
          ) : (
            <ul className="a-reviews">
              {shown.map((r) => (
                <li key={r.id} className={r.hidden ? 'off' : ''}>
                  <Avatar name={r.user?.name ?? '?'} size={38} />
                  <div>
                    <p className="a-rv-top">
                      <strong>{r.user?.name}</strong>
                      <Stars value={r.rating} size={14} />
                      {r.hidden && <Pill tone="gray">Hidden</Pill>}
                    </p>
                    <small>
                      {r.car ? `${r.car.make} ${r.car.model}` : 'Car removed'} · {new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </small>
                    {r.comment ? <p>{r.comment}</p> : <p className="a-muted">No comment.</p>}
                  </div>
                  <button className="a-btn a-btn-sm a-btn-ghost" onClick={() => toggle(r)}>
                    {r.hidden ? 'Show' : 'Hide'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

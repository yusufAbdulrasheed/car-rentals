import type { BookingStatus } from '../types';
import { cap } from '../utils';

export default function StatusBadge({ status }: { status: BookingStatus }) {
  return <span className={`status status-${status}`}>{cap(status)}</span>;
}

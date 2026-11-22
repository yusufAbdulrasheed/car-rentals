import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Car } from '../types';
import { cap, money0 } from '../utils';
import { Stars } from './Stars';

export function CarImage({ car, className = '' }: { car: Pick<Car, 'imageUrl' | 'make' | 'model'>; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!car.imageUrl || failed) {
    return (
      <div className={`photo photo-empty ${className}`}>
        {car.make} {car.model}
      </div>
    );
  }
  return (
    <img
      className={`photo ${className}`}
      src={car.imageUrl}
      alt={`${car.make} ${car.model}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export default function CarCard({ car, search }: { car: Car; search: string }) {
  return (
    <Link to={`/cars/${car.id}${search}`} className="car-card" aria-label={`${car.make} ${car.model}, ${money0(car.pricePerDay)} per day`}>
      <div className="car-card-media">
        <CarImage car={car} className="fill" />
      </div>
      <div className="car-card-body">
        <div className="car-card-row">
          <h3>
            {car.make} {car.model}
          </h3>
          <span className="price">
            {money0(car.pricePerDay)}
            <small> / day</small>
          </span>
        </div>
        {car.ratingCount > 0 && (
          <p className="card-rating">
            <Stars value={car.ratingAvg} size={13} /> <span>{car.ratingAvg.toFixed(1)}</span> <small>({car.ratingCount})</small>
          </p>
        )}
        <p className="spec-line">
          {cap(car.category)} · {car.seats} seats · {cap(car.transmission)} · {cap(car.fuel)}
        </p>
      </div>
    </Link>
  );
}

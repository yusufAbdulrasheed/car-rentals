import bcrypt from 'bcryptjs';
import { config } from './config/index.js';
import { CarModel, UserModel } from './models.js';
import type { Car } from './types.js';

type CarSeed = Pick<Car, 'make' | 'model' | 'year' | 'category' | 'transmission' | 'fuel' | 'seats' | 'pricePerDay' | 'description'>;

/** Refundable security deposit by car type (Naira). */
const DEPOSIT: Record<Car['category'], number> = { economy: 50_000, compact: 75_000, suv: 120_000, luxury: 200_000, van: 150_000 };

// Demo photos from Wikimedia Commons (CC BY-SA / CC0). Replace with your own fleet photos before launch:
// edit each car's Image URL in the admin panel.
const C = 'https://thumb.wikimedia.org/wikipedia/commons/thumb';
export const SEED_IMAGES: Record<string, string> = {
  'Toyota Corolla': `${C}/1/1e/2023_Toyota_Corolla_Hybrid_%28E210%29_hatchback_IMG_9877.jpg/1280px-2023_Toyota_Corolla_Hybrid_%28E210%29_hatchback_IMG_9877.jpg`,
  'Honda Civic': `${C}/8/85/Honda_Civic_XI_IMG002.jpg/1280px-Honda_Civic_XI_IMG002.jpg`,
  'Volkswagen Golf': `${C}/a/ae/Volkswagen_Golf_VIII_1X7A0353.jpg/1280px-Volkswagen_Golf_VIII_1X7A0353.jpg`,
  'Toyota RAV4 Hybrid': `${C}/9/94/Toyota_RAV4_Hybrid_%28XA50%29_DSC_2709.jpg/1280px-Toyota_RAV4_Hybrid_%28XA50%29_DSC_2709.jpg`,
  'Ford Explorer': `${C}/d/d5/2020_Ford_Explorer_%28sixth_generation%29_1.jpg/1280px-2020_Ford_Explorer_%28sixth_generation%29_1.jpg`,
  'Tesla Model 3': `${C}/b/be/Tesla_Model_3_Performance_IMG001.jpg/1280px-Tesla_Model_3_Performance_IMG001.jpg`,
  'Mercedes-Benz E-Class': `${C}/0/06/MERCEDES-BENZ_E-CLASS_%28W213%29_China.jpg/1280px-MERCEDES-BENZ_E-CLASS_%28W213%29_China.jpg`,
  'Mercedes-Benz V-Class': `${C}/e/ef/2023_Mercedes-Benz_V-Class_300d_%28W447%29_IMG_9812.jpg/1280px-2023_Mercedes-Benz_V-Class_300d_%28W447%29_IMG_9812.jpg`,
  'Kia Picanto': `${C}/3/34/2021_KIA_Picanto_X-Line_S_-_998cc_1.0_%2865PS%29_Petrol_-_Lime_Light_Metallic_-_10-2024%2C_Front.jpg/1280px-2021_KIA_Picanto_X-Line_S_-_998cc_1.0_%2865PS%29_Petrol_-_Lime_Light_Metallic_-_10-2024%2C_Front.jpg`,
};

export const seedImageFor = (make: string, model: string): string => SEED_IMAGES[`${make} ${model}`] ?? '';

const cars: CarSeed[] = [
  { make: 'Toyota', model: 'Corolla', year: 2023, category: 'economy', transmission: 'automatic', fuel: 'petrol', seats: 5, pricePerDay: 50000, description: 'Five-door hatchback with low fuel consumption. Suited to city driving.' },
  { make: 'Honda', model: 'Civic', year: 2024, category: 'compact', transmission: 'automatic', fuel: 'petrol', seats: 5, pricePerDay: 60000, description: 'Five-seat compact with automatic transmission.' },
  { make: 'Volkswagen', model: 'Golf', year: 2022, category: 'compact', transmission: 'manual', fuel: 'diesel', seats: 5, pricePerDay: 55000, description: 'Five-door hatchback with a manual gearbox and a diesel engine.' },
  { make: 'Toyota', model: 'RAV4 Hybrid', year: 2024, category: 'suv', transmission: 'automatic', fuel: 'hybrid', seats: 5, pricePerDay: 95000, description: 'Hybrid SUV with five seats and automatic transmission.' },
  { make: 'Ford', model: 'Explorer', year: 2023, category: 'suv', transmission: 'automatic', fuel: 'petrol', seats: 7, pricePerDay: 120000, description: 'Seven-seat SUV with automatic transmission.' },
  { make: 'Tesla', model: 'Model 3', year: 2024, category: 'luxury', transmission: 'automatic', fuel: 'electric', seats: 5, pricePerDay: 135000, description: 'Electric five-seat saloon with automatic transmission.' },
  { make: 'Mercedes-Benz', model: 'E-Class', year: 2023, category: 'luxury', transmission: 'automatic', fuel: 'diesel', seats: 5, pricePerDay: 185000, description: 'Diesel executive saloon with five seats and automatic transmission.' },
  { make: 'Mercedes-Benz', model: 'V-Class', year: 2022, category: 'van', transmission: 'automatic', fuel: 'diesel', seats: 8, pricePerDay: 160000, description: 'Eight-seat diesel van with automatic transmission.' },
  { make: 'Kia', model: 'Picanto', year: 2023, category: 'economy', transmission: 'manual', fuel: 'petrol', seats: 4, pricePerDay: 35000, description: 'Four-seat manual hatchback with a petrol engine.' },
];

/** First start on an empty database: an admin account and the demo fleet. Returns true if it seeded anything. */
export async function seedIfEmpty(): Promise<boolean> {
  if ((await UserModel.estimatedDocumentCount()) > 0 || (await CarModel.estimatedDocumentCount()) > 0) return false;
  await UserModel.create({
    name: 'Admin',
    email: config.adminEmail.toLowerCase(),
    passwordHash: await bcrypt.hash(config.adminPassword, 12),
    role: 'admin',
  });
  await CarModel.insertMany(cars.map((c) => ({ ...c, deposit: DEPOSIT[c.category], imageUrl: seedImageFor(c.make, c.model), images: [], blocks: [], available: true })));
  return true;
}

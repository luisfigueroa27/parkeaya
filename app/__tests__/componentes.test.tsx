import { fireEvent, render, screen } from '@testing-library/react-native';
import { AvailabilityTag, PriceTile, availabilityOf } from '../src/components/brand';
import { ParkingCard } from '../src/components/ParkingCard';
import type { SedeCard } from '../src/lib/types';

describe('disponibilidad', () => {
  it('libre, pocos, lleno y cerrado', () => {
    expect(availabilityOf(10, 20)).toBe('libre');
    expect(availabilityOf(2, 20)).toBe('pocos');
    expect(availabilityOf(0, 20)).toBe('lleno');
    expect(availabilityOf(5, 20, false)).toBe('cerrado');
  });

  it('la etiqueta dice cuántos espacios quedan', async () => {
    await render(<AvailabilityTag free={2} capacity={30} />);
    expect(screen.getByText('Quedan 2')).toBeTruthy();
  });
});

describe('loseta de precio', () => {
  it('muestra el precio por hora', async () => {
    await render(<PriceTile cents={250} />);
    expect(screen.getByText('2.50')).toBeTruthy();
    expect(screen.getByText('/h')).toBeTruthy();
  });
});

describe('tarjeta de cochera', () => {
  const sede = {
    id: 'sede_plaza',
    name: 'Cochera Plaza Mayor',
    address: 'Jr. 28 de Julio 145, Huamanga',
    priceFromCents: 250,
    distanceKm: 0.1,
    availableNow: 35,
    capacity: 40,
    isOpenNow: true,
    todayHours: 'Abierto 24 horas',
    coverUrl: null,
  } as unknown as SedeCard;

  it('es accesible para lectores de pantalla y responde al toque', async () => {
    const onPress = jest.fn();
    await render(<ParkingCard sede={sede} onPress={onPress} />);
    const card = screen.getByRole('button', { name: /Cochera Plaza Mayor, desde 2.5 soles la hora, a 100 m/ });
    expect(screen.getByText('35 libres')).toBeTruthy();
    fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

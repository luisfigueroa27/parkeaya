import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Operadores from '../src/app/anfitrion/operadores';
import { api } from '../src/lib/api';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: jest.fn() } }));
jest.mock('../src/lib/api', () => ({
  api: jest.fn(),
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}));

const mockedApi = api as jest.MockedFunction<typeof api>;
const SEDES = [
  { id: 'sede_plaza', name: 'Cochera Plaza Mayor', status: 'aprobada' },
  { id: 'sede_arco', name: 'Estacionamiento Arco', status: 'aprobada' },
];

beforeEach(() => {
  mockedApi.mockReset();
  mockedApi.mockImplementation(async (path: string) => {
    if (path === '/host/operators')
      return { operators: [{ id: 'usr_op', dni: '10000003', nombres: 'JOSÉ MANUEL', apellidoPaterno: 'CÁRDENAS', email: 'op@test.pe', phone: null, active: true, sedeId: 'sede_plaza', sedeName: 'Cochera Plaza Mayor' }] };
    if (path === '/host/sedes') return { sedes: SEDES };
    if (path === '/host/operators/dni') return { dni: '45678912', nombres: 'ROSA ELENA', apellidoPaterno: 'QUISPE', apellidoMaterno: 'MENDOZA', demo: false };
    throw new Error(`ruta inesperada ${path}`);
  });
});

// gcTime infinito: sin temporizadores pendientes, Jest termina apenas acaban las pruebas
let qc: QueryClient;
afterEach(() => qc.clear());

function renderScreen() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={qc}>
      <Operadores />
    </QueryClientProvider>,
  );
}

describe('operadores del anfitrión', () => {
  it('muestra el nombre de RENIEC debajo del DNI al completar los 8 dígitos', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByText('Agregar operador'));
    await fireEvent.changeText(screen.getByPlaceholderText('8 dígitos'), '4567891');
    expect(mockedApi).not.toHaveBeenCalledWith('/host/operators/dni', expect.anything());
    await fireEvent.changeText(screen.getByPlaceholderText('8 dígitos'), '45678912');
    expect(await screen.findByText('Rosa Elena Quispe Mendoza')).toBeTruthy();
    expect(screen.getByText('Validado con RENIEC')).toBeTruthy();
    expect(mockedApi).toHaveBeenCalledWith('/host/operators/dni', { body: { dni: '45678912' } });
  });

  it('ofrece mover al operador a otra cochera del anfitrión', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByText('Cambiar cochera'));
    expect(screen.getByText('Mover a otra cochera')).toBeTruthy();
    // Solo aparecen las otras cocheras, no la actual
    expect(screen.getByText('Estacionamiento Arco')).toBeTruthy();
    expect(screen.queryAllByText('Cochera Plaza Mayor')).toHaveLength(1);
  });
});

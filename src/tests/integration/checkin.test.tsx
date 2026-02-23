import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Checkin from '@/pages/Checkin';
import { BrowserRouter } from 'react-router-dom';

// -- Mocks --

const mockToast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({
    useToast: () => ({
        toast: mockToast
    })
}));

vi.mock('@/hooks/useProxyData', () => ({
    isKeycloakUser: vi.fn().mockReturnValue(true),
    proxyFetch: vi.fn().mockImplementation((action: string) => {
        if (action === 'get_viaturas_disponiveis') {
            return Promise.resolve({
                data: [
                    {
                        id: '1',
                        prefixo: 'VTR-001',
                        placa: 'ABC-1234',
                        marca: 'Toyota',
                        modelo: 'Hilux',
                        status_operacional: 'disponivel',
                        categoria: 'SUV'
                    }
                ],
                error: null
            });
        }
        if (action === 'get_profiles') {
            return Promise.resolve({ data: [], error: null });
        }
        return Promise.resolve({ data: null, error: null });
    })
}));

// Mock Supabase just in case non-keycloak logic triggers
vi.mock('@/integrations/supabase/client', () => ({
    supabase: {
        from: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({ data: [], error: null })
    }
}));

const renderWithRouter = (ui: React.ReactElement) => {
    return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('Checkin Integration Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders check-in title correctly', () => {
        renderWithRouter(<Checkin />);
        expect(screen.getByText(/Check-In de Viaturas/i)).toBeInTheDocument();
    });

    it('fetches and displays available vehicles', async () => {
        renderWithRouter(<Checkin />);

        // Check loading state
        expect(screen.getByText(/Carregando viaturas disponíveis/i)).toBeInTheDocument();

        // Verify proxyFetch gives us VTR-001
        await waitFor(() => {
            expect(screen.getByText('VTR-001')).toBeInTheDocument();
            expect(screen.getByText('ABC-1234')).toBeInTheDocument();
            expect(screen.getByText(/Toyota Hilux/i)).toBeInTheDocument();
        });
    });
});
